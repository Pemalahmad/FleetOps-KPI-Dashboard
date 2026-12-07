"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

export { useTheme } from "./use-theme";
import { useTheme } from "./use-theme";

export const PALETTE = ["#105BFF", "#8393AC", "#6089C3", "#42536D", "#7C73B2", "#657080", "#0A47D6", "#A9A9B3"];
/** Status colours, used only where a mark means good, watch or bad. */
export const STATUS = { good: "#16915A", warn: "#A66A12", bad: "#D93F44", neutral: "#A9A9B3", goodSoft: "#9FD1B7", badSoft: "#F1ABAD" };
/** Ordered steps from fine to urgent (age buckets, ratings, heat). */
export const RISK_SCALE = [PALETTE[7], PALETTE[1], STATUS.warn, STATUS.bad];

// Quant Lab plot surfaces and marks, with a brighter blue on the dark chart.
export function tokens(dark: boolean) {
  return dark
    ? { text: "#e8eaee", muted: "#939ba7", faint: "#657384", grid: "#1d232b", panel: "#0f1318", good: "#26a17b", warn: "#f0b43c", bad: "#e0525a", accent: "#4c82ff", highlight: "#ff9a2e" }
    : { text: "#111114", muted: "#6c6c77", faint: "#858591", grid: "#ececf0", panel: "#ffffff", good: STATUS.good, warn: STATUS.warn, bad: STATUS.bad, accent: PALETTE[0], highlight: "#fe8500" };
}

/** Quant Lab styling for every plot while letting each view describe its own data. */
function base(dark: boolean): EChartsOption {
  const t = tokens(dark);
  const axis = {
    axisLine: { lineStyle: { color: t.grid } },
    axisTick: { show: false },
    axisLabel: { color: t.muted, fontSize: 11 },
    splitLine: { lineStyle: { color: t.grid, type: "solid" as const } },
    nameTextStyle: { color: t.muted, fontSize: 11 },
  };
  const fontFamily = getComputedStyle(document.body).fontFamily;
  return {
    backgroundColor: "transparent",
    // entrance: bars and points grow in with a short stagger, lines draw left to right
    animation: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    animationDuration: 250,
    animationEasing: "cubicOut",
    animationDelay: (i: number) => Math.min(i * 8, 120),
    animationDurationUpdate: 180,
    color: [t.accent, ...PALETTE.slice(1)],
    textStyle: { fontFamily, color: t.text },
    grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
    legend: { textStyle: { color: t.muted, fontSize: 11 }, icon: "roundRect", itemWidth: 14, itemHeight: 4, itemGap: 14, top: 0, right: 0 },
    tooltip: {
      renderMode: "richText", // Draw imported labels on canvas; never interpret them as HTML.
      backgroundColor: t.panel, borderColor: t.faint, textStyle: { fontFamily, color: t.text, fontSize: 12 },
      axisPointer: { crossStyle: { type: "dashed", color: t.faint } },
      extraCssText: "border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);",
    },
    axisPointer: { lineStyle: { type: "dashed", color: t.faint } },
    xAxis: axis as never,
    yAxis: axis as never,
  };
}

function merge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const av = out[k];
    if (Array.isArray(v) && av && !Array.isArray(av) && typeof av === "object")
      out[k] = v.map((x) => (x && typeof x === "object" ? merge(av as Record<string, unknown>, x) : x));
    else if (v && typeof v === "object" && !Array.isArray(v) && av && typeof av === "object" && !Array.isArray(av))
      out[k] = merge(av as Record<string, unknown>, v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

export function Chart({
  option, height = 300, onClick, className = "",
}: {
  option: (dark: boolean) => EChartsOption;
  height?: number;
  onClick?: (p: echarts.ECElementEvent) => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const dark = useTheme();
  const click = useRef(onClick);
  useEffect(() => {
    click.current = onClick;
  }, [onClick]);

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current, undefined, { renderer: "canvas" });
    inst.current = c;
    c.on("click", (p) => click.current?.(p));
    // A layout shift (the garage floor loading, say) can deliver a resize after the page has moved on and the chart is gone.
    const ro = new ResizeObserver(() => { if (!c.isDisposed()) c.resize(); });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      inst.current = null;
    };
  }, []);

  useEffect(() => {
    const opt = option(dark) as Record<string, unknown>;
    const b = base(dark) as Record<string, unknown>;
    if (!("xAxis" in opt)) {
      delete b.xAxis;
      delete b.yAxis;
      delete b.grid;
    }
    inst.current?.setOption(merge(b, opt) as EChartsOption, true);
  }, [option, dark]);

  return <div ref={ref} style={{ height, backgroundColor: tokens(dark).panel }} className={`fleet-plot w-full rounded-xl ${className}`} />;
}

