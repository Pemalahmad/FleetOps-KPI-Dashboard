"use client";

import { MergedPage, type MergedTab } from "@/components/merged-page";
import ImportPage from "@/components/views/import";
import DocumentsPage from "@/components/views/documents";
import PlanPage from "@/components/views/plan";

const TABS: MergedTab[] = [
  { id: "import", label: "Import", View: ImportPage },
  { id: "documents", label: "Documents", View: DocumentsPage, owns: ["vehicle-refs"] },
  { id: "plan", label: "Plan & offline", View: PlanPage },
];

export default function Page() {
  // A hash no tab claims is a saved document's id, so it opens the Documents tab.
  return <MergedPage tabs={TABS} label="Import, documents and plan" fallback="documents" />;
}
