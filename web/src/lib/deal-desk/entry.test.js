import { describe, expect, it } from 'vitest';
import { PRESETS, presetOp } from './presets.js';
import { CONSTRAINTS } from './constraints.js';
import { entryRoutes, nextSteps, ROUTE_WEIGHTS, routeRules, whatToChange } from './entry.js';

describe('entry routes', () => {
  it('weights add up to 100', () => {
    expect(Object.values(ROUTE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  for (const p of PRESETS) {
    it(`${p.id}: three routes, scores 0–100, the best has the top score`, () => {
      const e = entryRoutes(presetOp(p.id));
      expect(e.routes.map((r) => r.id)).toEqual(['third-party', 'hybrid', 'own-fleet']);
      for (const r of e.routes) { expect(r.score).toBeGreaterThanOrEqual(0); expect(r.score).toBeLessThanOrEqual(100); }
      expect(e.best.score).toBe(Math.max(...e.routes.map((r) => r.score)));
      expect(e.why).toContain(e.best.label);
      const third = e.routes[0];
      expect(third.setup).toBe(0);
      expect(third.addedDrivers).toBe(0);
    });
  }

  it('the hybrid route is never dearer per order than both pure routes', () => {
    for (const p of PRESETS) {
      const [third, hybrid, own] = entryRoutes(presetOp(p.id)).routes;
      expect(hybrid.perOrder).toBeLessThanOrEqual(Math.max(third.perOrder, own.perOrder) + 1e-9);
    }
  });

  it('an own fleet carries more rules than carriers alone, and every rule id exists', () => {
    const op = presetOp('grocery-riyadh');
    expect(routeRules('own-fleet', op).rules.length).toBeGreaterThan(routeRules('third-party', op).rules.length);
    const ids = new Set(CONSTRAINTS.map((c) => c.id));
    for (const c of routeRules('hybrid', op).rules) expect(ids.has(c.id)).toBe(true);
    // UAE operator: no Saudi-only workforce rules
    expect(routeRules('own-fleet', presetOp('retail-dubai')).rules.map((c) => c.id)).not.toContain('nitaqat');
  });
});

describe('what to change and next steps', () => {
  it('ranks the changes by value a year and lists the rules to confirm', () => {
    const w = whatToChange(presetOp('grocery-riyadh'));
    for (let i = 1; i < w.items.length; i++) expect(w.items[i - 1].value).toBeGreaterThanOrEqual(w.items[i].value);
    expect(w.rules.every((c) => c.status !== 'official')).toBe(true);
  });

  it('next steps run from discovery to steady state', () => {
    const s = nextSteps(presetOp('qcommerce-jeddah'));
    expect(s[0].when).toBe('Days 0–30');
    expect(s.at(-1).step).toMatch(/Steady state/);
  });
});
