"use client";

import "./fleet-map.css";
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { BASE } from "@/components/engine-provider";
import { Card, PageHeader } from "@/components/ui";
import { accuracyRadius, GPS_TABLES, mapPoint, MAX_FLEET_FIXES, mergeGpsFixes, parseGpsSheets, type GpsFix } from "@/lib/gps-fixes";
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
const formatTime = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const formatAge = (time: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes === 0) return "Less than a minute ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
};

export default function FleetMapPage() {
  const [basemap, setBasemap] = useState<Basemap | null>(null);
  const [mapError, setMapError] = useState(false);
  const [fixes, setFixes] = useState<GpsFix[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState(REGION);
  const [sample, setSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [importError, setImportError] = useState("");
  const [now, setNow] = useState(0);
  const drag = useRef<{ x: number; y: number; scale: number; view: typeof REGION } | null>(null);
  const selected = fixes.find((fix) => fix.vehicle === selectedId);
  const visible = fixes.filter((fix) => fix.vehicle.toLowerCase().includes(query.trim().toLowerCase()));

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

  const stale = (fix: GpsFix) => now - fix.recordedAt >= STALE_AFTER;
  const move = (horizontal: number, vertical: number) => setView((v) => ({
    ...v, x: v.x + horizontal * v.width / 6, y: v.y + vertical * v.width / 6,
  }));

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
      const next = mergeGpsFixes(sample ? [] : fixes, result.fixes);
      if (next.length > MAX_FLEET_FIXES) throw new Error(`This view supports ${MAX_FLEET_FIXES.toLocaleString()} vehicles. Import a smaller batch or clear the current fixes first.`);
      setFixes(next);
      setSample(false);
      setQuery("");
      setNow(time);
      setSelectedId(sample || !selectedId ? next[0].vehicle : selectedId);
      if (sample) setView(REGION);
      setNotice(`${next.length.toLocaleString()} vehicles · ${result.fixes.length.toLocaleString()} valid fixes read · ${result.rejected.toLocaleString()} rows rejected`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not read the GPS file.");
    } finally {
      setBusy(false);
    }
  }

  function loadSample() {
    const time = Date.now();
    const demo = labels.map(([, longitude, latitude], index) => ({
      vehicle: `DEMO-${String(index + 1).padStart(2, "0")}`, longitude, latitude,
      recordedAt: time - (index % 3 === 0 ? 42 : 4 + index) * 60_000,
      accuracy: index === 5 ? null : 12 + index * 7, source: "Synthetic demo",
    }));
    setFixes(demo);
    setSample(true);
    setNow(time);
    setSelectedId(demo[0].vehicle);
    setQuery("");
    setView(REGION);
    setNotice("");
    setImportError("");
  }

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || (event.target as Element).closest("[data-fix]")) return;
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
  const selectedPoint = selected ? mapPoint(selected.longitude, selected.latitude) : null;
  const selectedRadius = selected && selected.accuracy !== null ? accuracyRadius(selected.accuracy, selected.latitude) : null;
  return <>
    <PageHeader eyebrow="Fleet tracking" title="Fleet Map">
      Plot the latest recorded GPS fix for each vehicle. Imported files stay in this view until you leave or refresh.
    </PageHeader>
    <Card className="mb-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="ops-button gps-import cursor-pointer">
          {busy ? "Reading GPS file…" : "Import GPS file"}
          <input type="file" aria-label="Import GPS file" accept=".csv,.xlsx" onChange={importFixes} disabled={busy} className="sr-only" />
        </label>
        <a className="text-[13px] text-accent-ink underline" href={`${BASE}/maps/gps-template.csv`} download>CSV template</a>
        {(!fixes.length || sample) && <button type="button" className="ops-chip" onClick={loadSample} disabled={busy}>Try demo positions</button>}
        {fixes.length > 0 && <button type="button" className="ops-chip" disabled={busy} onClick={() => {
          setFixes([]); setSelectedId(""); setSample(false); setNotice(""); setImportError(""); setQuery(""); setView(REGION);
        }}>Clear fixes</button>}
      </div>
      <p className="mt-2 text-[12px] text-muted">CSV or XLSX · WGS84 decimal coordinates · timestamps with Z or a UTC offset · accuracy in metres when supplied.</p>
      {notice && <p role="status" className="mt-2 text-[13px]">{notice}</p>}
      {importError && <p role="alert" className="mt-2 text-[13px] text-bad">{importError}</p>}
    </Card>

    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_310px]">
      <Card title="GCC positions" sub={sample ? "Synthetic demo · sample fixes" : "Last known positions · stale after 30 minutes"}>
        <div className="fleet-map-controls mb-2">
          <button className="ops-chip" onClick={() => setView(REGION)}>GCC view</button>
          <button className="ops-chip" aria-label="Zoom in" onClick={() => setView((v) => ({ ...v, width: Math.max(.001, v.width / 1.7) }))}>+</button>
          <button className="ops-chip" aria-label="Zoom out" onClick={() => setView((v) => ({ ...v, width: Math.min(80, v.width * 1.7) }))}>−</button>
          <button className="ops-chip" aria-label="Pan left" onClick={() => move(-1, 0)}>←</button>
          <button className="ops-chip" aria-label="Pan right" onClick={() => move(1, 0)}>→</button>
          <button className="ops-chip" aria-label="Pan up" onClick={() => move(0, -1)}>↑</button>
          <button className="ops-chip" aria-label="Pan down" onClick={() => move(0, 1)}>↓</button>
        </div>
        {mapError && <p role="alert" className="mb-2 text-sm text-bad">The background map could not load. GPS fix details are still available.</p>}
        {!basemap && !mapError && <p className="mb-2 text-sm text-muted">Loading the GCC basemap…</p>}
        <svg className="fleet-gis" role="group" aria-label="GCC vehicle location map"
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
            {selectedPoint && selectedRadius !== null && <circle className="gis-accuracy" cx={selectedPoint[0]} cy={selectedPoint[1]} r={selectedRadius} />}
          </g>
          {visible.map((fix) => {
            const [x, y] = mapPoint(fix.longitude, fix.latitude);
            return <g key={fix.vehicle} className="gis-fix" data-fix data-stale={stale(fix) || undefined}
              aria-pressed={fix.vehicle === selectedId} role="button" tabIndex={0} aria-label={`Select ${fix.vehicle} on map`}
              onClick={() => setSelectedId(fix.vehicle)}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(fix.vehicle); } }}>
              <circle cx={x} cy={y} r={markerRadius * 2.8} fill="transparent" />
              <circle className="gis-marker" cx={x} cy={y} r={markerRadius} />
            </g>;
          })}
        </svg>
        <p className="mt-2 text-[11.5px] text-muted">
          Overview basemap · boundaries by <a className="underline" href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a> · roads © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
          {basemap && <> · road snapshot <time dateTime={basemap.updated}>{basemap.updated.slice(0, 10)} UTC</time></>}
        </p>
      </Card>

      <div className="min-w-0 space-y-3">
        <Card title="Last known fix">
          {!selected ? <p className="text-sm text-muted">Import a GPS file or choose a demo to inspect a fix.</p> : <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="min-w-0 break-all">{selected.vehicle}</strong>
              <button className="ops-chip" onClick={() => zoom(selected)}>Centre on fix</button>
            </div>
            <dl className="gps-facts mt-3">
              <dt>Recorded</dt><dd><time dateTime={new Date(selected.recordedAt).toISOString()}>{formatTime(selected.recordedAt)}</time></dd>
              <dt>Freshness</dt><dd className={stale(selected) ? "text-warn" : ""}>{stale(selected) ? "Stale · " : ""}{formatAge(selected.recordedAt, now)}</dd>
              <dt>Coordinates</dt><dd className="font-mono">{selected.latitude.toFixed(6)}, {selected.longitude.toFixed(6)}</dd>
              <dt>Accuracy</dt><dd>{selected.accuracy === null ? "Not reported" : `± ${selected.accuracy.toLocaleString()} m reported`}</dd>
              <dt>Source</dt><dd className="break-all">{selected.source}</dd>
            </dl>
          </>}
        </Card>
        <Card title="Vehicles" sub={`${fixes.length} positioned · ${fixes.filter(stale).length} stale`}>
          {!!fixes.length && <label className="block"><span className="sr-only">Find vehicle</span>
            <input className="ops-input" type="search" placeholder="Find vehicle" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>}
          <ul className="gps-list">
            {visible.map((fix) => <li key={fix.vehicle}>
              <button type="button" className="gps-row" aria-pressed={fix.vehicle === selectedId} onClick={() => { setSelectedId(fix.vehicle); zoom(fix); }}>
                <span>{fix.vehicle}</span><span className={stale(fix) ? "text-warn" : "text-muted"}>{stale(fix) ? "Stale" : "Recent"}</span>
              </button>
            </li>)}
          </ul>
          {!visible.length && <p className="mt-2 text-sm text-muted">{fixes.length ? "No vehicles match this search." : "No fixes imported."}</p>}
        </Card>
      </div>
    </div>
  </>;
}
