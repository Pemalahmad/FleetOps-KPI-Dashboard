import { strToU8, Zip, ZipPassThrough } from "fflate";
import type { IsoEvent, IsoRecord } from "./iso-certification";

export const ISO_BUCKET = "fleet-iso-evidence";
export const ISO_FILE_LIMIT = 15 * 1024 * 1024;
const MIME_BY_EXT = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  csv: "text/csv",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;
export const ISO_FILE_ACCEPT = Object.keys(MIME_BY_EXT).map((ext) => "." + ext).join(",");
export const ISO_FILE_FORMATS = "PDF, JPG, PNG, WebP, DOCX, XLSX, CSV or TXT";

export interface IsoFile {
  id: string;
  team_id: string;
  iso_id: string;
  storage_path: string;
  display_name: string;
  size_bytes: number;
  mime_type: string;
  sha256: string;
  uploaded_by: string;
  uploader_email: string;
  committed_at: string | null;
}

type PackHistory = IsoEvent & { iso_id: string; team_id: string };
export interface IsoPack {
  version: 1;
  exported_at: string;
  exported_by: string;
  team: { id: string; name: string };
  certificate: IsoRecord;
  audit: IsoRecord;
  findings: IsoRecord[];
  history: PackHistory[];
  files: IsoFile[];
  people: Record<string, string>;
}

export async function isoSha256(blob: Blob) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function safeEvidenceName(name: string) {
  // Control and bidirectional characters cannot alter the displayed or extracted extension.
  return name.normalize("NFC").replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, "_").trim().replace(/^\.+|\.+$/g, "");
}

export async function prepareIsoFile(file: File) {
  const name = safeEvidenceName(file.name);
  const ext = name.split(".").at(-1)?.toLowerCase();
  const mime = MIME_BY_EXT[ext as keyof typeof MIME_BY_EXT];
  if (!name.includes(".") || !mime || Array.from(name).length > 120) {
    throw new Error("Use a supported file format and a filename of up to 120 characters.");
  }
  if (!file.size || file.size > ISO_FILE_LIMIT) throw new Error("Choose a file between 1 byte and 15 MiB.");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (bytes: number[], offset = 0) => bytes.every((byte, index) => header[index + offset] === byte);
  const valid =
    ext === "pdf" ? starts([37, 80, 68, 70, 45]) :
    ext === "jpg" || ext === "jpeg" ? starts([255, 216, 255]) :
    ext === "png" ? starts([137, 80, 78, 71, 13, 10, 26, 10]) :
    ext === "webp" ? starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8) :
    ext === "docx" || ext === "xlsx" ? starts([80, 75, 3, 4]) :
    !header.includes(0);
  if (!valid) throw new Error("The file content does not match its extension.");
  return { name, mime, sha256: await isoSha256(file) };
}

export async function verifyIsoFile(file: IsoFile, blob: Blob) {
  if (blob.size !== file.size_bytes || await isoSha256(blob) !== file.sha256) {
    throw new Error(`The downloaded evidence failed its integrity check: ${file.display_name}`);
  }
}

export function saveIsoDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function auditSummary(pack: IsoPack, entries: { file: IsoFile; archive_path: string }[], closures: PackHistory[]) {
  const { audit, certificate, findings, people } = pack;
  const lines = [
    "FleetOps ISO audit pack", `Team: ${pack.team.name}`, `Exported: ${pack.exported_at} by ${pack.exported_by}`, "",
    `Audit: ${audit.title}`, `Audit type and status: ${audit.audit_type} / ${audit.status}`,
    `Scheduled: ${audit.due_on ?? "—"}  Completed: ${audit.closed_on ?? "—"}`,
    `Audit owner: ${people[audit.owner_id] ?? audit.owner_id}`,
    `Audit manager: ${people[audit.manager_id] ?? audit.manager_id}`,
    `Audit report reference: ${audit.evidence ?? "—"}`, `Audit notes: ${audit.notes ?? "—"}`, "",
    `Certificate: ${certificate.title}`, `Standard and status: ${certificate.standard} / ${certificate.status}`,
    `Entity: ${certificate.entity}`, `Sites: ${certificate.sites ?? "—"}`, `Scope: ${certificate.scope}`,
    `Issuer and number: ${certificate.issuer ?? "—"} / ${certificate.certificate_number ?? "—"}`,
    `Issued: ${certificate.issue_on ?? "—"}  Expires: ${certificate.due_on ?? "—"}`, "",
    `Findings (${findings.length})`,
  ];
  for (const f of findings) {
    lines.push("", `${f.title} | ${f.severity} | ${f.status}`, `ID: ${f.id}`,
      `Due: ${f.due_on}  Escalated: ${f.escalated_at ?? "—"}`,
      `Owner: ${people[f.owner_id] ?? f.owner_id}  Manager: ${people[f.manager_id] ?? f.manager_id}`,
      `Finding and corrective action: ${f.notes ?? "—"}`, `Evidence reference: ${f.evidence ?? "—"}`);
  }
  lines.push("", `Closure records (${closures.length})`);
  for (const event of closures) {
    const f = event.snapshot;
    lines.push("", `${f.title} | ${event.iso_id}`, `Reviewed: ${f.checked_at ?? event.at} by ${f.checked_by ?? event.actor}`,
      `Corrective action: ${f.notes ?? "—"}`, `Effectiveness evidence: ${f.evidence ?? "—"}`);
  }
  lines.push("", `Attached evidence (${entries.length})`);
  for (const { file, archive_path } of entries) lines.push(`${archive_path} | ${file.size_bytes} bytes | ${file.uploader_email} | ${file.committed_at}`);
  lines.push("", "manifest.json contains full record fields, event history, closure snapshots and evidence checksums.", "");
  return lines.join("\n");
}

export async function buildIsoPack(
  pack: IsoPack,
  read: (file: IsoFile) => Promise<Blob>,
  progress: (done: number, total: number) => void,
) {
  const records = new Map([pack.certificate, pack.audit, ...pack.findings].map((record) => [record.id, record]));
  const closures = pack.history.filter((event) => event.action === "resolved");
  const entries = pack.files.map((file) => {
    const record = records.get(file.iso_id);
    if (!record || file.team_id !== pack.team.id || !/^[0-9a-f-]{36}$/i.test(file.id)) {
      throw new Error("The evidence manifest contains an invalid attachment.");
    }
    const archive_path = `evidence/${record.kind}/${file.id}-${safeEvidenceName(file.display_name)}`;
    return { file, archive_path };
  });

  const manifest = {
    ...pack,
    closure_records: closures,
    files: entries.map(({ file, archive_path }) => {
      const { storage_path, ...metadata } = file;
      void storage_path;
      return { ...metadata, archive_path };
    }),
  };
  const documents = [
    { path: "audit-summary.txt", bytes: strToU8(auditSummary(pack, entries, closures)) },
    { path: "manifest.json", bytes: strToU8(JSON.stringify(manifest, null, 2) + "\n") },
  ];
  // These entries are stored without compression. Leave room for local and central ZIP headers.
  const entrySize = (path: string, size: number) => size + 2 * strToU8(path).length + 128;
  const archiveSize = entries.reduce((sum, { file, archive_path }) => sum + entrySize(archive_path, file.size_bytes), 22)
    + documents.reduce((sum, item) => sum + entrySize(item.path, item.bytes.length), 0);
  if (entries.length + documents.length >= 0xffff || archiveSize >= 0xffffffff) {
    throw new Error("This audit pack exceeds the browser’s ZIP size limit.");
  }

  const chunks: ArrayBuffer[] = [];
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    chunks.push(Uint8Array.from(bytes).buffer);
  });
  for (const { path, bytes } of documents) {
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(bytes, true);
  }

  progress(0, entries.length);
  for (const [index, { file, archive_path }] of entries.entries()) {
    const blob = await read(file);
    await verifyIsoFile(file, blob);
    const entry = new ZipPassThrough(archive_path);
    zip.add(entry);
    entry.push(new Uint8Array(await blob.arrayBuffer()), true);
    progress(index + 1, entries.length);
  }
  zip.end();
  return new Blob(chunks, { type: "application/zip" });
}
