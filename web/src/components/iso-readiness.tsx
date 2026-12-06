"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui";
import { useTeam } from "@/components/team-provider";
import { dubaiToday, type IsoRecord } from "@/lib/iso-certification";
import { ISO_READINESS_LEAD_DAYS, readinessDetail, readinessIssues, readinessKey, readinessTiming, readinessTitle, type ReadinessCheck } from "@/lib/iso-readiness";
import { teamClient, type TeamMember } from "@/lib/team-cases";

const PAGE_SIZE = 400;
const COMMAND_PAGE = 8;
type ReadinessState = { scope: string; checks: ReadinessCheck[] | null; error: boolean };

function useIsoActions(teamId: string, user: string, auditId = "", revision = 0) {
  const scope = teamId && user ? [teamId,user,auditId].join("/") : "";
  const [state,setState] = useState<ReadinessState | null>(null);
  useEffect(() => {
    const client = teamClient;
    if (!client || !scope) return;
    let controller: AbortController | undefined;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      const checks: ReadinessCheck[] = [];
      const today = dubaiToday();
      const cutoff = new Date(Date.parse(today) + ISO_READINESS_LEAD_DAYS * 86_400_000).toISOString().slice(0,10);
      for (let offset = 0; !signal.aborted; offset += PAGE_SIZE) {
        const query = client.from("fleet_iso_readiness").select("*").eq("team_id",teamId);
        const filtered = auditId ? query.eq("audit_id",auditId) : query.eq("is_open",true).lte("due_on",cutoff);
        const { data,error } = await filtered.order("due_on").order("audit_id").order("check_type").order("record_id")
          .range(offset,offset + PAGE_SIZE - 1).abortSignal(signal);
        if (signal.aborted) return;
        if (error) {
          setState({ scope, checks: null, error: true });
          return;
        }
        checks.push(...data);
        if (data.length < PAGE_SIZE) break;
      }
      if (!signal.aborted) setState({ scope, checks, error: false });
    };
    void load();
    const interval = setInterval(load,15_000);
    window.addEventListener("focus",load);
    return () => {
      controller?.abort();
      clearInterval(interval);
      window.removeEventListener("focus",load);
    };
  },[scope,teamId,auditId,revision]);
  return state?.scope === scope ? state : null;
}

function Day({ date }: { date: string }) {
  const text = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "Asia/Dubai" }).format(new Date(date + "T12:00:00Z"));
  return <time className="tabular-nums" dateTime={date}>{text}</time>;
}

const memberName = (members: TeamMember[], id: string) => members.find((member) => member.user_id === id)?.email ?? "Former team member";

function ActionDue({ check, today }: { check: ReadinessCheck; today: string }) {
  const timing = readinessTiming(check,today);
  return <div><dt className="inline text-muted">Action due </dt>
    <dd className={`inline ${check.is_open && timing === "Overdue" ? "text-bad" : ""}`}>
      <Day date={check.due_on} />{check.is_open && timing !== "Upcoming" && " · " + timing}
    </dd></div>;
}

export function IsoReadiness({ audit, members, evidenceRevision, onOpen }: {
  audit: IsoRecord;
  members: TeamMember[];
  evidenceRevision: number;
  onOpen: (id: string) => void;
}) {
  const { session } = useTeam();
  const [showComplete,setShowComplete] = useState(false);
  const [reload,setReload] = useState(0);
  const state = useIsoActions(audit.team_id,session?.user.id ?? "",audit.id,evidenceRevision + reload);
  const checks = state?.checks ?? [];
  const open = checks.filter((check) => check.is_open);
  const today = dubaiToday();

  return <section className="my-4 border-y border-border py-4" aria-labelledby="iso-readiness-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 id="iso-readiness-title" className="font-semibold">Audit readiness checklist</h3>
        <p className="mt-1 text-sm text-muted">Audit on <Day date={audit.due_on!} /> · Evidence checks use finished uploads.</p>
      </div>
      {checks.length > open.length && <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={showComplete} onChange={(event) => setShowComplete(event.target.checked)} /> Show completed checks
      </label>}
    </div>
    {state?.error ? <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <p role="alert" className="text-bad">Readiness could not be checked.</p>
      <button className="ops-button" onClick={() => setReload((value) => value + 1)}>Retry readiness</button>
    </div> : !state?.checks ? <p role="status" className="mt-3 text-sm text-muted">Checking audit readiness…</p>
      : !checks.length ? <p role="status" className="mt-3 text-sm text-muted">This audit has no scheduled readiness checks.</p> : <>
      <p role="status" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        <span className={open.length ? "font-medium" : "font-medium text-good"}>{open.length ? `Open actions ${open.length}` : "Checklist complete"}</span>
        <span className="text-muted">Missing evidence {open.filter((check) => check.missing_evidence).length}</span>
        <span className="text-muted">Open findings {open.filter((check) => check.open_finding).length}</span>
        <span className="text-muted">Overdue {open.filter((check) => check.due_on < today).length}</span>
      </p>
      <p className="mt-2 text-sm text-muted">Preparation is due the day before the audit. Earlier record deadlines apply.</p>
      {(showComplete || open.length > 0) && <ul className="mt-2 divide-y divide-border" aria-label="Audit readiness checks">
        {(showComplete ? [...open,...checks.filter((check) => !check.is_open)] : open).map((check) =>
          <li key={readinessKey(check)} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0 break-words">
              <p className="text-sm font-medium">{readinessTitle(check)}</p>
              <p className="text-sm text-muted">{readinessDetail(check)}</p>
              <p className={`mt-1 text-sm ${check.is_open ? "text-warn" : "text-good"}`}>{readinessIssues(check) || "Complete"}</p>
            </div>
            <dl className="min-w-0 break-words text-sm">
              <div><dt className="inline text-muted">Owner </dt><dd className="inline">{memberName(members,check.owner_id)}</dd></div>
              <ActionDue check={check} today={today} />
              {check.finding_due_on && <div><dt className="inline text-muted">Finding deadline </dt><dd className="inline"><Day date={check.finding_due_on} /></dd></div>}
            </dl>
            {check.record_id !== audit.id && <button type="button" className="ops-button justify-self-start"
              aria-label={`Open ${check.record_title} for ${readinessTitle(check)}`} onClick={() => onOpen(check.record_id)}>Open record</button>}
            {check.check_type === "audit_evidence" && <button type="button" className="ops-button justify-self-start"
              onClick={() => document.getElementById("iso-record-evidence")?.focus()}>Open evidence</button>}
          </li>)}
      </ul>}
    </>}
  </section>;
}

export function DailyIsoActions() {
  const team = useTeam();
  const [reload,setReload] = useState(0);
  const state = useIsoActions(team.teamId,team.session?.user.id ?? "","",reload);
  const [visible,setVisible] = useState(COMMAND_PAGE);
  if (!team.session || !team.teamId) return null;

  const checks = state?.checks ?? [];
  const today = dubaiToday();
  const overdue = checks.filter((check) => check.due_on < today).length;
  return <section className="my-4" aria-labelledby="daily-iso-title">
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="daily-iso-title" className="text-lg font-semibold">ISO audit actions</h2>
          <p className="mt-1 text-sm text-muted">Upcoming reminders and manager escalations for scheduled audits.</p></div>
        <label className="garage-field min-w-0">Audit team<select className="ops-input min-h-11 max-w-full"
          value={team.teamId} onChange={(event) => { team.selectTeam(event.target.value); setVisible(COMMAND_PAGE); }}>
          {team.teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
      </div>
      {state?.error ? <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <p role="alert" className="text-bad">Audit actions could not be loaded.</p>
        <button className="ops-button" onClick={() => setReload((count) => count + 1)}>Retry audit actions</button>
      </div>
        : !state?.checks ? <p role="status" className="mt-3 text-sm text-muted">Loading audit actions…</p>
        : checks.length === 0 ? <p role="status" className="mt-3 text-sm text-muted">No open audit actions due in the next {ISO_READINESS_LEAD_DAYS} days.</p>
        : <>
          <p role="status" className="mt-3 flex flex-wrap gap-x-4 text-sm tabular-nums">
            <span className={overdue ? "font-medium text-bad" : "text-muted"}>Overdue {overdue}</span>
            <span className="text-muted">Due within {ISO_READINESS_LEAD_DAYS} days {checks.length - overdue}</span>
          </p>
          <ul aria-label="ISO audit action queue" className="mt-2 divide-y divide-border">
            {checks.slice(0,visible).map((check) =>
              <li key={readinessKey(check)} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0 break-words"><p className="text-sm font-medium">{readinessTitle(check)}</p>
                  <p className="text-sm text-muted">{check.audit_title} · Audit <Day date={check.audit_due_on} /></p>
                  <p className="mt-1 text-sm text-warn">{readinessIssues(check)}</p></div>
                <dl className="min-w-0 break-words text-sm">
                  <div><dt className="inline text-muted">Owner </dt><dd className="inline">{memberName(team.members,check.owner_id)}</dd></div>
                  <div><dt className="inline text-muted">Manager </dt><dd className="inline">{memberName(team.members,check.manager_id)}</dd></div>
                  {check.audit_manager_id !== check.manager_id && <div><dt className="inline text-muted">Audit manager </dt>
                    <dd className="inline">{memberName(team.members,check.audit_manager_id)}</dd></div>}
                  <ActionDue check={check} today={today} />
                </dl>
                <Link className="ops-button justify-self-start" href={`/ehs/#${check.audit_id}`} aria-label={`Open ${check.audit_title} for ${readinessTitle(check)}`}>Open audit</Link>
              </li>)}
          </ul>
          {checks.length > visible && <button className="ops-button mt-3" onClick={() => setVisible((count) => count + COMMAND_PAGE)}>Show more audit actions</button>}
        </>}
    </Card>
  </section>;
}
