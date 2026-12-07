"use client";

// A simulated day played back on screen. The children are drawn once by React; every frame writes the changed
// numbers straight into the elements marked data-live="<key>", so the page does not re-render while it plays.
// Pauses with the app's live toggle, stops while the tab is hidden, and shows a still afternoon under reduced motion.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Pause, Play } from "@phosphor-icons/react";
import { useReducedMotion } from "@/components/bits/fleetops-bits";
import { liveStore } from "@/lib/live";

export interface ReplayFrame { clock: string; text: Record<string, string>; lead?: string; done?: boolean }

const HOLD_MS = 2500;   // the closed day stays on screen before the next one starts

export function LiveReplay({ label, periodMs, frame, still = 0.72, children }: {
  label: string;
  periodMs: number;
  frame: (x: number) => ReplayFrame;
  /** The moment shown under reduced motion: late enough that every number has something to say. */
  still?: number;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const frameRef = useRef(frame);
  useEffect(() => { frameRef.current = frame; });
  const reduced = useReducedMotion();
  const paused = useSyncExternalStore(liveStore.subscribe, () => liveStore.get().paused, () => false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const cells = new Map<string, HTMLElement>();
    el.querySelectorAll<HTMLElement>("[data-live]").forEach((c) => cells.set(c.dataset.live!, c));
    const rows = el.querySelectorAll<HTMLElement>("[data-row]");
    const shown = new Map<string, string>();

    const draw = (x: number) => {
      const f = frameRef.current(x);
      if (clock.current && clock.current.textContent !== f.clock) clock.current.textContent = f.done ? `${f.clock} · day closed` : f.clock;
      if (bar.current) bar.current.style.transform = `scaleX(${x})`;
      for (const [k, v] of Object.entries(f.text)) {
        if (shown.get(k) === v) continue;
        shown.set(k, v);
        const c = cells.get(k);
        if (c) c.textContent = v;
      }
      rows.forEach((r) => { if (r.dataset.row === f.lead) r.setAttribute("data-lead", ""); else r.removeAttribute("data-lead"); });
    };

    if (reduced) { draw(still); return; }

    let raf = 0, last = performance.now(), elapsed = 0;
    const tick = (now: number) => {
      const dt = Math.min(100, now - last);   // a long gap (sleep, hidden tab) never jumps the day forward
      last = now;
      if (!liveStore.get().paused && !document.hidden) elapsed = (elapsed + dt) % (periodMs + HOLD_MS);
      draw(Math.min(1, elapsed / periodMs));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced, periodMs, still]);

  return (
    <div ref={root} className="card live-replay mt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="live-dot" data-paused={paused || reduced || undefined} aria-hidden="true" />
        <b className="mono-label !text-[10px]">{reduced ? "Still" : paused ? "Paused" : "Simulated replay"}</b>
        <span className="text-[13px] font-medium">{label}</span>
        <span ref={clock} className="tile-figure ms-auto text-[15px]" aria-hidden="true" />
        {!reduced && (
          <button type="button" className="live-toggle" onClick={() => liveStore.set({ paused: !paused })}
            aria-label={paused ? "Resume the replay" : "Pause the replay"}>
            {paused ? <Play size={12} weight="fill" /> : <Pause size={12} weight="fill" />}
          </button>
        )}
      </div>
      <span className="live-replay-track mt-2.5" aria-hidden="true"><span ref={bar} /></span>
      <div className="mt-3">{children}</div>
    </div>
  );
}
