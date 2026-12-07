"use client";
/**
 * FleetOps wrappers around the React Bits components in this folder (the wrappers are FleetOps code; the components keep
 * their own licence, see LICENSE.md). They map the components to FleetOps' tokens and switch heavy effects off on
 * software rendering.
 */
import type { CSSProperties, ReactNode } from "react";
import SpotlightCard from "./SpotlightCard";
import ClickSpark from "./ClickSpark";
import GlareHover from "./GlareHover";
import LogoLoop from "./LogoLoop";
import Magnet from "./Magnet";
import SwarmCursor from "./SwarmCursor";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useSoftwareGL, useTheme } from "../use-theme";

/** A card whose border and surface catch a soft light that follows the pointer. */
export function SpotCard({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const dark = useTheme();
  const pad = /(^|\s)!?p-/.test(className) ? "" : "!p-4";
  return (
    <SpotlightCard theme={dark ? "dark" : "light"} spotlightColor={dark ? "#4c82ff" : "#105bff"} intensity={dark ? 0.14 : 0.09}
      spotlightSize={300} borderGlow={0.55} flare={false}
      className={`card spot !rounded-[var(--surface-radius)] ${pad} ${className}`}
      style={{ ["--spotlight-card-surface" as string]: "var(--panel)", ["--spotlight-card-border" as string]: "var(--border)", ["--spotlight-card-shadow" as string]: "var(--shadow)", ...style }}>
      {children}
    </SpotlightCard>
  );
}

/** Small accent sparks where the user clicks (the garage's game feel). */
export function Sparks({ children }: { children: ReactNode }) {
  return <ClickSpark sparkColor={["#105bff", "#8cafff", "#3ccb84"]} sparkCount={9} sparkRadius={20} sparkSize={9} duration={420}>{children}</ClickSpark>;
}

const reducedQuery = "(prefers-reduced-motion: reduce)";
const subReduced = (cb: () => void) => { const q = matchMedia(reducedQuery); q.addEventListener("change", cb); return () => q.removeEventListener("change", cb); };
/** The reader's reduced-motion preference, hydration-safe. */
export function useReducedMotion() {
  return useSyncExternalStore(subReduced, () => matchMedia(reducedQuery).matches, () => true);
}

/** A glare that crosses a card when the pointer enters it. */
export function Glare({ children }: { children: ReactNode }) {
  return (
    <GlareHover width="100%" height="100%" background="transparent" borderRadius="inherit" borderColor="transparent"
      glareColor="#8cafff" glareOpacity={0.22} glareSize={260} variant="sheen" mode="hover" className="glare-fill">
      {children}
    </GlareHover>
  );
}

/** A slow marquee of names (systems whose exports FleetOps reads). */
export function NameLoop({ names, label }: { names: string[]; label: string }) {
  const dark = useTheme();
  return (
    <LogoLoop ariaLabel={label} speed={36} gap={44} logoHeight={20} pauseOnHover fadeOut fadeOutColor={dark ? "#17171c" : "#ffffff"}
      logos={names.map((n) => ({ node: <span className="whitespace-nowrap text-[14px] font-semibold tracking-[-0.01em] text-muted">{n}</span>, title: n }))} />
  );
}

/** A button wrapper that leans gently towards the pointer. */
export function Pull({ children, block = false }: { children: ReactNode; block?: boolean }) {
  const reduced = useReducedMotion();
  return <Magnet padding={36} magnetStrength={4} maxOffset={6} disabled={reduced} wrapperClassName={block ? "block" : "inline-block"} innerClassName={block ? "block" : undefined}>{children}</Magnet>;
}

const finePointerQuery = "(any-pointer: fine) and (any-hover: hover)";
function subscribeFinePointer(callback: () => void) {
  const query = matchMedia(finePointerQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
function useFinePointer() {
  return useSyncExternalStore(subscribeFinePointer, () => matchMedia(finePointerQuery).matches, () => false);
}

const SWARM_KEY = "fleetops:swarm";
const swarmSubs = new Set<() => void>();
let swarmFallback = true;
const readSwarm = () => { try { return localStorage.getItem(SWARM_KEY) !== "off"; } catch { return swarmFallback; } };
/** Whether the swarm cursor is on (a per-browser display preference, like the theme). */
export function useSwarmSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore((cb) => { swarmSubs.add(cb); return () => { swarmSubs.delete(cb); }; }, readSwarm, () => false);
  const set = (value: boolean) => {
    swarmFallback = value;
    try { localStorage.setItem(SWARM_KEY, value ? "on" : "off"); } catch { /* Keep the choice for this session. */ }
    swarmSubs.forEach((listener) => listener());
  };
  return [on, set];
}

/**
 * A swarm of particles that follows the pointer across a dashboard and gathers around the KPI or button under it.
 * A fixed, click-through layer; hidden while the pointer rests; off for reduced motion, on software rendering and
 * when the reader switches it off.
 */
export function Swarm() {
  const dark = useTheme(), software = useSoftwareGL(), reduced = useReducedMotion();
  const [on] = useSwarmSetting();
  const finePointer = useFinePointer();
  if (software || reduced || !finePointer || !on || typeof document === "undefined") return null;
  // portal to <body>: an animated ancestor would otherwise become the containing block of this fixed layer
  return createPortal(
    <div className="swarm-layer" aria-hidden="true">
      <SwarmCursor key={dark ? "d" : "l"} count={170} size={2.2} shape="dot" color={dark ? "#4c82ff" : "#105bff"} accentColor={dark ? "#c6d8ff" : "#8cafff"}
        spread={1} speed={1} tail={0.6} trail={0.5} idle="hide" clickEffect="pulse" hideCursor={false} lightMode={!dark}
        targets=".system-workspace :is(a, button, summary, label, [data-swarm-target])" />
    </div>,
    document.body,
  );
}

/** The on/off switch for the swarm cursor. */
export function SwarmToggle() {
  const [on, set] = useSwarmSetting();
  const software = useSoftwareGL(), reduced = useReducedMotion();
  const finePointer = useFinePointer();
  if (software || reduced || !finePointer) return null;
  return <button type="button" className="ops-chip" aria-pressed={on} onClick={() => set(!on)}>Swarm pointer</button>;
}
