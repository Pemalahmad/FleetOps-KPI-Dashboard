import { daysFrom } from "./iso-certification";

export const ISO_READINESS_LEAD_DAYS = 7;

export interface ReadinessCheck {
  audit_id: string;
  audit_title: string;
  audit_due_on: string;
  audit_type: string;
  audit_manager_id: string;
  record_id: string;
  record_title: string;
  check_type: "audit_evidence" | "certificate_evidence" | "certificate_validity" | "linked_certificate" | "finding";
  owner_id: string;
  manager_id: string;
  due_on: string;
  finding_due_on: string | null;
  missing_evidence: boolean;
  open_finding: boolean;
  certificate_review: boolean;
  is_open: boolean;
}

export function readinessKey(check: ReadinessCheck) {
  return [check.audit_id,check.check_type,check.record_id].join("/");
}

export function readinessTitle(check: ReadinessCheck) {
  switch (check.check_type) {
    case "audit_evidence": return "Audit preparation evidence";
    case "certificate_evidence": return check.audit_type === "initial" || check.audit_type === "internal"
      ? "Certification scope evidence" : "Certificate evidence";
    case "certificate_validity": return "Certificate validity";
    case "linked_certificate": return "Linked certificate";
    case "finding": return check.record_title;
  }
}

export function readinessDetail(check: ReadinessCheck) {
  switch (check.check_type) {
    case "audit_evidence": return "Audit plan, criteria or supporting samples";
    case "certificate_evidence": return check.record_title;
    case "certificate_validity": return "Verify the certificate covers the scheduled audit date";
    case "linked_certificate": return "Confirm the audit’s certificate is available in this team’s register";
    case "finding": return check.open_finding ? "Record the action and get an independent closure review" : "Evidence accepted at closure";
  }
}

export function readinessIssues(check: ReadinessCheck) {
  return [
    check.open_finding && "Open finding",
    check.missing_evidence && "Missing evidence",
    check.certificate_review && "Certificate needs review",
  ].filter(Boolean).join(" · ");
}

export function readinessTiming(check: ReadinessCheck, today: string) {
  const days = daysFrom(check.due_on,today);
  return days < 0 ? "Overdue" : days === 0 ? "Due today" : "Upcoming";
}
