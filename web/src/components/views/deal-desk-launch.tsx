"use client";

// After the business case: technical discovery and design, the launch from signature to steady state, the book of
// live accounts and the GCC operating model. The model is src/lib/deal-desk/launch.js; this view only draws it.
import { useCallback, useMemo } from "react";
import { Chart, STATUS, tokens } from "@/components/chart";
import { Card, SectionTitle } from "@/components/ui";
import { LiveReplay } from "@/components/live-replay";
import { CONSTRAINTS } from "@/lib/deal-desk/constraints";
import {
  book, discovery, FEATURE_COUNT, HEALTH_FORMULA, interventions, launchFrame, launchPlan, OPERATING_MODEL, productRequests,
  STEADY_LIMIT, STEADY_WEEKS,
} from "@/lib/deal-desk/launch";
import type { presetOp } from "@/lib/deal-desk/presets";

type Op = ReturnType<typeof presetOp>;
const n = (v: number) => Math.round(v).toLocaleString("en");
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
const rule = (id: string) => CONSTRAINTS.find((c) => c.id === id);
const ARROW = { in: "Into the platform", out: "Out of the platform", both: "Both ways" } as const;

function Strip({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return <div className="stat-strip">
    {items.map((it) => <div key={it.label} className="stat-strip-item">
      <span className="block truncate text-[11.5px] text-muted">{it.label}</span>
      <span className="tile-figure mt-1.5 block text-[22px]">{it.value}</span>
      {it.note && <span className="mt-1 block truncate text-[11px] text-faint">{it.note}</span>}
    </div>)}
  </div>;
}

const LAUNCH_ITEMS = [
  { key: "week", label: "Week" },
  { key: "live", label: "Stores live" },
  { key: "orders", label: "Orders a day on the platform" },
  { key: "rate", label: "Manual touches per 1,000 orders" },
  { key: "touches", label: "Manual touches a day" },
] as const;

export default function LaunchDesk({ op }: { op: Op }) {
  const d = useMemo(() => discovery(op), [op]);
  const plan = useMemo(() => launchPlan(op), [op]);
  const accounts = useMemo(() => book(), []);
  const requests = useMemo(() => productRequests(accounts), [accounts]);

  const frame = useCallback((x: number) => {
    const f = launchFrame(op, plan, x);
    return {
      clock: f.steady ? "Steady state" : f.stage,
      text: { week: `${f.week} of ${plan.weeks - 1}`, live: `${f.live} of ${op.stores}`, orders: n(f.ordersDay), rate: f.interventions.toFixed(1), touches: n(f.touchesDay) },
      done: x >= 1,
    };
  }, [op, plan]);

  return <>
    <SectionTitle sub="Before the contract: the systems to connect, the load they must carry, the questions to settle and a pilot with written pass marks. The design here is the launch that follows, so it has to be right at the proposal.">Discovery and design</SectionTitle>
    <Strip items={[
      { label: "Orders a day", value: n(d.ordersDay), note: `${op.stores} stores` },
      { label: "Ramadan peak", value: `${n(d.peakOrdersHour)} an hour`, note: `at ${String(d.peakHour).padStart(2, "0")}:00` },
      { label: "Status events at the peak", value: `${n(d.eventsPerMinute)} a minute`, note: "6 per order" },
      { label: "Carriers to connect", value: String(d.carriers), note: "plus the own-fleet driver app" },
    ]} />
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card title="Integration design" sub="What moves between the customer's systems and the platform, and what discovery has to answer">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="text-[11.5px] text-muted"><tr><th className="py-2 pr-3">System</th><th className="py-2 pr-3">Data</th><th className="py-2">Question to settle</th></tr></thead>
            <tbody>{d.integrations.map((i) => <tr key={i.system} className="border-t border-border align-top">
              <td className="py-2.5 pr-3"><b className="font-medium">{i.system}</b><span className="block text-[11.5px] text-faint">{ARROW[i.direction as keyof typeof ARROW]}</span></td>
              <td className="py-2.5 pr-3 text-muted">{i.data}</td>
              <td className="py-2.5">{i.question}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </Card>
      <div className="grid content-start gap-4">
        <Card title="Architecture, data and scale" sub="Answered before the contract, not after go-live">
          <ul className="space-y-2 text-[13px]">{d.scaleQuestions.map((q) => <li key={q} className="border-l-2 border-accent pl-3">{q}</li>)}</ul>
          <p className="mt-3 text-[11.5px] text-muted">Rules that shape this design: {d.rules.map((id) => rule(id)?.area ? `${rule(id)!.area} (${rule(id)!.market})` : id).join(" · ")}. Each is sourced in Design constraints above.</p>
        </Card>
        <Card title={`Pilot: ${d.pilot.stores} stores for ${d.pilot.weeks} weeks`} sub="The pass marks are agreed with the sponsor before the pilot starts">
          <dl className="space-y-2 text-[13px]">{d.pilot.passMarks.map((p) => <div key={p.metric} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted">{p.metric}</dt><dd className="text-right font-medium">{p.target}</dd></div>)}</dl>
        </Card>
      </div>
    </div>

    <SectionTitle sub={`From signature to steady state: requirements, configuration, integration, a pilot, then stores in waves, each trained the week before it goes live. The launch is done when manual touches stay under ${STEADY_LIMIT} per 1,000 orders for ${STEADY_WEEKS} weeks in a row: the operation runs without intervention.`}>Launch</SectionTitle>
    <LiveReplay label={`${op.stores}-store launch, ${plan.waves.length - 1} waves after the pilot`} periodMs={36000} frame={frame} still={0.62}>
      <div className="stat-strip">
        {LAUNCH_ITEMS.map((it) => <div key={it.key} className="stat-strip-item">
          <span className="block truncate text-[11.5px] text-muted">{it.label}</span>
          <span data-live={it.key} className="tile-figure mt-1.5 block text-[22px]">–</span>
        </div>)}
      </div>
      <p className="mt-2 text-[11.5px] text-faint">Illustrative launch: each go-live spikes the manual touches, which fall as operators learn and fixes land.</p>
    </LiveReplay>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card title={`Launch plan · steady state in week ${plan.steadyWeek}`}>
        <Chart height={Math.max(240, plan.phases.length * 26 + 60)} option={(dark) => {
          const t = tokens(dark), rows = [...plan.phases].reverse();
          return {
            grid: { left: 8, right: 16, top: 8, bottom: 28, containLabel: true },
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, formatter: (ps: unknown) => {
              const p = (ps as { dataIndex: number }[])[0], r = rows[p.dataIndex];
              return `${r.label}<br/>Weeks ${r.start}–${r.end}`;
            } },
            xAxis: { type: "value", name: "week", max: plan.weeks, splitNumber: 6 },
            yAxis: { type: "category", data: rows.map((r) => r.label), axisLabel: { fontSize: 11 } },
            series: [
              { type: "bar", stack: "g", silent: true, itemStyle: { color: "transparent" }, data: rows.map((r) => r.start) },
              { type: "bar", stack: "g", barWidth: 12, data: rows.map((r) => ({ value: Math.max(0.3, r.end - r.start),
                itemStyle: { borderRadius: 3, color: r.id === "stabilisation" ? STATUS.good : r.id.startsWith("wave") || r.id === "pilot" ? t.accent : t.muted } })) },
            ],
          };
        }} />
      </Card>
      <Card title="Manual touches per 1,000 orders" sub={`Dashed line: the ${STEADY_LIMIT}-touch limit for running without intervention`}>
        <Chart height={260} option={(dark) => {
          const t = tokens(dark), weeks = Array.from({ length: plan.weeks }, (_, w) => w);
          return {
            grid: { left: 8, right: 16, top: 24, bottom: 28, containLabel: true },
            legend: { show: false },
            tooltip: { trigger: "axis", valueFormatter: (v) => Number(v).toFixed(1) },
            xAxis: { type: "category", data: weeks.map(String), name: "week" },
            yAxis: { type: "value" },
            series: [
              { type: "line", name: "Touches per 1,000", symbol: "none", lineStyle: { width: 2, color: t.accent }, areaStyle: { opacity: 0.08, color: t.accent },
                data: weeks.map((w) => +interventions(plan.waves, w).toFixed(2)),
                markLine: { silent: true, symbol: "none", data: [{ yAxis: STEADY_LIMIT, lineStyle: { type: "dashed", color: t.muted } }, { xAxis: String(plan.steadyWeek), lineStyle: { color: STATUS.good } }],
                  label: { position: "insideEndTop", formatter: (p: { value: unknown }) => (p.value === STEADY_LIMIT ? "limit" : `steady, week ${plan.steadyWeek}`), color: t.muted } } },
            ],
          };
        }} />
      </Card>
    </div>

    <SectionTitle sub="Every account in the region, from the dispatch desk to the executive sponsor. This desk carries no quota: Sales owns commercial expansion; the account lead owns the relationship, the adoption that justifies expansion, and the renewal.">The book</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card title="Account health" sub={`${HEALTH_FORMULA}. Each part is 0 to 1 against its target.`}>
        <Chart height={220} option={(dark) => {
          const t = tokens(dark), rows = [...accounts].reverse();
          return {
            grid: { left: 8, right: 24, top: 8, bottom: 32, containLabel: true },
            legend: { bottom: 0, textStyle: { color: t.muted } },
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
            xAxis: { type: "value", max: 100 },
            yAxis: { type: "category", data: rows.map((a) => a.label.split(",")[0]), axisLabel: { fontSize: 11 } },
            series: [
              { type: "bar", stack: "h", name: "Adoption (40)", data: rows.map((a) => +(40 * a.health.adoption).toFixed(1)), itemStyle: { color: t.accent } },
              { type: "bar", stack: "h", name: "Delivery (35)", data: rows.map((a) => +(35 * a.health.delivery).toFixed(1)), itemStyle: { color: t.muted } },
              { type: "bar", stack: "h", name: "Platform (25)", data: rows.map((a) => +(25 * a.health.platform).toFixed(1)), itemStyle: { color: t.faint, borderRadius: [0, 3, 3, 0] },
                label: { show: true, position: "right", color: t.text, formatter: (p: { dataIndex: number }) => String(rows[p.dataIndex].health.score) } },
            ],
          };
        }} />
      </Card>
      <Card title="What each part measures">
        <dl className="space-y-2.5 text-[13px]">
          <div><dt className="font-medium">Adoption, 40 points</dt><dd className="text-muted">Share of orders on the platform against 85%, and features in use out of {FEATURE_COUNT}.</dd></div>
          <div><dt className="font-medium">Delivery, 35 points</dt><dd className="text-muted">On time against 95%, and failed deliveries against 3%.</dd></div>
          <div><dt className="font-medium">Platform, 25 points</dt><dd className="text-muted">API errors against 0.1%, and uptime against 99.95%.</dd></div>
        </dl>
        <p className="mt-3 text-[11.5px] text-faint">A flag is raised on the evidence alone: under 60% adoption is underused; under 95% on time or more failures than the business case assumed is underperforming; API errors over 0.3% or uptime under 99.8% is a platform issue.</p>
      </Card>
      <Card className="lg:col-span-2" title="Accounts" sub="Illustrative accounts built on the three operators above, at different stages">
        <div className="overflow-x-auto">
          <table className="tnum w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-[11.5px] text-muted"><tr>
              <th className="py-2 pr-3">Account</th><th className="py-2 pr-3 text-right">Health</th><th className="py-2 pr-3 text-right">Adoption</th>
              <th className="py-2 pr-3 text-right">On time</th><th className="py-2 pr-3 text-right">Failed</th><th className="py-2 pr-3 text-right">API errors</th><th className="py-2 min-w-[280px]">Next workstream</th>
            </tr></thead>
            <tbody>{accounts.map((a) => <tr key={a.id} className="border-t border-border align-top">
              <td className="py-2.5 pr-3"><b className="font-medium">{a.label}</b>
                <span className="block text-[11.5px] text-faint">{a.stage} · sponsor: {a.sponsor} · renewal in {a.renewalMonths} months</span>
                <span className="mt-1 flex flex-wrap gap-1.5">{a.flags.map((f: string) => <span key={f} className="status-word" data-status={f === "Underused" ? "amber" : "red"}>{f}</span>)}</span></td>
              <td className="tile-figure py-2.5 pr-3 text-right text-[15px]">{a.health.score}</td>
              <td className="py-2.5 pr-3 text-right">{pct1(a.adoption)}<span className="block text-[11px] text-faint">{a.featuresUsed} of {FEATURE_COUNT} features</span></td>
              <td className="py-2.5 pr-3 text-right" style={{ color: a.onTime < 0.95 ? "var(--bad)" : undefined }}>{pct1(a.onTime)}</td>
              <td className="py-2.5 pr-3 text-right">{pct1(a.failure)}</td>
              <td className="py-2.5 pr-3 text-right" style={{ color: a.apiErrors > 0.003 ? "var(--bad)" : undefined }}>{(a.apiErrors * 100).toFixed(2)}%</td>
              <td className="py-2.5"><span className="text-muted">{a.underused}.</span> {a.next}.</td>
            </tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>

    <SectionTitle sub="The same onboarding, reviews and escalation for every GCC account, written down so the next hire runs it in weeks rather than months.">GCC operating model</SectionTitle>
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Onboarding sequence">
        <ol className="space-y-2.5 text-[13px]">{OPERATING_MODEL.onboarding.map((s) => <li key={s.when}><b className="block text-[11.5px] font-medium text-muted">{s.when}</b>{s.step}</li>)}</ol>
      </Card>
      <Card title="Review rhythm">
        <dl className="space-y-2.5 text-[13px]">{OPERATING_MODEL.reviews.map((r) => <div key={r.name}>
          <dt className="font-medium">{r.name} <span className="font-normal text-faint">· {r.who}</span></dt>
          <dd className="text-muted">{r.when}. {r.covers}.</dd></div>)}</dl>
      </Card>
      <Card title="Escalation path" sub="Proposed response times, agreed per account">
        <dl className="space-y-2.5 text-[13px]">{OPERATING_MODEL.escalation.map((e) => <div key={e.level}>
          <dt className="font-medium">Level {e.level}: {e.who}</dt>
          <dd className="text-muted">{e.trigger}. <span className="text-text">{e.respond}.</span></dd></div>)}</dl>
      </Card>
    </div>

    <SectionTitle sub="Where the product assumes conditions that do not hold in the GCC, turned into specific requests and ranked by the orders a day they touch across the book.">Requests to Product and Engineering</SectionTitle>
    <Card>
      <ol className="space-y-3">{requests.map((r, i) => {
        const max = requests[0].ordersDay;
        return <li key={r.title} className="grid gap-1 text-[13px] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center md:gap-4">
          <span><b className="font-medium">{i + 1}. {r.title}</b><span className="block text-[11.5px] text-muted">{r.why}{r.rule ? ` · rule: ${rule(r.rule)?.area}` : ""}</span></span>
          <span className="flex items-center gap-3">
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--panel-2)]"><span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(r.ordersDay / max) * 100}%` }} /></span>
            <span className="tile-figure w-40 shrink-0 text-right text-[13px]">{n(r.ordersDay)} orders/day</span>
          </span>
        </li>;
      })}</ol>
    </Card>
  </>;
}
