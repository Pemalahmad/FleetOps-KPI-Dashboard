"use client";

// One page that holds several related views behind tabs, so the sidebar stays short.
// The tab lives in the address hash (#ehs, #team-cases …), so links and the back button work.
// A hash that names something inside a view (#SOP-09, #inbox, #case-12) opens the tab that owns it;
// a hash no tab claims (an ISO record id, say) opens the page's fallback tab, which reads it itself.
import { useEffect, useRef, useSyncExternalStore, type ComponentType, type KeyboardEvent } from "react";

export type MergedTab = {
  id: string;
  label: string;
  View: ComponentType;
  /** Anchor ids, or id prefixes ending in "-", that live in this tab, e.g. ["inbox", "case-"]. */
  owns?: string[];
};

export function tabForHash(tabs: MergedTab[], hash: string, fallback = tabs[0].id): string {
  if (!hash) return tabs[0].id;
  const direct = tabs.find((t) => t.id === hash);
  if (direct) return direct.id;
  const owner = tabs.find((t) => t.owns?.some((o) => (o.endsWith("-") ? hash.startsWith(o) : hash === o)));
  return owner?.id ?? fallback;
}

const onHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};
/** Anchors that belong to the app shell, not to a tab: following them must not switch tabs. */
export const SHELL_ANCHORS = new Set(["main-content"]);
// The last hash that chose a tab on this page, so a shell anchor such as the skip link keeps the open tab.
let chosen = { path: "", hash: "" };
const readHash = () => {
  const hash = decodeURIComponent(window.location.hash.slice(1));
  const path = window.location.pathname;
  if (SHELL_ANCHORS.has(hash)) return chosen.path === path ? chosen.hash : "";
  chosen = { path, hash };
  return hash;
};

export function MergedPage({ tabs, label, fallback }: { tabs: MergedTab[]; label: string; fallback?: string }) {
  const hash = useSyncExternalStore(onHash, readHash, () => "");
  const active = tabForHash(tabs, hash, fallback);
  const anchor = tabs.some((t) => t.id === hash) ? "" : hash;
  const list = useRef<HTMLDivElement>(null);

  // Scroll the tab rail without moving the page when a deep link opens an off-screen tab.
  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (row && tab && row.scrollWidth > row.clientWidth) {
      const rail = row.getBoundingClientRect();
      const button = tab.getBoundingClientRect();
      if (button.left < rail.left || button.right > rail.right) row.scrollLeft += button.left - rail.left - (rail.width - button.width) / 2;
    }
  }, [active]);

  // Views load their content after mount, so look for the anchor for a moment before giving up.
  useEffect(() => {
    if (!anchor) return;
    let tries = 0;
    const timer = setInterval(() => {
      const el = document.getElementById(anchor);
      if (el || ++tries > 20) { clearInterval(timer); el?.scrollIntoView({ block: "start" }); }
    }, 100);
    return () => clearInterval(timer);
  }, [anchor, active]);

  const choose = (id: string) => {
    history.replaceState(null, "", `#${id}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    window.scrollTo({ top: 0 });
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === active);
    const forward = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const step = e.key === "ArrowRight" ? forward : e.key === "ArrowLeft" ? -forward : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(tabs[to].id);
    list.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[to]?.focus();
  };

  const View = tabs.find((t) => t.id === active)?.View ?? tabs[0].View;
  return <>
    <div ref={list} role="tablist" aria-label={label} onKeyDown={keys} className="workspace-tabs mb-5">
      {tabs.map((t) => {
        const on = t.id === active;
        return <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={on} aria-controls={`panel-${t.id}`} tabIndex={on ? 0 : -1}
          onClick={() => choose(t.id)}
          className="workspace-tab">{t.label}</button>;
      })}
    </div>
    <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}><View key={active} /></div>
  </>;
}

/** For a retired route: send the reader to the tab that now holds it, keeping any anchor. */
export function MovedTo({ path, tab }: { path: string; tab: string }) {
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    window.location.replace(`${base}${path}#${anchor || tab}`);
  }, [path, tab]);
  return <p className="text-sm text-muted">This page moved. Opening it in its new place…</p>;
}
