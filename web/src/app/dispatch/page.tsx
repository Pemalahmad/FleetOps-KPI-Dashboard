"use client";

import { MergedPage, type MergedTab } from "@/components/merged-page";
import DispatchLabPage from "@/components/views/dispatch";
import DealDesk from "@/components/views/deal-desk";

const TABS: MergedTab[] = [
  { id: "dispatch", label: "Dispatch lab", View: DispatchLabPage },
  { id: "deal-desk", label: "Last-mile deal desk", View: DealDesk },
];

export default function Page() {
  return <MergedPage tabs={TABS} label="Dispatch and delivery" />;
}
