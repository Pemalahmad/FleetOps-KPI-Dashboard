"use client";

import { MergedPage, type MergedTab } from "@/components/merged-page";
import SystemPage from "@/components/views/system";
import DoctrinePage from "@/components/views/doctrine";

const TABS: MergedTab[] = [
  { id: "system", label: "System design", View: SystemPage },
  { id: "doctrine", label: "Doctrine & SOPs", View: DoctrinePage, owns: ["SOP-", "sop-"] },
];

export default function Page() {
  return <MergedPage tabs={TABS} label="System design and SOPs" />;
}
