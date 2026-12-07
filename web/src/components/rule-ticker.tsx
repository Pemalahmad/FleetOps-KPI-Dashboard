"use client";

// A one-line ticker that cycles through short items (the dispatch rules), in place of a tall card listing them all.
// It moves one item at a time on a fixed beat, pauses with the live toggle, on hover or focus, and while the tab is
// hidden, and stands still on the first item when the system asks for reduced motion. Previous and next step by hand.
import { useEffect, useState, useSyncExternalStore } from "react";
import { liveStore } from "@/lib/live";
import { useReducedMotion } from "@/components/bits/fleetops-bits";

export type TickerItem = { id: string; title: string; text: string; tag?: string };

export function RuleTicker({ label, items, everyMs = 4500, footnote }: { label: string; items: TickerItem[]; everyMs?: number; footnote?: string }) {
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  const paused = useSyncExternalStore(liveStore.subscribe, () => liveStore.get().paused, () => true);
  const reduced = useReducedMotion();
  const moving = !paused && !held && !reduced && items.length > 1;

  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % items.length); }, everyMs);
    return () => clearInterval(t);
  }, [moving, everyMs, items.length]);

  const item = items[i % items.length];
  const step = (d: number) => setI((x) => (x + d + items.length) % items.length);
  return (
    <div className="rule-ticker" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)} role="group" aria-roledescription="ticker" aria-label={label}>
      <span className="rule-ticker-label">{label}</span>
      <p key={item.id} className="rule-ticker-line" aria-live={moving ? "off" : "polite"}>
        <b className="font-medium">{item.title}</b>{item.tag && <span className="text-faint"> · {item.tag}</span>}
        <span className="text-muted"> · {item.text}</span>
      </p>
      <span className="rule-ticker-count tabular-nums text-faint" aria-hidden>{(i % items.length) + 1}/{items.length}</span>
      <span className="flex shrink-0 gap-1">
        <button type="button" className="rule-ticker-btn" onClick={() => step(-1)} aria-label="Previous rule">‹</button>
        <button type="button" className="rule-ticker-btn" onClick={() => step(1)} aria-label="Next rule">›</button>
        <button type="button" className="rule-ticker-btn" onClick={() => liveStore.set({ paused: !paused })} aria-pressed={paused}
          aria-label={paused ? "Play the ticker" : "Pause the ticker"}>{paused ? "▶" : "❚❚"}</button>
      </span>
      {footnote && <p className="rule-ticker-foot">{footnote}</p>}
    </div>
  );
}
