// The steering-committee memo, as Markdown: the answer first, then the numbers and the conditions.
import { dealSummary } from './lastmile.js';
import { CONSTRAINTS } from './constraints.js';

export const money = (v, cur = 'SAR') => {
  const a = Math.abs(v);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(2)}bn` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}m` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a < 100 ? a.toFixed(2) : Math.round(a).toLocaleString('en');
  return `${v < 0 ? '−' : ''}${cur} ${s}`;
};
export const pct = (v, dp = 0) => `${(v * 100).toFixed(dp)}%`;
export const months = (m) => (m == null ? 'no payback' : m < 1 ? 'under a month' : `${Math.round(m)} months`);

export function buildMemo(op, { title = 'Delivery operation: value assessment', date = new Date().toISOString().slice(0, 10) } = {}) {
  const d = dealSummary(op);
  const m = (v) => money(v, op.currency);
  const { shift, curve, failure, routes, ramadan, summer } = d;
  const L = [];
  L.push(`# ${title}`, '', `${date} · ${op.stores} stores · ${Math.round(op.stores * op.ordersPerStoreDay).toLocaleString('en')} orders a day · illustrative inputs, to be replaced with the customer's data`, '');
  L.push('## Answer', '');
  L.push(`Moving the captive fleet from ${pct(shift.now.captiveShare)} to ${pct(shift.next.captiveShare)} of orders ${shift.saving >= 0 ? 'saves' : 'costs'} **${m(Math.abs(shift.saving))} a year** (cost per order ${m(shift.now.perOrder)} → ${m(shift.next.perOrder)}), for ${m(shift.setup)} of hiring and vehicle set-up (payback ${months(shift.paybackMonths)}). The lowest-cost mix in this model is **${pct(curve.best.share)} captive**.`, '');
  L.push(`Route optimisation on the captive fleet adds ${m(routes.net)} a year net of licences (payback ${months(routes.paybackMonths)}). Two points more delivery success is worth ${m(failure.twoPoints)} a year.`, '');
  L.push('## The numbers', '');
  L.push('| | Today | Proposed |', '|---|---:|---:|');
  L.push(`| Captive share of orders | ${pct(shift.now.captiveShare)} | ${pct(shift.next.captiveShare)} |`);
  L.push(`| Annual delivery cost | ${m(shift.now.cost.total)} | ${m(shift.next.cost.total)} |`);
  L.push(`| Cost per order | ${m(shift.now.perOrder)} | ${m(shift.next.perOrder)} |`);
  L.push(`| Captive cost per order | ${shift.now.captivePerOrder == null ? 'n/a' : m(shift.now.captivePerOrder)} | ${shift.next.captivePerOrder == null ? 'n/a' : m(shift.next.captivePerOrder)} |`);
  L.push(`| Fleet utilisation | ${pct(shift.now.utilisation)} | ${pct(shift.next.utilisation)} |`);
  L.push(`| Drivers on payroll | ${Math.round(shift.now.headcount)} | ${Math.round(shift.next.headcount)} |`);
  if (op.captive.nationalShare > 0) L.push(`| of whom Saudi | ${Math.round(shift.now.nationals)} | ${Math.round(shift.next.nationals)} |`);
  L.push('');
  L.push(`**A failed delivery costs ${m(failure.perFailure)}**, not the price of a second trip: ${failure.steps.map((s) => `${s.label.toLowerCase()} ${m(s.delta)}`).join(', ')}. At a ${pct(failure.rate, 1)} failure rate that is ${m(failure.annual)} a year.`, '');
  L.push('## What changes in the GCC', '');
  L.push(`- **Ramadan:** demand peaks at ${String(ramadan.peakHour).padStart(2, '0')}:00 and ${pct(ramadan.overflowShare)} of a Ramadan day overflows to third parties at the proposed fleet size.`);
  L.push(`- **Summer midday ban:** ${pct(summer.overflowShare)} of a summer day goes to third parties${op.season.riderShare ? `, with ${pct(op.season.riderShare)} of the fleet on motorbikes grounded in the ban hours` : ''}.`);
  for (const c of CONSTRAINTS.filter((x) => x.market.includes(op.currency === 'AED' ? 'UAE' : 'KSA') || x.market === 'GCC').slice(0, 6)) L.push(`- **${c.area}:** ${c.design}`);
  L.push('', '## What has to be true', '');
  L.push(`- Third-party price holds at ${m(op.thirdParty.pricePerOrder)} an order, and a captive driver carries ${op.captive.ordersPerHour} orders an hour.`);
  L.push(`- Drivers can be hired and onboarded at ${m(op.captive.hiringCost)} each, within the workforce rules above.`);
  L.push('- Every input is replaced with the customer’s own data in discovery; rules marked "to confirm" are confirmed before pricing.');
  return L.join('\n');
}
