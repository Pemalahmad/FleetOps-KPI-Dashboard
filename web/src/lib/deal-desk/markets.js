// The six GCC markets side by side: the baseline facts and how much of each market's rulebook is confirmed.
// KSA and UAE rules come from constraints.js; Qatar, Kuwait, Bahrain and Oman from gcc-rules.js. A figure nobody
// could source is null and the page says "not sourced": no market gets an invented number.
import { CONSTRAINTS, FIGURES, SOURCES } from './constraints.js';
import { GCC_FACTS, GCC_RULES, GCC_SOURCES } from './gcc-rules.js';
import { PRESETS } from './presets.js';

/** Every source either rulebook cites. */
export const ALL_SOURCES = { ...SOURCES, ...GCC_SOURCES };
/** Every rule, for every GCC market. */
export const ALL_RULES = [...CONSTRAINTS, ...GCC_RULES];

/**
 * @typedef {{ value: number, year: number, sources?: string[], note?: string }} Dated
 * @typedef {{ text: string, value_usd: number | null, year: number | null, sources: string[] }} Ecom
 * @typedef {{ from: string, to: string, hours: number[], sources?: string[], note?: string }} Midday
 * @typedef {{ id: string, code: string, name: string, currency: string, vat: number | null, vatNote?: string,
 *   midday: Midday | null, epayShare: Dated | null, population: Dated | null, ecommerce: Ecom | null }} Market
 */
const f = (id) => /** @type {any} */ (GCC_FACTS)[id] ?? {};
const fromResearch = (id, code, name, currency) => ({
  id, code, name, currency,
  vat: f(id).vat ? f(id).vat.rate : null, vatNote: f(id).vat?.note,
  midday: f(id).midday ?? null, epayShare: f(id).epayShare ?? null,
  population: f(id).population ?? null, ecommerce: f(id).ecommerce?.value_usd ? f(id).ecommerce : null,
});

/** @type {Market[]} */
export const MARKETS = [
  { id: 'ksa', code: 'KSA', name: 'Saudi Arabia', currency: 'SAR', vat: FIGURES.vat.ksa,
    midday: { from: FIGURES.midday.from, to: FIGURES.midday.to, hours: FIGURES.midday.ksa, sources: ['ksa-midday'] },
    epayShare: { value: FIGURES.ePayments.years.at(-1).share, year: Number(FIGURES.ePayments.years.at(-1).year), sources: ['sama-epay'] },
    population: f('ksa').population ?? null, ecommerce: f('ksa').ecommerce ?? null },
  { id: 'uae', code: 'UAE', name: 'United Arab Emirates', currency: 'AED', vat: FIGURES.vat.uae,
    midday: { from: FIGURES.midday.from, to: FIGURES.midday.to, hours: FIGURES.midday.uae, sources: ['uae-midday'] },
    epayShare: null, population: f('uae').population ?? null, ecommerce: f('uae').ecommerce ?? null },
  fromResearch('qatar', 'Qatar', 'Qatar', 'QAR'),
  fromResearch('kuwait', 'Kuwait', 'Kuwait', 'KWD'),
  fromResearch('bahrain', 'Bahrain', 'Bahrain', 'BHD'),
  fromResearch('oman', 'Oman', 'Oman', 'OMR'),
];

const covers = (c, code) => c.market.split(' · ').includes(code) || c.market === 'GCC';

/** The rules that apply in one market. */
export const rulesFor = (code) => ALL_RULES.filter((c) => covers(c, code));

/** Each market's rules by how firmly they are established, and whether the deal desk has operators there. */
export function marketBoard() {
  return MARKETS.map((m) => {
    const rules = rulesFor(m.code);
    const by = (s) => rules.filter((c) => c.status === s).length;
    const operators = PRESETS.filter((p) => p.op.currency === m.currency).map((p) => p.id);
    return {
      ...m, rules: rules.length, official: by('official'), secondary: by('secondary'), open: by('open'),
      confirmedShare: rules.length ? by('official') / rules.length : 0,
      operators,
      // A rule that covers the whole GCC does not make a market researched: count the market's own rules.
      stage: operators.length ? 'Modelled' : rules.some((c) => c.market !== 'GCC') ? 'Rules mapped' : 'Not yet researched',
    };
  });
}

const hhmm = (x) => `${String(Math.floor(x)).padStart(2, '0')}:${String(Math.round((x % 1) * 60)).padStart(2, '0')}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (mmdd) => `${Number(mmdd.slice(3))} ${MONTHS[Number(mmdd.slice(0, 2)) - 1]}`;

/** Ban hours, e.g. "12:30–15:00". */
export const MIDDAY_TEXT = (m) => (m.midday ? `${hhmm(m.midday.hours[0])}–${hhmm(m.midday.hours[1])}` : null);
/** Ban season, e.g. "1 Jun–15 Sep". */
export const MIDDAY_SEASON = (m) => (m.midday ? `${day(m.midday.from)}–${day(m.midday.to)}` : null);
/** Hours lost a year to the ban: daily hours × days in the season. */
export function middayHoursYear(m) {
  if (!m.midday) return null;
  const d = (mmdd) => new Date(Date.UTC(2026, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(3))));
  const days = Math.round((d(m.midday.to) - d(m.midday.from)) / 864e5) + 1;
  return (m.midday.hours[1] - m.midday.hours[0]) * days;
}
