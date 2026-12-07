"use client";

// Last-mile deal desk: the business case for an enterprise delivery operation in Saudi Arabia and the GCC.
// The model is plain JavaScript in src/lib/deal-desk; this view only reads it and draws it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Chart, STATUS, tokens } from "@/components/chart";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { fleetShift, failureCost, mixCurve, routingCase, routingCurve, seasonView, OPEN_HOURS } from "@/lib/deal-desk/lastmile";
import { PRESETS, presetOp } from "@/lib/deal-desk/presets";
import { CHECKED, CONSTRAINTS, FIGURES, SOURCES, STATUS_LABEL } from "@/lib/deal-desk/constraints";
import { buildMemo, money, months, pct } from "@/lib/deal-desk/memo";
import { clockAt, dealDayReplay, openWindow } from "@/lib/live-replay";
import { LiveReplay } from "@/components/live-replay";
import LaunchDesk from "@/components/views/deal-desk-launch";

type Op = ReturnType<typeof presetOp>;
type Season = "normal" | "ramadan" | "summer";
const STORE = "fleetops.deal-desk.v1";

const get = (o: unknown, path: string): number => path.split(".").reduce<unknown>((x, k) => (x as Record<string, unknown>)?.[k], o) as number;
function setPath<T>(o: T, path: string, value: number): T {
  const [k, ...rest] = path.split(".");
  const obj = o as Record<string, unknown>;
  return { ...obj, [k]: rest.length ? setPath(obj[k], rest.join("."), value) : value } as T;
}

function load(): { preset: string; op: Op } {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (s && PRESETS.some((p) => p.id === s.preset) && typeof s.op?.stores === "number") return s;
  } catch { /* a damaged save falls back to the first operator */ }
  return { preset: PRESETS[0].id, op: presetOp(PRESETS[0].id) };
}

function Slider({ op, base, path, label, min, max, step, show, hint, set }: {
  op: Op; base: Op; path: string; label: string; min: number; max: number; step: number;
  show: (v: number) => string; hint?: string; set: (path: string, v: number) => void;
}) {
  const v = get(op, path), moved = Math.abs(v - get(base, path)) > step / 2;
  const id = `dd-${path.replace(/\./g, "-")}`;
  return <div className={`rounded-lg px-2 py-1.5 ${moved ? "bg-accent-soft" : ""}`}>
    <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-[13px]">
      <span>{label}</span><span className="tnum font-medium">{show(v)}</span>
    </label>
    <input id={id} type="range" min={min} max={max} step={step} value={v} aria-valuetext={show(v)}
      onChange={(e) => set(path, Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
    {hint && <p className="text-[11.5px] text-faint">{hint}</p>}
  </div>;
}

function Figures({ items }: { items: { label: string; value: string; note?: string; tone?: "good" | "bad" }[] }) {
  return <div className="stat-strip">
    {items.map((it) => <div key={it.label} className="stat-strip-item">
      <span className="block truncate text-[11.5px] text-muted">{it.label}</span>
      <span className="tile-figure mt-1.5 block text-[22px]" style={{ color: it.tone === "good" ? "var(--good)" : it.tone === "bad" ? "var(--bad)" : undefined }}>{it.value}</span>
      {it.note && <span className="mt-1 block truncate text-[11px] text-faint">{it.note}</span>}
    </div>)}
  </div>;
}

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

const DAY_ITEMS = [
  { key: "orders", label: "Orders so far" },
  { key: "captive", label: "Carried by your fleet" },
  { key: "thirdParty", label: "Overflow to third parties" },
  { key: "failed", label: "Failed deliveries" },
  { key: "failureCost", label: "Cost of those failures" },
  { key: "spend", label: "Delivery spend so far" },
] as const;

type SourceId = keyof typeof SOURCES;
function Sources({ ids }: { ids: string[] }) {
  return <p className="mt-2 flex flex-wrap gap-x-3 text-[11.5px] text-faint">Source:{ids.map((id) => {
    const s = SOURCES[id as SourceId];
    return <a key={id} href={s.url} target="_blank" rel="noreferrer" title={s.title} className="text-accent-ink underline-offset-2 hover:underline">{s.publisher}</a>;
  })}</p>;
}

/** The design constraints as figures: every number comes from FIGURES (each with its source) or from the operator inputs above. */
function ConstraintKpis({ op, m, p, isKsa }: { op: Op; m: (v: number) => string; p: (v: number) => string; isKsa: boolean }) {
  const F = FIGURES;
  const banPerDay = F.midday.ksa[1] - F.midday.ksa[0];
  const floors = F.nitaqatFloor.steps;
  const withSaudiOnCost = (sar: number) => Math.round(sar * (1 + F.onCost.saudi));
  const saudi = Math.round(op.captive.nationalMonthly * (1 + op.captive.nationalOnCost));
  const expat = Math.round(op.captive.expatMonthly * (1 + op.captive.expatOnCost));
  const short2027 = op.captive.nationalMonthly < floors[1].sar;
  const count = (s: string) => CONSTRAINTS.filter((c) => c.status === s).length;
  const ramadanRamp = F.ramadan.hours[1].orders / F.ramadan.hours[0].orders - 1;
  const price = op.thirdParty.pricePerOrder;
  const riders = op.season.riderShare;
  return <>
    <Figures items={[
      { label: "Midday ban, per rider", value: `${banPerDay * F.midday.days} h`, note: `${banPerDay} h a day × ${F.midday.days} summer days`, tone: "bad" },
      { label: "Saudi pay floor by 2028", value: `+${Math.round((floors[2].sar / floors[0].sar - 1) * 100)}%`, note: `SAR ${floors[0].sar.toLocaleString("en")} → ${floors[2].sar.toLocaleString("en")} (Nitaqat)` },
      { label: "Employer on-cost", value: `${pct(F.onCost.saudi, 2)} vs ${pct(F.onCost.expat)}`, note: "Saudi vs expatriate (GOSI)" },
      { label: "Paid electronically", value: pct(F.ePayments.years[1].share), note: `Saudi retail 2025, from ${pct(F.ePayments.years[0].share)}`, tone: "good" },
      { label: "Ramadan, first day", value: `+${pct(F.ramadan.firstDayUplift)}`, note: "orders, talabat mart UAE" },
      { label: "Rules checked", value: String(CONSTRAINTS.length), note: `${count("official")} official · ${count("open")} to confirm` },
    ]} />
    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Card title="Saudi driver cost against the Nitaqat floor" sub={isKsa ? (short2027 ? "Your Saudi pay is under the April 2027 floor." : "Your Saudi pay clears the April 2027 floor.") : "A Saudi rule; switch to a Saudi operator to price it."}>
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          const rows = [...floors.map((f) => ({ name: `Floor ${f.from}`, v: withSaudiOnCost(f.sar), c: t.faint })),
            ...(isKsa ? [{ name: "Your Saudi driver", v: saudi, c: short2027 ? STATUS.bad : t.accent }] : []),
            { name: isKsa ? "Your expatriate" : "Your driver", v: expat, c: t.muted }];
          return {
            grid: { left: 8, right: 44, top: 8, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", valueFormatter: (v) => `SAR ${Number(v).toLocaleString("en")} a month` },
            xAxis: { type: "value", axisLabel: { formatter: (v: number) => `${v / 1000}k` } },
            yAxis: { type: "category", inverse: true, data: rows.map((r) => r.name) },
            series: [{ type: "bar", barWidth: 14, data: rows.map((r) => ({ value: r.v, itemStyle: { color: r.c, borderRadius: 3 } })),
              label: { show: true, position: "right", fontSize: 11, color: t.muted, formatter: (x) => Number(x.value).toLocaleString("en") } }],
          };
        }} />
        <p className="text-[11.5px] text-faint">Monthly cost with employer social insurance.</p>
        <Sources ids={[...F.nitaqatFloor.sources, ...F.onCost.sources]} />
      </Card>

      <Card title="Rider capacity through a summer day" sub={riders ? `${pct(riders)} of your fleet is on motorbikes, grounded ${hh(op.season.banHours[0])}–${hh(op.season.banHours.at(-1)! + 1)}.` : "Your fleet has no riders on motorbikes, so it keeps full capacity; an all-motorbike fleet loses three hours a day."}>
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          const hours = Array.from({ length: 18 }, (_, i) => i + 6);
          return {
            grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", valueFormatter: (v) => `${v}% of capacity` },
            legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: t.muted, fontSize: 11 } },
            xAxis: { type: "category", data: hours.map(hh), axisLabel: { interval: 2 } },
            yAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
            series: [
              { name: "Your fleet", type: "bar", barWidth: "70%", data: hours.map((h) => {
                const banned = op.season.banHours.includes(h);
                return { value: Math.round((banned ? 1 - riders : 1) * 100), itemStyle: { color: banned && riders ? STATUS.bad : t.accent, opacity: 0.6, borderRadius: 2 } };
              }),
              markArea: { silent: true, itemStyle: { color: dark ? "rgba(251,113,133,.10)" : "rgba(225,29,72,.07)" }, data: [[{ xAxis: hh(op.season.banHours[0]) }, { xAxis: hh(op.season.banHours.at(-1)!) }]] } },
              { name: "All-motorbike fleet", type: "line", step: "middle", symbol: "none", itemStyle: { color: STATUS.bad }, lineStyle: { width: 2, type: "dashed", color: STATUS.bad },
                data: hours.map((h) => (op.season.banHours.includes(h) ? 0 : 100)) },
            ],
          };
        }} />
        <p className="text-[11.5px] text-faint">Ban: {F.midday.ksa[0]}:00–{F.midday.ksa[1]}:00 KSA, 12:30–15:00 UAE, 15 June to 15 September.</p>
        <Sources ids={F.midday.sources} />
      </Card>

      <Card title="Cash is shrinking, not gone" sub={`Your model assumes ${p(op.failure.codShare)} of orders paid in cash on delivery.`}>
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          const years = F.ePayments.years;
          return {
            grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
            legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: t.muted, fontSize: 11 } },
            tooltip: { trigger: "axis", valueFormatter: (v) => `${v}%` },
            xAxis: { type: "category", data: [...years.map((y) => y.year), "Your model"] },
            yAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
            series: [
              { name: "Electronic", type: "bar", stack: "pay", barWidth: 28, itemStyle: { color: t.accent }, data: [...years.map((y) => Math.round(y.share * 100)), Math.round((1 - op.failure.codShare) * 100)] },
              { name: "Cash / other", type: "bar", stack: "pay", itemStyle: { color: STATUS.warn }, data: [...years.map((y) => Math.round((1 - y.share) * 100)), Math.round(op.failure.codShare * 100)] },
            ],
          };
        }} />
        <p className="text-[11.5px] text-faint">Saudi retail payments; no official cash-on-delivery share for e-commerce was found.</p>
        <Sources ids={F.ePayments.sources} />
      </Card>

      <Card title="The Ramadan evening ramp" sub={`Orders rise ${pct(ramadanRamp, 1)} from 7 pm to the 9 pm peak; evening revenue runs ${pct(F.ramadan.eveningRevenue[0])}–${pct(F.ramadan.eveningRevenue[1])} above normal.`}>
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          return {
            grid: { left: 8, right: 8, top: 8, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", valueFormatter: (v) => `${Number(v).toLocaleString("en")} orders` },
            xAxis: { type: "category", data: F.ramadan.hours.map((h) => h.at) },
            yAxis: { type: "value", axisLabel: { formatter: (v: number) => `${Math.round(v / 1000)}k` } },
            series: [{ type: "bar", barWidth: 40, data: F.ramadan.hours.map((h, i) => ({ value: h.orders, itemStyle: { color: i ? t.accent : t.faint, borderRadius: 3 } })),
              label: { show: true, position: "top", fontSize: 11, color: t.muted, formatter: (x) => Number(x.value).toLocaleString("en") } }],
          };
        }} />
        <p className="text-[11.5px] text-faint">UAE restaurant orders in Ramadan; no Saudi platform data was found.</p>
        <Sources ids={F.ramadan.sources} />
      </Card>

      <Card title="One delivery fee, two VAT rates" sub={`Your third-party price of ${m(price)} an order, as the customer pays it.`}>
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          const rows = [{ name: "Before VAT", v: price, c: t.faint }, { name: `KSA +${pct(F.vat.ksa)}`, v: price * (1 + F.vat.ksa), c: t.accent }, { name: `UAE +${pct(F.vat.uae)}`, v: price * (1 + F.vat.uae), c: t.muted }];
          return {
            grid: { left: 8, right: 8, top: 18, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", valueFormatter: (v) => m(Number(v)) },
            xAxis: { type: "category", data: rows.map((r) => r.name) },
            yAxis: { type: "value", show: false },
            series: [{ type: "bar", barWidth: 36, data: rows.map((r) => ({ value: +r.v.toFixed(2), itemStyle: { color: r.c, borderRadius: 3 } })),
              label: { show: true, position: "top", fontSize: 11, color: t.muted, formatter: (x) => m(Number(x.value)) } }],
          };
        }} />
        <p className="text-[11.5px] text-faint">Keep the two price books separate and say whether VAT is included.</p>
        <Sources ids={F.vat.sources} />
      </Card>

      <Card title="How firm is each rule" sub="Quote the official ones; confirm the rest before a customer meeting.">
        <Chart height={200} option={(dark) => {
          const t = tokens(dark);
          const parts = [{ name: STATUS_LABEL.official, value: count("official"), itemStyle: { color: STATUS.good } },
            { name: STATUS_LABEL.secondary, value: count("secondary"), itemStyle: { color: STATUS.warn } },
            { name: STATUS_LABEL.open, value: count("open"), itemStyle: { color: STATUS.bad } }];
          return {
            tooltip: { trigger: "item", formatter: "{b}: {c} rules" },
            legend: { orient: "vertical", right: 0, top: "middle", itemWidth: 10, itemHeight: 10, textStyle: { color: t.muted, fontSize: 11 } },
            series: [{ type: "pie", radius: ["52%", "78%"], center: ["32%", "50%"], label: { show: true, position: "center", formatter: () => `${CONSTRAINTS.length}\nrules`, fontSize: 15, color: t.text, lineHeight: 18 }, data: parts }],
          };
        }} />
        <p className="text-[11.5px] text-faint">Official: read on the authority’s own site. Reported: press or law-firm reporting of an official act.</p>
      </Card>
    </div>
  </>;
}

export default function DealDesk() {
  const [state, setState] = useState(load);
  const [season, setSeason] = useState<Season>("ramadan");
  const [copied, setCopied] = useState(false);
  const { op } = state;
  const base = useMemo(() => presetOp(state.preset), [state.preset]);
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage blocked */ } }, [state]);

  const set = (path: string, v: number) => setState((s) => ({ ...s, op: setPath(s.op, path, v) }));
  const cur = op.currency;
  const m = (v: number) => money(v, cur);
  const p = (v: number) => pct(v);
  const isKsa = cur === "SAR";

  const shift = useMemo(() => fleetShift(op), [op]);
  const curve = useMemo(() => mixCurve(op), [op]);
  const failure = useMemo(() => failureCost(op, shift.next.perOrder), [op, shift]);
  const routes = useMemo(() => routingCase(op), [op]);
  const routeCurve = useMemo(() => routingCurve(op), [op]);
  const day = useMemo(() => seasonView(op, season), [op, season]);
  const memo = useMemo(() => buildMemo(op), [op]);
  const at = (n: number) => routeCurve.find((r) => r.stores === n)!;
  const dayFrame = useCallback((x: number) => {
    const win = openWindow(day.rows);
    const f = dealDayReplay(day.rows, x, { failureRate: failure.rate, perFailure: failure.perFailure, captivePerOrder: shift.next.perOrder, thirdPartyPrice: op.thirdParty.pricePerOrder });
    const n = (v: number) => v.toLocaleString("en");
    return {
      clock: clockAt(x, win.start * 60, win.hours * 60),
      text: { orders: n(f.orders), captive: n(f.captive), thirdParty: n(f.thirdParty), failed: n(f.failed), failureCost: money(f.failureCost, op.currency), spend: money(f.spend, op.currency) },
      done: x >= 1,
    };
  }, [day, failure, shift, op]);
  const slider = (path: string, label: string, min: number, max: number, step: number, show: (v: number) => string, hint?: string) =>
    <Slider key={path} op={op} base={base} path={path} label={label} min={min} max={max} step={step} show={show} hint={hint} set={set} />;

  const copy = async () => { try { await navigator.clipboard.writeText(memo); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ } };
  const download = () => {
    const url = URL.createObjectURL(new Blob([memo], { type: "text/markdown" }));
    Object.assign(document.createElement("a"), { href: url, download: "delivery-value-assessment.md" }).click();
    URL.revokeObjectURL(url);
  };

  return <>
    <PageHeader eyebrow="Last-mile deal desk" title="What is a delivery operation worth fixing?">
      Compare fleet mix, delivery failures, routing and seasonal capacity. Replace the GCC demo inputs with your own. Amounts exclude VAT.
    </PageHeader>

    <div className="mb-5 flex flex-wrap items-center gap-2">
      <label htmlFor="dd-preset" className="text-[13px] text-muted">Operator</label>
      <select id="dd-preset" value={state.preset} onChange={(e) => setState({ preset: e.target.value, op: presetOp(e.target.value) })}
        className="min-h-11 rounded-lg border border-border bg-panel px-3 text-[13px] md:min-h-0 md:py-1.5">
        {PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
      <button type="button" className="ops-button" onClick={() => setState((s) => ({ ...s, op: presetOp(s.preset) }))}>Reset inputs</button>
    </div>

    <Figures items={[
      { label: "Orders a day", value: Math.round(op.stores * op.ordersPerStoreDay).toLocaleString("en"), note: `${op.stores} stores` },
      { label: "Delivery spend today", value: m(shift.now.cost.total), note: `${p(shift.now.captiveShare)} captive` },
      { label: "Cost per order today", value: m(shift.now.perOrder), note: `third parties charge ${m(op.thirdParty.pricePerOrder)}` },
      { label: "Value found, a year", value: m(shift.saving + routes.net + failure.twoPoints), note: "fleet mix + routing + 2 pts success", tone: "good" },
    ]} />

    <LiveReplay label={`A ${{ normal: "normal day", ramadan: "Ramadan day", summer: "summer day" }[season]} at the proposed mix, ${p(op.mix.proposed)} in-house`} periodMs={40000} frame={dayFrame}>
      <div className="stat-strip">
        {DAY_ITEMS.map((it) => <div key={it.key} className="stat-strip-item">
          <span className="block truncate text-[11.5px] text-muted">{it.label}</span>
          <span data-live={it.key} className="tile-figure mt-1.5 block text-[22px]" style={it.key === "thirdParty" || it.key === "failureCost" ? { color: "var(--bad)" } : undefined}>–</span>
        </div>)}
      </div>
      <p className="mt-2 text-[11.5px] text-faint">Orders arrive on the hourly curve in the Ramadan and midday ban section and the day ends on its totals. Pick the day type there.</p>
    </LiveReplay>

    <SectionTitle sub="What if volume moves from third parties to a captive fleet? The captive fleet takes each hour's orders up to its capacity and third parties take the rest; drivers are paid for whole shifts, so a fleet sized for the peak sits idle off-peak.">Fleet mix</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        {slider("stores", "Stores or dark stores", 5, 250, 1, String)}
        {slider("ordersPerStoreDay", "Orders per store a day", 20, 800, 5, String)}
        {slider("thirdParty.pricePerOrder", "Third-party price per order", 6, 40, 0.5, m)}
        {slider("mix.current", "Captive share today", 0, 0.95, 0.05, p)}
        {slider("mix.proposed", "Captive share proposed", 0.05, 0.95, 0.05, p)}
        {slider("captive.ordersPerHour", "Orders per driver-hour", 0.8, 5, 0.1, (v) => v.toFixed(1))}
        {isKsa && slider("captive.nationalShare", "Saudi share of drivers", 0, 1, 0.05, p, "Counts towards Nitaqat at SAR 4,000 a month or more.")}
        {isKsa && slider("captive.nationalMonthly", "Saudi driver pay a month", 3000, 9000, 100, m, "The Nitaqat floor rises to SAR 5,000 from April 2027.")}
        {slider("captive.expatMonthly", isKsa ? "Expatriate driver cost a month" : "Driver cost a month", 2000, 8000, 100, m, "All-in: salary, housing, visa and insurance.")}
        {slider("captive.vehicleMonthly", "Vehicle lease a month", 500, 4000, 50, m)}
      </Card>
      <div className="grid min-w-0 content-start gap-4">
        <Figures items={[
          { label: "Annual saving", value: m(shift.saving), note: `${m(shift.now.perOrder)} → ${m(shift.next.perOrder)} an order`, tone: shift.saving >= 0 ? "good" : "bad" },
          { label: "Set-up cost", value: m(shift.setup), note: `payback ${months(shift.paybackMonths)}` },
          { label: "Drivers to add", value: Math.round(shift.addedDrivers).toLocaleString("en"), note: isKsa && op.captive.nationalShare ? `${Math.round(shift.addedNationals)} of them Saudi` : `${Math.round(shift.addedVehicles)} vehicles` },
          { label: "Fleet utilisation", value: `${p(shift.now.utilisation)} → ${p(shift.next.utilisation)}`, note: "orders carried / paid capacity" },
        ]} />
        <Card title={`Cost per order by captive share · cheapest at ${p(curve.best.share)}`} sub={`The dashed line is the third-party price, ${m(op.thirdParty.pricePerOrder)}. Past the cheapest point, extra drivers mostly cover the peak.`}>
          <Chart height={260} option={(dark) => {
            const t = tokens(dark);
            return {
              tooltip: { trigger: "axis", valueFormatter: (v) => m(Number(v)) },
              xAxis: { type: "category", data: curve.points.map((x) => p(x.share)), name: "captive share" },
              yAxis: { type: "value", scale: true, axisLabel: { formatter: (v: number) => v.toFixed(0) } },
              series: [
                { type: "line", name: "Cost per order", data: curve.points.map((x) => +x.perOrder.toFixed(2)), symbol: "circle", symbolSize: 5, lineStyle: { width: 2 },
                  markPoint: { symbolSize: 34, data: [{ coord: [curve.points.indexOf(curve.best), +curve.best.perOrder.toFixed(2)], value: "min", name: "Cheapest" }] } },
                { type: "line", name: "Third-party price", data: curve.points.map(() => op.thirdParty.pricePerOrder), symbol: "none", lineStyle: { type: "dashed", color: t.muted } },
              ],
            };
          }} />
        </Card>
      </div>
    </div>

    <SectionTitle sub="What does a failed delivery really cost? Not the price of a second trip: the redelivery, the calls, the basket written off, and the customers who do not come back.">Failed deliveries</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        {slider("failure.rate", "Failed-delivery rate", 0.005, 0.12, 0.005, (v) => pct(v, 1))}
        {slider("failure.codShare", "Cash-on-delivery share", 0, 0.6, 0.01, p)}
        {slider("failure.codRefusal", "Extra refusals on COD orders", 0, 0.2, 0.01, p)}
        {slider("failure.contacts", "Contacts per failure", 0, 4, 0.1, (v) => v.toFixed(1))}
        {slider("failure.writeOffShare", "Failed baskets written off", 0, 1, 0.05, p)}
        {slider("failure.churnProbability", "Customers lost after a failure", 0, 0.3, 0.01, p)}
        {slider("failure.customerMarginYear", "Margin per customer a year", 100, 3000, 50, m)}
      </Card>
      <div className="grid min-w-0 content-start gap-4">
        <Figures items={[
          { label: "Cost of one failure", value: m(failure.perFailure), note: `${(failure.perFailure / shift.next.perOrder).toFixed(1)}× a delivery` },
          { label: "Failure rate", value: pct(failure.rate, 1), note: `${pct(failure.codPart, 1)} from cash on delivery` },
          { label: "Failures a year", value: m(failure.annual), note: `${Math.round(failure.failures).toLocaleString("en")} orders` },
          { label: "Two points more success", value: m(failure.twoPoints), note: "a year", tone: "good" },
        ]} />
        <Card title="One failed delivery, built up">
          <Chart height={240} option={(dark) => {
            const t = tokens(dark);
            let run = 0;
            const rows = failure.steps.map((s) => { const start = run; run += s.delta; return { label: s.label, start, delta: s.delta }; });
            return {
              tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => m(Number(v)) },
              xAxis: { type: "category", data: [...rows.map((r) => r.label), "Full cost"] },
              yAxis: { type: "value" },
              series: [
                { type: "bar", stack: "w", silent: true, itemStyle: { color: "transparent" }, data: [...rows.map((r) => +r.start.toFixed(2)), 0] },
                { type: "bar", stack: "w", name: "Cost", barWidth: "46%", label: { show: true, position: "top", color: t.text, formatter: (x) => m(Number(x.value)) },
                  data: [...rows.map((r, i) => ({ value: +r.delta.toFixed(2), itemStyle: { color: i === 0 ? t.muted : STATUS.bad, borderRadius: 4 } })),
                    { value: +failure.perFailure.toFixed(2), itemStyle: { color: t.accent, borderRadius: 4 } }] },
              ],
            };
          }} />
        </Card>
      </div>
    </div>

    <SectionTitle sub="What does route optimisation save across 150 stores versus 40? Savings grow with volume and the set-up cost does not, so network size decides the payback.">Route optimisation</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        {slider("routing.kmReduction", "Fewer kilometres per order", 0, 0.3, 0.01, p)}
        {slider("routing.productivityGain", "More orders per driver-hour", 0, 0.3, 0.01, p)}
        {slider("routing.setupCost", "Set-up cost", 0, 3000000, 50000, m)}
        {slider("routing.perStoreYear", "Licence per store a year", 0, 30000, 500, m)}
      </Card>
      <div className="grid min-w-0 content-start gap-4">
        <Figures items={[
          { label: `Net saving, ${op.stores} stores`, value: m(routes.net), note: `payback ${months(routes.paybackMonths)}`, tone: routes.net >= 0 ? "good" : "bad" },
          { label: "At 40 stores", value: m(at(40).net), note: `payback ${months(at(40).paybackMonths)}` },
          { label: "At 150 stores", value: m(at(150).net), note: `payback ${months(at(150).paybackMonths)}` },
        ]} />
        <Card title="Net annual saving by network size" sub={`Same orders per store and fleet mix (${p(op.mix.proposed)} captive); only the number of stores changes.`}>
          <Chart height={240} option={(dark) => {
            const t = tokens(dark);
            return {
              tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => m(Number(v)) },
              xAxis: { type: "category", data: routeCurve.map((r) => String(r.stores)), name: "stores" },
              yAxis: { type: "value", axisLabel: { formatter: (v: number) => m(v).replace(`${cur} `, "") } },
              series: [{ type: "bar", name: "Net saving", barWidth: "56%",
                data: routeCurve.map((r) => ({ value: Math.round(r.net), itemStyle: { color: r.net >= 0 ? t.accent : STATUS.bad, borderRadius: 4 } })) }],
            };
          }} />
        </Card>
      </div>
    </div>

    <SectionTitle sub="A fleet sized for a normal day meets a different day for a third of the year. Bars are orders by hour, the line is captive capacity, and red is what overflows to third parties.">Ramadan and the midday ban</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        <div role="radiogroup" aria-label="Season" className="mb-3 flex flex-wrap gap-1.5">
          {([["normal", "Normal day"], ["ramadan", "Ramadan"], ["summer", "Summer ban"]] as const).map(([id, l]) =>
            <button key={id} type="button" role="radio" aria-checked={season === id} onClick={() => setSeason(id)}
              className={`rounded-full border px-3 py-1.5 text-[13px] ${season === id ? "border-accent bg-accent-soft text-accent-ink" : "border-border text-muted hover:text-text"}`}>{l}</button>)}
        </div>
        {slider("season.ramadanVolume", "Ramadan volume vs normal", 0.8, 1.5, 0.01, (v) => `${v >= 1 ? "+" : "−"}${Math.round(Math.abs(v - 1) * 100)}%`)}
        {slider("season.riderShare", "Share of fleet on motorbikes", 0, 1, 0.05, p, "Grounded 12:00–15:00 in summer; drivers in vehicles keep working.")}
        {slider("season.summerDays", "Days under the midday ban", 0, 93, 1, (v) => `${v} days`, "15 June to 15 September.")}
      </Card>
      <div className="grid min-w-0 content-start gap-4">
        <Figures items={[
          { label: "Peak hour", value: hh(day.peakHour), note: season === "ramadan" ? "after iftar" : "evening" },
          { label: "Orders overflowing", value: p(day.overflowShare), note: `${Math.round(day.overflow).toLocaleString("en")} a day`, tone: day.overflowShare > 0.2 ? "bad" : undefined },
          { label: "Overflow cost a day", value: m(day.overflowCost), note: "at the third-party price" },
          { label: "Rostered window", value: `${OPEN_HOURS} hours`, note: "shifts cover every hour with demand" },
        ]} />
        <Card title={`${{ normal: "Normal day", ramadan: "Ramadan day", summer: "Summer day under the midday ban" }[season]}: orders and captive capacity by hour`}>
          <Chart height={260} option={(dark) => {
            const t = tokens(dark);
            return {
              tooltip: { trigger: "axis", valueFormatter: (v) => Math.round(Number(v)).toLocaleString("en") },
              legend: {},
              xAxis: { type: "category", data: day.rows.map((r) => hh(r.hour)) },
              yAxis: { type: "value" },
              series: [
                { type: "bar", stack: "d", name: "Captive", data: day.rows.map((r) => Math.round(Math.min(r.demand, r.capacity))), itemStyle: { color: t.accent } },
                { type: "bar", stack: "d", name: "To third parties", data: day.rows.map((r) => Math.round(r.overflow)), itemStyle: { color: STATUS.bad, borderRadius: [3, 3, 0, 0] } },
                { type: "line", name: "Captive capacity", step: "middle", symbol: "none", data: day.rows.map((r) => Math.round(r.capacity)), lineStyle: { color: t.text, width: 1.5 } },
              ],
            };
          }} />
        </Card>
      </div>
    </div>

    <SectionTitle sub={`The Saudi and UAE rules that shape how a delivery solution is designed and priced. Each links to its source; checked ${CHECKED}, not legal advice, and anything marked "to confirm" is confirmed before pricing.`}>Design constraints</SectionTitle>
    <ConstraintKpis op={op} m={m} p={p} isKsa={isKsa} />
    <details className="dd-rules mt-4">
      <summary className="ops-button">All {CONSTRAINTS.length} rules: what each means for the design, and its sources</summary>
      <Card className="mt-3">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[11.5px] text-muted"><tr><th className="py-2 pr-3">Area</th><th className="py-2 pr-3">Rule</th><th className="py-2 pr-3">What it means for the design</th><th className="py-2">Status</th></tr></thead>
          <tbody>
            {CONSTRAINTS.map((c) => <tr key={c.id} className="border-t border-border align-top">
              <td className="py-2.5 pr-3"><b className="font-medium">{c.area}</b><span className="block text-[11.5px] text-faint">{c.market}</span></td>
              <td className="py-2.5 pr-3">{c.rule}{c.note && <span className="mt-1 block text-[11.5px] text-faint">{c.note}</span>}
                <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{c.sources.map((s) =>
                  <a key={s} href={SOURCES[s as keyof typeof SOURCES].url} target="_blank" rel="noreferrer" title={SOURCES[s as keyof typeof SOURCES].title}
                    className="text-[12px] text-accent-ink underline-offset-2 hover:underline">{SOURCES[s as keyof typeof SOURCES].publisher}</a>)}</span></td>
              <td className="py-2.5 pr-3">{c.design}<span className="mt-1 block text-[11.5px] text-faint">In the model: {c.model}</span></td>
              <td className="py-2.5 whitespace-nowrap"><span className="status-word" data-status={c.status === "official" ? "green" : c.status === "open" ? "red" : "amber"}>
                {STATUS_LABEL[c.status as keyof typeof STATUS_LABEL]}</span></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      </Card>
    </details>

    <SectionTitle sub="The answer first, then the numbers and what has to be true. It updates with every input above.">Steering memo</SectionTitle>
    <Card right={<div className="flex gap-2"><button type="button" className="ops-button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      <button type="button" className="ops-button" onClick={download}>Download .md</button></div>} title="Delivery operation: value assessment">
      <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap font-mono text-[12px] leading-relaxed">{memo}</pre>
    </Card>

    <LaunchDesk op={op} />
  </>;
}
