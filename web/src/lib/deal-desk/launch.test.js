import { describe, expect, it } from 'vitest';
import { presetOp, PRESETS } from './presets.js';
import { CONSTRAINTS } from './constraints.js';
import {
  book, discovery, health, interventions, launchFrame, launchPlan, OPERATING_MODEL, productRequests, STEADY_LIMIT, STEADY_WEEKS,
} from './launch.js';

describe('discovery', () => {
  it('sizes the integration from the Ramadan peak and links only rules that exist', () => {
    const d = discovery(presetOp('grocery-riyadh'));
    expect(d.ordersDay).toBe(18000);
    expect(d.peakOrdersHour).toBeGreaterThan(18000 / 24);
    expect(d.eventsPerMinute).toBe(Math.round((d.peakOrdersHour * 6) / 60));
    expect(d.pilot.stores).toBe(15);
    const ids = new Set(CONSTRAINTS.map((c) => c.id));
    for (const p of PRESETS) for (const r of discovery(presetOp(p.id)).rules) expect(ids.has(r)).toBe(true);
  });

  it('counts the Dubai retailer’s three carriers and asks UAE questions there', () => {
    const d = discovery(presetOp('retail-dubai'));
    expect(d.carriers).toBe(3);
    expect(d.rules).not.toContain('nitaqat');
    expect(d.pilot.stores).toBe(3);
  });
});

describe('launch plan', () => {
  for (const p of PRESETS) {
    it(`${p.id}: every store goes live and the launch ends in a steady state`, () => {
      const op = presetOp(p.id), plan = launchPlan(op);
      expect(plan.waves.at(-1).total).toBe(op.stores);
      const last = plan.waves.at(-1).week;
      expect(plan.steadyWeek).toBeGreaterThan(last);
      for (let k = 0; k < STEADY_WEEKS; k++) expect(interventions(plan.waves, plan.steadyWeek - k)).toBeLessThan(STEADY_LIMIT);
      expect(interventions(plan.waves, last)).toBeGreaterThan(STEADY_LIMIT);   // a go-live always spikes
      for (const ph of plan.phases) expect(ph.end).toBeGreaterThanOrEqual(ph.start);
    });
  }

  it('the replay starts at signature and ends live and steady', () => {
    const op = presetOp('qcommerce-jeddah'), plan = launchPlan(op);
    const start = launchFrame(op, plan, 0), end = launchFrame(op, plan, 1);
    expect(start.live).toBe(0);
    expect(end.live).toBe(op.stores);
    expect(end.steady).toBe(true);
    expect(end.ordersDay).toBe(op.stores * op.ordersPerStoreDay);
  });
});

describe('book', () => {
  it('scores health from 0 to 100 and rewards better accounts', () => {
    const perfect = health({ adoption: 1, featuresUsed: 7, onTime: 0.99, failure: 0.01, apiErrors: 0, uptime: 1 });
    const poor = health({ adoption: 0, featuresUsed: 0, onTime: 0.8, failure: 0.08, apiErrors: 0.01, uptime: 0.99 });
    expect(perfect.score).toBe(100);
    expect(poor.score).toBe(0);
  });

  it('flags each account on its own evidence and ranks requests by orders touched', () => {
    const accounts = book();
    expect(accounts).toHaveLength(3);
    const dubai = accounts.find((a) => a.id === 'retail-dubai');
    expect(dubai.flags).toContain('Underused');
    const jeddah = accounts.find((a) => a.id === 'qcommerce-jeddah');
    expect(jeddah.flags).toContain('Platform issue');
    const reqs = productRequests(accounts);
    for (let i = 1; i < reqs.length; i++) expect(reqs[i - 1].ordersDay).toBeGreaterThanOrEqual(reqs[i].ordersDay);
    const ids = new Set(CONSTRAINTS.map((c) => c.id));
    for (const r of reqs) if (r.rule) expect(ids.has(r.rule)).toBe(true);
  });

  it('the operating model has every step a new hire needs', () => {
    expect(OPERATING_MODEL.onboarding.length).toBeGreaterThanOrEqual(4);
    expect(OPERATING_MODEL.reviews.map((r) => r.name)).toContain('Business review');
    expect(OPERATING_MODEL.escalation).toHaveLength(3);
  });
});
