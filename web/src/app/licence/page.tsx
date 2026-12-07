"use client";

import { Chart, PALETTE, STATUS } from "@/components/chart";
import { regionWhere, useEngine, useSql } from "@/components/engine-provider";
import { Card, PageHeader, SectionTitle, Skeleton, EmptyRow, StatStrip } from "@/components/ui";
import { months } from "@/lib/chart-helpers";
import { GccCompliance } from "@/components/gcc-compliance";

const STATUS_COLOR: Record<string, string> = { Valid: PALETTE[1], Expiring: STATUS.warn, Expired: STATUS.bad, Unknown: "#DDE1EA" };

interface Gate { name: string; note: string; held: number | null; heldWord: string; rest: { word: string; n: number; tone: string }[] }

/** One gate: how many vehicles it holds (the headline) and where the rest stand. Counts only, never a score. */
function GateTile({ gate }: { gate: Gate }) {
  const { held, rest } = gate;
  const total = held === null ? 0 : held + rest.reduce((s, r) => s + r.n, 0);
  return (
    <Card title={gate.name} className="licence-gate">
      {held === null ? <Skeleton height={96} /> : (
        <>
          <p className="tile-figure text-[30px]" style={{ color: held > 0 ? "var(--bad)" : undefined }}>
            {held.toLocaleString()}
            <span className="licence-word" style={{ color: held > 0 ? "var(--bad)" : "var(--muted)" }}>{gate.heldWord}</span>
          </p>
          <p className="mt-1 text-[12px] text-muted"><span className="tnum">{total.toLocaleString()}</span> checked · {gate.note}</p>
          {total > 0 && (
            <div className="licence-track mt-3" role="img" aria-label={`${held} ${gate.heldWord}, ${rest.map((r) => `${r.n} ${r.word}`).join(", ")}`}>
              {[{ n: held, tone: "var(--bad)" }, ...rest].map((s, i) => s.n > 0 && <span key={i} style={{ flexGrow: s.n, background: s.tone }} />)}
            </div>
          )}
          <ul className="licence-rows mt-3">
            {rest.map((r) => (
              <li key={r.word} data-zero={r.n === 0 || undefined}><span><i style={{ background: r.tone }} aria-hidden />{r.word}</span><b className="tnum">{r.n.toLocaleString()}</b></li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export default function LicencePage() {
  const { region } = useEngine();
  const w = regionWhere(region);
  const wa = regionWhere(region, "AND");
  const status = useSql<{ document: string; status: string; vehicles: number }>(
    `SELECT document, status, sum(vehicles)::INT AS vehicles FROM mart_compliance_status${w} GROUP BY 1, 2`);
  const docGate = useSql<{ active: number; held: number; unknown: number }>(`
    SELECT count(*)::INT AS active,
      count(*) FILTER (WHERE registration_status = 'Expired' OR insurance_status = 'Expired')::INT AS held,
      count(*) FILTER (WHERE NOT (coalesce(registration_status, '') = 'Expired' OR coalesce(insurance_status, '') = 'Expired')
        AND (coalesce(registration_status, 'Unknown') NOT IN ('Valid', 'Expiring') OR coalesce(insurance_status, 'Unknown') NOT IN ('Valid', 'Expiring')))::INT AS unknown
    FROM stg_vehicles WHERE is_active${wa}`);
  const gcc = useSql<{ status: string; vehicles: number }>(
    `SELECT status, count(*)::INT AS vehicles FROM mart_gcc_compliance WHERE country IS NOT NULL${wa} GROUP BY 1`);
  const cal = useSql<{ document: string; wk: string; vehicles: number }>(`SELECT document, wk, vehicles FROM mart_compliance_calendar ORDER BY wk`);
  const expiring = useSql<{ vehicle_id: string; region: string; document: string; status: string; days_left: number }>(`
    SELECT vehicle_id, region, document, status, days_left FROM mart_compliance_expiring${w} ORDER BY days_left LIMIT 50`);
  const fines = useSql<{ month_start: string; fine_type: string; fines: number }>(
    `SELECT month_start, fine_type, sum(fines)::INT AS fines FROM mart_fines_monthly${w} GROUP BY 1, 2 ORDER BY 1`);
  const offenders = useSql<{ vehicle_id: string; region: string; fines: number; amount: number; unpaid_amount: number }>(
    `SELECT vehicle_id, region, fines, amount, unpaid_amount FROM mart_fines_vehicle${w} ORDER BY fines DESC, amount DESC LIMIT 12`);
  const pm = useSql<{ powertrain: string; vehicles: number; overdue: number; due_soon: number }>(
    `SELECT powertrain, sum(vehicles)::INT AS vehicles, sum(overdue)::INT AS overdue, sum(due_soon)::INT AS due_soon FROM mart_pm_compliance${w} GROUP BY 1 ORDER BY 1`);
  const recall = useSql<{ campaign_id: string; region: string; week_no: number; cumulative_completion_pct: number }>(
    `SELECT * FROM mart_recall_curve${w} ORDER BY week_no`);

  const doc = (d: string, s: string) => status.data?.find((r) => r.document === d && r.status === s)?.vehicles ?? 0;
  const docTile = (d: string): Gate => ({
    name: d, note: "expired = grounded", heldWord: "expired", held: status.data ? doc(d, "Expired") : null,
    rest: [{ word: "Expiring", n: doc(d, "Expiring"), tone: "var(--warn)" }, { word: "Unknown", n: doc(d, "Unknown"), tone: "var(--faint)" },
      { word: "Valid", n: doc(d, "Valid"), tone: "var(--good)" }],
  });
  const pmSum = (k: "vehicles" | "overdue" | "due_soon") => pm.data?.reduce((s, r) => s + r[k], 0) ?? 0;
  const gccN = (s: string) => gcc.data?.find((r) => r.status === s)?.vehicles ?? 0;
  const gates: Gate[] = [
    docTile("Registration"), docTile("Insurance"),
    { name: "Preventive maintenance", note: "past service interval", heldWord: "overdue", held: pm.data ? pmSum("overdue") : null,
      rest: [{ word: "Due soon", n: pmSum("due_soon"), tone: "var(--warn)" }, { word: "On schedule", n: pmSum("vehicles") - pmSum("overdue") - pmSum("due_soon"), tone: "var(--good)" }] },
    { name: "GCC country rules", note: "GCC vehicles only", heldWord: "non-compliant", held: gcc.data ? gccN("Non-compliant") : null,
      rest: [{ word: "Evidence missing", n: gccN("Evidence missing"), tone: "var(--warn)" }, { word: "Expiring", n: gccN("Expiring"), tone: "var(--warn)" },
        { word: "Compliant", n: gccN("Compliant"), tone: "var(--good)" }] },
  ];
  const g = docGate.data?.[0];

  return (
    <>
      <PageHeader asOf eyebrow="The licence" title="A gate, not a score">
        Law 6: each gate is pass or fail, never averaged or traded. An expired vehicle is grounded until renewed (SOP-07).
      </PageHeader>

      <StatStrip items={[
        { label: "Active vehicles", value: g?.active },
        { label: "Clear on documents", value: g ? g.active - g.held - g.unknown : undefined, status: "green", note: "Registration and insurance not expired" },
        { label: "Held: expired document", value: g?.held, status: g && g.held > 0 ? "red" : "green", note: "Grounded until renewed" },
        { label: "Document status unknown", value: g?.unknown, status: g && g.unknown > 0 ? "amber" : "green", note: "No record of validity" },
      ]} />

      <div className="licence-grid licence-grid-4 mt-4">
        {gates.map((gt) => <GateTile key={gt.name} gate={gt} />)}
      </div>

      <details className="licence-how mt-3">
        <summary>How the gate works</summary>
        <ul>
          <li>Registration, insurance, preventive maintenance, recalls and country rules are separate gates. A vehicle passes only if it passes each one; they are never averaged or traded against speed or cost.</li>
          <li>An expired registration or insurance grounds the vehicle until it is renewed (SOP-07). Ground the expired ones today; book inspection capacity before a renewal wave.</li>
          <li>Each count above is a count of vehicles, not a score. &ldquo;Unknown&rdquo; means no record of validity is held; it is not treated as clear.</li>
          <li>GCC country rules are checked against the records held. The garage rechecks applicable evidence on the date of handover. Confirm requirements with the authority before acting.</li>
          <li>Every fine is a licence event: pay or dispute before the penalty date, and brief repeat offenders.</li>
        </ul>
      </details>

      <SectionTitle sub="Current state of each gate, then what comes due.">Documents and maintenance</SectionTitle>
      <div className="licence-grid licence-grid-2">
        <Card title="Registration and insurance" sub="Active vehicles by status" className="licence-card">
          {status.data ? <Chart height={240} option={() => {
            const docs = ["Registration", "Insurance"];
            return {
              tooltip: { trigger: "axis", axisPointer: { type: "shadow" } }, legend: {},
              grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
              xAxis: { type: "value" }, yAxis: { type: "category", data: docs },
              series: ["Valid", "Expiring", "Expired", "Unknown"].map((s) => ({
                name: s, type: "bar" as const, stack: "s", barWidth: "50%", itemStyle: { color: STATUS_COLOR[s] },
                data: docs.map((d) => status.data!.find((r) => r.document === d && r.status === s)?.vehicles ?? 0) })),
            };
          }} /> : <Skeleton height={240} />}
        </Card>
        <Card title="Preventive maintenance" sub="Share of vehicles, by powertrain" className="licence-card">
          {pm.data ? <Chart height={240} option={() => ({
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" } }, legend: {},
            grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
            xAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
            yAxis: { type: "category", data: pm.data!.map((r) => r.powertrain) },
            series: ([["On schedule", PALETTE[1], (r: NonNullable<typeof pm.data>[number]) => r.vehicles - r.overdue - r.due_soon],
              ["Due soon", STATUS.warn, (r: NonNullable<typeof pm.data>[number]) => r.due_soon],
              ["Overdue", STATUS.bad, (r: NonNullable<typeof pm.data>[number]) => r.overdue]] as const).map(([n, c, f]) => ({
              name: n, type: "bar" as const, stack: "p", barWidth: "55%", itemStyle: { color: c },
              data: pm.data!.map((r) => Number(((100 * f(r)) / r.vehicles).toFixed(1))) })),
          })} /> : <Skeleton height={240} />}
        </Card>
      </div>

      <div className="licence-grid licence-grid-2 mt-4">
        <Card title="Renewals due by week" sub="Book inspection capacity ahead" className="licence-card">
          {cal.data ? <Chart height={300} option={() => {
            const wks = [...new Set(cal.data!.map((r) => r.wk))].sort();
            return {
              tooltip: { trigger: "axis" }, legend: {}, grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
              xAxis: { type: "category", data: wks.map((x) => x.slice(5, 10)) }, yAxis: { type: "value" },
              series: ["Registration", "Insurance"].map((d, i) => ({ name: d, type: "bar" as const, stack: "c", itemStyle: { color: PALETTE[i] },
                data: wks.map((k) => cal.data!.find((r) => r.wk === k && r.document === d)?.vehicles ?? 0) })),
            };
          }} /> : <Skeleton height={300} />}
        </Card>
        <Card title="Expired or expiring next" sub="Most urgent first; ground the expired ones today" className="licence-card"
          right={expiring.data && <span className="text-[12px] text-faint tnum">{expiring.data.length}{expiring.data.length === 50 ? "+" : ""} rows</span>}>
          {expiring.data ? (
            <div className="licence-scroll">
              <table className="tnum w-full text-[12.5px]">
                <thead className="text-left text-faint"><tr><th className="py-1 font-medium">Vehicle</th><th className="font-medium">Region</th><th className="font-medium">Document</th><th className="font-medium">Status</th><th className="text-right font-medium">Days left</th></tr></thead>
                <tbody>{expiring.data.length === 0 && <EmptyRow cols={5}>No licences expire in the next 90 days.</EmptyRow>}{expiring.data.map((e) => (
                  <tr key={`${e.vehicle_id}${e.document}`} className="border-t border-border">
                    <td className="py-1.5 font-mono text-[12px]">{e.vehicle_id}</td><td>{e.region}</td><td>{e.document}</td>
                    <td className="font-medium" style={{ color: STATUS_COLOR[e.status] ?? "inherit" }}>{e.status}</td>
                    <td className="text-right font-medium" style={{ color: STATUS_COLOR[e.status] ?? "inherit" }}>{e.days_left}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <Skeleton height={300} />}
        </Card>
      </div>

      <GccCompliance />

      <SectionTitle sub="Pay or dispute before the penalty date; brief repeat offenders.">Fines</SectionTitle>
      <div className="licence-grid licence-grid-2">
        <Card title="Fines per month, by type" className="licence-card">
          {fines.data ? <Chart height={320} option={() => {
            const ms = months(fines.data!);
            const types = [...new Set(fines.data!.map((r) => r.fine_type))];
            return {
              tooltip: { trigger: "axis", axisPointer: { type: "shadow" } }, legend: { type: "scroll" },
              xAxis: { type: "category", data: ms.map((m) => m.slice(0, 7)) }, yAxis: { type: "value" },
              series: types.map((t, i) => ({ name: t, type: "bar" as const, stack: "f", itemStyle: { color: PALETTE[i] },
                data: ms.map((m) => fines.data!.find((r) => r.month_start === m && r.fine_type === t)?.fines ?? 0) })),
            };
          }} /> : <Skeleton height={320} />}
        </Card>
        <Card title="Repeat offenders" sub="Most fines first" className="licence-card">
          {offenders.data ? (
            <div className="licence-scroll">
              <table className="tnum w-full text-[12.5px]">
                <thead className="text-left text-faint"><tr><th className="py-1 font-medium">Vehicle</th><th className="font-medium">Region</th><th className="text-right font-medium">Fines</th><th className="text-right font-medium">Unpaid</th></tr></thead>
                <tbody>{offenders.data.length === 0 && <EmptyRow cols={4}>No repeat offenders in this period.</EmptyRow>}{offenders.data.map((o) => (
                  <tr key={o.vehicle_id} className="border-t border-border">
                    <td className="py-1.5 font-mono text-[12px]">{o.vehicle_id}</td><td>{o.region}</td><td className="text-right font-medium">{o.fines}</td>
                    <td className="text-right" style={{ color: o.unpaid_amount > 0 ? "var(--bad)" : "var(--muted)" }}>${Math.round(o.unpaid_amount).toLocaleString()}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : <Skeleton height={320} />}
        </Card>
      </div>

      <SectionTitle sub="Cumulative completion by week since launch; grey lines are each campaign and region (hover), blue is the median.">Recalls</SectionTitle>
      <Card>
        {recall.data ? <Chart height={300} option={(dark) => {
          const keys = [...new Set(recall.data!.map((r) => `${r.campaign_id} · ${r.region}`))].sort();
          const weeks = [...new Set(recall.data!.map((r) => r.week_no))].sort((a, b) => a - b);
          const med = weeks.map((w) => {
            const v = recall.data!.filter((r) => r.week_no === w).map((r) => r.cumulative_completion_pct).sort((a, b) => a - b);
            const m = v.length >> 1;
            return [w, v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2];
          });
          return {
            tooltip: { trigger: "item", valueFormatter: (v) => `${Number(v).toFixed(1)}%` }, legend: { data: ["Median campaign"] },
            xAxis: { type: "value", name: "weeks since launch", nameLocation: "middle", nameGap: 26 },
            yAxis: { type: "value", max: 100, axisLabel: { formatter: "{value}%" } },
            series: [...keys.map((k) => ({ name: k, type: "line" as const, symbol: "none", z: 1, lineStyle: { width: 1, color: dark ? "#3a4159" : "#d3d7e2" },
              emphasis: { focus: "series" as const, lineStyle: { width: 2, color: dark ? "#c9cde0" : "#2b3150" } },
              data: recall.data!.filter((r) => `${r.campaign_id} · ${r.region}` === k).map((r) => [r.week_no, r.cumulative_completion_pct]) })),
              { name: "Median campaign", type: "line" as const, symbol: "none", z: 3, lineStyle: { width: 2.25, color: dark ? "#4c82ff" : "#105bff" },
                itemStyle: { color: dark ? "#4c82ff" : "#105bff" }, data: med }],
          };
        }} /> : <Skeleton />}
      </Card>
    </>
  );
}
