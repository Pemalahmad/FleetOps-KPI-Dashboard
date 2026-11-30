import type { IsoRecord } from "./iso-certification";

type ReadinessIssue = "evidence" | "finding" | "certificate";
export interface ReadinessCheck {
  id: string;
  record: IsoRecord;
  title: string;
  detail: string;
  ownerId: string;
  dueOn: string;
  findingDueOn?: string;
  issues: ReadinessIssue[];
}

export function auditReadinessRecords(audit: IsoRecord, records: IsoRecord[]) {
  const team = records.filter((record) => record.team_id === audit.team_id);
  return {
    certificate: team.find((record) => record.kind === "certificate" && record.id === audit.certificate_id),
    findings: team.filter((record) => record.kind === "finding" && record.audit_id === audit.id),
  };
}

const dayBefore = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const earlier = (date: string | null, target: string) => date && date < target ? date : target;

export function auditReadinessChecks(
  audit: IsoRecord,
  { certificate, findings }: ReturnType<typeof auditReadinessRecords>,
  hasEvidence: ReadonlySet<string>,
): ReadinessCheck[] {
  if (!audit.due_on || audit.status !== "scheduled") return [];
  const prep = dayBefore(audit.due_on);
  const checks: ReadinessCheck[] = [{
    id: "audit-evidence",
    record: audit,
    title: "Audit preparation evidence",
    detail: "Audit plan, criteria or supporting samples",
    ownerId: audit.owner_id,
    dueOn: prep,
    issues: hasEvidence.has(audit.id) ? [] : ["evidence"],
  }];
  if (!certificate) {
    checks.push({
      id: "linked-certificate", record: audit, title: "Linked certificate", detail: "Confirm the audit’s certificate is available in this team’s register",
      ownerId: audit.manager_id, dueOn: prep, issues: ["certificate"],
    });
  } else {
    const issued = audit.audit_type === "surveillance" || audit.audit_type === "recertification";
    checks.push({
      id: "certificate-evidence", record: certificate, title: issued ? "Certificate evidence" : "Certification scope evidence",
      detail: certificate.title, ownerId: certificate.owner_id, dueOn: prep,
      issues: hasEvidence.has(certificate.id) ? [] : ["evidence"],
    });
    if (issued) {
      const valid = certificate.status === "verified" && certificate.issue_on && certificate.issue_on <= audit.due_on
        && certificate.due_on && certificate.due_on >= audit.due_on;
      checks.push({
        id: "certificate-validity", record: certificate, title: "Certificate validity",
        detail: "Verify the certificate covers the scheduled audit date", ownerId: certificate.manager_id,
        dueOn: earlier(certificate.due_on, prep), issues: valid ? [] : ["certificate"],
      });
    }
  }
  for (const finding of findings) {
    const issues: ReadinessIssue[] = [];
    if (finding.status !== "resolved") issues.push("finding");
    if (!hasEvidence.has(finding.id)) issues.push("evidence");
    checks.push({
      id: finding.id, record: finding, title: finding.title,
      detail: finding.status === "resolved" ? "Evidence accepted at closure" : "Record the action and get an independent closure review",
      ownerId: finding.owner_id, dueOn: earlier(finding.due_on, prep),
      findingDueOn: finding.due_on && finding.due_on > prep ? finding.due_on : undefined, issues,
    });
  }
  return checks.sort((a, b) => Number(!a.issues.length) - Number(!b.issues.length)
    || a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title));
}
