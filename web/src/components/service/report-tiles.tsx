"use client";
import type { ReactNode } from "react";
import { Chart, PALETTE, STATUS } from "@/components/chart";
import { Card, STATUS_WORD, attention, type Rag } from "@/components/ui";
import { money } from "@/components/service/fields";
import { PAY_TYPES, STAGES, needsClaim, payLabel, type PayType, type ServiceOrder, type ServiceReport as Report, type ServiceState } from "@/lib/service";

export const PAY_TONE: Record<PayType, string> = { customer: PALETTE[0], warranty: PALETTE[3], recall: STATUS.warn, retrofit: PALETTE[2] };
/** Technician efficiency (estimated ÷ logged hours) below this is flagged; see docs/SERVICE_BOARD.md. */
export const EFFICIENCY_FLOOR = 0.85;
/** On hold is a watch signal once it passes this share of open orders. */
const HOLD_SHARE_WATCH = 0.25;

const num = (v: number, d = 0) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const effRag = (e: number | null): Rag => (e !== null && e < EFFICIENCY_FLOOR ? "red" : null);

/** The card's headline figure with its unit, status word and what it means. */
function Lead({ value, unit, status, note }: { value: ReactNode; unit?: string; status?: Rag; note?: ReactNode }) {
  return (
    <div className="mb-3">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="tile-figure text-[30px]" style={{ color: status ? attention(status) : undefined }}>{value}</span>
        {unit && <span className="text-[13px] text-muted">{unit}</span>}
        {status && status !== "green" && <span className="status-word text-[12.5px]" data-status={status}>{STATUS_WORD[status]}</span>}
      </p>
      {note && <p className="mt-1 text-[12.5px] text-muted">{note}</p>}
    </div>
  );
}

const tileCls = "svc-tile h-full";

export function StageTile({ report }: { report: Report }) {
  return (
    <Card className={tileCls} title="Open orders" sub="Every order not yet delivered, by stage">
      <Lead value={num(report.open)} note={`${num(report.byStage.delivered)} delivered in total`} />
      <Chart height={200} option={() => ({
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" } }, grid: { left: 8, right: 16, top: 4, bottom: 4, containLabel: true },
        xAxis: { type: "value", minInterval: 1 }, yAxis: { type: "category", inverse: true, data: STAGES.map((s) => s.label) },
        series: [{ type: "bar", barWidth: "55%", data: STAGES.map((s) => ({ value: report.byStage[s.id], itemStyle: { color: s.id === "on_hold" ? STATUS.warn : PALETTE[0] } })) }],
      })} />
    </Card>
  );
}

export function HoldTile({ report }: { report: Report }) {
  const status: Rag = report.onHold > report.open * HOLD_SHARE_WATCH ? "amber" : null;
  const max = Math.max(1, ...report.holdReasons.map((h) => h.orders));
  return (
    <Card className={tileCls} title="On hold" sub="Orders waiting, and what they wait for">
      <Lead value={num(report.onHold)} status={status} note={`of ${num(report.open)} open orders`} />
      <ul className="svc-scroll space-y-2 text-[13px]" aria-label="Why orders are on hold">
        {report.holdReasons.length === 0 && <li className="text-muted">Nothing on hold.</li>}
        {report.holdReasons.map((h) => (
          <li key={h.reason}>
            <span className="flex justify-between gap-3"><span className="min-w-0 truncate">{h.reason}</span><span className="tnum font-medium">{h.orders}</span></span>
            <span className="svc-track mt-1 block" aria-hidden><span style={{ width: `${(h.orders / max) * 100}%`, background: STATUS.warn }} /></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ClaimsTile({ report, state, onOpen }: { report: Report; state: ServiceState; onOpen: (id: string) => void }) {
  const due = state.orders.filter((o) => o.stage === "diagnosis" && o.lines.some((l) => needsClaim(l.payType) && !l.claimRef.trim()));
  return (
    <Card className={tileCls} title="Claim numbers due" sub="Warranty, recall and retrofit lines at Diagnosis without a claim or campaign number">
      <Lead value={num(report.claimsMissingRef)} unit={report.claimsMissingRef === 1 ? "line" : "lines"} status={report.claimsMissingRef ? "amber" : null}
        note={due.length ? `on ${due.length} order${due.length === 1 ? "" : "s"}; completion waits for them` : "Every claim line at Diagnosis has its number."} />
      {due.length > 0 && (
        <ul className="svc-scroll space-y-1.5">
          {due.map((o: ServiceOrder) => (
            <li key={o.id}>
              <button onClick={() => onOpen(o.id)} className="flex w-full min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3 py-1.5 text-left text-[12.5px] transition hover:border-accent focus-visible:ring-2 focus-visible:ring-[var(--accent)] md:min-h-0">
                <span className="min-w-0"><span className="font-mono text-[12.5px] font-medium">{o.plate}</span> <span className="text-muted">· {o.vehicleLabel}</span></span>
                <span className="shrink-0 text-[11.5px] text-muted">{[...new Set(o.lines.filter((l) => needsClaim(l.payType) && !l.claimRef.trim()).map((l) => payLabel(l.payType)))].join(", ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TechniciansTile({ report }: { report: Report }) {
  const logged = report.technicians.reduce((s, t) => s + t.hours, 0);
  const team = logged > 0 ? report.technicians.reduce((s, t) => s + t.estimated, 0) / logged : null;
  const rated = report.technicians.filter((t) => t.efficiency !== null);
  return (
    <Card className={tileCls} title="Technician efficiency" sub="Estimated ÷ logged hours on the same work">
      <Lead value={team === null ? "–" : num(team * 100)} unit={team === null ? undefined : "%"} status={effRag(team)}
        note={`Below ${num(EFFICIENCY_FLOOR * 100)} % is flagged · ${num(logged, 1)} h logged`} />
      {rated.length > 0 && (
        <Chart height={Math.max(120, rated.length * 24 + 36)} option={() => ({
          tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => `${v} %` }, grid: { left: 8, right: 24, top: 18, bottom: 4, containLabel: true },
          xAxis: { type: "value", min: 0 }, yAxis: { type: "category", inverse: true, data: rated.map((t) => t.tech) },
          series: [{ type: "bar", barWidth: "55%", data: rated.map((t) => ({ value: Math.round(t.efficiency! * 100), itemStyle: { color: effRag(t.efficiency) ? STATUS.bad : PALETTE[0] } })),
            markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", color: STATUS.neutral }, label: { formatter: `${num(EFFICIENCY_FLOOR * 100)} %`, position: "start" }, data: [{ xAxis: EFFICIENCY_FLOOR * 100 }] } }],
        })} />
      )}
      <div className="svc-scroll mt-2" tabIndex={0} role="region" aria-label="Technician hours">
        <table className="tnum w-full text-[12.5px]">
          <thead className="svc-sticky text-left text-faint"><tr><th className="py-1 font-medium">Technician</th><th className="text-right font-medium">Logged</th><th className="text-right font-medium">Estimated</th><th className="text-right font-medium">Efficiency</th><th className="text-right font-medium">Open</th></tr></thead>
          <tbody>{report.technicians.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-muted">No hours logged yet.</td></tr>}
            {report.technicians.map((t) => {
              const r = effRag(t.efficiency);
              return (
                <tr key={t.tech} className="border-t border-border"><td className="py-1.5">{t.tech}</td><td className="text-right">{t.hours.toFixed(1)} h</td><td className="text-right">{t.estimated.toFixed(1)} h</td>
                  <td className="text-right" style={{ color: attention(r) }}>{t.efficiency === null ? "—" : `${(t.efficiency * 100).toFixed(0)}%`}{r && <span className="status-word" data-status={r}> · slow</span>}</td><td className="text-right">{t.open}</td></tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function ChargesTile({ report }: { report: Report }) {
  return (
    <Card className={tileCls} title="Customer-pay revenue" sub="Delivered orders; the chart shows charges on all orders by pay type">
      <Lead value={money(report.customerRevenue)} note={`${num(report.pay.reduce((s, p) => s + p.lines, 0))} work lines across ${PAY_TYPES.length} pay types`} />
      <Chart height={220} option={() => ({
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => money(Number(v)) }, grid: { left: 8, right: 16, top: 12, bottom: 4, containLabel: true },
        xAxis: { type: "category", data: report.pay.map((p) => payLabel(p.payType)), axisLabel: { interval: 0 } }, yAxis: { type: "value" },
        series: [{ type: "bar", barWidth: "45%", data: report.pay.map((p) => ({ value: Math.round(p.total), itemStyle: { color: PAY_TONE[p.payType] } })) }],
      })} />
    </Card>
  );
}

export function ThroughputTile({ report, state, now }: { report: Report; state: ServiceState; now: string }) {
  // Same window as serviceReport's deliveredLast7: delivered within 7 × 24 h of now, bucketed by days ago.
  const days = Array.from({ length: 7 }, () => 0), t = Date.parse(now);
  for (const o of state.orders) {
    if (o.stage !== "delivered") continue;
    const ago = (t - Date.parse(o.history.at(-1)!.at)) / 864e5;
    if (ago >= 0 && ago <= 7) days[Math.min(6, Math.floor(ago))] += 1;
  }
  const labels = days.map((_, i) => new Date(t - (6 - i) * 864e5).toLocaleDateString(undefined, { weekday: "short" }));
  return (
    <Card className={tileCls} title="Delivered, last 7 days" sub="Orders handed back, by day">
      <Lead value={num(report.deliveredLast7)}
        note={report.avgDwellHours === null ? "No delivered order has an arrival time yet" : <>Average time in workshop <span className="tnum font-medium text-text">{num(report.avgDwellHours, 1)} h</span> (arrival to delivery)</>} />
      <Chart height={200} option={() => ({
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" } }, grid: { left: 8, right: 16, top: 12, bottom: 4, containLabel: true },
        xAxis: { type: "category", data: labels }, yAxis: { type: "value", minInterval: 1 },
        series: [{ type: "bar", barWidth: "45%", data: [...days].reverse().map((v, i) => ({ value: v, itemStyle: { color: i === 6 ? PALETTE[0] : PALETTE[1] } })) }],
      })} />
    </Card>
  );
}
