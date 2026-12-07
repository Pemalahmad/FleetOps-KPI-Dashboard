import { describe, expect, it } from 'vitest';
import { ALL_RULES, ALL_SOURCES, marketBoard, MARKETS, MIDDAY_SEASON, MIDDAY_TEXT, middayHoursYear, rulesFor } from './markets.js';

describe('GCC market board', () => {
  const board = marketBoard();

  it('covers the six GCC markets once each', () => {
    expect(board.map((m) => m.id)).toEqual(['ksa', 'uae', 'qatar', 'kuwait', 'bahrain', 'oman']);
  });

  it('rule counts add up and the markets with operators are modelled', () => {
    for (const m of board) expect(m.official + m.secondary + m.open).toBe(m.rules);
    expect(board.find((m) => m.id === 'ksa').stage).toBe('Modelled');
    expect(board.find((m) => m.id === 'uae').stage).toBe('Modelled');
  });

  it('every sourced figure names a source that exists', () => {
    for (const m of MARKETS) for (const k of ['population', 'ecommerce', 'epayShare', 'midday']) {
      const f = m[k];
      if (f && f.sources) for (const s of f.sources) expect(ALL_SOURCES[s], `${m.id}.${k} → ${s}`).toBeTruthy();
    }
    for (const r of ALL_RULES) for (const s of r.sources) expect(ALL_SOURCES[s], `${r.id} → ${s}`).toBeTruthy();
  });

  it('prints the midday ban hours', () => {
    expect(MIDDAY_TEXT(MARKETS[0])).toBe('12:00–15:00');
    expect(MIDDAY_TEXT(MARKETS[1])).toBe('12:30–15:00');
    expect(MIDDAY_SEASON(MARKETS[0])).toBe('15 Jun–15 Sep');
    expect(middayHoursYear(MARKETS[0])).toBe(3 * 93);
  });

  it('every market has its own rules, rule ids are unique, statuses are known', () => {
    for (const m of MARKETS) expect(rulesFor(m.code).filter((c) => c.market !== 'GCC').length, m.id).toBeGreaterThan(0);
    const ids = ALL_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of ALL_RULES) expect(['official', 'secondary', 'open']).toContain(r.status);
    for (const m of marketBoard()) expect(m.stage).not.toBe('Not yet researched');
  });
});
