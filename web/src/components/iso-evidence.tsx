"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { IsoRecord } from "@/lib/iso-certification";
import { buildIsoPack, ISO_BUCKET, ISO_FILE_ACCEPT, ISO_FILE_FORMATS, prepareIsoFile, saveIsoDownload, verifyIsoFile, type IsoFile, type IsoPack } from "@/lib/iso-evidence";
import { teamClient } from "@/lib/team-cases";

const formatSize = (bytes: number) => bytes >= 1024 * 1024
  ? (bytes / (1024 * 1024)).toFixed(1) + " MiB"
  : (bytes / 1024).toFixed(1) + " KiB";

async function readIsoEvidence(file: IsoFile, signal: AbortSignal) {
  const { data, error } = await teamClient!.storage.from(ISO_BUCKET).download(file.storage_path, {}, { signal, cache: "no-store" });
  if (error) throw new Error(`Could not retrieve ${file.display_name}. Check your access and try again.`);
  return data;
}

export function IsoEvidence({ item, canEdit, canExport, onUploaded }: {
  item: IsoRecord; canEdit: boolean; canExport: boolean; onUploaded: () => void;
}) {
  const [files, setFiles] = useState<IsoFile[] | null>(null);
  const [loadingError, setLoadingError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  const job = useRef<AbortController | null>(null);
  const teamId = item.team_id;
  const recordId = item.id;
  const title = item.kind === "certificate" ? "Certificate files" : item.kind === "audit" ? "Audit evidence" : "Finding and closure evidence";

  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const load = async () => {
      const ticket = ++sequence;
      const collected: IsoFile[] = [];
      const pageSize = 400;
      for (let offset = 0; active && ticket === sequence; offset += pageSize) {
        const { data, error } = await teamClient!.from("fleet_iso_files").select("*")
          .eq("team_id", teamId).eq("iso_id", recordId).order("id").range(offset, offset + pageSize - 1);
        if (!active || ticket !== sequence) return;
        if (error) {
          setLoadingError("Evidence could not be loaded. Refresh to try again.");
          return;
        }
        collected.push(...data);
        if (data.length < pageSize) {
          setLoadingError("");
          setFiles(collected.sort((a, b) => (b.committed_at ?? "").localeCompare(a.committed_at ?? "")));
          return;
        }
      }
    };
    void load();
    const timer = setInterval(load, 15_000);
    window.addEventListener("focus", load);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", load); };
  }, [teamId, recordId, refresh]);

  const run = async (label: string, work: (signal: AbortSignal) => Promise<void>) => {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await work(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "The operation could not be completed.");
    } finally {
      job.current = null;
      if (!controller.signal.aborted) setBusy("");
    }
  };

  const upload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("iso-file");
    if (!(file instanceof File)) return;
    void run("Uploading evidence…", async (signal) => {
      const { name, mime, sha256 } = await prepareIsoFile(file);
      signal.throwIfAborted();
      const reserved = await teamClient!.rpc("fleet_reserve_iso_file", {
        p_team: teamId, p_iso: recordId, p_name: name, p_size: file.size, p_mime: mime, p_hash: sha256,
      });
      if (reserved.error) throw new Error(reserved.error.message);
      const reservation: IsoFile = reserved.data;
      signal.throwIfAborted();
      if (!reservation.committed_at) {
        const storage = teamClient!.storage.from(ISO_BUCKET);
        const result = await storage.upload(reservation.storage_path, file.slice(0, file.size, mime), {
          contentType: mime, cacheControl: "0", upsert: false,
        });
        if (result.error) {
          // If the first transfer finished before its connection dropped, confirm the existing bytes.
          const existing = await storage.download(reservation.storage_path, {}, { signal, cache: "no-store" });
          if (existing.error) throw new Error("Upload interrupted. Select the same file to retry.");
          await verifyIsoFile(reservation, existing.data);
        }
        signal.throwIfAborted();
        const committed = await teamClient!.rpc("fleet_commit_iso_file", { p_team: teamId, p_file: reservation.id });
        if (committed.error) throw new Error("Upload could not be finalized. Select the same file to retry.");
      }
      if (!signal.aborted) {
        form.reset();
        setRefresh((current) => current + 1);
        setNotice("Evidence uploaded.");
        onUploaded();
      }
    }).finally(() => setRefresh((current) => current + 1));
  };

  const download = (file: IsoFile) => void run("Preparing evidence…", async (signal) => {
    const blob = await readIsoEvidence(file, signal);
    await verifyIsoFile(file, blob);
    signal.throwIfAborted();
    saveIsoDownload(blob.slice(0, blob.size, "application/octet-stream"), file.display_name);
  });

  const exportPack = () => void run("Preparing audit pack…", async (signal) => {
    const { data, error } = await teamClient!.rpc("fleet_iso_audit_pack", { p_team: teamId, p_audit: recordId }).abortSignal(signal);
    if (error) throw new Error(error.message);
    const pack: IsoPack = data;
    const zip = await buildIsoPack(pack, (file) => readIsoEvidence(file, signal), (done, total) => {
      if (!signal.aborted && total) setBusy(`Verifying evidence (${done} of ${total})…`);
    });
    signal.throwIfAborted();
    saveIsoDownload(zip, `fleetops-audit-${recordId}-${pack.exported_at.slice(0, 10)}.zip`);
    setNotice("Audit pack downloaded.");
  });

  return <section className="my-5 border-y border-border py-4" aria-label={title} id="iso-record-evidence" tabIndex={-1}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-sm text-muted">{item.kind === "finding"
          ? "Attach corrective action and effectiveness evidence for the reviewer."
          : "Shared with active members of this team."}</p>
      </div>
      {canExport && <button className="ops-button" disabled={Boolean(busy)} onClick={exportPack}>Download audit pack</button>}
    </div>
    {canExport && <p className="mt-2 text-sm text-muted">The ZIP includes the linked certificate, findings, closure records, history and finished uploads.</p>}
    {loadingError ? <p className="mt-2 text-sm text-bad" role="alert">{loadingError} <button className="ops-button" onClick={() => setRefresh((n) => n + 1)}>Refresh evidence</button></p>
      : files === null ? <p className="mt-2 text-sm text-muted">Loading evidence…</p>
      : files.length === 0 ? <p className="mt-2 text-sm text-muted">No files attached.</p>
      : <ul className="mt-2 divide-y divide-border" aria-label="Evidence files">{files.map((file) =>
        <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={file.id}>
          <div className="min-w-0 break-words"><p className="font-medium">{file.display_name}</p>
            <p className="text-muted">{formatSize(file.size_bytes)} · {file.uploader_email}
              {file.committed_at ? <> · <time dateTime={file.committed_at}>{new Date(file.committed_at).toLocaleDateString()}</time></> : " · Unfinished upload"}</p></div>
          {file.committed_at && <button className="ops-button" disabled={Boolean(busy)} onClick={() => download(file)}
            aria-label={`Download ${file.display_name}`}>Download</button>}
        </li>)}</ul>}
    {canEdit && <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={upload}>
      <label className="garage-field min-w-0 flex-1">Evidence file
        <input className="ops-input min-h-11 w-full min-w-0" type="file" name="iso-file" accept={ISO_FILE_ACCEPT} required
          aria-describedby="iso-evidence-formats" disabled={Boolean(busy)} />
      </label>
      <button className="ops-button" disabled={Boolean(busy)}>Upload evidence</button>
      <p id="iso-evidence-formats" className="w-full text-sm text-muted">{ISO_FILE_FORMATS} · Up to 15 MiB per file.</p>
    </form>}
    {busy && <p role="status" className="mt-2 text-sm text-muted">{busy}</p>}
    {notice && <p role="status" className="mt-2 text-sm text-good">{notice}</p>}
    {error && <p role="alert" className="mt-2 break-words text-sm text-bad">{error}</p>}
  </section>;
}
