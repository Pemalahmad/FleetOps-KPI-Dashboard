"use client";

import "./fleet-map.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { BASE } from "@/components/engine-provider";
import { useTeam } from "@/components/team-provider";
import { teamClient } from "@/lib/team-cases";
import { Card, PageHeader } from "@/components/ui";
import { accuracyRadius, estimatedGpsSpeed, GPS_TABLES, mapPoint, MAX_FLEET_FIXES, mergeGpsFixes, parseGpsSheets, recentGpsFixes, type GpsFix } from "@/lib/gps-fixes";
import { readFile } from "@/lib/sheets";

interface Basemap {
  updated: string;
  countries: { name: string; gcc: boolean; path: string }[];
  roads: { major: string; primary: string };
}

const REGION = { x: 47.5, y: -24, width: 30 };
const STALE_AFTER = 30 * 60_000;
const labels = [
  ["Kuwait City", 47.9774, 29.3759, -1, 0], ["Manama", 50.586, 26.2235, -1, 0],
  ["Doha", 51.531, 25.2854, 1, 0], ["Riyadh", 46.6753, 24.7136, 1, 0],
  ["Abu Dhabi", 54.3773, 24.4539, 1, 0], ["Muscat", 58.3829, 23.588, 1, 0],
] as const;
const ROUTE_FIXES = 12;
const FOLLOW_ZOOM = .022;
const ARCHIVE_PAGE_SIZE = 500;
const ARCHIVE_REPLAY_INTERVAL = 650;
const SIMULATION_INTERVAL = 2_000;
const RIYADH = { longitude: 46.6753, latitude: 24.7136 };
const SIMULATION_TRACKS = [
  { vehicle: "SIM-01", radius: .0022, phase: 0, accuracy: 12 },
  { vehicle: "SIM-02", radius: .0032, phase: 2, accuracy: 18 },
  { vehicle: "SIM-03", radius: .0042, phase: 4, accuracy: 24 },
];

function simulatedFixes(step: number, time: number): GpsFix[] {
  return SIMULATION_TRACKS.map(({ vehicle, radius, phase, accuracy }) => {
    const angle = step * .135 + phase;
    return { vehicle, accuracy, recordedAt: time, source: "Simulated GPS feed",
      longitude: RIYADH.longitude + radius * Math.cos(angle),
      latitude: RIYADH.latitude + radius * .68 * Math.sin(angle) };
  });
}

const formatTime = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const formatAge = (time: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes === 0) return "Less than a minute ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
};

export default function FleetMapPage() {
  const { session, teams, teamId, selectTeam } = useTeam();
  const team = teams.find((item) => item.id === teamId);
  return <FleetMap key={JSON.stringify([session?.user.id, team?.id])} teamId={team?.id ?? ""} teamPicker={team &&
    <label className="text-sm">Fleet team{" "}
      <select className="ops-chip" value={teamId} onChange={(event) => selectTeam(event.target.value)}>
        {teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  } />;
}

function FleetMap({ teamId, teamPicker }: { teamId: string; teamPicker?: React.ReactNode }) {
  const [basemap, setBasemap] = useState<Basemap | null>(null);
  const [mapError, setMapError] = useState(false);
  const [local, setLocal] = useState<GpsFix[]>([]);
  const [shared, setShared] = useState<GpsFix[]>([]);
  const [syncStatus, setSyncStatus] = useState("");
  const [archiveVehicle, setArchiveVehicle] = useState("");
  const [archiveDate, setArchiveDate] = useState("");
  const [archive, setArchive] = useState<GpsFix[]>([]);
  const [archiveIndex, setArchiveIndex] = useState(0);
  const [archivePlaying, setArchivePlaying] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveStatus, setArchiveStatus] = useState("");
  const [replay, setReplay] = useState<{ vehicle: string; at: number; run: number }>();
  const request = useRef(0);
  const playbackCounter = useRef(0);
  const motionPreference = useRef(false);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [manualView, setView] = useState(REGION);
  const [following, setFollowing] = useState(false);
  const [simulation, setSimulation] = useState<{ step: number; fixes: GpsFix[] } | null>(null);
  const [simulationRunning, setSimulationRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [importError, setImportError] = useState("");
  const [now, setNow] = useState(0);
  const drag = useRef<{ x: number; y: number; scale: number; view: typeof REGION } | null>(null);
  const stored = teamId ? shared : local;
  const history = simulation?.fixes ?? stored;
  const fixes = useMemo(() => mergeGpsFixes([], history), [history]);
  const archivedFix = archive[archiveIndex];
  const selected = archivedFix ?? fixes.find((fix) => fix.vehicle === selectedId) ?? fixes[0];
  const visible = archivedFix ? [archivedFix] : fixes.filter((fix) => fix.vehicle === (following ? selected?.vehicle : undefined)
    || fix.vehicle.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedPoint = selected ? mapPoint(selected.longitude, selected.latitude) : null;
  const view = (following || archivedFix) && selectedPoint ?
    { x: selectedPoint[0], y: selectedPoint[1], width: manualView.width } : manualView;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${BASE}/maps/gcc-basemap.json`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Map data unavailable"); return response.json() as Promise<Basemap>; })
      .then(setBasemap)
      .catch(() => { if (!controller.signal.aborted) setMapError(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!simulationRunning) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setSimulation((current) => current && ({
        step: current.step + 1,
        fixes: recentGpsFixes([...current.fixes, ...simulatedFixes(current.step + 1, time)], ROUTE_FIXES),
      }));
      setNow(time);
    }, SIMULATION_INTERVAL);
    return () => window.clearInterval(timer);
  }, [simulationRunning]);

  useEffect(() => {
    if (!archivePlaying) return;
    const timer = window.setTimeout(() => {
      if (archiveIndex + 1 >= archive.length - 1) setArchivePlaying(false);
      setArchiveIndex((index) => Math.min(index + 1, archive.length - 1));
    }, ARCHIVE_REPLAY_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [archivePlaying, archiveIndex, archive.length]);

  async function loadArchive(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!teamClient || !teamId || archiveLoading) return;
    const vehicle = archiveVehicle || fixes[0]?.vehicle;
    if (!vehicle || !archiveDate) return;
    setArchiveLoading(true);
    setArchivePlaying(false);
    setArchiveStatus("");
    try {
      const loaded: GpsFix[] = [];
      let after: string | null = null;
      for (;;) {
        const response = await teamClient.rpc("fleet_gps_route", {
          p_team: teamId, p_vehicle: vehicle, p_date: archiveDate, p_after: after,
        });
        if (response.error) throw new Error("Could not load the saved route. Try again.");
        const page = response.data as (GpsFix & { cursor: string })[];
        loaded.push(...page);
        if (page.length < ARCHIVE_PAGE_SIZE) break;
        after = page.at(-1)!.cursor;
      }
      setArchive(loaded);
      setArchiveIndex(0);
      setArchiveStatus(loaded.length ? "" : "No saved fixes for that vehicle on that date.");
      if (loaded.length) {
        setFollowing(false);
        setReplay(undefined);
        setView({ ...REGION, width: FOLLOW_ZOOM });
      }
    } catch {
      setArchiveStatus("Could not load the saved route. Try again.");
    } finally {
      setArchiveLoading(false);
    }
  }

  function exitArchive() {
    setArchivePlaying(false);
    setArchive([]);
    setArchiveStatus("");
    setView(REGION);
  }

  const refreshShared = useCallback(async () => {
    if (!teamId || !teamClient) return;
    const generation = ++request.current;
    const { data, error } = await teamClient.rpc("fleet_read_gps", { p_team: teamId });
    if (generation !== request.current) return;
    if (error) {
      setSyncStatus("Could not refresh shared fixes. Last loaded fixes may be out of date.");
      return;
    }
    const incoming = data as GpsFix[];
    const vehicles = new Set(incoming.map((fix) => fix.vehicle));
    setShared((current) => recentGpsFixes([...current.filter((fix) => vehicles.has(fix.vehicle)), ...incoming], ROUTE_FIXES));
    setSyncStatus("Shared fixes synced");
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    const sequence = request;
    const refresh = () => { void refreshShared(); };
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      ++sequence.current;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [teamId, refreshShared]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { motionPreference.current = preference.matches; };
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  const stale = (fix: GpsFix) => now - fix.recordedAt >= STALE_AFTER;
  function move(horizontal: number, vertical: number) {
    setFollowing(false);
    setView({ ...view, x: view.x + horizontal * view.width / 6, y: view.y + vertical * view.width / 6 });
  }

  function toggleFollow() {
    setView(following ? view : { ...view, width: Math.min(view.width, FOLLOW_ZOOM) });
    setFollowing(!following);
    setReplay(undefined);
  }

  function zoom(fix: GpsFix) {
    const [x, y] = mapPoint(fix.longitude, fix.latitude);
    setView({ x, y, width: Math.min(REGION.width, Math.max(.006, fix.accuracy ? accuracyRadius(fix.accuracy, fix.latitude) * 7 : 0)) });
  }

  async function importFixes(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setBusy(true);
    setNotice("");
    setImportError("");
    try {
      if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error("Use a CSV or XLSX GPS export.");
      const time = Date.now();
      const result = parseGpsSheets(await readFile(file, GPS_TABLES, { preserveCsvText: true }), time);
      if (!result.matched) throw new Error("No GPS sheet found. Include vehicle_id, latitude, longitude and recorded_at.");
      if (!result.fixes.length) throw new Error(`No valid fixes found. Check coordinates and timestamps with a time zone. ${result.rejected} rows rejected.`);
      const next = recentGpsFixes([...stored, ...result.fixes], ROUTE_FIXES);
      const count = mergeGpsFixes([], next).length;
      if (count > MAX_FLEET_FIXES) throw new Error(`Fleet Map supports ${MAX_FLEET_FIXES.toLocaleString()} vehicles.`);
      if (teamId && teamClient) {
        for (let offset = 0; offset < result.fixes.length; offset += 2_000) {
          const batch = result.fixes.slice(offset, offset + 2_000);
          const { error } = await teamClient.rpc("fleet_save_gps", { p_team: teamId, p_fixes: batch.map((fix) => ({
            vehicle: fix.vehicle, latitude: fix.latitude, longitude: fix.longitude,
            recorded_at: new Date(fix.recordedAt).toISOString(), accuracy: fix.accuracy,
          })) });
          if (error) {
            await refreshShared();
            throw new Error(offset ? `${offset.toLocaleString()} fixes saved before sync stopped. Retry the same file. ${error.message}` :
              `Shared import could not be saved. ${error.message}`);
          }
        }
        const imported = recentGpsFixes(result.fixes, ROUTE_FIXES).map((fix) => ({ ...fix, source: "Shared GPS import" }));
        setShared((current) => recentGpsFixes([...current, ...imported], ROUTE_FIXES));
        await refreshShared();
      } else {
        setLocal(next);
      }
      setQuery("");
      setNow(time);
      setNotice(`${teamId ? "Saved to team · " : ""}${count.toLocaleString()} vehicles · ${result.fixes.length.toLocaleString()} valid fixes read · ${result.rejected.toLocaleString()} rows rejected`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not read the GPS file.");
    } finally {
      setBusy(false);
    }
  }

  function startSimulation() {
    const time = Date.now();
    const [x, y] = mapPoint(RIYADH.longitude, RIYADH.latitude);
    setSimulation({ step: 0, fixes: simulatedFixes(0, time) });
    setFollowing(false);
    setSimulationRunning(true);
    setNow(time);
    setSelectedId(SIMULATION_TRACKS[0].vehicle);
    setQuery("");
    setView({ x, y, width: FOLLOW_ZOOM });
    setNotice("");
    setImportError("");
  }

  function exitSimulation() {
    setSimulationRunning(false);
    setSimulation(null);
    setFollowing(false);
    setSelectedId("");
    setQuery("");
    setView(REGION);
  }

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (archivedFix || event.button !== 0 || (event.target as Element).closest("[data-fix]")) return;
    setFollowing(false);
    setView(view);
    drag.current = { x: event.clientX, y: event.clientY, scale: view.width / event.currentTarget.clientWidth, view };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pan(event: PointerEvent<SVGSVGElement>) {
    const start = drag.current;
    if (!start) return;
    setView({ ...start.view, x: start.view.x - (event.clientX - start.x) * start.scale,
      y: start.view.y - (event.clientY - start.y) * start.scale });
  }

  const markerRadius = view.width / 182;
  const height = view.width * .625;
  const activeVehicle = selected?.vehicle;
  const route = useMemo(() => archive.length ? archive : history.filter((fix) => fix.vehicle === activeVehicle)
    .sort((a, b) => b.recordedAt - a.recordedAt), [archive, history, activeVehicle]);
  const previous = archivedFix ? archive[archiveIndex - 1] : route[1];
  const speed = previous && selected ? estimatedGpsSpeed(previous, selected) : null;
  const routePoints = useMemo(() => route.map((fix) => mapPoint(fix.longitude, fix.latitude).join(",")).join(" "), [route]);
  const previousPoint = previous ? mapPoint(previous.longitude, previous.latitude) : null;
  const hasMovement = previousPoint && selectedPoint &&
    (selectedPoint[0] !== previousPoint[0] || selectedPoint[1] !== previousPoint[1]);

  function replayMovement() {
    if (archivedFix || !selected || !selectedPoint || !previousPoint) return;
    setFollowing(false);
    const [x, y] = selectedPoint;
    const [px, py] = previousPoint;
    setView({ x: (x + px) / 2, y: (y + py) / 2,
      width: Math.max(.006, Math.abs(x - px) * 1.35, Math.abs(y - py) * 2.2) });
    if (!motionPreference.current) setReplay({ vehicle: selected.vehicle, at: selected.recordedAt, run: ++playbackCounter.current });
  }

  const selectedRadius = selected && selected.accuracy !== null ? accuracyRadius(selected.accuracy, selected.latitude) : null;
  return <>
    <PageHeader eyebrow="Fleet tracking" title="Fleet Map">
      Follow a vehicle, see its latest GPS fix and trace its recent positions.
    </PageHeader>
    <Card className="mb-3">
      <div className="flex flex-wrap items-center gap-3">
        {teamPicker}
        <label className="ops-button gps-import cursor-pointer">
          {busy ? "Reading GPS file…" : "Import GPS file"}
          <input type="file" aria-label="Import GPS file" accept=".csv,.xlsx" onChange={importFixes} disabled={busy || Boolean(simulation) || Boolean(archivedFix) || archiveLoading} className="sr-only" />
        </label>
        <a className="text-[13px] text-accent-ink underline" href={`${BASE}/maps/gps-template.csv`} download>CSV template</a>
        {simulation ? <>
          <button type="button" className="ops-chip" onClick={() => setSimulationRunning((running) => !running)}>
            {simulationRunning ? "Pause simulation" : "Resume simulation"}
          </button>
          <button type="button" className="ops-chip" onClick={exitSimulation}>Exit simulation</button>
        </> : <button type="button" className="ops-chip" onClick={startSimulation} disabled={busy || Boolean(archivedFix) || archiveLoading}>Start GPS simulation</button>}
        {fixes.length > 0 && !teamId && !simulation && <button type="button" className="ops-chip" disabled={busy} onClick={() => {
          setFollowing(false); setLocal([]); setSelectedId(""); setNotice(""); setImportError(""); setQuery(""); setView(REGION);
        }}>Clear fixes</button>}
      </div>
      <p className="mt-2 text-[12px] text-muted">CSV or XLSX · WGS84 decimal coordinates · timestamps with Z or a UTC offset · accuracy in metres when supplied.</p>
      <p className="mt-2 text-[12px] text-muted">{simulation ? (simulationRunning ? "Simulated GPS · updates every 2 seconds · Riyadh" : "Simulated GPS · paused · Riyadh") : teamId ? (syncStatus || "Loading shared fixes…") :
        <>Imports stay in this view. <Link className="underline" href="/team-cases/">Sign in to Team cases</Link> to save and sync with your fleet team.</>}</p>
      {notice && <p role="status" className="mt-2 text-[13px]">{notice}</p>}
      {importError && <p role="alert" className="mt-2 text-[13px] text-bad">{importError}</p>}
    </Card>

    {teamId && !simulation && <Card className="mb-3" title="Saved route history">
      <form onSubmit={loadArchive} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs">Route vehicle
          <select className="ops-input" value={archiveVehicle || fixes[0]?.vehicle || ""} disabled={archiveLoading || !fixes.length}
            onChange={(event) => setArchiveVehicle(event.target.value)}>
            {!fixes.length && <option value="">No vehicles with saved fixes</option>}
            {fixes.map((fix) => <option key={fix.vehicle} value={fix.vehicle}>{fix.vehicle}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">Route date (UTC)
          <input className="ops-input" type="date" required value={archiveDate} disabled={archiveLoading}
            onChange={(event) => setArchiveDate(event.target.value)} />
        </label>
        <button className="ops-button" type="submit" disabled={archiveLoading || busy || !fixes.length || !archiveDate}>
          {archiveLoading ? "Loading route…" : "Load saved route"}
        </button>
      </form>
      {archiveStatus && <p className="mt-2 text-sm" role="status">{archiveStatus}</p>}
      {archivedFix && <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="ops-button" type="button" disabled={archive.length < 2 || archiveLoading} onClick={() => {
          if (!archivePlaying && archiveIndex === archive.length - 1) setArchiveIndex(0);
          setArchivePlaying(!archivePlaying);
        }}>{archivePlaying ? "Pause route" : "Play route"}</button>
        <input type="range" aria-label="Route position" min={0} max={archive.length - 1} value={archiveIndex}
          disabled={archive.length < 2} onChange={(event) => { setArchivePlaying(false); setArchiveIndex(Number(event.target.value)); }} />
        <span className="font-mono text-xs">{archiveIndex + 1} / {archive.length} fixes · {new Date(archivedFix.recordedAt).toISOString().slice(0, 19).replace("T", " ")} UTC</span>
        <button className="ops-chip" type="button" disabled={archiveLoading} onClick={exitArchive}>Close route history</button>
      </div>}
    </Card>}

    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_310px]">
      <Card title="GCC positions" sub={archivedFix ? "Historical replay · recorded GPS fixes" : simulation ? "Simulated vehicles · test data" : "Last known positions · stale after 30 minutes"}>
        <div className="fleet-map-controls mb-2">
          <button className="ops-chip" onClick={() => { if (archivedFix) exitArchive(); setFollowing(false); setView(REGION); }}>GCC view</button>
          <button className="ops-chip" aria-pressed={following} onClick={toggleFollow} disabled={!selected || Boolean(archivedFix)}>
            Follow Vehicle
          </button>
          <button className="ops-chip" aria-label="Zoom in" onClick={() => setView((v) => ({ ...v, width: Math.max(.001, v.width / 1.7) }))}>+</button>
          <button className="ops-chip" aria-label="Zoom out" onClick={() => setView((v) => ({ ...v, width: Math.min(80, v.width * 1.7) }))}>−</button>
          <button className="ops-chip" aria-label="Pan left" disabled={Boolean(archivedFix)} onClick={() => move(-1, 0)}>←</button>
          <button className="ops-chip" aria-label="Pan right" disabled={Boolean(archivedFix)} onClick={() => move(1, 0)}>→</button>
          <button className="ops-chip" aria-label="Pan up" disabled={Boolean(archivedFix)} onClick={() => move(0, -1)}>↑</button>
          <button className="ops-chip" aria-label="Pan down" disabled={Boolean(archivedFix)} onClick={() => move(0, 1)}>↓</button>
        </div>
        {mapError && <p role="alert" className="mb-2 text-sm text-bad">The background map could not load. GPS fix details are still available.</p>}
        {!basemap && !mapError && <p className="mb-2 text-sm text-muted">Loading the GCC basemap…</p>}
        <svg className="fleet-gis" data-following={following || Boolean(archivedFix) || undefined} role="group" aria-label="GCC vehicle location map"
          viewBox={`${view.x - view.width / 2} ${view.y - height / 2} ${view.width} ${height}`}
          onPointerDown={startPan} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null; }}>
          <g aria-hidden="true">
            {basemap?.countries.map((country) => <path key={country.name} d={country.path} data-gcc={country.gcc || undefined} className="gis-country" />)}
            {view.width < 16 && basemap && <path d={basemap.roads.primary} className="gis-road gis-primary" />}
            {basemap && <path d={basemap.roads.major} className="gis-road" />}
            {view.width > .5 && labels.map(([name, lon, lat, dx, dy]) => {
              const [x, y] = mapPoint(lon, lat);
              return <g key={name} className="gis-city">
                <circle cx={x} cy={y} r={markerRadius * .26} />
                <text x={x + markerRadius * .65 * dx} y={y + markerRadius * dy} textAnchor={dx < 0 ? "end" : "start"} fontSize={markerRadius * 2.2}>{name}</text>
              </g>;
            })}
            {route.length > 1 && <polyline className="gis-track" points={routePoints} />}
            {selectedPoint && selectedRadius !== null && <circle className="gis-accuracy" cx={selectedPoint[0]} cy={selectedPoint[1]} r={selectedRadius} />}
          </g>
          {visible.map((fix) => {
            const [x, y] = mapPoint(fix.longitude, fix.latitude);
            return <g key={fix.vehicle} className="gis-fix" data-fix data-stale={stale(fix) || undefined}
              aria-pressed={fix.vehicle === selected?.vehicle} role="button" tabIndex={0} aria-label={`Select ${fix.vehicle} on map`}
              onClick={() => setSelectedId(fix.vehicle)}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(fix.vehicle); } }}>
              <g className="gis-moving-marker" style={{ transform: `translate(${x}px, ${y}px)` }}>
                <circle r={markerRadius * 2.8} fill="transparent" />
                <circle className="gis-marker" r={markerRadius}>
                  {previousPoint && replay && replay.vehicle === fix.vehicle && replay.at === fix.recordedAt &&
                    selected?.vehicle === fix.vehicle && <animateTransform key={replay.run} attributeName="transform"
                      type="translate" from={`${previousPoint[0] - x} ${previousPoint[1] - y}`} to="0 0" dur="1.25s" />}
                </circle>
              </g>
            </g>;
          })}
        </svg>
        <p className="mt-2 text-[11.5px] text-muted">
          Overview basemap · boundaries by <a className="underline" href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a> · roads © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
          {basemap && <> · road snapshot <time dateTime={basemap.updated}>{basemap.updated.slice(0, 10)} UTC</time></>}
        </p>
      </Card>

      <div className="min-w-0 space-y-3">
        <Card title={archivedFix ? "Replay fix" : "Last known fix"}>
          {!selected ? <p className="text-sm text-muted">Import a GPS file or choose a demo to inspect a fix.</p> : <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="min-w-0 break-all">{selected.vehicle}</strong>
              <button className="ops-chip" onClick={() => zoom(selected)}>Centre on fix</button>
              {hasMovement && !simulationRunning && !archivedFix && <button className="ops-chip" onClick={replayMovement}>Replay last movement</button>}
            </div>
            <dl className="gps-facts mt-3">
              <dt>Recorded</dt><dd><time dateTime={new Date(selected.recordedAt).toISOString()}>{formatTime(selected.recordedAt)}</time></dd>
              {!archivedFix && <><dt>Freshness</dt><dd className={stale(selected) ? "text-warn" : ""}>{stale(selected) ? "Stale · " : ""}{formatAge(selected.recordedAt, now)}</dd></>}
              <dt>Coordinates</dt><dd className="font-mono">{selected.latitude.toFixed(6)}, {selected.longitude.toFixed(6)}</dd>
              <dt>Accuracy</dt><dd>{selected.accuracy === null ? "Not reported" : `± ${selected.accuracy.toLocaleString()} m reported`}</dd>
              <dt>Speed</dt><dd>{speed === null ? "Unavailable" : `${speed.toLocaleString(undefined, { maximumFractionDigits: 1 })} km/h estimated`}</dd>
              <dt>{archivedFix ? "Saved route" : "Recent route"}</dt><dd>{route.length > 1 ? `${route.length} recorded fixes` : "Waiting for another fix"}</dd>
              <dt>Source</dt><dd className="break-all">{selected.source}</dd>
            </dl>
            {route.length > 1 && <p className="mt-2 text-xs text-muted">The trail connects recorded fixes. Speed is estimated from the displayed fix and its predecessor, up to 30 minutes apart.</p>}
          </>}
        </Card>
        {!archivedFix && <Card title="Vehicles" sub={`${fixes.length} positioned · ${fixes.filter(stale).length} stale`}>
          {!!fixes.length && <label className="block"><span className="sr-only">Find vehicle</span>
            <input className="ops-input" type="search" placeholder="Find vehicle" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>}
          <ul className="gps-list">
            {visible.map((fix) => <li key={fix.vehicle}>
              <button type="button" className="gps-row" aria-pressed={fix.vehicle === selected?.vehicle} onClick={() => { setSelectedId(fix.vehicle); if (!following) zoom(fix); }}>
                <span>{fix.vehicle}</span><span className={stale(fix) ? "text-warn" : "text-muted"}>{stale(fix) ? "Stale" : "Recent"}</span>
              </button>
            </li>)}
          </ul>
          {!visible.length && <p className="mt-2 text-sm text-muted">{fixes.length ? "No vehicles match this search." : "No fixes imported."}</p>}
        </Card>}
      </div>
    </div>
  </>;
}
