// The chosen operator and its inputs, shared by the market-entry overview and the deal desk on the same page.
// Kept in this browser's local storage under the deal desk's existing key, so saved inputs survive the merge.
import { useSyncExternalStore } from "react";
import { PRESETS, presetOp } from "./presets";

export type Op = ReturnType<typeof presetOp>;
export type OperatorState = { preset: string; op: Op };

const STORE = "fleetops.deal-desk.v1";
const fallback: OperatorState = { preset: PRESETS[0].id, op: presetOp(PRESETS[0].id) };
let state: OperatorState | null = null;
const listeners = new Set<() => void>();

function load(): OperatorState {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (s && PRESETS.some((p) => p.id === s.preset) && typeof s.op?.stores === "number") {
      // Older saves predate newer inputs (carriers): fill them from the preset.
      return { preset: s.preset, op: { ...presetOp(s.preset), ...s.op } };
    }
  } catch { /* a damaged save falls back to the first operator */ }
  return fallback;
}

export const operatorStore = {
  get(): OperatorState { return (state ??= load()); },
  set(next: OperatorState | ((s: OperatorState) => OperatorState)) {
    state = typeof next === "function" ? next(operatorStore.get()) : next;
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useOperator(): [OperatorState, typeof operatorStore.set] {
  const s = useSyncExternalStore(operatorStore.subscribe, operatorStore.get, () => fallback);
  return [s, operatorStore.set];
}
