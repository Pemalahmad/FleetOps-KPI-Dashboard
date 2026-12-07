// Launch desk: what happens after the business case. Technical discovery and design, the launch from signature to
// steady state, the book of live accounts, and the GCC operating model. Pure functions over the same illustrative
// operators as the rest of the deal desk; every account figure here is illustrative and labelled so in the view.
import { seasonView } from './lastmile.js';
import { PRESETS, presetOp } from './presets.js';

/** Status events an order sends through the integration: created, assigned, picked up, out for delivery, delivered or failed, proof. */
export const EVENTS_PER_ORDER = 6;
/** "Runs without intervention": fewer than this many manual touches per 1,000 orders, for STEADY_WEEKS weeks in a row. */
export const STEADY_LIMIT = 2;
export const STEADY_WEEKS = 3;

const carriersFor = (op) => op.carriers ?? (op.mix.proposed < 1 ? 2 : 0);

/** What discovery has to settle for this operator before a proposal: the systems, the load, the open questions and the pilot. */
export function discovery(op) {
  const ramadan = seasonView(op, 'ramadan');
  const peak = ramadan.rows.reduce((b, r) => (r.demand > b.demand ? r : b), ramadan.rows[0]);
  const ordersDay = op.stores * op.ordersPerStoreDay;
  const carriers = carriersFor(op);
  const ksa = op.currency === 'SAR';
  const pilotStores = Math.max(3, Math.round(op.stores * 0.1));
  return {
    ordersDay,
    peakHour: peak.hour,
    peakOrdersHour: Math.round(peak.demand),
    eventsPerMinute: Math.round((peak.demand * EVENTS_PER_ORDER) / 60),
    carriers,
    integrations: [
      { system: 'Order management', direction: 'in', data: 'New orders, slots, basket value, payment method', question: 'Push on create or poll? What happens to an order edited after dispatch?' },
      { system: 'Store and dark-store master', direction: 'in', data: 'Locations, opening hours, pick capacity', question: 'Who owns the store list, and how are new stores added?' },
      { system: 'Own-fleet driver app', direction: 'out', data: 'Assignments, routes, status, proof of delivery', question: 'Which app do drivers use today, and does it work offline?' },
      { system: `Third-party carriers (${carriers})`, direction: 'both', data: 'Quotes, bookings, tracking, failures', question: 'Which carriers cover which zones, and on what contract terms?' },
      { system: 'Payments and cash on delivery', direction: 'both', data: 'Cash collected per driver, refusals, settlement', question: 'How is cash reconciled each day, and who chases a shortfall?' },
      { system: 'Customer messages', direction: 'out', data: 'Arrival windows and tracking links in Arabic and English', question: 'Which channel reaches customers best, SMS or WhatsApp?' },
    ],
    scaleQuestions: [
      `Ramadan peak at ${String(peak.hour).padStart(2, '0')}:00: about ${Math.round(peak.demand).toLocaleString('en')} orders an hour, ${Math.round((peak.demand * EVENTS_PER_ORDER) / 60).toLocaleString('en')} status events a minute. Can the order system send that without batching?`,
      `${ordersDay.toLocaleString('en')} orders a day: how long is order history kept, and where is it hosted?`,
      ksa ? 'Personal data stays in the Kingdom or moves under PDPL transfer terms: decide before choosing hosting.' : 'Where customer data is hosted, and which UAE data rules the retailer applies.',
    ],
    rules: ksa ? ['national-address', 'cod', 'pdpl', 'tga-licensed'] : ['cod', 'midday-ban', 'vat'],
    pilot: {
      stores: pilotStores, weeks: 4,
      passMarks: [
        { metric: 'On-time delivery', target: '95% or better, every week of the pilot' },
        { metric: 'Failed deliveries', target: `${((op.failure.rate - 0.01) * 100).toFixed(1)}% or lower, one point under today` },
        { metric: 'Manual interventions', target: `under ${STEADY_LIMIT} per 1,000 orders in the last two weeks` },
        { metric: 'Orders through the platform', target: 'every order in the pilot stores' },
      ],
    },
  };
}

/** The launch from signature to steady state, in weeks. Stores go live in waves after a pilot; each wave needs training first. */
export function launchPlan(op) {
  const d = discovery(op);
  const phases = [
    { id: 'requirements', label: 'Requirements', start: 0, end: 2 },
    { id: 'configuration', label: 'Configuration', start: 2, end: 4 },
    { id: 'integration', label: 'Integration and testing', start: 3, end: 6 },
    { id: 'pilot', label: `Pilot, ${d.pilot.stores} stores`, start: 6, end: 6 + d.pilot.weeks },
  ];
  const rest = op.stores - d.pilot.stores;
  const perWave = Math.max(5, Math.ceil(rest / 4));
  const waves = [];
  let week = 6 + d.pilot.weeks, live = d.pilot.stores;
  waves.push({ week: 6, stores: d.pilot.stores, total: d.pilot.stores });
  while (live < op.stores) {
    const n = Math.min(perWave, op.stores - live);
    live += n;
    phases.push({ id: `training-${waves.length}`, label: `Operator training, wave ${waves.length}`, start: week - 1, end: week });
    phases.push({ id: `wave-${waves.length}`, label: `Go-live, wave ${waves.length}: ${n} stores`, start: week, end: week + 2 });
    waves.push({ week, stores: n, total: live });
    week += 2;
  }
  const steadyWeek = steadyStateWeek(waves);
  phases.push({ id: 'stabilisation', label: 'Stabilisation', start: week, end: steadyWeek });
  return { phases, waves, steadyWeek, weeks: steadyWeek + 1, pilot: d.pilot };
}

/** Manual touches per 1,000 orders in a given week: each go-live spikes, then drops as operators learn and fixes land. */
export function interventions(waves, week) {
  let live = 0, weighted = 0;
  for (const w of waves) {
    if (week < w.week) continue;
    const age = week - w.week;
    live += w.stores;
    weighted += w.stores * (1.2 + 26 * Math.exp(-age / 1.6));
  }
  return live ? weighted / live : 0;
}

/** The first week from which interventions stay under the limit for STEADY_WEEKS weeks, after the last wave. */
export function steadyStateWeek(waves) {
  const last = waves[waves.length - 1].week;
  for (let w = last; w < last + 52; w++) {
    let ok = true;
    for (let k = 0; k < STEADY_WEEKS; k++) if (interventions(waves, w + k) >= STEADY_LIMIT) { ok = false; break; }
    if (ok) return w + STEADY_WEEKS - 1;
  }
  return last + 52;
}

/** One frame of the launch replay at share x of the plan: stores live, orders through the platform, interventions. */
export function launchFrame(op, plan, x) {
  const week = Math.min(plan.weeks, Math.max(0, x * plan.weeks));
  const whole = Math.floor(week);
  const live = plan.waves.filter((w) => w.week <= week).reduce((t, w) => t + w.stores, 0);
  const rate = interventions(plan.waves, week);
  const steady = whole >= plan.steadyWeek;
  return {
    week: whole, live, ordersDay: Math.round(live * op.ordersPerStoreDay), interventions: rate,
    touchesDay: Math.round((live * op.ordersPerStoreDay * rate) / 1000),
    stage: plan.phases.filter((p) => p.start <= week && week < p.end).map((p) => p.label).at(-1) ?? (steady ? 'Steady state' : 'Signature'),
    steady,
  };
}

// The book: the three operators as accounts at different stages. Illustrative figures, not customer data.
const BOOK = {
  'grocery-riyadh': { stage: 'Live for 14 months', adoption: 0.62, featuresUsed: 5, onTime: 0.952, failure: 0.031, apiErrors: 0.0009, uptime: 0.9995, renewalMonths: 4,
    sponsor: 'Chief operating officer', underused: 'Route optimisation is live in 40% of stores', next: 'Move the remaining stores onto route optimisation before the renewal review' },
  'qcommerce-jeddah': { stage: 'Stabilising after wave 3', adoption: 0.88, featuresUsed: 6, onTime: 0.912, failure: 0.029, apiErrors: 0.0041, uptime: 0.9978, renewalMonths: 11,
    sponsor: 'Head of operations', underused: 'Carrier overflow is switched off at night', next: 'Fix the late-night status errors and turn on overflow for Ramadan nights' },
  'retail-dubai': { stage: 'Pilot, week 3 of 4', adoption: 0.34, featuresUsed: 3, onTime: 0.938, failure: 0.044, apiErrors: 0.0012, uptime: 0.9991, renewalMonths: 22,
    sponsor: 'Chief commercial officer', underused: 'Two of three carriers still booked by hand', next: 'Connect the remaining two carriers before the wave-1 go-live' },
};
export const FEATURE_COUNT = 7;

/** Health score, 0–100: 40% adoption, 35% delivery performance, 25% platform health. Each part is scored against its target. */
export const HEALTH_FORMULA = 'Health = 40 × adoption + 35 × delivery + 25 × platform';
export function health(a) {
  const adoption = 0.6 * Math.min(1, a.adoption / 0.85) + 0.4 * (a.featuresUsed / FEATURE_COUNT);
  const delivery = 0.6 * Math.min(1, Math.max(0, (a.onTime - 0.85) / (0.95 - 0.85))) + 0.4 * Math.min(1, Math.max(0, (0.06 - a.failure) / (0.06 - 0.03)));
  const platform = 0.5 * Math.min(1, Math.max(0, (0.005 - a.apiErrors) / (0.005 - 0.001))) + 0.5 * Math.min(1, Math.max(0, (a.uptime - 0.995) / (0.9995 - 0.995)));
  return { adoption, delivery, platform, score: Math.round(40 * adoption + 35 * delivery + 25 * platform) };
}

export function book() {
  return PRESETS.map((p) => {
    const a = BOOK[p.id], op = presetOp(p.id), h = health(a);
    const flags = [];
    if (a.adoption < 0.6) flags.push('Underused');
    if (a.onTime < 0.95 || a.failure > op.failure.rate) flags.push('Underperforming');
    if (a.apiErrors > 0.003 || a.uptime < 0.998) flags.push('Platform issue');
    return { id: p.id, label: p.label, currency: op.currency, ordersDay: op.stores * op.ordersPerStoreDay, ...a, health: h, flags };
  });
}

/** Field requests to Product and Engineering, ranked by orders a day they touch across the book. */
export function productRequests(accounts) {
  const by = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const reqs = [
    { title: 'Validate Saudi National Address short codes at checkout', why: 'Failed first attempts trace back to free-text addresses', accounts: ['grocery-riyadh', 'qcommerce-jeddah'], rule: 'national-address' },
    { title: 'Daily cash-on-delivery reconciliation per driver', why: 'Cash shortfalls are chased by hand at end of shift', accounts: ['grocery-riyadh', 'qcommerce-jeddah', 'retail-dubai'], rule: 'cod' },
    { title: 'Ramadan night shift templates', why: 'Peak moves to 21:00; shift patterns are rebuilt by hand every year', accounts: ['grocery-riyadh', 'qcommerce-jeddah'], rule: 'ramadan' },
    { title: 'Ground motorbike riders during the midday ban', why: 'Dispatch still offers riders jobs from 12:00 to 15:00 in summer', accounts: ['qcommerce-jeddah'], rule: 'midday-ban' },
    { title: 'Arabic arrival messages with the driver name', why: 'Customers miss English-only messages and the door goes unanswered', accounts: ['grocery-riyadh', 'retail-dubai'], rule: null },
  ];
  return reqs.map((r) => ({ ...r, ordersDay: r.accounts.reduce((t, id) => t + (by[id]?.ordersDay ?? 0), 0) }))
    .sort((a, b) => b.ordersDay - a.ordersDay);
}

/** The GCC customer success model: the same steps for every account, so a new hire runs it in weeks. */
export const OPERATING_MODEL = {
  onboarding: [
    { when: 'Week 0', step: 'Kick-off with the executive sponsor: goals, pass marks, named owners on both sides' },
    { when: 'Weeks 1–2', step: 'Discovery with engineering and operations: systems, data, carriers, cash and addresses' },
    { when: 'Weeks 2–6', step: 'Configuration and integration, tested against a Ramadan-peak load' },
    { when: 'Weeks 6–10', step: 'Pilot in a few stores against written pass marks' },
    { when: 'Then', step: 'Waves of stores, each trained the week before it goes live, until interventions stay under the limit' },
  ],
  reviews: [
    { name: 'Daily stand-up', who: 'Dispatch desk and site leads', when: 'During each go-live wave', covers: 'Yesterday’s failures, stuck orders, today’s capacity' },
    { name: 'Weekly operations review', who: 'Operations manager', when: 'Every week in launch and stabilisation', covers: 'On-time, failures, interventions, open fixes' },
    { name: 'Monthly success plan', who: 'Head of operations', when: 'Monthly once steady', covers: 'Adoption by feature, delivery performance, next workstream' },
    { name: 'Business review', who: 'Executive sponsor', when: 'Quarterly, and 6 months before renewal', covers: 'Value delivered against the business case, renewal' },
  ],
  escalation: [
    { level: '1', who: 'Dispatch desk to support', trigger: 'Single orders or drivers stuck', respond: 'Within 15 minutes in trading hours' },
    { level: '2', who: 'Operations manager to the account lead', trigger: 'A store or zone failing, or a carrier down', respond: 'Within 1 hour' },
    { level: '3', who: 'Sponsor to engineering lead', trigger: 'Platform-wide failure or a missed pass mark', respond: 'Same day, with a written fix plan' },
  ],
};
