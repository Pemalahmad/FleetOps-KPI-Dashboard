import { describe, expect, it, test } from 'vitest';
import assert from 'node:assert/strict';
import {
  PROFILES, OPEN_HOURS, hourlyDemand, hourlyCapacity, driverMonthlyCost, mixYear, capacityForShare, mixAtShare,
  mixCurve, fleetShift, failureCost, routingCase, routingCurve, seasonView, dealSummary, seasonDays,
} from './lastmile.js';
import { PRESETS, presetOp } from './presets.js';
import { CONSTRAINTS, SOURCES } from './constraints.js';
import { buildMemo, money } from './memo.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const grocery = () => presetOp('grocery-riyadh');

test('demand profiles sum to one and Ramadan moves the peak into the night', () => {
  for (const w of Object.values(PROFILES)) near(w.reduce((a, b) => a + b, 0), 1);
  const peak = (w) => w.indexOf(Math.max(...w));
  assert.ok(peak(PROFILES.ramadan) >= 20, 'Ramadan peaks after iftar');
  assert.ok(PROFILES.ramadan[2] > 0 && PROFILES.normal[2] === 0, 'Ramadan has a suhoor tail');
  assert.equal(OPEN_HOURS, 18);
});

test('a day of demand adds up to stores × orders, with the Ramadan uplift', () => {
  const op = grocery();
  near(hourlyDemand(op, 'normal').reduce((a, b) => a + b, 0), 150 * 120);
  near(hourlyDemand(op, 'ramadan').reduce((a, b) => a + b, 0), 150 * 120 * op.season.ramadanVolume);
  const days = seasonDays(op);
  assert.equal(days.normal + days.ramadan + days.summer, op.days);
});

test('the midday ban grounds only the rider share, only in the ban hours', () => {
  const op = presetOp('qcommerce-jeddah');
  const cap = hourlyCapacity(op, 100, 'summer');
  for (const h of op.season.banHours) near(cap[h], 100 * (1 - op.season.riderShare));
  near(cap[10], 100);
  assert.deepEqual(hourlyCapacity(op, 100, 'normal'), Array(24).fill(100));
});

test('a driver costs pay plus on-costs, blended by nationality', () => {
  const c = { nationalShare: 0.5, nationalMonthly: 6000, nationalOnCost: 0.1, expatMonthly: 4000, expatOnCost: 0 };
  near(driverMonthlyCost(c), 0.5 * 6600 + 0.5 * 4000);
});

test('no captive fleet means every order goes to third parties at their price', () => {
  const op = grocery();
  const y = mixYear(op, 0);
  assert.equal(y.captiveShare, 0);
  near(y.cost.total, y.orders * op.thirdParty.pricePerOrder);
  near(y.perOrder, op.thirdParty.pricePerOrder);
});

test('captive and third-party orders always add up to all orders, and utilisation stays within 0–100%', () => {
  for (const p of PRESETS) {
    const op = presetOp(p.id);
    for (const s of [0.1, 0.4, 0.7, 0.95]) {
      const y = mixAtShare(op, s);
      near(y.captiveOrders + y.thirdOrders, y.orders);
      assert.ok(y.utilisation > 0 && y.utilisation <= 1 + 1e-9, `${p.id} ${s}: ${y.utilisation}`);
    }
  }
});

test('capacity for a share hits that share', () => {
  const op = grocery();
  for (const s of [0.2, 0.5, 0.8]) near(mixYear(op, capacityForShare(op, s)).captiveShare, s, 1e-4);
});

test('when the ban grounds every rider, 100% captive is out of reach and the model says so', () => {
  const op = { ...presetOp('qcommerce-jeddah'), season: { ...presetOp('qcommerce-jeddah').season, riderShare: 1 } };
  const full = mixAtShare(op, 1);
  assert.ok(full.captiveShare < 1, 'ban hours in summer still go to third parties');
  assert.ok(full.seasons.summer.thirdDay > 0);
});

test('the cost curve is U-shaped: the cheapest mix is neither all captive nor all third party', () => {
  for (const p of PRESETS) {
    const { points, best } = mixCurve(presetOp(p.id));
    assert.ok(best.share > 0 && best.share < 1, `${p.id} best ${best.share}`);
    assert.ok(points.at(-1).perOrder > best.perOrder && points[0].perOrder > best.perOrder);
  }
});

test('a fleet shift reports the saving as the difference of the two years, and its payback', () => {
  const op = grocery();
  const s = fleetShift(op);
  near(s.saving, s.now.cost.total - s.next.cost.total);
  assert.ok(s.addedDrivers > 0 && s.setup > 0);
  near(s.paybackMonths, (s.setup / s.saving) * 12);
  near(s.now.captiveShare, 0.4, 1e-4);
  near(s.next.captiveShare, 0.7, 1e-4);
});

test('a failed delivery costs its parts, and cash on delivery adds failures', () => {
  const op = grocery();
  const f = failureCost(op, 16);
  near(f.perFailure, 16 + 1.4 * 12 + 0.25 * 220 * 0.7 + 0.08 * 900);
  near(f.rate, 0.04 + 0.15 * 0.05);
  near(f.annual, 150 * 120 * 360 * f.rate * f.perFailure);
  near(f.twoPoints, 150 * 120 * 360 * 0.02 * f.perFailure);
});

test('route optimisation pays back faster on a bigger network, because set-up cost is fixed', () => {
  const op = grocery();
  const small = routingCase(op, 40), big = routingCase(op, 150);
  assert.ok(big.net > small.net);
  assert.ok(big.paybackMonths < small.paybackMonths);
  near(big.net, big.fuel + big.labour - big.licence);
  const curve = routingCurve(op);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i].net >= curve[i - 1].net);
});

test('a season view balances: served plus overflow equals demand', () => {
  for (const id of ['normal', 'ramadan', 'summer']) {
    const v = seasonView(grocery(), id);
    const served = v.rows.reduce((t, r) => t + Math.min(r.demand, r.capacity), 0);
    near(served + v.overflow, v.totalDemand);
  }
  assert.ok(seasonView(grocery(), 'ramadan').overflowShare > seasonView(grocery(), 'normal').overflowShare);
});

test('the memo leads with the answer and carries the same numbers as the engine', () => {
  const op = grocery();
  const d = dealSummary(op);
  const memo = buildMemo(op, { date: '2026-12-06' });
  assert.ok(memo.startsWith('# Delivery operation: value assessment'));
  assert.ok(memo.indexOf('## Answer') < memo.indexOf('## The numbers'));
  assert.ok(memo.includes(money(Math.abs(d.shift.saving), 'SAR')));
  assert.ok(memo.includes(money(d.failure.perFailure, 'SAR')));
  assert.ok(buildMemo(presetOp('retail-dubai')).includes('AED'));
});

test('every constraint cites at least one known source, and every source is https', () => {
  for (const c of CONSTRAINTS) {
    assert.ok(c.sources.length > 0, c.id);
    for (const s of c.sources) assert.ok(SOURCES[s], `${c.id} → ${s}`);
    assert.ok(['official', 'secondary', 'open'].includes(c.status));
  }
  for (const [id, s] of Object.entries(SOURCES)) assert.match(s.url, /^https:\/\//, id);
});

describe('design-constraint figures', () => {
  it('cite only sources that exist', async () => {
    const { FIGURES, SOURCES } = await import('./constraints.js');
    for (const [name, f] of Object.entries(FIGURES)) {
      expect(f.sources.length, name).toBeGreaterThan(0);
      for (const id of f.sources) expect(SOURCES[id], `${name} → ${id}`).toBeTruthy();
    }
  });
  it('keep the Nitaqat floor rising and the shares within 0–1', async () => {
    const { FIGURES } = await import('./constraints.js');
    const sar = FIGURES.nitaqatFloor.steps.map((s) => s.sar);
    expect(sar).toEqual([...sar].sort((a, b) => a - b));
    for (const y of FIGURES.ePayments.years) {
      expect(y.share).toBeGreaterThan(0);
      expect(y.share).toBeLessThan(1);
    }
    expect(FIGURES.midday.days).toBe(93);   // 15 June to 15 September, both days included
  });
});
