import { describe, expect, it } from "vitest";
import { compareRules } from "./dispatch-sim";
import { clockAt, dealDayReplay, dispatchReplay, leader, noise, openWindow, shiftProgress } from "./live-replay";

describe("live replay maths", () => {
  it("noise is repeatable and bounded", () => {
    for (let t = 0; t < 20; t += 0.37) {
      expect(noise(3, t)).toBe(noise(3, t));
      expect(Math.abs(noise(3, t))).toBeLessThanOrEqual(1);
    }
  });

  it("shift progress runs 0 → 1 and never goes backwards", () => {
    expect(shiftProgress(0)).toBe(0);
    expect(shiftProgress(1)).toBeCloseTo(1, 10);
    let last = 0;
    for (let x = 0; x <= 1; x += 0.01) { const p = shiftProgress(x); expect(p).toBeGreaterThanOrEqual(last - 1e-12); last = p; }
  });

  it("clock reads the window", () => {
    expect(clockAt(0, 7 * 60, 540)).toBe("07:00");
    expect(clockAt(0.5, 7 * 60, 540)).toBe("11:30");
    expect(clockAt(1, 7 * 60, 540)).toBe("16:00");
  });
});

describe("dispatch replay", () => {
  const results = compareRules("van", 20, 1, 7, 5);

  it("ends the shift on the model's means", () => {
    const end = dispatchReplay(results, 20, 1, 7);
    end.forEach((f, i) => {
      const r = results[i];
      expect(f.served).toBe(Math.floor(r.served.mean));
      expect(f.onTimePct).toBeCloseTo(r.onTimePct.mean, 10);
      expect(f.deadheadRatio).toBeCloseTo(r.deadheadRatio.mean, 10);
      expect(f.margin).toBeCloseTo(r.marginPerVehicle.mean * 20, 6);
    });
    expect(leader(end)).toBe(results.reduce((b, r) => (r.marginPerVehicle.mean > b.marginPerVehicle.mean ? r : b)).rule);
  });

  it("jobs served only climb, and ratios stay inside the interval", () => {
    let last = dispatchReplay(results, 20, 0, 7);
    for (let x = 0.02; x <= 1; x += 0.02) {
      const now = dispatchReplay(results, 20, x, 7);
      now.forEach((f, i) => {
        expect(f.served).toBeGreaterThanOrEqual(last[i].served);
        const r = results[i];
        expect(Math.abs(f.onTimePct - r.onTimePct.mean)).toBeLessThanOrEqual(r.onTimePct.half + 1e-9);
      });
      last = now;
    }
  });
});

describe("deal desk day replay", () => {
  const rows = Array.from({ length: 24 }, (_, hour) => {
    const demand = hour >= 9 && hour < 23 ? 100 + (hour === 20 ? 200 : 0) : 0;
    const capacity = hour >= 9 && hour < 23 ? 150 : 0;
    return { hour, demand, capacity, overflow: Math.max(0, demand - capacity) };
  });
  const k = { failureRate: 0.05, perFailure: 40, captivePerOrder: 12, thirdPartyPrice: 18 };

  it("finds the trading window", () => {
    expect(openWindow(rows)).toEqual({ start: 9, hours: 14 });
  });

  it("plays a night that trades past midnight at the end of the day", () => {
    // Open 10:00 to 02:59, closed 03:00 to 09:59.
    const night = Array.from({ length: 24 }, (_, hour) => {
      const demand = hour >= 10 || hour < 3 ? 50 : 0;
      return { hour, demand, capacity: 50, overflow: 0 };
    });
    expect(openWindow(night)).toEqual({ start: 10, hours: 17 });
    const early = dealDayReplay(night, 1 / 17, k);
    expect(early.hour).toBe(11);   // one full hour in: the clock reads 11:00
    expect(early.orders).toBe(50);
    expect(dealDayReplay(night, 1, k).orders).toBe(50 * 17);
  });

  it("starts empty and ends on the day's totals", () => {
    expect(dealDayReplay(rows, 0, k).orders).toBe(0);
    const end = dealDayReplay(rows, 1, k);
    const demand = rows.reduce((t, r) => t + r.demand, 0), overflow = rows.reduce((t, r) => t + r.overflow, 0);
    expect(end.orders).toBe(demand);
    expect(end.thirdParty).toBe(overflow);
    expect(end.captive).toBe(demand - overflow);
    expect(end.spend).toBeCloseTo((demand - overflow) * 12 + overflow * 18, 6);
    expect(end.failureCost).toBeCloseTo(demand * 0.05 * 40, 6);
  });

  it("orders only climb through the day", () => {
    let last = 0;
    for (let x = 0; x <= 1; x += 0.01) { const o = dealDayReplay(rows, x, k).orders; expect(o).toBeGreaterThanOrEqual(last); last = o; }
  });
});
