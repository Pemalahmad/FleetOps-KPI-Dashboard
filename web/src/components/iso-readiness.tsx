"use client";

import { useEffect, useState } from "react";
import { dubaiToday, type IsoRecord } from "@/lib/iso-certification";
import { auditReadinessChecks, auditReadinessRecords } from "@/lib/iso-readiness";
import { teamClient, type TeamMember } from "@/lib/team-cases";

const FILE_PAGE = 400;
const RECORD_BATCH = 80;
const ISSUE_LABEL = { evidence: "Missing evidence", finding: "Open finding", certificate: "Certificate needs review" };

type EvidenceState = { scope: string; evidence: Set<string> | null; error: boolean };
function useReadinessEvidence(teamId: string, recordScope: string, revision: number) {
  const [state, setState] = useState<EvidenceState | null>(null);
  useEffect(() => {
    const client = teamClient;
    if (!client) return;
    const records = recordScope.split(",");
    let controller: AbortController | undefined;
    let current = true;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      const evidence = new Set<string>();
      for (let start = 0; start < records.length; start += RECORD_BATCH) {
        const batch = records.slice(start, start + RECORD_BATCH);
        for (let offset = 0; !signal.aborted; offset += FILE_PAGE) {
          const { data, error } = await client.from("fleet_iso_files").select("iso_id")
            .eq("team_id", teamId).in("iso_id", batch).not("committed_at", "is", null)
            .order("id").range(offset, offset + FILE_PAGE - 1).abortSignal(signal);
          if (!current || signal.aborted) return;
          if (error) {
            setState({ scope: recordScope, evidence: null, error: true });
            return;
          }
          for (const file of data) evidence.add(file.iso_id);
          if (data.length < FILE_PAGE) break;
        }
      }
      if (current && !signal.aborted) setState({ scope: recordScope, evidence, error: false });
    };
    void load();
    const interval = setInterval(load, 15_000);
    window.addEventListener("focus", load);
    return () => {
      current = false;
      controller?.abort();
      clearInterval(interval);
      window.removeEventListener("focus", load);
    };
  }, [teamId, recordScope, revision]);
  return state?.scope === recordScope ? state : null;
}

function Day({ date }: { date: string }) {
  const text = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "Asia/Dubai" }).format(new Date(date + "T12:00:00Z"));
  return <time className="tabular-nums" dateTime={date}>{text}</time>;
}

export function IsoReadiness({ audit, records, members, evidenceRevision, onOpen }: {
  audit: IsoRecord;
  records: IsoRecord[];
  members: TeamMember[];
  evidenceRevision: number;
  onOpen: (id: string) => void;
}) {
  const [showComplete, setShowComplete] = useState(false);
  const [reload, setReload] = useState(0);
  const related = auditReadinessRecords(audit, records);
  const recordScope = [audit.id, ...related.findings.map(({ id }) => id).sort(), ...(related.certificate ? [related.certificate.id] : [])].join(",");
  const state = useReadinessEvidence(audit.team_id, recordScope, evidenceRevision + reload);
  const checks = state?.evidence ? auditReadinessChecks(audit, related, state.evidence) : [];
  const open = checks.filter((item) => item.issues.length);
  const today = dubaiToday();
  const owner = (id: string) => members.find((member) => member.user_id === id)?.email ?? "Former team member";

  return <section className="my-4 border-y border-border py-4" aria-labelledby="iso-readiness-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 id="iso-readiness-title" className="font-semibold">Audit readiness checklist</h3>
        <p className="mt-1 text-sm text-muted">Audit on <Day date={audit.due_on!} /> · Evidence checks use finished uploads.</p>
      </div>
      {state?.evidence && checks.length > open.length && <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={showComplete} onChange={(event) => setShowComplete(event.target.checked)} /> Show completed checks
      </label>}
    </div>
    {state?.error ? <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <p role="alert" className="text-bad">Readiness could not be checked. Retry to confirm which evidence is on file.</p>
      <button className="ops-button" onClick={() => setReload((value) => value + 1)}>Retry readiness</button>
    </div> : !state?.evidence ? <p role="status" className="mt-3 text-sm text-muted">Checking audit readiness…</p> : <>
      <p role="status" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        <span className={open.length ? "font-medium" : "font-medium text-good"}>{open.length ? `Open actions ${open.length}` : "Checklist complete"}</span>
        <span className="text-muted">Missing evidence {open.filter(({ issues }) => issues.includes("evidence")).length}</span>
        <span className="text-muted">Open findings {open.filter(({ issues }) => issues.includes("finding")).length}</span>
        <span className="text-muted">Overdue {open.filter(({ dueOn }) => dueOn < today).length}</span>
      </p>
      <p className="mt-2 text-sm text-muted">Preparation is due the day before the audit. Earlier record deadlines apply.</p>
      {(showComplete || open.length > 0) && <ul className="mt-2 divide-y divide-border" aria-label="Audit readiness checks">
        {(showComplete ? checks : open).map((check) =>
          <li key={check.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0 break-words">
              <p className="text-sm font-medium">{check.title}</p>
              <p className="text-sm text-muted">{check.detail}</p>
              <p className={`mt-1 text-sm ${check.issues.length ? "text-warn" : "text-good"}`}>
                {check.issues.length ? check.issues.map((issue) => ISSUE_LABEL[issue]).join(" · ") : "Complete"}
              </p>
            </div>
            <dl className="min-w-0 break-words text-sm">
              <div><dt className="inline text-muted">Owner </dt><dd className="inline">{owner(check.ownerId)}</dd></div>
              <div>
                <dt className="inline text-muted">Action due </dt>
                <dd className={`inline ${check.issues.length && check.dueOn < today ? "text-bad" : ""}`}>
                  <Day date={check.dueOn} />{check.issues.length > 0 && (check.dueOn < today ? " · Overdue" : check.dueOn === today ? " · Due today" : "")}
                </dd>
              </div>
              {check.findingDueOn && <div><dt className="inline text-muted">Finding deadline </dt><dd className="inline"><Day date={check.findingDueOn} /></dd></div>}
            </dl>
            {check.record.id !== audit.id && <button type="button" className="ops-button justify-self-start"
              aria-label={`Open ${check.record.title} for ${check.title}`} onClick={() => onOpen(check.record.id)}>Open record</button>}
            {check.id === "audit-evidence" && <button type="button" className="ops-button justify-self-start"
              onClick={() => document.getElementById("iso-record-evidence")?.focus()}>Open evidence</button>}
          </li>)}
      </ul>}
    </>}
  </section>;
}
