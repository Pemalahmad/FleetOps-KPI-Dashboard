"use client";

import { MergedPage, type MergedTab } from "@/components/merged-page";
import EhsPage from "@/components/views/ehs";
import TeamCasesPage from "@/components/views/team-cases";
import IsoPage from "@/components/views/iso";

const TABS: MergedTab[] = [
  { id: "ehs", label: "EHS", View: EhsPage, owns: ["ehs-"] },
  { id: "team-cases", label: "Team cases", View: TeamCasesPage, owns: ["inbox", "case-"] },
  { id: "iso", label: "ISO certification", View: IsoPage, owns: ["iso-", "daily-iso-title"] },
];

export default function Page() {
  return <MergedPage tabs={TABS} label="Safety, team cases and ISO" fallback="iso" />;
}
