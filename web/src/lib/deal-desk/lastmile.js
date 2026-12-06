// Last-mile delivery economics for an enterprise operator in Saudi Arabia and the wider GCC.
// Pure functions, no dependencies. Money is in the operation's currency (SAR or AED) per year unless a
// name says otherwise. Every default here is an illustrative input for a discovery workshop, not a
// measured benchmark; the regulatory facts the model leans on live in constraints.js with their sources.

export const HOURS = Array.from({ length: 24 }, (_, h) => h);

// Hour-of-day demand shapes (relative weights, normalised below). Illustrative shapes, not measured data.
// Ramadan: a pre-iftar peak, a near-stop at iftar, a post-iftar surge into the night and a suhoor tail,
// following the pattern platforms describe publicly (see constraints.js, source "ramadan-orders").
const RAW_PROFILES = {
  normal: [0, 0, 0, 0, 0, 0, 0, 1, 3, 5, 6, 7, 7, 6, 5, 5, 6, 7, 8, 9, 9, 8, 6, 3],
  ramadan: [4, 5, 4, 2, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 6, 7, 8, 7, 2, 5, 8, 9, 9, 7],
};
const normalise = (w) => { const t = w.reduce((a, b) => a + b, 0); return w.map((x) => x / t); };
export const PROFILES = Object.fromEntries(Object.entries(RAW_PROFILES).map(([k, w]) => [k, normalise(w)]));

/** Hours a day with any demand in the busiest profile: drivers are rostered across this whole window. */
export const OPEN_HOURS = Math.max(...Object.values(PROFILES).map((w) => w.filter((x) => x > 0).length));

export const SEASONS = [
  { id: 'normal', label: 'Normal day', profile: 'normal' },
  { id: 'ramadan', label: 'Ramadan day', profile: 'ramadan' },
  { id: 'summer', label: 'Summer day (midday ban)', profile: 'normal', ban: true },
];

/** Days of each season in a year: Ramadan and the summer ban window do not overlap in 2027–2030. */
export function seasonDays(op) {
  const ramadan = op.season.ramadanDays;
  const summer = op.season.summerDays;
  return { normal: Math.max(0, op.days - ramadan - summer), ramadan, summer };
}

/** Orders a day across the network, and their split by hour for a season. */
export function hourlyDemand(op, seasonId) {
  const season = SEASONS.find((s) => s.id === seasonId);
  const daily = op.stores * op.ordersPerStoreDay * (seasonId === 'ramadan' ? op.season.ramadanVolume : 1);
  return PROFILES[season.profile].map((w) => daily * w);
}

/** Captive capacity in orders an hour for each hour of a season: the midday ban removes the riders. */
export function hourlyCapacity(op, capacity, seasonId) {
  const season = SEASONS.find((s) => s.id === seasonId);
  return HOURS.map((h) => (season.ban && op.season.banHours.includes(h) ? capacity * (1 - op.season.riderShare) : capacity));
}

/** Monthly all-in cost of one captive driver, blending Saudi and expatriate staff with their employer on-costs. */
export function driverMonthlyCost(c) {
  return c.nationalShare * c.nationalMonthly * (1 + c.nationalOnCost) + (1 - c.nationalShare) * c.expatMonthly * (1 + c.expatOnCost);
}

/**
 * The year for one captive capacity level (orders an hour across the network). The captive fleet takes each
 * hour's demand up to its capacity; third parties take the rest. Drivers are paid for whole shifts across the
 * operating window whether or not orders arrive, which is where utilisation is lost.
 */
export function mixYear(op, capacity) {
  const c = op.captive;
  const days = seasonDays(op);
  let captiveOrders = 0, thirdOrders = 0, paidCapacity = 0;
  const seasons = {};
  for (const s of SEASONS) {
    const demand = hourlyDemand(op, s.id);
    const cap = hourlyCapacity(op, capacity, s.id);
    const captiveDay = demand.reduce((t, d, h) => t + Math.min(d, cap[h]), 0);
    const thirdDay = demand.reduce((t, d) => t + d, 0) - captiveDay;
    seasons[s.id] = { days: days[s.id], captiveDay, thirdDay, peak: Math.max(...demand) };
    captiveOrders += captiveDay * days[s.id];
    thirdOrders += thirdDay * days[s.id];
    paidCapacity += capacity * OPEN_HOURS * days[s.id];
  }
  const concurrent = capacity / c.ordersPerHour;
  const shiftsPerDay = concurrent * (OPEN_HOURS / c.shiftHours);
  const headcount = shiftsPerDay * (30 / c.workDaysMonth);
  const vehicles = concurrent * (1 + c.spareVehicles);
  const driversYear = headcount * driverMonthlyCost(c) * 12;
  const vehiclesYear = vehicles * c.vehicleMonthly * 12;
  const variableCaptive = captiveOrders * (op.kmPerOrder * c.fuelPerKm + c.dispatchPerOrder);
  const thirdParty = thirdOrders * op.thirdParty.pricePerOrder;
  const captiveTotal = driversYear + vehiclesYear + variableCaptive;
  const orders = captiveOrders + thirdOrders;
  const total = captiveTotal + thirdParty;
  return {
    capacity, concurrent, headcount, nationals: headcount * c.nationalShare, vehicles,
    captiveOrders, thirdOrders, orders,
    captiveShare: orders ? captiveOrders / orders : 0,
    // Orders carried against orders the paid shifts could carry (grounded midday riders are still paid).
    utilisation: paidCapacity ? captiveOrders / paidCapacity : 0,
    cost: { drivers: driversYear, vehicles: vehiclesYear, variable: variableCaptive, thirdParty, captive: captiveTotal, total },
    captivePerOrder: captiveOrders ? captiveTotal / captiveOrders : null,
    perOrder: orders ? total / orders : 0,
    seasons,
  };
}

/** The captive capacity that carries a target share of the year's orders (bisection on a monotone curve). */
export function capacityForShare(op, share) {
  if (share <= 0) return 0;
  const peak = Math.max(...SEASONS.map((s) => Math.max(...hourlyDemand(op, s.id))));
  // Enough to cover every hour's peak. If the midday ban grounds every rider, those hours go to third
  // parties at any capacity, so 100% captive is not reachable and the top of the range is the most it can carry.
  const ceiling = mixYear(op, peak).captiveShare;
  if (share >= ceiling) return peak;
  let lo = 0, hi = peak;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (mixYear(op, mid).captiveShare < share) lo = mid; else hi = mid;
  }
  return hi;
}

export const mixAtShare = (op, share) => mixYear(op, capacityForShare(op, share));

/** Annual cost and cost per order from 0% to 100% captive, and the share that costs least. */
export function mixCurve(op, step = 0.05) {
  const points = [];
  for (let s = 0; s <= 1 + 1e-9; s += step) {
    const y = mixAtShare(op, Math.min(1, s));
    points.push({ share: Math.min(1, s), total: y.cost.total, perOrder: y.perOrder, utilisation: y.utilisation, headcount: y.headcount });
  }
  const best = points.reduce((b, p) => (p.total < b.total ? p : b), points[0]);
  return { points, best };
}

/** Moving from the current captive share to a proposed one: what it saves, what it needs. */
export function fleetShift(op) {
  const now = mixAtShare(op, op.mix.current);
  const next = mixAtShare(op, op.mix.proposed);
  const saving = now.cost.total - next.cost.total;
  const addedDrivers = next.headcount - now.headcount;
  const addedVehicles = next.vehicles - now.vehicles;
  const setup = Math.max(0, addedDrivers) * op.captive.hiringCost + Math.max(0, addedVehicles) * op.captive.vehicleSetup;
  return {
    now, next, saving, addedDrivers, addedVehicles, setup,
    paybackMonths: saving > 0 ? (setup / saving) * 12 : null,
    addedNationals: next.nationals - now.nationals,
  };
}

/**
 * The full cost of one failed delivery and of the year's failures. Redelivery is charged at the blended cost
 * per order; contacts at the contact-centre rate; a share of failed baskets is written off (perishables,
 * refunds); a share of customers who suffer a failure leave, taking a year of gross margin with them.
 */
export function failureCost(op, perOrder) {
  const f = op.failure;
  const rate = f.rate + f.codShare * f.codRefusal;
  const steps = [
    { id: 'redelivery', label: 'Redelivery', delta: perOrder },
    { id: 'contacts', label: 'Contact centre', delta: f.contacts * f.costPerContact },
    { id: 'writeoff', label: 'Written-off basket', delta: f.writeOffShare * op.basket * f.goodsCostShare },
    { id: 'churn', label: 'Lost customer margin', delta: f.churnProbability * f.customerMarginYear },
  ];
  const perFailure = steps.reduce((t, s) => t + s.delta, 0);
  const orders = op.stores * op.ordersPerStoreDay * op.days;
  const failures = orders * rate;
  return {
    rate, codPart: f.codShare * f.codRefusal, steps, perFailure, failures, annual: failures * perFailure,
    shareOfDeliverySpend: perOrder ? (perFailure * rate) / perOrder : 0,
    // What two points more success is worth, the improvement the job description singles out.
    twoPoints: orders * Math.min(0.02, rate) * perFailure,
  };
}

/**
 * Route optimisation for the captive fleet: fewer kilometres per order and more orders per driver-hour.
 * Savings scale with volume; the platform's set-up cost does not, which is why network size decides payback.
 */
export function routingCase(op, stores = op.stores) {
  const r = op.routing;
  const scaled = { ...op, stores };
  const base = mixAtShare(scaled, op.mix.proposed);
  const fuel = base.captiveOrders * op.kmPerOrder * r.kmReduction * op.captive.fuelPerKm;
  const labour = (base.cost.drivers + base.cost.vehicles) * (1 - 1 / (1 + r.productivityGain));
  const licence = r.perStoreYear * stores;
  const net = fuel + labour - licence;
  return { stores, fuel, labour, licence, gross: fuel + labour, net, setup: r.setupCost, paybackMonths: net > 0 ? (r.setupCost / net) * 12 : null };
}

export function routingCurve(op, sizes = [10, 20, 40, 60, 80, 100, 125, 150, 200]) {
  return sizes.map((n) => routingCase(op, n));
}

/** Hour-by-hour demand against captive capacity for one season, and what overflows to third parties. */
export function seasonView(op, seasonId) {
  const capacity = capacityForShare(op, op.mix.proposed);
  const demand = hourlyDemand(op, seasonId);
  const cap = hourlyCapacity(op, capacity, seasonId);
  const rows = HOURS.map((h) => ({ hour: h, demand: demand[h], capacity: cap[h], overflow: Math.max(0, demand[h] - cap[h]), idle: Math.max(0, cap[h] - demand[h]) }));
  const totalDemand = demand.reduce((a, b) => a + b, 0);
  const overflow = rows.reduce((t, r) => t + r.overflow, 0);
  const peakHour = rows.reduce((b, r) => (r.demand > b.demand ? r : b), rows[0]).hour;
  return { seasonId, rows, totalDemand, overflow, overflowShare: totalDemand ? overflow / totalDemand : 0, peakHour, overflowCost: overflow * op.thirdParty.pricePerOrder };
}

/** One page for a steering committee: the answer, the numbers behind it, and what has to be true. */
export function dealSummary(op) {
  const shift = fleetShift(op);
  const curve = mixCurve(op);
  const failure = failureCost(op, shift.next.perOrder);
  const routes = routingCase(op);
  const ramadan = seasonView(op, 'ramadan');
  const summer = seasonView(op, 'summer');
  const annualValue = shift.saving + routes.net + failure.twoPoints;
  return { shift, curve, failure, routes, ramadan, summer, annualValue };
}
