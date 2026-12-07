/**
 * Live replays: a simulated day played back on screen so the Dispatch lab and the Deal desk show numbers in motion.
 *
 * Every value here is a pure function of x, the share of the day gone by (0 → 1), so any moment can be redrawn,
 * tested and recorded frame-exact. The replays are paced from each page's own model and end the day exactly on the
 * model's figures; the wobble on the way is seeded noise, not data. Both strips are labelled as simulated.
 */
import type { RuleResult } from "./dispatch-sim";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Smooth seeded noise in [-1, 1]: value noise with cosine interpolation, period about one unit of `t`. */
export function noise(seed: number, t: number): number {
  const h = (i: number) => {
    const s = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(t), f = t - i, w = (1 - Math.cos(f * Math.PI)) / 2;
  return h(i) * (1 - w) + h(i + 1) * w;
}

/** Share of a shift's work done by x: slow start, busy middle, quiet close. Monotonic, 0 at 0 and 1 at 1. */
export function shiftProgress(x: number): number {
  const c = clamp01(x);
  return c - Math.sin(2 * Math.PI * c) / (2 * Math.PI);
}

/** Clock text for a share of a window that opens at `startMin` minutes after midnight and lasts `lengthMin`. */
export function clockAt(x: number, startMin: number, lengthMin: number): string {
  const total = Math.round(startMin + clamp01(x) * lengthMin) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export interface RuleFrame { rule: RuleResult["rule"]; served: number; onTimePct: number; deadheadRatio: number; margin: number }

/**
 * The four dispatch rules racing through one shift. Jobs served and margin build with the shift; on-time and
 * empty-mile ratios wander inside each rule's 95% interval early on and settle on the 20-day mean at the close.
 */
export function dispatchReplay(results: RuleResult[], vehicles: number, x: number, seed: number): RuleFrame[] {
  const p = shiftProgress(x), settle = Math.sqrt(1 - clamp01(x));
  return results.map((r, i) => {
    const wob = (k: number) => noise(seed + i * 7 + k, x * 14) * settle;
    return {
      rule: r.rule,
      served: Math.floor(r.served.mean * p),
      onTimePct: clamp01(r.onTimePct.mean + r.onTimePct.half * wob(1)),
      deadheadRatio: clamp01(r.deadheadRatio.mean + r.deadheadRatio.half * wob(2)),
      margin: r.marginPerVehicle.mean * vehicles * p,
    };
  });
}

/** The rule ahead on margin at this moment (ties go to the first listed). */
export const leader = (frame: RuleFrame[]) => frame.reduce((b, f) => (f.margin > b.margin ? f : b), frame[0]).rule;

export interface HourRow { hour: number; demand: number; capacity: number; overflow: number }
export interface DayFrame { hour: number; orders: number; captive: number; thirdParty: number; failed: number; failureCost: number; spend: number }

/**
 * The trading day: it starts after the longest run of hours with no orders and lasts until that run begins again,
 * so a Ramadan night that trades past midnight is played as the end of the day, not its start.
 */
export function openWindow(rows: HourRow[]): { start: number; hours: number } {
  const n = rows.length;
  if (!rows.some((r) => r.demand > 0)) return { start: 0, hours: n };
  let bestLen = 0, bestEnd = 0;
  for (let i = 0; i < n; i++) {
    if (rows[i].demand > 0 || rows[(i - 1 + n) % n].demand === 0) continue;   // only start counting at a run's first hour
    let len = 0;
    while (len < n && rows[(i + len) % n].demand === 0) len++;
    if (len > bestLen) { bestLen = len; bestEnd = (i + len) % n; }
  }
  return { start: rows[bestEnd].hour, hours: n - bestLen };
}

/**
 * A trading day at the deal-desk operator, played back hour by hour. Orders arrive on the model's hourly curve; the
 * captive fleet takes each hour's orders up to its capacity and third parties take the rest. Failed deliveries follow
 * the model's failure rate, and spend is captive orders at the proposed cost per order plus third-party orders at
 * their price. At x = 1 the totals equal the model's day.
 */
export function dealDayReplay(
  rows: HourRow[], x: number,
  k: { failureRate: number; perFailure: number; captivePerOrder: number; thirdPartyPrice: number },
): DayFrame {
  const { start, hours } = openWindow(rows);
  const n = rows.length, gone = clamp01(x) * hours;
  let orders = 0, thirdParty = 0;
  for (let i = 0; i < hours; i++) {
    const share = clamp01(gone - i);
    if (share <= 0) break;
    const r = rows[(start + i) % n];
    orders += r.demand * share;
    thirdParty += r.overflow * share;
  }
  const captive = orders - thirdParty, failed = orders * k.failureRate;
  return {
    hour: Math.floor(start + Math.min(gone, hours - 1e-9)) % n,
    orders: Math.floor(orders), captive: Math.floor(captive), thirdParty: Math.floor(thirdParty),
    failed: Math.floor(failed), failureCost: failed * k.perFailure,
    spend: captive * k.captivePerOrder + thirdParty * k.thirdPartyPrice,
  };
}
