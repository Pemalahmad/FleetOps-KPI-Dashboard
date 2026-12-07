// Market entry: the three ways into a delivery market, compared from every angle, and what has to change first.
// Pure functions over the same operator inputs as the rest of the deal desk.
import { failureCost, fleetShift, mixCurve, routingCase, seasonView } from './lastmile.js';
import { CONSTRAINTS } from './constraints.js';
import { launchPlan } from './launch.js';

/** Weights of the route score. Printed on the page next to the result. */
export const ROUTE_WEIGHTS = { commercial: 40, capital: 20, assets: 15, regulatory: 15, people: 10 };
export const ROUTE_FORMULA = 'Score = 40 × cost per order + 20 × payback + 15 × asset use + 15 × rules confirmed + 10 × hiring';
/** How each part of the score is scaled, 0 to 1. */
export const ROUTE_SCALES = [
  { part: 'Cost per order', weight: 40, scale: 'full marks for the cheapest route, zero at 20% dearer' },
  { part: 'Payback', weight: 20, scale: 'set-up cost against the saving over carriers alone: full at 6 months or less, zero at 36' },
  { part: 'Asset use', weight: 15, scale: 'orders carried against the capacity paid for; carriers are paid per order, so 100%' },
  { part: 'Rules confirmed', weight: 15, scale: 'share of the route’s rules read at the issuing authority' },
  { part: 'Hiring', weight: 10, scale: 'zero for the route that hires the most drivers' },
];

/** The rules each route has to satisfy. An own fleet employs drivers; third parties must be licensed carriers. */
const RULES_FOR = {
  'third-party': ['tga-licensed', 'cod', 'pdpl', 'vat'],
  'own-fleet': ['tga-licensed', 'nitaqat', 'gosi', 'midday-ban', 'cod', 'pdpl', 'national-address', 'vat'],
};

const withShare = (op, share) => ({ ...op, mix: { ...op.mix, proposed: share } });
const marketOf = (op) => (op.currency === 'SAR' ? 'KSA' : 'UAE');
const appliesTo = (c, market) => c.market.split(' · ').includes(market) || c.market === 'GCC';

/** Rules a route must satisfy in this market, and how many are not yet confirmed at the issuing authority. */
export function routeRules(route, op) {
  const ids = route === 'hybrid' ? [...new Set([...RULES_FOR['third-party'], ...RULES_FOR['own-fleet']])] : RULES_FOR[route];
  const market = marketOf(op);
  const rules = CONSTRAINTS.filter((c) => ids.includes(c.id) && appliesTo(c, market));
  return { rules, unconfirmed: rules.filter((c) => c.status !== 'official').length };
}

/** The three entry routes for this operator, each at its own captive share. */
export function entryRoutes(op) {
  const curve = mixCurve(op);
  const ownShare = curve.points.reduce((b, p) => (p.share > b.share && p.share <= 0.95 ? p : b), curve.points[0]).share;
  const defs = [
    { id: 'third-party', label: 'Third-party carriers only', share: 0, how: 'Orchestrate licensed carriers; no drivers on payroll.' },
    { id: 'hybrid', label: 'Hybrid: own fleet plus carrier overflow', share: curve.best.share, how: `Own fleet sized to the cheapest share (${Math.round(curve.best.share * 100)}%); carriers take the peaks.` },
    { id: 'own-fleet', label: 'Own fleet', share: ownShare, how: `Own fleet carries ${Math.round(ownShare * 100)}% of orders; carriers only cover what the fleet cannot reach.` },
  ];
  const routes = defs.map((d) => {
    const s = fleetShift(withShare(op, d.share));
    const ramadan = seasonView(withShare(op, d.share), 'ramadan');
    const summer = seasonView(withShare(op, d.share), 'summer');
    const rules = routeRules(d.id, op);
    return {
      ...d,
      perOrder: s.next.perOrder, annual: s.next.cost.total, saving: s.saving,
      setup: s.setup, paybackMonths: s.paybackMonths,
      drivers: s.next.headcount, addedDrivers: Math.max(0, s.addedDrivers), nationals: s.next.nationals,
      utilisation: d.share === 0 ? 1 : s.next.utilisation,
      ramadanOverflow: ramadan.overflowShare, summerOverflow: summer.overflowShare,
      rules: rules.rules, unconfirmed: rules.unconfirmed,
    };
  });
  // Each aspect scores 0–1 on a fixed scale, so a small gap cannot outweigh a large one; the weighted sum is the score.
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const cheapest = Math.min(...routes.map((r) => r.perOrder));
  const carriers = routes[0];
  const mostHiring = Math.max(1, ...routes.map((r) => r.addedDrivers));
  const payback = (r) => {
    const savingVsCarriers = (carriers.perOrder - r.perOrder) * (carriers.annual / carriers.perOrder);
    return r.setup <= 0 ? 0 : savingVsCarriers > 0 ? (r.setup / savingVsCarriers) * 12 : null;
  };
  const scored = routes.map((route) => {
    const r = { ...route, paybackVsCarriers: payback(route) };
    const p = {
      commercial: clamp01(1 - (r.perOrder - cheapest) / cheapest / 0.2),
      capital: r.paybackVsCarriers === null ? 0 : clamp01((36 - Math.max(6, r.paybackVsCarriers)) / 30),
      assets: clamp01(r.utilisation),
      regulatory: r.rules.length ? 1 - r.unconfirmed / r.rules.length : 1,
      people: 1 - r.addedDrivers / mostHiring,
    };
    const score = Math.round(Object.entries(ROUTE_WEIGHTS).reduce((t, [k, w]) => t + w * p[k], 0));
    return { ...r, parts: p, score };
  });
  const best = scored.reduce((b, r) => (r.score > b.score ? r : b), scored[0]);
  return { routes: scored, best, why: reasons(best, scored) };
}

const ASPECT = { commercial: 'lowest cost per order', capital: 'payback within 6 months', assets: 'best use of paid capacity', regulatory: 'every rule confirmed', people: 'least hiring' };
function reasons(best, all) {
  const strong = Object.entries(best.parts).filter(([, v]) => v >= 0.99).map(([k]) => ASPECT[k]);
  const others = all.filter((r) => r.id !== best.id);
  const vs = others.map((r) => `${r.score} for ${r.label.toLowerCase()}`).join(', ');
  return `${best.label} scores ${best.score} (${vs})${strong.length ? `: ${strong.join(', ')}` : ''}.`;
}

/** What has to change, ranked by the money a year it is worth. Rules to confirm come first because they gate the rest. */
export function whatToChange(op) {
  const shift = fleetShift(op);
  const failure = failureCost(op, shift.next.perOrder);
  const routes = routingCase(op);
  const days = op.season?.ramadanDays ?? 30;
  const ramadan = seasonView(op, 'ramadan');
  const market = marketOf(op);
  const toConfirm = CONSTRAINTS.filter((c) => appliesTo(c, market) && c.status !== 'official');
  const items = [
    { id: 'mix', short: 'Fleet mix', what: `Move from ${Math.round(op.mix.current * 100)}% to ${Math.round(op.mix.proposed * 100)}% own fleet`, value: shift.saving, owner: 'Operations and finance' },
    { id: 'failures', short: 'Failed deliveries', what: 'Cut failed deliveries by 2 points: addresses, arrival messages, cash refusals', value: failure.twoPoints, owner: 'Operations and customer service' },
    { id: 'routing', short: 'Route optimisation', what: `Route optimisation across ${op.stores} stores`, value: routes.net, owner: 'Operations and IT' },
    { id: 'ramadan', short: 'Ramadan overflow', what: `Cover the Ramadan overflow: ${Math.round(ramadan.overflowShare * 100)}% of Ramadan orders go to third parties`, value: ramadan.overflowCost * days, owner: 'Operations planning', cost: true },
  ].sort((a, b) => b.value - a.value);
  return { rules: toConfirm, items };
}

/** The first 90 days and beyond, from discovery to steady state. */
export function nextSteps(op) {
  const plan = launchPlan(op);
  const confirm = whatToChange(op).rules.map((c) => c.area.toLowerCase());
  return [
    { when: 'Days 0–30', step: `Discovery and design; confirm ${confirm.length} rules not yet read at the source (${[...new Set(confirm)].join(', ')})` },
    { when: 'Days 30–60', step: 'Configuration and integration, tested against the Ramadan peak; sign pilot pass marks with the sponsor' },
    { when: 'Days 60–90', step: `Pilot in ${plan.pilot.stores} stores for ${plan.pilot.weeks} weeks` },
    { when: `Weeks ${plan.waves[1]?.week ?? 10}–${plan.waves.at(-1).week + 2}`, step: `${plan.waves.length - 1} waves of stores, each trained the week before` },
    { when: `Week ${plan.steadyWeek}`, step: 'Steady state: the operation runs without manual intervention' },
  ];
}
