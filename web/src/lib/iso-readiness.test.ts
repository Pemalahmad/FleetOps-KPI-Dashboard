import { expect, it } from "vitest";
import { readinessIssues, readinessKey, readinessTiming, readinessTitle, type ReadinessCheck } from "./iso-readiness";

const check: ReadinessCheck = {
  audit_id: "audit", audit_title: "Surveillance", audit_due_on: "2026-12-05", audit_type: "surveillance",
  audit_manager_id: "manager", record_id: "finding", record_title: "Depot finding", check_type: "finding",
  owner_id: "owner", manager_id: "manager", due_on: "2026-12-04", finding_due_on: "2026-12-07",
  missing_evidence: true, open_finding: true, certificate_review: false, is_open: true,
};

it("combines open finding and evidence into one action with an audit-scoped key", () => {
  expect(readinessIssues(check)).toBe("Open finding · Missing evidence");
  expect(readinessKey(check)).toBe("audit/finding/finding");
  expect(readinessTitle(check)).toBe(check.record_title);
  expect(readinessTitle({ ...check, audit_type: "initial", check_type: "certificate_evidence" })).toBe("Certification scope evidence");
});

it("treats deadlines as open throughout their due date", () => {
  expect(readinessTiming(check,"2026-12-03")).toBe("Upcoming");
  expect(readinessTiming(check,"2026-12-04")).toBe("Due today");
  expect(readinessTiming(check,"2026-12-05")).toBe("Overdue");
});
