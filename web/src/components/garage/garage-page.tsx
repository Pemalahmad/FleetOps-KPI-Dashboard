"use client";

import Link from "next/link";
import { DailyIsoActions } from "@/components/iso-readiness";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bell, CheckCircle, Flag, MagnifyingGlass, ShieldCheck, Trophy, Warning, X } from "@phosphor-icons/react";
import { useEngine, useSql } from "../engine-provider";
import { AsOf, Card, Skeleton } from "../ui";
import { buildAlerts, deriveVehicle, LANES, localDate, vehicleLabel, type GarageAlert, type GarageContext, type GarageLane, type GarageRow, type GarageVehicle } from "@/lib/garage";
import { GARAGE_SQL } from "@/lib/garage-query";
import { GarageCar } from "./car";

/** Refresh active deadlines, including after a backgrounded tab is reopened. */
function useGarageClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return now;
}
import dynamic from "next/dynamic";
// The 3D floor is the heaviest part of the page: load it only when it scrolls into view.
const Garage3D = dynamic(() => import("./garage-3d").then((m) => m.Garage3D), { ssr: false, loading: () => <div className="garage-3d-placeholder" aria-hidden="true" /> });
import { useCarStyles } from "./use-car-styles";
import { IncidentDialog } from "./incident-dialog";
import { VehicleDialog } from "./vehicle-dialog";
import { useGarageOperations } from "./use-garage";
import { LivePanel } from "../live";
import Button from "../arc/button";
import { DailyCommandBoard } from "./command-board";
import { complianceReminders, setComplianceReminderOwner } from "@/lib/garage-command";
import { ESCALATION_DOCUMENTS_SQL, reconcileEscalations, type ComplianceEscalation, type EscalationDocumentMatch } from "@/lib/garage-escalations";
import type { SavedDocument } from "@/lib/workspace";
import { EscalationDialog } from "./escalation-dialog";

const EMPTY: GarageRow[] = [];
const NO_UPLOADS: SavedDocument[] = [];
const NO_ESCALATIONS: ComplianceEscalation[] = [];
const NUM = new Intl.NumberFormat("en");
const PAGE_SIZE = 10;
/** Select value for vehicles whose field is blank in the loaded report. */
const NOT_RECORDED = "__not_recorded__";
type FacetKey = "make" | "registration_class" | "gcc_country";
/** Queue filters, each read from an existing GARAGE_SQL column. Vehicle type is the GCC registration-card class. */
const FACETS: { key: FacetKey; label: string; all: string }[] = [
  { key: "make", label: "Brand", all: "All brands" },
  { key: "registration_class", label: "Vehicle type", all: "All vehicle types" },
  { key: "gcc_country", label: "Country", all: "All countries" },
];
const NO_FACETS: Record<FacetKey, string> = { make: "", registration_class: "", gcc_country: "" };
const facetValue = (v: GarageVehicle, key: FacetKey) => v.row[key]?.trim() || NOT_RECORDED;
const PRIORITY: Record<GarageLane, number> = { incident: 0, renewal: 1, repair: 2, dispatch: 3, verify: 4, road: 5 };

export function GaragePage() {
  const engine = useEngine(), operations = useGarageOperations(), carStyles = useCarStyles();
  const source = useSql<GarageRow>(GARAGE_SQL);
  const reminderSettings = useSql<{ days: number }>("SELECT CAST(cfg_num('expiring_window_days') AS INTEGER) AS days");
  const [selectedId, setSelectedId] = useState<string | null>(null), [incidentFor, setIncidentFor] = useState<string | null | undefined>(undefined);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState(false), [search, setSearch] = useState(""), [filter, setFilter] = useState<GarageLane | "all">("all"), [page, setPage] = useState(0);
  const [facets, setFacets] = useState(NO_FACETS);
  const [alertKind, setAlertKind] = useState<GarageAlert["priority"] | "all">("all"), [alertPage, setAlertPage] = useState(0);
  const now = useGarageClock();
  const today = localDate(new Date(now));
  const context = useMemo<GarageContext>(() => ({
    snapshot: engine.log?.snapshot ?? "", today, demo: engine.dataset === "demo", operations: engine.log?.mode === "operations",
    recallCoverage: ["recalls", "recall_vehicles", "work_orders"].every((table) => engine.log?.loads.some((l) => l.table === table && l.source)),
  }), [engine.log, engine.dataset, today]);
  const all = useMemo(() => (source.data ?? EMPTY).map((row) => deriveVehicle(row, operations.state, context)), [source.data, operations.state, context]);
  const effectiveDate = context.demo ? context.snapshot.slice(0, 10) : today;
  const overdue = useMemo(() => complianceReminders(all, operations.state.reminderOwners, effectiveDate, 0)
    .filter((item) => item.status === "Overdue"), [all, operations.state.reminderOwners, effectiveDate]);
  const cases = operations.state.complianceEscalations ?? NO_ESCALATIONS;
  const vaultDocs = engine.dataset === "mine" ? engine.workspace?.documents ?? NO_UPLOADS : NO_UPLOADS;
  const shouldVerifyDocuments = cases.length > 0 && vaultDocs.some((item) => item.confirmed);
  const caseDocuments = useSql<EscalationDocumentMatch>(shouldVerifyDocuments ? ESCALATION_DOCUMENTS_SQL : null);
  const { change, saving, error } = operations;
  useEffect(() => {
    if (engine.status !== "ready" || !source.data || saving || error || !effectiveDate || (shouldVerifyDocuments && !caseDocuments.data)) return;
    const inputs = { vehicles: all, reminders: overdue, documents: vaultDocs, matches: caseDocuments.data ?? [],
      today: effectiveDate, snapshot: context.snapshot.slice(0, 10), at: new Date().toISOString() };
    if (reconcileEscalations(operations.state, inputs) !== operations.state) {
      void change((state) => reconcileEscalations(state, inputs));
    }
  }, [engine.status, source.data, saving, error, effectiveDate, all, overdue, vaultDocs, shouldVerifyDocuments, caseDocuments.data,
    context.snapshot, operations.state, change]);
  const vehicles = useMemo(() => all.filter((v) => !engine.region || v.row.region === engine.region), [all, engine.region]);
  const visibleCases = useMemo(() => cases.filter((item) => !engine.region || item.region === engine.region), [cases, engine.region]);
  const selectedCase = visibleCases.find((item) => item.id === selectedCaseId);
  const groups = useMemo(() => Object.fromEntries(LANES.map((l) => [l.id, vehicles.filter((v) => v.lane === l.id)])) as Record<GarageLane, GarageVehicle[]>, [vehicles]);
  const alerts = useMemo(() => buildAlerts(vehicles, now), [vehicles, now]);
  const acknowledged = useMemo(() => new Set(operations.state.acknowledged), [operations.state.acknowledged]);
  const unread = alerts.filter((a) => !acknowledged.has(a.id)).length;
  const critical = alerts.filter((a) => a.priority === "critical").length;
  const filteredAlerts = useMemo(() => alerts.filter((a) => alertKind === "all" || a.priority === alertKind)
    .sort((a, b) => Number(acknowledged.has(a.id)) - Number(acknowledged.has(b.id))), [alerts, acknowledged, alertKind]);
  const alertPages = Math.max(1, Math.ceil(filteredAlerts.length / 50));
  const safeAlertPage = Math.min(alertPage, alertPages - 1);
  const visibleAlerts = filteredAlerts.slice(safeAlertPage * 50, (safeAlertPage + 1) * 50);
  const facetOptions = useMemo(() => Object.fromEntries(FACETS.map(({ key }) => {
    const values = [...new Set(vehicles.map((v) => facetValue(v, key)))];
    return [key, values.filter((x) => x !== NOT_RECORDED).sort((a, b) => a.localeCompare(b)).concat(values.includes(NOT_RECORDED) ? [NOT_RECORDED] : [])];
  })) as Record<FacetKey, string[]>, [vehicles]);
  // A choice that no longer exists in this region counts as "All", so a region switch never empties the queue silently.
  const activeFacets = useMemo(() => Object.fromEntries(FACETS.map(({ key }) =>
    [key, facetOptions[key].includes(facets[key]) ? facets[key] : ""])) as Record<FacetKey, string>, [facetOptions, facets]);
  const faceted = useMemo(() => vehicles.filter((v) => FACETS.every(({ key }) => !activeFacets[key] || facetValue(v, key) === activeFacets[key])),
    [vehicles, activeFacets]);
  const laneCounts = useMemo(() => Object.fromEntries(LANES.map((l) => [l.id, faceted.filter((v) => v.lane === l.id).length])) as Record<GarageLane, number>, [faceted]);
  const facetsActive = FACETS.some(({ key }) => activeFacets[key]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faceted.filter((v) => (filter === "all" || v.lane === filter) &&
      (!q || [v.row.vehicle_id, v.row.plate_number, v.row.make, v.row.model, v.row.home_site_name].some((s) => s?.toLowerCase().includes(q))))
      .sort((a, b) => PRIORITY[a.lane] - PRIORITY[b.lane] || vehicleLabel(a.row).localeCompare(vehicleLabel(b.row)));
  }, [faceted, search, filter]);
  const safePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const selected = selectedId ? vehicles.find((v) => v.row.vehicle_id === selectedId) : null;
  const ready = (engine.status === "ready" || !!engine.preview) && source.data !== null;   // saved demo results count while the engine loads
  const practice = context.demo && engine.status === "ready" ? groups.road.find((v) => v.row.gcc_country_code === "AE") : undefined;
  const ids = useMemo(() => new Set(vehicles.map((v) => v.row.vehicle_id)), [vehicles]);
  const handovers = operations.state.handovers.filter((h) => ids.has(h.vehicleId));
  const doneToday = handovers.filter((h) => localDate(new Date(h.at)) === today).length;
  const xp = handovers.length * 50;
  const level = crewLevel(handovers.length);
  const roadPct = vehicles.length ? Math.round((100 * groups.road.length) / vehicles.length) : 0;
  const badges = [
    { label: "First handover", earned: handovers.length >= 1, hint: "Record one reviewed handover" },
    { label: "Five clean", earned: handovers.length >= 5, hint: "Record five reviewed handovers" },
    { label: "Recovery done", earned: handovers.some((h) => h.incidentIds.length > 0), hint: "Hand over a vehicle after accident recovery" },
    { label: "Desk clear", earned: vehicles.length > 0 && groups.renewal.length === 0, hint: "No vehicle waiting at the renewal desk" },
    { label: "No critical", earned: vehicles.length > 0 && critical === 0, hint: "No critical safety or compliance alert" },
  ];
  const filterQueue = (lane: GarageLane | "all") => {
    setFilter(lane); setPage(0);
    document.getElementById("garage-queue")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const openVehicle = (id: string) => { setSelectedId(id); setNotifications(false); };
  const markRead = async (items: GarageAlert[]) => {
    await operations.change((s) => ({ ...s, acknowledged: [...new Set([...s.acknowledged, ...items.map((a) => a.id)])] }));
  };
  return <>
    <header className="garage-header">
      <div><h1 className="page-title">Daily command</h1><AsOf /></div>
      <div className="flex flex-wrap gap-2">
        <button className="ops-button" disabled={!ready} onClick={() => setNotifications(true)}><Bell size={17} /> Alerts <span className="garage-count">{unread > 99 ? "99+" : unread}</span></button>
        <Button className="arc-accent" size="lg" disabled={!ready || !vehicles.length} onClick={() => setIncidentFor(null)}><Warning size={17} /> Report accident</Button>
      </div>
    </header>
    <div className="garage-context">
      <span className="garage-context-dot" /><span>{engine.region ?? "All regions"}</span><span>Report {context.snapshot.slice(0, 10) || "loading"}</span>
      <span className="ml-auto">{context.demo ? "Practice garage · actions stay in this tab" : "My garage · saved with this fleet"}</span>
    </div>
    <DailyIsoActions />
    {source.error && <Card className="mb-5"><p role="alert" className="text-sm text-bad">Garage evidence could not be loaded: {source.error}</p><Link href="/pipeline/" className="ops-button mt-3">Review pipeline</Link></Card>}
    {operations.error && incidentFor === undefined && !selected && !selectedCase && <p role="alert" className="mb-4 text-sm text-bad">{operations.error}</p>}
    {caseDocuments.error && <p role="alert" className="mb-4 text-sm text-bad">Escalation documents could not be verified. Reload the fleet report to check them again.</p>}
    {!ready ? engine.status === "failed" ? <Card><p role="alert" className="text-sm text-bad">The fleet report did not finish. Review the failed stage and rebuild before using the garage.</p><Link className="ops-button mt-3" href="/pipeline/">Review pipeline</Link></Card> : <Skeleton height={620} /> : <>
      <DailyCommandBoard vehicles={vehicles} alerts={alerts} handovers={handovers} today={today} now={now}
        region={engine.region ?? "All regions"} snapshot={context.snapshot} demo={context.demo}
        escalations={visibleCases} onOpenEscalation={setSelectedCaseId}
        reminderOwners={operations.state.reminderOwners} reminderLeadDays={reminderSettings.data?.[0]?.days ?? 30}
        canAssignReminder={engine.status === "ready" && !operations.saving}
        onAssignReminder={(id, owner) => operations.change((state) => setComplianceReminderOwner(state, id, owner))}
        onOpenVehicle={openVehicle} onFilter={filterQueue} onOpenAlerts={() => setNotifications(true)}
        onPractice={practice ? () => setIncidentFor(practice.row.vehicle_id) : undefined} />
      {selectedCase && <EscalationDialog key={selectedCase.id} item={selectedCase} linked={operations.state.sharedTeamId} owners={operations.state.reminderOwners}
        onClose={() => setSelectedCaseId(null)} change={change} saving={saving} error={error} />}

      <LivePanel focus="garage" />
      <section className="garage-floor" aria-label="Visual fleet garage">
        <div className="garage-floor-header"><div><h2 className="text-lg font-semibold">The garage floor</h2><p className="mt-1 text-xs text-muted">{NUM.format(vehicles.length)} vehicles across six work zones. Accident holds flash; repair bays lift the car.</p></div>
          <div className="flex items-center gap-2"><Link href="/fleet/#car-shapes" className="garage-report-badge hover:text-accent-ink">Match car shapes</Link><span className="garage-report-badge">Live from the loaded report</span></div></div>
        <WhenVisible><Garage3D groups={groups} onOpen={openVehicle} styleFor={carStyles.styleFor} /></WhenVisible>
        <div className="garage-zones">{LANES.map((lane) => <section key={lane.id} className="garage-zone" aria-label={lane.label + " queue"}>
          <header className="flex items-baseline justify-between gap-2"><h3 className="flex items-center gap-2 text-[13px] font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: lane.color }} />{lane.label}</h3>
            <span className="tnum text-lg font-semibold" style={{ color: lane.color }}>{NUM.format(groups[lane.id].length)}</span></header>
          <p className="mt-0.5 text-[11px] text-muted">{lane.description}</p>
          <div className="garage-bays">{groups[lane.id].slice(0, 3).map((v) => <button className="garage-bay" key={v.row.vehicle_id} onClick={() => openVehicle(v.row.vehicle_id)}
            aria-label={vehicleLabel(v.row) + ", " + (v.row.make ?? "") + " " + (v.row.model ?? "") + ", " + lane.label}>
            <span className="garage-bay-plate">{vehicleLabel(v.row)}</span><span className="garage-bay-model">{v.row.model ?? v.row.vehicle_id}</span>
          </button>)}
            {!groups[lane.id].length && <div className="garage-zone-empty"><CheckCircle size={16} /> Clear</div>}
          </div>
          <button className="garage-zone-footer" onClick={() => filterQueue(lane.id)}>View all<span aria-hidden="true">→</span></button>
        </section>)}</div>
      </section>

      <section className="garage-progress-grid" aria-label="Garage missions">
        <div className="garage-crew">
          <div className="flex items-center gap-3"><span className="garage-crew-badge"><Trophy size={22} weight="duotone" /></span>
            <div className="min-w-0"><p className="text-[12px] text-muted">Crew rank</p><p className="text-[17px] font-semibold leading-tight">{level.name}</p></div>
            <p className="tnum ml-auto text-right text-[22px] font-bold leading-none">{NUM.format(xp)}<span className="block text-[11px] font-medium text-muted">XP</span></p></div>
          <div className="mt-4"><div className="garage-xp"><span style={{ width: level.pct + "%" }} /></div>
            <p className="mt-1.5 flex justify-between text-[11px] text-muted"><span>{level.next ? NUM.format(level.toNext) + " XP to " + level.next : "Top rank reached"}</span><span className="tnum">{doneToday} handover{doneToday === 1 ? "" : "s"} today</span></p></div>
          <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Badges">{badges.map((b) => <span key={b.label} title={b.hint} className={"garage-badge " + (b.earned ? "garage-badge-earned" : "")}>{b.earned ? "★" : "☆"} {b.label}</span>)}</div>
          <p className="mt-4 text-[11px] leading-relaxed text-muted">50 XP per reviewed handover. XP never clears a safety or document gate.{context.demo ? " Practice progress resets on reload." : ""}</p>
        </div>
        <div className="garage-missions"><div className="mb-3 flex items-center gap-2"><Flag size={17} className="text-accent-ink" /><h2 className="text-[15px] font-semibold">Recovery missions</h2><span className="ml-auto text-[11px] text-muted">Road ready {roadPct}%</span></div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Mission title="Recover accident holds" text="Assign an owner and move recovery through its stages." count={groups.incident.length} total={vehicles.length} color="var(--bad)" onClick={() => filterQueue("incident")} />
            <Mission title="Clear the renewal desk" text="Track submissions and refresh expiry evidence." count={groups.renewal.length} total={vehicles.length} color="var(--warn)" onClick={() => filterQueue("renewal")} />
            <Mission title="Finish the repair queue" text="Resolve open work and capture repair-ready." count={groups.repair.length} total={vehicles.length} color="var(--accent)" onClick={() => filterQueue("repair")} />
            <Mission title="Complete the handover" text="Verify source gates and sign off the checklist." count={groups.dispatch.length} total={vehicles.length} color="var(--good)" onClick={() => filterQueue("dispatch")} />
          </div>
        </div>
      </section>

      <section id="garage-queue" className="garage-queue mt-7">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">Vehicle queue</h2><p className="mt-1 text-xs text-muted">Urgent holds first. Open any vehicle to work its next move.</p></div>
          <label className="garage-search"><MagnifyingGlass size={17} className="text-muted" /><input aria-label="Search garage vehicles" placeholder="Search plate, vehicle, model or site" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></label></div>
        <div className="garage-queue-facets" role="group" aria-label="Vehicle queue filters">
          {FACETS.map(({ key, label, all }) => <label key={key} className="garage-field">{label}
            <select className="ops-input" value={activeFacets[key]} onChange={(e) => { setFacets((current) => ({ ...current, [key]: e.target.value })); setPage(0); }}>
              <option value="">{all}</option>
              {facetOptions[key].map((value) => <option key={value} value={value}>{value === NOT_RECORDED ? "Not recorded" : value}</option>)}
            </select></label>)}
          <button className="ops-button" disabled={!facetsActive} onClick={() => { setFacets(NO_FACETS); setPage(0); }}>Clear filters</button>
        </div>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Garage queue filters">
          <button aria-pressed={filter === "all"} className={"ops-chip " + (filter === "all" ? "ops-chip-active" : "")} onClick={() => { setFilter("all"); setPage(0); }}>All vehicles <span className="ml-2">{NUM.format(faceted.length)}</span></button>
          {LANES.map((l) => <button key={l.id} aria-pressed={filter === l.id} className={"ops-chip " + (filter === l.id ? "ops-chip-active" : "")} onClick={() => { setFilter(l.id); setPage(0); }}>{l.label}<span className="ml-2">{NUM.format(laneCounts[l.id])}</span></button>)}
        </div>
        <div className="relative overflow-x-auto rounded-xl border border-border bg-panel">
          <table className="garage-table"><thead><tr><th>Vehicle</th><th>Garage stage</th><th>Source gates</th><th>Next move</th><th>Site</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{visible.map((v) => {
              const lane = LANES.find((l) => l.id === v.lane)!;
              return <tr key={v.row.vehicle_id}><td><div className="flex items-center gap-3"><GarageCar small color={lane.color} /><div><b>{vehicleLabel(v.row)}</b><span className="mt-0.5 block text-xs text-muted">{v.row.make} {v.row.model} · {v.row.vehicle_id}</span></div></div></td>
                <td><span className="garage-lane-pill" style={{ color: lane.color, borderColor: "color-mix(in srgb, " + lane.color + " 30%, transparent)" }}>{lane.label}</span></td>
                <td><div className="flex items-center gap-1" aria-label={v.readiness + " of " + v.gates.length + " source gates passed"}>{v.gates.map((g) => <span key={g.id} className="h-1.5 w-4 rounded-full" title={g.label + ": " + g.status} style={{ background: g.status === "pass" ? "var(--good)" : g.status === "blocked" ? "var(--bad)" : "var(--border)" }} />)}</div><span className="mt-1 block text-[11px] text-muted">{v.readiness} / {v.gates.length} passed</span></td>
                <td className="max-w-[250px] text-xs text-muted">{v.incident ? RECOVERY_LABEL[v.incident.stage] : v.blockers[0] ?? (v.lane === "dispatch" ? "Complete release checklist" : "Available in report")}</td>
                <td className="text-xs text-muted">{v.row.home_site_name ?? "Not recorded"}</td><td><button onClick={() => openVehicle(v.row.vehicle_id)} className="ops-button" aria-label={"Open vehicle " + vehicleLabel(v.row)}>Open</button></td></tr>;
            })}</tbody>
          </table>
          {!filtered.length && <div className="py-12 text-center text-sm text-muted">No vehicles match. Clear the search or filters, or select another queue.</div>}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted"><span>{filtered.length ? NUM.format(safePage * PAGE_SIZE + 1) + "–" + NUM.format(Math.min((safePage + 1) * PAGE_SIZE, filtered.length)) : "0"} of {NUM.format(filtered.length)} vehicles</span>
          <div className="flex gap-2"><button className="ops-button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button><button className="ops-button" disabled={(safePage + 1) * PAGE_SIZE >= filtered.length} onClick={() => setPage(safePage + 1)}>Next</button></div></div>
      </section>
      <p className="mt-6 text-xs leading-relaxed text-muted">Garage stages follow the loaded report and recorded reviews. Accident and repair notifications update when you import new records or report an incident here. Refresh source records before a live dispatch.</p>
    </>}
    {selected && <VehicleDialog key={engine.dataset + ":" + selected.row.vehicle_id + ":" + selected.revision} vehicle={selected} state={operations.state} context={context} now={now} change={operations.change} saving={operations.saving} error={operations.error}
      onClose={() => setSelectedId(null)} onIncident={() => { setIncidentFor(selected.row.vehicle_id); setSelectedId(null); }} />}
    {incidentFor !== undefined && <IncidentDialog rows={vehicles.filter((v) => !v.incident).map((v) => v.row)} preset={incidentFor ?? undefined}
      onClose={() => setIncidentFor(undefined)} onRecorded={(id) => { setIncidentFor(undefined); openVehicle(id); }}
      change={operations.change} saving={operations.saving} error={operations.error} />}
    <Dialog.Root open={notifications} onOpenChange={setNotifications}><Dialog.Portal><Dialog.Overlay className="garage-overlay" /><Dialog.Content className="garage-dialog garage-notifications">
      <div className="flex items-center justify-between gap-3"><Dialog.Title className="text-2xl font-semibold">Garage alerts</Dialog.Title><Dialog.Close className="garage-icon-button" aria-label="Close alerts"><X size={20} /></Dialog.Close></div>
      <Dialog.Description className="mt-2 text-sm text-muted">{NUM.format(unread)} unread · {engine.region ?? "All regions"}. Reading an alert leaves the vehicle hold in place.</Dialog.Description>
      <div className="my-4 flex flex-wrap gap-2" aria-label="Alert types">{([["all", "All"], ["critical", "Critical holds"], ["ready", "Dispatch review"], ["warning", "Renewal / service"]] as const).map(([id, label]) =>
        <button key={id} className={"ops-chip " + (alertKind === id ? "ops-chip-active" : "")} aria-pressed={alertKind === id} onClick={() => { setAlertKind(id); setAlertPage(0); }}>{label}</button>)}</div>
      <div className="my-4 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-muted">{NUM.format(filteredAlerts.length)} alerts · page {safeAlertPage + 1} of {alertPages} · unread first</span><button className="ops-button" disabled={operations.saving || !visibleAlerts.length} onClick={() => void markRead(visibleAlerts)}>Mark shown as read</button></div>
      <div className="flex justify-end gap-2"><button aria-label="Previous alerts" className="ops-button" disabled={safeAlertPage === 0} onClick={() => setAlertPage(safeAlertPage - 1)}>Previous</button><button aria-label="Next alerts" className="ops-button" disabled={safeAlertPage + 1 >= alertPages} onClick={() => setAlertPage(safeAlertPage + 1)}>Next</button></div>
      <div className="divide-y divide-border">{visibleAlerts.map((a) => <div key={a.id} className={"garage-alert-row " + (acknowledged.has(a.id) ? "garage-alert-read" : "")}>
        <span className={"mt-1 " + (a.priority === "critical" ? "text-bad" : a.priority === "ready" ? "text-good" : "text-warn")}>{a.priority === "ready" ? <CheckCircle size={20} weight="fill" /> : <Warning size={20} weight="fill" />}</span>
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{a.title}</p><p className="mt-1 text-xs leading-relaxed text-muted">{a.detail}</p>
          <div className="mt-2 flex gap-3"><button className="text-xs font-medium text-accent-ink" onClick={() => openVehicle(a.vehicleId)}>Open vehicle</button>{!acknowledged.has(a.id) ? <button className="text-xs text-muted" disabled={operations.saving} onClick={() => void markRead([a])}>Mark as read</button> : <span className="text-xs text-muted">Read</span>}</div></div>
      </div>)}</div>
      {!filteredAlerts.length && <div className="py-12 text-center"><ShieldCheck size={32} className="mx-auto text-good" /><p className="mt-3 text-sm">No alerts of this type in the loaded evidence for this scope.</p></div>}
      {operations.error && <p role="alert" className="mt-4 text-sm text-bad">{operations.error}</p>}
    </Dialog.Content></Dialog.Portal></Dialog.Root>
  </>;
}
const RECOVERY_LABEL = { reported: "Assign assessment and protect the vehicle", assessment: "Assess damage and arrange repair", repair: "Complete repair work", quality: "Complete the safety checks", ready: "Review and record handover" };
function Mission({ title, text, count, total, color, onClick }: { title: string; text: string; count: number; total: number; color: string; onClick: () => void }) {
  const share = total ? Math.min(100, (100 * count) / total) : 0;
  return <button onClick={onClick} className="garage-mission">
    <span className="flex items-baseline justify-between gap-2"><b className="text-[13px] font-semibold">{title}</b><span className="tnum text-[13px] font-semibold" style={{ color: count ? color : "var(--good)" }}>{count ? NUM.format(count) + " left" : "Clear"}</span></span>
    <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{text}</span>
    <span className="garage-mission-bar"><span style={{ width: (count ? Math.max(share, 2) : 0) + "%", background: color }} /></span>
  </button>;
}
const RANKS = [{ at: 0, name: "Crew starter" }, { at: 1, name: "Dispatcher" }, { at: 5, name: "Recovery crew" }, { at: 20, name: "Garage captain" }, { at: 50, name: "Fleet chief" }];
function crewLevel(handovers: number) {
  const i = RANKS.findLastIndex((r) => handovers >= r.at), cur = RANKS[i], nxt = RANKS[i + 1];
  return { name: cur.name, next: nxt?.name ?? null, toNext: nxt ? (nxt.at - handovers) * 50 : 0,
    pct: nxt ? Math.round((100 * (handovers - cur.at)) / (nxt.at - cur.at)) : 100 };
}


/** Mounts its children once they come within 400 px of the viewport. */
function WhenVisible({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return <div ref={ref}>{seen ? children : <div className="garage-3d-placeholder" aria-hidden="true" />}</div>;
}
