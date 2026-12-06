"use client";

import { MergedPage, type MergedTab } from "@/components/merged-page";
import Overview from "@/components/views/overview";
import NetworkPage from "@/components/views/network";

const TABS: MergedTab[] = [
  { id: "analytics", label: "Analytics", View: Overview },
  { id: "network", label: "Metric network", View: NetworkPage },
];

export default function Page() {
  return <MergedPage tabs={TABS} label="Analytics and metric network" />;
}
