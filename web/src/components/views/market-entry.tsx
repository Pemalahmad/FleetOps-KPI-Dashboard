"use client";

// One page for a go-to-market lead: the GCC markets side by side, the ways into a market compared from every angle,
// what has to change and the next steps. The business case and the dispatch lab sit underneath as drill-downs.
// The models are src/lib/deal-desk/{entry,markets}.js; this view only draws them.
import { useEffect, useMemo, useRef, useState } from "react";
import { Chart, STATUS, tokens } from "@/components/chart";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import DealDesk from "@/components/views/deal-desk";
import DispatchLabPage from "@/components/views/dispatch";
import { PRESETS, presetOp } from "@/lib/deal-desk/presets";
import { useOperator } from "@/lib/deal-desk/operator-store";
import { STATUS_LABEL } from "@/lib/deal-desk/constraints";
import { entryRoutes, nextSteps, ROUTE_FORMULA, ROUTE_SCALES, ROUTE_WEIGHTS, whatToChange } from "@/lib/deal-desk/entry";
import { ALL_SOURCES, marketBoard, MIDDAY_SEASON, MIDDAY_TEXT, middayHoursYear, rulesFor } from "@/lib/deal-desk/markets";
import { GCC_CHECKED } from "@/lib/deal-desk/gcc-rules";
import { launchPlan } from "@/lib/deal-desk/launch";
import { money, months, pct } from "@/lib/deal-desk/memo";

const n = (v: number) => Math.round(v).toLocaleString("en");
const ASPECTS = [
  { key: "commercial", label: "Cost per order" }, { key: "capital", label: "Payback" }, { key: "assets", label: "Asset use" },
  { key: "regulatory", label: "Rules confirmed" }, { key: "people", label: "Hiring" },
] as const;
/** Drill-downs that old links (#deal-desk, #dispatch) still open. */
const DRILLS = ["deal-desk", "dispatch"];

function Strip({ items }: { items: { label: string; value: string; note?: string; tone?: "good" | "bad" }[] }) {
  return <div className="stat-strip">
    {items.map((it) => <div key={it.label} className="stat-strip-item">
      <span className="block truncate text-[11.5px] text-muted">{it.label}</span>
      <span className="tile-figure mt-1.5 block text-[22px]" style={it.tone ? { color: it.tone === "good" ? STATUS.good : STATUS.bad } : undefined}>{it.value}</span>
      {it.note && <span className="mt-1 block truncate text-[11px] text-faint">{it.note}</span>}
    </div>)}
  </div>;
}

function Drill({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return <details id={id} className="drill mt-4 rounded-xl border border-border bg-panel">
    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-3">
      <span><b className="font-medium">{title}</b><span className="block text-[12px] text-muted">{sub}</span></span>
      <span aria-hidden className="drill-mark text-muted">▾</span>
    </summary>
    <div className="border-t border-border px-4 pb-4">{children}</div>
  </details>;
}

export default function MarketEntry() {
  const [state, setState] = useOperator();
  const op = state.op;
  const cur = op.currency;
  const entry = useMemo(() => entryRoutes(op), [op]);
  const change = useMemo(() => whatToChange(op), [op]);
  const steps = useMemo(() => nextSteps(op), [op]);
  const plan = useMemo(() => launchPlan(op), [op]);
  const board = useMemo(() => marketBoard(), []);
  const best = entry.best;
  const here = board.find((m) => m.currency === cur);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = board.find((m) => m.id === picked) ?? here ?? board[0];
  const shownRules = useMemo(() => rulesFor(shown.code), [shown.code]);
  const banMax = Math.max(...board.map((m) => middayHoursYear(m) ?? 0));
  const topChange = change.items[0];
  const root = useRef<HTMLDivElement>(null);

  // Old links to the tabs (#deal-desk, #dispatch) open their drill-down and scroll to it.
  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!DRILLS.includes(id)) return;
      const el = root.current?.querySelector<HTMLDetailsElement>(`#${id}`);
      if (el) { el.open = true; el.scrollIntoView({ block: "start" }); }
    };
    open();
    addEventListener("hashchange", open);
    return () => removeEventListener("hashchange", open);
  }, []);

  return <div ref={root}>
    <PageHeader eyebrow="GCC market entry" title="Where to enter, how to enter, and what has to change first">
      The six GCC markets side by side, three ways into a market compared on cost, capital, assets, rules and hiring, and the steps from discovery to steady state. The business case and the dispatch lab are underneath. Operator figures are demo inputs; rules carry their source and status. Amounts exclude VAT.
    </PageHeader>

    <div className="mb-5 flex flex-wrap items-center gap-2">
      <label htmlFor="me-preset" className="text-[13px] text-muted">Operator</label>
      <select id="me-preset" value={state.preset} onChange={(e) => setState({ preset: e.target.value, op: presetOp(e.target.value) })}
        className="min-h-11 rounded-lg border border-border bg-panel px-3 text-[13px] md:min-h-0 md:py-1.5">
        {PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
      <button type="button" className="ops-button" onClick={() => setState((s) => ({ ...s, op: presetOp(s.preset) }))}>Reset inputs</button>
      <span className="text-[12px] text-faint">Inputs are edited in the business case below and shared across the page.</span>
    </div>

    <Strip items={[
      { label: "Recommended route", value: best.id === "hybrid" ? "Hybrid" : best.id === "own-fleet" ? "Own fleet" : "Carriers only", note: `score ${best.score} of 100` },
      { label: "Cost per order", value: money(best.perOrder, cur), note: `carriers alone ${money(entry.routes[0].perOrder, cur)}` },
      { label: "Set-up cost", value: money(best.setup, cur), note: best.paybackVsCarriers ? `pays back in ${months(best.paybackVsCarriers)} vs carriers alone` : "nothing to recover" },
      { label: "Biggest change", value: money(topChange.value, cur), note: topChange.what },
      { label: "Rules to confirm", value: String(change.rules.length), note: `in ${here?.name ?? "this market"}`, tone: change.rules.length ? "bad" : "good" },
      { label: "Steady state", value: `week ${plan.steadyWeek}`, note: `${plan.waves.length - 1} waves after a ${plan.pilot.weeks}-week pilot` },
    ]} />

    <SectionTitle sub={`The six markets on the facts that shape pricing and capacity, and each rulebook by how firmly it is established. Select a market to read its rules and what each means for the design. A blank is a fact nobody could source, not a zero. Checked ${GCC_CHECKED}.`}>The GCC at a glance</SectionTitle>
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead className="text-[11.5px] text-muted"><tr>
            <th className="py-2 pr-3">Market</th><th className="py-2 pr-3">Stage</th><th className="py-2 pr-3">VAT</th>
            <th className="py-2 pr-3">Midday ban</th><th className="py-2 pr-3 w-[14%]">Ban hours a year</th><th className="py-2 pr-3">Population</th>
            <th className="py-2 pr-3">Online sales</th>
            <th className="py-2 pr-3 w-[22%]">Rules: {STATUS_LABEL.official.toLowerCase()} · {STATUS_LABEL.secondary.toLowerCase()} · {STATUS_LABEL.open.toLowerCase()}</th>
          </tr></thead>
          <tbody>{board.map((m) => {
            const ban = middayHoursYear(m), sel = m.id === shown.id;
            return <tr key={m.id} onClick={() => setPicked(m.id)} aria-selected={sel}
              className={`cursor-pointer border-t border-border align-middle hover:bg-accent/5 ${sel ? "bg-accent/10" : ""}`}>
              <td className="py-2.5 pr-3"><button type="button" onClick={() => setPicked(m.id)} className="text-left font-medium underline-offset-2 hover:underline">{m.name}</button>
                {m.currency === cur && <span className="block text-[11px] text-faint">this operator</span>}</td>
              <td className="py-2.5 pr-3 text-muted">{m.stage}</td>
              <td className="py-2.5 pr-3" title={m.vatNote}>{m.vat === null ? <i className="text-faint">not sourced</i> : m.vat === 0 ? "none" : pct(m.vat)}</td>
              <td className="py-2.5 pr-3">{MIDDAY_TEXT(m) ? <>{MIDDAY_TEXT(m)}<span className="block text-[11px] text-faint">{MIDDAY_SEASON(m)}</span></> : <i className="text-faint">not sourced</i>}</td>
              <td className="py-2.5 pr-3">{ban === null ? <i className="text-faint">not sourced</i> : <div className="flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-border"><span className="block h-full" style={{ width: `${(ban / banMax) * 100}%`, background: STATUS.warn }} /></div>
                <span className="w-9 text-right text-[12px] tabular-nums">{n(ban)}</span></div>}</td>
              <td className="py-2.5 pr-3">{m.population ? `${(m.population.value / 1e6).toFixed(1)}m` : <i className="text-faint">not sourced</i>}{m.population && <span className="block text-[11px] text-faint">{m.population.year}</span>}</td>
              <td className="py-2.5 pr-3" title={m.ecommerce?.text}>{m.ecommerce?.value_usd ? <>USD {(m.ecommerce.value_usd / 1e9).toFixed(1)}bn<span className="block text-[11px] text-faint">{m.ecommerce.year}{m.id === "ksa" ? ", mada cards" : ""}</span></> : <i className="text-faint">not sourced</i>}</td>
              <td className="py-2.5 pr-3">{m.rules ? <div className="flex items-center gap-2">
                <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-border" role="img" aria-label={`${m.official} official, ${m.secondary} reported, ${m.open} to confirm`}>
                  <span style={{ width: `${(m.official / m.rules) * 100}%`, background: STATUS.good }} />
                  <span style={{ width: `${(m.secondary / m.rules) * 100}%`, background: STATUS.warn }} />
                  <span style={{ width: `${(m.open / m.rules) * 100}%`, background: STATUS.bad }} />
                </div>
                <span className="w-14 text-right text-[12px] tabular-nums text-muted">{m.official} · {m.secondary} · {m.open}</span>
              </div> : <i className="text-faint">not researched</i>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className="mt-3 text-[11.5px] text-faint">Ban hours a year: daily ban hours times the days in the season, the outdoor rider time a market takes away. Online sales are not like for like: Saudi Arabia&apos;s figure is e-commerce spend on mada cards, Qatar&apos;s is a 2019 estimate and Kuwait&apos;s a projection. Hover a figure for its note.</p>
    </Card>
    <Card className="mt-4" title={`${shown.name}: ${shownRules.length} rules and what each means for the design`}
      sub={shown.official === shown.rules ? "Every rule read at the issuing authority" : `${shown.official} read at the issuing authority, ${shown.secondary} reported by law firms, advisers or the press, ${shown.open} to confirm`}>
      <ul className="grid gap-x-6 gap-y-3.5 text-[13px] md:grid-cols-2">{shownRules.map((c) => <li key={c.id} className="border-l-2 pl-3"
        style={{ borderColor: c.status === "official" ? STATUS.good : c.status === "open" ? STATUS.bad : STATUS.warn }}>
        <b className="font-medium">{c.area}</b> <span className="text-[11.5px] text-muted">· {STATUS_LABEL[c.status as keyof typeof STATUS_LABEL]}{c.market !== shown.code ? ` · ${c.market}` : ""}</span>
        <span className="mt-0.5 block">{c.rule}</span>
        <span className="mt-1 block text-muted">{c.design}</span>
        {c.note && <span className="mt-1 block text-[11.5px] text-faint">{c.note}</span>}
        <span className="mt-1 block text-[11.5px]">{c.sources.map((id, k) => {
          const src = ALL_SOURCES[id as keyof typeof ALL_SOURCES];
          return src ? <span key={id}>{k ? " · " : ""}<a href={src.url} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-2 hover:underline">{src.publisher}</a></span> : null;
        })}</span>
      </li>)}</ul>
    </Card>

    <SectionTitle sub={`Three ways into ${here?.name ?? "the market"} for this operator, each run through the same cost, season and rules models. ${entry.why}`}>Entry routes</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-3">
      {entry.routes.map((r) => <Card key={r.id} title={<span>{r.label}{r.id === best.id && <span className="ml-2 rounded bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent">recommended</span>}</span>} sub={r.how}
        right={<span className="tile-figure text-[26px]">{r.score}</span>}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <div><dt className="text-[11.5px] text-muted">Cost per order</dt><dd className="font-medium">{money(r.perOrder, cur)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Set-up</dt><dd className="font-medium">{money(r.setup, cur)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Payback vs carriers</dt><dd className="font-medium">{r.setup <= 0 ? "none needed" : months(r.paybackVsCarriers)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Drivers to hire</dt><dd className="font-medium">{n(r.addedDrivers)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Paid capacity used</dt><dd className="font-medium">{pct(r.utilisation)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Ramadan to carriers</dt><dd className="font-medium">{pct(r.ramadanOverflow)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Summer to carriers</dt><dd className="font-medium">{pct(r.summerOverflow)}</dd></div>
          <div><dt className="text-[11.5px] text-muted">Rules to confirm</dt><dd className="font-medium">{r.unconfirmed} of {r.rules.length}</dd></div>
        </dl>
      </Card>)}
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card title="The score, part by part" sub="Weighted points each route earns; the bars add up to its score">
        <Chart height={250} option={(dark) => {
          const t = tokens(dark), shades = [t.accent, STATUS.good, STATUS.warn, t.muted, STATUS.bad];
          return {
            grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
            legend: { top: 0, textStyle: { fontSize: 11 } },
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
            xAxis: { type: "value", max: 100 },
            yAxis: { type: "category", data: entry.routes.map((r) => r.label.split(":")[0]).reverse(), axisLabel: { fontSize: 11 } },
            series: ASPECTS.map((a, i) => ({
              name: a.label, type: "bar", stack: "s", barWidth: 18, itemStyle: { color: shades[i] },
              data: [...entry.routes].reverse().map((r) => +(ROUTE_WEIGHTS[a.key] * r.parts[a.key]).toFixed(1)),
            })),
          };
        }} />
      </Card>
      <Card title="How the score is built" sub={ROUTE_FORMULA}>
        <dl className="space-y-2 text-[13px]">{ROUTE_SCALES.map((s) => <div key={s.part} className="grid grid-cols-[7.5rem_2rem_1fr] gap-2">
          <dt className="font-medium">{s.part}</dt><dd className="tabular-nums text-muted">{s.weight}</dd><dd className="text-muted">{s.scale}</dd></div>)}</dl>
      </Card>
    </div>

    <SectionTitle sub="Ranked by what each change is worth a year to this operator. Rules not yet read at the issuing authority are listed first: they gate a quote, whatever the value.">What has to change</SectionTitle>
    <Card title={`Value a year, ${cur}`} sub="Saving or cost avoided, with the team that carries each change">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Chart height={Math.max(200, change.items.length * 46 + 40)} option={(dark) => {
          const t = tokens(dark), rows = [...change.items].reverse();
          return {
            grid: { left: 8, right: 60, top: 8, bottom: 8, containLabel: true },
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, formatter: (ps: unknown) => {
              const r = rows[(ps as { dataIndex: number }[])[0].dataIndex];
              return `${r.what}<br/>${money(r.value, cur)} a year · ${r.owner}`;
            } },
            xAxis: { type: "value", axisLabel: { formatter: (v: number) => money(v, "").trim() } },
            yAxis: { type: "category", data: rows.map((r) => r.short), axisLabel: { fontSize: 11 } },
            series: [{ type: "bar", barWidth: 16, itemStyle: { color: t.accent, borderRadius: 3 },
              label: { show: true, position: "right", fontSize: 11, formatter: (p: unknown) => money((p as { value: number }).value, "").trim() },
              data: rows.map((r) => r.value) }],
          };
        }} />
        <ol className="space-y-2.5 self-center text-[13px]">{change.items.map((c, i) => <li key={c.id} className="flex gap-2">
          <span className="tabular-nums text-faint">{i + 1}.</span>
          <span>{c.what}<span className="block text-[11.5px] text-muted">{c.owner} · {money(c.value, cur)} a year</span></span>
        </li>)}</ol>
      </div>
    </Card>
    <Card className="mt-4" title={`Rules to confirm in ${here?.name ?? "this market"}`} sub="Reported or contested; read each at the issuing authority before a customer sees a number">
      {change.rules.length ? <ul className="grid gap-x-6 gap-y-3 text-[13px] md:grid-cols-2">{change.rules.map((c) => <li key={c.id} className="border-l-2 pl-3" style={{ borderColor: c.status === "open" ? STATUS.bad : STATUS.warn }}>
        <b className="font-medium">{c.area}</b> <span className="text-[11.5px] text-muted">· {STATUS_LABEL[c.status as keyof typeof STATUS_LABEL]}</span>
        <span className="block text-muted">{c.note ?? c.rule}</span></li>)}</ul>
        : <p className="text-[13px] text-muted">Every rule that applies here has been read at the issuing authority.</p>}
    </Card>

    <SectionTitle sub="From the first discovery workshop to an operation that runs without manual intervention. The launch is played week by week in the business case below.">Next steps</SectionTitle>
    <Card>
      <ol className="grid gap-3 md:grid-cols-5">{steps.map((s, i) => <li key={s.when} className="relative border-t-2 pt-3" style={{ borderColor: i === steps.length - 1 ? STATUS.good : "var(--accent)" }}>
        <span className="block text-[11.5px] font-medium text-muted">{s.when}</span>
        <span className="mt-1 block text-[13px]">{s.step}</span>
      </li>)}</ol>
    </Card>

    <SectionTitle sub="The models behind the overview. Open a drill-down to change the operator's inputs or to watch a simulated day.">Drill-downs</SectionTitle>
    <Drill id="deal-desk" title="Business case, launch and the book of accounts" sub="Fleet mix, failed deliveries, routing, seasons, rules, the steering memo, discovery, launch and account health">
      <DealDesk embedded />
    </Drill>
    <Drill id="dispatch" title="Dispatch lab" sub="Four dispatch rules raced on the same simulated jobs: on-time, empty miles and margin">
      <DispatchLabPage embedded />
    </Drill>
  </div>;
}
