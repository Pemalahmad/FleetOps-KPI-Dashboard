import { expect, it } from "vitest";
import type { IsoRecord } from "./iso-certification";
import { auditReadinessChecks, auditReadinessRecords } from "./iso-readiness";

const certificate: IsoRecord = {
  id: "cert", team_id: "team", kind: "certificate", certificate_id: null, audit_id: null,
  title: "Fleet certificate", status: "verified", standard: "ISO 39001:2012", entity: "Synthetic Fleet",
  sites: null, scope: "Rental fleet", issuer: "Synthetic issuer", certificate_number: "TEST-42",
  issue_on: "2025-12-05", due_on: "2027-01-10", closed_on: null, audit_type: null, severity: null, evidence: null, notes: null,
  owner_id: "certificate-owner", manager_id: "certificate-manager", created_by: "admin", checked_by: null,
  checked_at: null, escalated_at: null, revision: 1,
};
const audit: IsoRecord = {
  ...certificate, id: "audit", kind: "audit", title: "Surveillance", status: "scheduled",
  certificate_id: "cert", audit_type: "surveillance", owner_id: "auditor", due_on: "2026-12-05",
};
const finding = (id: string, status: string, day: string): IsoRecord => ({
  ...audit, kind: "finding", id, title: id, audit_id: audit.id, owner_id: "repair-owner", due_on: day, status,
});

it("checks only the selected team and audit, preserving owners and earlier deadlines", () => {
  const dueEarly = finding("Earlier finding", "open", "2026-12-02");
  const dueLater = finding("Later finding", "in_progress", "2026-12-07");
  const closed = finding("Closed finding", "resolved", "2026-12-03");
  const related = auditReadinessRecords(audit, [
    certificate, audit, dueEarly, dueLater, closed,
    { ...dueEarly, id: "outside", team_id: "other" },
    { ...dueLater, id: "unrelated", audit_id: "other" },
  ]);
  const result = auditReadinessChecks(audit, related, new Set([certificate.id, dueEarly.id]));
  expect(result.filter(({ issues }) => issues.length).map(({ title, ownerId, dueOn, findingDueOn, issues }) =>
    ({ title, ownerId, dueOn, findingDueOn, issues }))).toEqual([
    { title: dueEarly.title, ownerId: "repair-owner", dueOn: "2026-12-02", findingDueOn: undefined, issues: ["finding"] },
    { title: closed.title, ownerId: "repair-owner", dueOn: "2026-12-03", findingDueOn: undefined, issues: ["evidence"] },
    { title: "Audit preparation evidence", ownerId: "auditor", dueOn: "2026-12-04", findingDueOn: undefined, issues: ["evidence"] },
    { title: dueLater.title, ownerId: "repair-owner", dueOn: "2026-12-04", findingDueOn: "2026-12-07", issues: ["finding", "evidence"] },
  ]);
});

it("checks validity at the audit date for surveillance but allows preparation for an initial audit", () => {
  const expiring = { ...certificate, due_on: "2026-12-03" };
  const evidence = new Set([audit.id, certificate.id]);
  const result = auditReadinessChecks(audit, { certificate: expiring, findings: [] }, evidence);
  expect(result[0]).toMatchObject({ id: "certificate-validity", dueOn: "2026-12-03", ownerId: "certificate-manager", issues: ["certificate"] });
  const first = auditReadinessChecks({ ...audit, audit_type: "initial" }, {
    certificate: { ...certificate, status: "planned", issue_on: null, due_on: null }, findings: [],
  }, evidence);
  expect(first.map(({ title }) => title)).toContain("Certification scope evidence");
  expect(first.every((check) => check.issues.length === 0)).toBe(true);
});

it("keeps a missing certificate visible and applies the preceding calendar day across a year boundary", () => {
  expect(auditReadinessChecks({ ...audit, due_on: "2027-01-01" }, { certificate: undefined, findings: [] }, new Set([audit.id]))[0])
    .toMatchObject({ id: "linked-certificate", dueOn: "2026-12-31", issues: ["certificate"] });
  expect(auditReadinessChecks({ ...audit, status: "completed" }, { certificate, findings: [] }, new Set())).toEqual([]);
});
