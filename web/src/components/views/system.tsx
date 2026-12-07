"use client";

import "./system.css";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/bits/fleetops-bits";
import { Chart, tokens } from "@/components/chart";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import Button from "@/components/arc/button";
import { CircuitBreaker, MessageQueue, RateLimiter, type BreakerState } from "@/lib/resilience";
import { STATUS_TEXT, TOPICS, type TopicStatus } from "./system-topics";

/* ----------------------------------------------------------------------------------------------- architecture diagram */
const ARCHITECTURE_PROCEDURES = {
  "SOP-01": "Data onboarding & monthly refresh",
  "SOP-02": "Weekly operations review",
  "SOP-05": "Preventive-maintenance compliance",
  "SOP-09": "Vehicle damage escalation and controlled return",
} as const;
interface Box {
  id: string; x: number; y: number; t: string; s: string;
  sop: keyof typeof ARCHITECTURE_PROCEDURES;
}
const BOXES: Box[] = [
  { id: "browser", x: 20, y: 70, t: "Owner's browser", s: "dashboards, garage", sop: "SOP-02" },
  { id: "vehicles", x: 20, y: 250, t: "Vehicles", s: "telematics pings", sop: "SOP-05" },
  { id: "dns", x: 190, y: 70, t: "DNS", s: "name → region", sop: "SOP-01" },
  { id: "cdn", x: 350, y: 10, t: "CDN", s: "app, engine, assets", sop: "SOP-01" },
  { id: "lb", x: 350, y: 160, t: "Load balancer", s: "health checks", sop: "SOP-01" },
  { id: "rl", x: 190, y: 250, t: "Rate limiter", s: "per key, per vehicle", sop: "SOP-01" },
  { id: "api1", x: 520, y: 100, t: "Garage API", s: "job cards", sop: "SOP-09" },
  { id: "api2", x: 520, y: 160, t: "Ingest API", s: "telematics", sop: "SOP-01" },
  { id: "api3", x: 520, y: 220, t: "Reports API", s: "KPIs", sop: "SOP-02" },
  { id: "cache", x: 690, y: 10, t: "Cache", s: "KPI tiles", sop: "SOP-02" },
  { id: "queue", x: 690, y: 250, t: "Queue", s: "events, pings", sop: "SOP-01" },
  { id: "workers", x: 850, y: 250, t: "Workers", s: "ack after store", sop: "SOP-01" },
  { id: "primary", x: 690, y: 100, t: "Primary SQL", s: "writes, consistent", sop: "SOP-01" },
  { id: "replica", x: 850, y: 60, t: "Read replicas", s: "dashboards", sop: "SOP-02" },
  { id: "shards", x: 850, y: 140, t: "Shards", s: "trips by vehicle", sop: "SOP-01" },
  { id: "ts", x: 1010, y: 250, t: "Time-series", s: "GPS, CAN-bus", sop: "SOP-05" },
];
const W = 140, H = 46;
const at = (id: string) => BOXES.find((b) => b.id === id)!;
const right = (b: Box): [number, number] => [b.x + W, b.y + H / 2];
const left = (b: Box): [number, number] => [b.x, b.y + H / 2];
const top = (b: Box): [number, number] => [b.x + W / 2, b.y];
const bottom = (b: Box): [number, number] => [b.x + W / 2, b.y + H];
const curve = ([x1, y1]: [number, number], [x2, y2]: [number, number]) => { const mx = (x1 + x2) / 2; return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`; };
const LINKS: [string, (b: Box) => [number, number], string, (b: Box) => [number, number]][] = [
  ["browser", right, "dns", left], ["dns", right, "cdn", left], ["dns", right, "lb", left], ["vehicles", right, "rl", left],
  ["rl", right, "lb", left], ["lb", right, "api1", left], ["lb", right, "api2", left], ["lb", right, "api3", left],
  ["api1", right, "primary", left], ["api3", right, "cache", left], ["api2", right, "queue", left], ["queue", right, "workers", left],
  ["workers", right, "ts", left], ["workers", top, "shards", bottom], ["primary", right, "replica", left], ["primary", right, "shards", left],
];

const CONNECTIONS = LINKS.map(([from, fromPoint, to, toPoint]) => ({
  from, to, path: curve(fromPoint(at(from)), toPoint(at(to))),
}));

function Architecture() {
  const reducedMotion = useReducedMotion();
  const [trace, setTrace] = useState(0);
  const [nodeId, setNodeId] = useState("");
  const chooser = useRef<HTMLSelectElement>(null);
  const diagram = useRef<SVGSVGElement>(null);
  const selected = BOXES.find((box) => box.id === nodeId);
  const incoming = CONNECTIONS.filter((edge) => edge.to === nodeId);
  const outgoing = CONNECTIONS.filter((edge) => edge.from === nodeId);
  const connected = new Set([...incoming.map((edge) => edge.from), ...outgoing.map((edge) => edge.to)]);
  const traced = selected ? [...incoming, ...outgoing] : CONNECTIONS;

  const inspectConnection = (id: string) => {
    setNodeId(id);
    diagram.current?.querySelector<SVGGElement>(`[data-node="${id}"]`)?.focus();
  };

  return (
    <div className="sys-diagram">
      <div className="sys-diagram-controls">
        <label>
          <span className="sr-only">Architecture node</span>
          <select ref={chooser} className="ops-input" value={nodeId} onChange={(event) => setNodeId(event.target.value)}>
            <option value="">Select a node</option>
            {BOXES.map((box) => <option key={box.id} value={box.id}>{box.t}</option>)}
          </select>
        </label>
        {!reducedMotion && <button type="button" className="ops-chip" onClick={() => setTrace((run) => run + 1)}>Trace data flow</button>}
      </div>
      <div className="sys-diagram-scroll" role="region" aria-label="Scrollable architecture diagram" tabIndex={0}>
        <svg ref={diagram} key={trace} viewBox="0 0 1170 310" role="group" aria-label="Architecture of a hosted fleet platform">
          <defs>
            {["incoming", "outgoing"].map((direction) => (
              <marker key={direction} id={`sys-arrow-${direction}`} viewBox="0 0 8 8" markerWidth={9} markerHeight={9} markerUnits="userSpaceOnUse" refX={8} refY={4} orient="auto">
                <path d="M0 0 L8 4 L0 8Z" className="sys-arrow" data-direction={direction} />
              </marker>
            ))}
          </defs>
          {CONNECTIONS.map(({ from, to, path }) => {
            const direction = to === nodeId ? "incoming" : from === nodeId ? "outgoing" : undefined;
            return <path key={`${from}-${to}`} d={path} className="sys-wire" aria-hidden="true"
              data-direction={direction} data-muted={selected && !direction ? "true" : undefined}
              markerEnd={direction ? `url(#sys-arrow-${direction})` : undefined} />;
          })}
          {!reducedMotion && trace > 0 && (
            <g aria-hidden="true" className="sys-trace-layer">
              {traced.map(({ from, to, path }, index) => {
                const begin = `${index * 0.08}s`;
                return <circle key={`${from}-${to}`} r={4} opacity={0} className="sys-trace">
                  <animateMotion path={path} begin={begin} dur="0.85s" />
                  <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.8;1" begin={begin} dur="0.85s" />
                </circle>;
              })}
            </g>
          )}
          {BOXES.map((box) => (
            <g key={box.id} className="sys-node" role="button" tabIndex={0} aria-label={box.t}
              aria-pressed={box.id === nodeId} aria-controls={selected ? "sys-node-details" : undefined}
              data-node={box.id} data-connected={connected.has(box.id) || undefined} data-swarm-target
              onClick={() => setNodeId(box.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setNodeId(box.id);
                }
              }}>
              <rect x={box.x} y={box.y} width={W} height={H} rx={10} />
              <text x={box.x + 12} y={box.y + 20} className="sys-node-t">{box.t}</text>
              <text x={box.x + 12} y={box.y + 35} className="sys-node-s">{box.s}</text>
            </g>
          ))}
        </svg>
      </div>
      {selected && (
        <section id="sys-node-details" className="sys-node-details" aria-label="Selected node connections">
          <div className="sys-node-summary">
            <div><h3 aria-live="polite">{selected.t}</h3><p>{selected.s}</p></div>
            <button className="ops-chip" type="button" onClick={() => { setNodeId(""); chooser.current?.focus(); }}>Clear selection</button>
          </div>
          <div className="sys-connection-grid">
            <Connections heading="Incoming" ids={incoming.map((edge) => edge.from)} onSelect={inspectConnection} />
            <Connections heading="Outgoing" ids={outgoing.map((edge) => edge.to)} onSelect={inspectConnection} />
            <div>
              <h4>Related FleetOps procedure</h4>
              <a className="sys-sop-link" href={`#${selected.sop}`}>{selected.sop} · {ARCHITECTURE_PROCEDURES[selected.sop]}</a>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Connections({ heading, ids, onSelect }: { heading: "Incoming" | "Outgoing"; ids: string[]; onSelect: (id: string) => void }) {
  return <div className="sys-connections" data-direction={heading.toLowerCase()}>
    <h4>{heading}</h4>
    {ids.length ? <ul>{ids.map((id) => <li key={id}>
      <button type="button" className="ops-chip" onClick={() => onSelect(id)}>{at(id).t}</button>
    </li>)}</ul> : <p>None in this diagram</p>}
  </div>;
}

/* ----------------------------------------------------------------------------------------------- CAP and sharding */
function Cap() {
  return (
    <svg viewBox="0 0 300 220" className="sys-mini" role="img" aria-label="CAP triangle: consistency, availability and partition tolerance; job cards choose consistency, dashboards choose availability.">
      <path d="M150 20 L280 200 L20 200Z" className="sys-tri" />
      <circle cx={150} cy={20} r={16} className="sys-dot" />
      <circle cx={280} cy={200} r={16} className="sys-dot" />
      <circle cx={20} cy={200} r={16} className="sys-dot" />
      <text x={172} y={25} className="sys-lab">Consistency</text>
      <text x={252} y={186} textAnchor="end" className="sys-lab">Availability</text>
      <text x={46} y={186} className="sys-lab">Partition</text>
      <g><rect x={58} y={92} width={92} height={24} rx={12} className="sys-chip sys-chip-c" /><text x={104} y={108} textAnchor="middle" className="sys-chip-t">Job cards: CP</text></g>
      <g><rect x={150} y={134} width={104} height={24} rx={12} className="sys-chip sys-chip-a" /><text x={202} y={150} textAnchor="middle" className="sys-chip-t">Dashboards: AP</text></g>
    </svg>
  );
}

function Shards() {
  const rows = [["V-0012", 0], ["V-0457", 1], ["V-2210", 2], ["V-3391", 0], ["V-5120", 1], ["V-6048", 2]] as const;
  return (
    <svg viewBox="0 0 300 240" className="sys-mini" role="img" aria-label="Sharding trips by a hash of vehicle id into three shards.">
      {[0, 1, 2].map((s) => (
        <g key={s}>
          <ellipse cx={230} cy={34 + s * 66} rx={44} ry={9} className="sys-db-top" />
          <path d={`M186 ${34 + s * 66} V${70 + s * 66} a44 9 0 0 0 88 0 V${34 + s * 66}`} className="sys-db" />
          <text x={230} y={62 + s * 66} textAnchor="middle" className="sys-lab">Shard {s + 1}</text>
        </g>
      ))}
      {rows.map(([v, s], i) => (
        <g key={v}>
          <rect x={10} y={14 + i * 32} width={78} height={22} rx={6} className="sys-chip" />
          <text x={49} y={29 + i * 32} textAnchor="middle" className="sys-chip-t">{v}</text>
          <path d={curve([88, 25 + i * 32], [186, 52 + s * 66])} className="sys-wire" />
        </g>
      ))}
      <text x={150} y={234} textAnchor="middle" className="sys-lab">shard = hash(vehicle_id) mod 3</text>
    </svg>
  );
}

/* ----------------------------------------------------------------------------------------------- live demos (real classes) */
const STATES: { id: BreakerState; x: number; e: string; label: string }[] = [
  { id: "closed", x: 60, e: "🟢", label: "Closed" }, { id: "open", x: 200, e: "🔴", label: "Open" }, { id: "half-open", x: 340, e: "🟡", label: "Half-open" },
];

function BreakerDemo() {
  const [breaker] = useState(() => new CircuitBreaker({ failureThreshold: 3, coolDownMs: 5000 }));
  const [, setTick] = useState(0);
  const [log, setLog] = useState<{ id: number; text: string; tone: "good" | "bad" | "warn" }[]>([]);
  const refresh = () => setTick((t) => t + 1);
  useEffect(() => breaker.onChange(refresh), [breaker]);
  useEffect(() => { const t = window.setInterval(refresh, 250); return () => window.clearInterval(t); }, []);
  const send = async (healthy: boolean) => {
    const id = Date.now() + Math.random();
    try {
      await breaker.call(() => (healthy ? Promise.resolve() : Promise.reject(new Error("service did not answer"))));
      setLog((l) => [{ id, text: "✅ Request succeeded", tone: "good" as const }, ...l].slice(0, 6));
    } catch (e) {
      const open = (e as Error).name === "CircuitOpenError";
      setLog((l) => [{ id, text: open ? `⛔ Not sent: ${(e as Error).message}` : "❌ Request failed", tone: open ? "warn" as const : "bad" as const }, ...l].slice(0, 6));
    }
    refresh();
  };
  const state = breaker.state, wait = Math.ceil(breaker.retryInMs() / 1000);
  return (
    <Card title="🔌 Circuit breaker, live" sub="The same class that guards the VIN decoder. Three failures open it; after 5 s it lets one trial call through.">
      <svg viewBox="0 0 400 110" className="sys-fsm" role="img" aria-label={`Circuit breaker state: ${state}`}>
        <path d="M86 44 C130 14 170 14 174 44" className="sys-wire" /><text x={130} y={16} textAnchor="middle" className="sys-lab">3 failures</text>
        <path d="M226 44 C270 14 310 14 314 44" className="sys-wire" /><text x={270} y={16} textAnchor="middle" className="sys-lab">cool-down</text>
        <path d="M314 76 C260 106 200 106 200 82" className="sys-wire" /><text x={262} y={106} textAnchor="middle" className="sys-lab">trial fails</text>
        <path d="M330 80 C250 124 80 124 66 82" className="sys-wire sys-wire-faint" />
        {STATES.map((s) => (
          <g key={s.id} className={state === s.id ? "sys-state sys-state-on" : "sys-state"}>
            <circle cx={s.x} cy={60} r={26} />
            <text x={s.x} y={57} textAnchor="middle" fontSize={16}>{s.e}</text>
            <text x={s.x} y={74} textAnchor="middle" className="sys-lab">{s.label}</text>
          </g>
        ))}
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => void send(true)}>✅ Send a healthy request</Button>
        <Button variant="secondary" size="sm" onClick={() => void send(false)}>💥 Send a failing request</Button>
        <Button variant="ghost" size="sm" onClick={() => { breaker.reset(); setLog([]); refresh(); }}>Reset</Button>
        <span className="tnum ms-auto text-[12px] text-muted">Failures in a row: {breaker.consecutiveFailures}{state === "open" ? ` · retry in ${wait}s` : ""}</span>
      </div>
      <ul className="sys-log">{log.map((l) => <li key={l.id} data-tone={l.tone}>{l.text}</li>)}</ul>
    </Card>
  );
}

function LimiterDemo() {
  const [limiter] = useState(() => new RateLimiter({ capacity: 5, refillPerSec: 1 }));
  const [, setTick] = useState(0);
  const [stats, setStats] = useState({ ok: 0, refused: 0 });
  useEffect(() => { const t = window.setInterval(() => setTick((x) => x + 1), 200); return () => window.clearInterval(t); }, []);
  const burst = (n: number) => { let ok = 0; for (let i = 0; i < n; i++) if (limiter.tryTake()) ok++; setStats((s) => ({ ok: s.ok + ok, refused: s.refused + n - ok })); setTick((x) => x + 1); };
  const free = limiter.available;
  return (
    <Card title="🚦 Rate limiter, live" sub="A token bucket of 5, refilled at one token a second. Each request spends a token; with none left, it is refused.">
      <div className="sys-bucket" aria-label={`${free} of 5 tokens free`}>
        {Array.from({ length: 5 }, (_, i) => <span key={i} className={i < free ? "sys-token sys-token-on" : "sys-token"}>🪙</span>)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => burst(1)}>Send 1 request</Button>
        <Button variant="secondary" size="sm" onClick={() => burst(8)}>Send a burst of 8</Button>
        <span className="tnum ms-auto text-[12px] text-muted">Allowed {stats.ok} · refused {stats.refused}</span>
      </div>
    </Card>
  );
}

function QueueDemo() {
  const [queue] = useState(() => new MessageQueue<string>({ capacity: 8 }));
  const [, setTick] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  const refresh = () => setTick((x) => x + 1);
  const pings = ["🚗 trip finished", "📍 left zone", "⚡ charged", "🔧 checked in", "🧾 fine", "⛽ refuelled"];
  const publish = (n: number) => { for (let i = 0; i < n; i++) queue.publish("pings", pings[Math.floor(Math.random() * pings.length)]); refresh(); };
  const consume = () => { const m = queue.take("pings"); if (m) { queue.ack(m.id); setDone((d) => [`#${m.id} ${m.body}`, ...d].slice(0, 4)); } refresh(); };
  const depth = queue.depth("pings");
  return (
    <Card title="📬 Queue, live" sub="Holds up to 8 waiting messages. Publishing never blocks: past 8, the oldest is dropped and counted. A worker takes one, stores it, then acknowledges it.">
      <div className="sys-queue" aria-label={`${depth} messages waiting`}>
        {Array.from({ length: 8 }, (_, i) => <span key={i} className={i < depth ? "sys-slot sys-slot-on" : "sys-slot"} />)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => publish(1)}>📨 Publish a ping</Button>
        <Button variant="secondary" size="sm" onClick={() => publish(6)}>Publish 6</Button>
        <Button variant="secondary" size="sm" onClick={consume} disabled={!depth}>⚙️ Worker: take and ack</Button>
        <span className="tnum ms-auto text-[12px] text-muted">Waiting {depth} · dropped {queue.dropped}</span>
      </div>
      <ul className="sys-log">{done.map((d) => <li key={d} data-tone="good">✅ Stored {d}</li>)}</ul>
    </Card>
  );
}

/* ----------------------------------------------------------------------------------------------- page */
export default function SystemPage() {
  return (
    <>
      <PageHeader eyebrow="Architecture" title="System design">
        See what runs in FleetOps today and how a hosted platform would process fleet data.
      </PageHeader>

      <Card title="Capability coverage" sub={`${TOPICS.length} architecture building blocks`}>
        <Chart height={136} option={(dark) => {
          const theme = tokens(dark);
          return {
            grid: { left: 8, right: 30, top: 4, bottom: 8, containLabel: true },
            xAxis: { type: "value", minInterval: 1 },
            yAxis: { type: "category", inverse: true, data: ["Available", "Partial", "Hosted only"] },
            tooltip: { trigger: "item" },
            series: [{ type: "bar", barMaxWidth: 13, label: { show: true, position: "right", color: theme.text },
              data: (["live", "partly", "hosted"] satisfies TopicStatus[]).map((status, index) => ({
                value: TOPICS.filter((topic) => topic.status === status).length,
                itemStyle: { color: [theme.accent, theme.warn, theme.faint][index] },
              })) }],
          };
        }} />
      </Card>

      <SectionTitle sub="Select a node to see its direct connections and the related FleetOps procedure.">Reference design</SectionTitle>
      <Architecture />

      <SectionTitle sub="Fourteen building blocks. Green is in FleetOps now; amber is done the browser's way; grey belongs to a hosted version.">Building blocks</SectionTitle>
      <div className="sys-grid">
        {TOPICS.map((t) => (
          <article key={t.id} id={t.id} className="sys-topic" data-swarm-target>
            <header className="flex items-center gap-2.5">
              <h3 className="text-[15px] font-semibold">{t.title}</h3>
              <span className="sys-status ms-auto" data-status={t.status}>{STATUS_TEXT[t.status]}</span>
            </header>
            <p className="mt-2.5 text-[13px] leading-relaxed">{t.what}</p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted"><b className="text-text">At fleet scale </b>{t.fleet}</p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted"><b className="text-text">In FleetOps </b>{t.today}</p>
          </article>
        ))}
      </div>

      <SectionTitle sub="Where the data lives decides the choice. Money and legal records want SQL and consistency; pings want a store built for time.">SQL vs NoSQL, CAP and sharding</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="🗃️ Which store for which fleet data">
          <table className="sys-table">
            <thead><tr><th>Data</th><th>Store</th><th>Why</th></tr></thead>
            <tbody>
              <tr><td>Job cards, ledger, handovers</td><td>SQL</td><td>Transactions, joins, audits</td></tr>
              <tr><td>Vehicles, documents, warranties</td><td>SQL</td><td>Fixed shape, unique VIN and plate</td></tr>
              <tr><td>GPS and CAN-bus pings</td><td>Time-series</td><td>Billions of rows, read by time window</td></tr>
              <tr><td>Inspection forms, photos</td><td>Document / object</td><td>Free-form, large files</td></tr>
              <tr><td>KPI tiles, sessions</td><td>Key-value cache</td><td>Read thousands of times a minute</td></tr>
            </tbody>
          </table>
        </Card>
        <Card title="🔺 CAP: choose per feature"><Cap /></Card>
        <Card title="🧩 Sharding trips by vehicle"><Shards /></Card>
      </div>

      <SectionTitle sub="These three run on the real classes in FleetOps' code (lib/resilience.ts); the circuit breaker and rate limiter are the ones that guard the VIN decoder.">Try it</SectionTitle>
      <div className="grid gap-4 xl:grid-cols-3">
        <BreakerDemo />
        <LimiterDemo />
        <QueueDemo />
      </div>
    </>
  );
}
