"use client";

import { Swarm, SwarmToggle } from "@/components/bits/fleetops-bits";
import { MergedPage, type MergedTab } from "@/components/merged-page";
import SystemPage from "@/components/views/system";
import DoctrinePage from "@/components/views/doctrine";

const TABS: MergedTab[] = [
  { id: "system", label: "System design", View: SystemPage },
  { id: "doctrine", label: "Doctrine & SOPs", View: DoctrinePage, owns: ["SOP-", "sop-"] },
];

export default function Page() {
  return (
    <div className="system-workspace">
      <div className="system-motion-tools"><SwarmToggle /></div>
      <MergedPage tabs={TABS} label="System design and SOPs" />
      <Swarm />
    </div>
  );
}
