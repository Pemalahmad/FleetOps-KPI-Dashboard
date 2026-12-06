import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

const target = process.env.FLEETOPS_ISO_TEST_ORIGIN ?? "http://127.0.0.1:4310/";
const endpoint = process.env.FLEETOPS_ISO_EVIDENCE_URL ?? "";
const key = process.env.FLEETOPS_ISO_EVIDENCE_KEY ?? "";
const bucket = "fleet-iso-evidence";
const roles = ["admin", "owner", "manager", "outsider"] as const;
type Role = typeof roles[number];
const account = (role: Role) => ({
  email: process.env[`FLEETOPS_ISO_EVIDENCE_${role.toUpperCase()}_EMAIL`] ?? "",
  password: process.env[`FLEETOPS_ISO_EVIDENCE_${role.toUpperCase()}_PASSWORD`] ?? "",
});
const result = <T>(response: { data: T; error: { message: string } | null }): T => {
  if (response.error) throw new Error(response.error.message);
  return response.data;
};
const bytes = (text: string) => Buffer.from(text, "utf8");
const digest = (buffer: Buffer) => createHash("sha256").update(buffer).digest("hex");

async function auth(role: Role) {
  const client = createClient(endpoint, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const response = await client.auth.signInWithPassword(account(role));
  if (response.error) throw new Error(response.error.message);
  return { client, user: response.data.user.id };
}

async function browserAccount(browser: Browser, role: Role, team: string) {
  const context = await browser.newContext({ serviceWorkers: "block", timezoneId: "Asia/Dubai" });
  const page = await context.newPage();
  await page.goto(new URL("team-cases/", target).href);
  await page.getByLabel("Work email").fill(account(role).email);
  await page.getByLabel("Password", { exact: true }).fill(account(role).password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("combobox", { name: "Team", exact: true }).selectOption(team);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "EHS, cases & ISO", exact: true }).click();
  await page.getByRole("tab", { name: "ISO certification", exact: true }).click();
  return { context, page };
}

async function open(page: Page, tab: string, title: string) {
  const back = page.getByRole("button", { name: "Back to register" });
  if (await back.isVisible()) await back.click();
  await page.getByRole("button", { name: tab, exact: true }).click();
  await page.getByRole("button", { name: `Open ${title}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

async function attach(page: Page, name: string, buffer: Buffer, mimeType = "text/plain") {
  await page.getByLabel("Evidence file", { exact: true }).setInputFiles({ name, mimeType, buffer });
  await page.getByRole("button", { name: "Upload evidence", exact: true }).click();
  await expect(page.getByText("Evidence uploaded.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `Download ${name}`, exact: true })).toBeVisible();
}

async function reserve(client: SupabaseClient, team: string, record: string, name: string, buffer: Buffer) {
  return result(await client.rpc("fleet_reserve_iso_file", {
    p_team: team, p_iso: record, p_name: name, p_size: buffer.length, p_mime: "text/plain", p_hash: digest(buffer),
  }));
}

test("ISO audit readiness, uploads and the audit pack work with private shared evidence", async ({ browser }) => {
  test.skip(!endpoint || !key || roles.some((role) => !account(role).email || !account(role).password),
    "Four synthetic accounts are required for the shared ISO evidence workflow.");
  test.setTimeout(180_000);
  const [admin, owner, manager, outsider] = await Promise.all(roles.map(auth));
  const teamName = "Synthetic ISO readiness " + Date.now();
  const team = result(await admin.client.rpc("fleet_create_team", { p_name: teamName }));
  for (const [role, member] of [["owner", owner], ["manager", manager]] as const) {
    const code = result(await admin.client.rpc("fleet_invite_member", { p_team: team, p_email: account(role).email }));
    expect(result(await member.client.rpc("fleet_join_team", { p_code: code }))).toBe(team);
  }

  const assignment = { owner_id: owner.user, manager_id: manager.user };
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dubai", dateStyle: "short" }).format(new Date());
  const date = (offset: number) => new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10);
  const create = async (record: object) => result(await admin.client.rpc("fleet_save_iso", {
    p_team: team, p_id: null, p_revision: null, p_record: { ...assignment, ...record },
  }));
  const certificateTitle = "Road safety certificate";
  const auditTitle = "Depot surveillance audit";
  const findingTitle = "Brake checklist corrective action";
  const certificate = await create({
    kind: "certificate", title: certificateTitle, status: "verified", standard: "ISO 39001:2012",
    entity: "Synthetic Fleet", scope: "Rental fleet maintenance", issuer: "Synthetic Certification",
    certificate_number: "TEST-42", issue_on: date(-60), due_on: date(160), evidence: "Issuer verification TEST-42",
  });
  const auditFields = { kind: "audit", status: "scheduled", certificate_id: certificate, audit_type: "surveillance", due_on: date(7) };
  const audit = await create({ ...auditFields, title: auditTitle });
  const unrelated = await create({ ...auditFields, title: "Unrelated audit" });
  const finding = await create({
    kind: "finding", title: findingTitle, status: "open", certificate_id: certificate, audit_id: audit,
    severity: "major", due_on: date(-1), notes: "Update and resample the brake inspection checklists.",
  });
  const unrelatedBytes = bytes("Unrelated audit sample.");
  const unrelatedFile = await reserve(admin.client, team, unrelated, "unrelated.txt", unrelatedBytes);
  result(await admin.client.storage.from(bucket).upload(unrelatedFile.storage_path, unrelatedBytes, { contentType: "text/plain" }));
  result(await admin.client.rpc("fleet_commit_iso_file", { p_team: team, p_file: unrelatedFile.id }));

  const pendingBytes = bytes("This transfer has not been finalized.");
  const pending = await reserve(owner.client, team, audit, "pending.txt", pendingBytes);
  result(await owner.client.storage.from(bucket).upload(pending.storage_path, pendingBytes, { contentType: "text/plain" }));
  expect((await manager.client.storage.from(bucket).download(pending.storage_path)).error).toBeTruthy();
  expect(result(await manager.client.from("fleet_iso_files").select("id").eq("id", pending.id))).toEqual([]);
  expect((await manager.client.rpc("fleet_commit_iso_file", { p_team: team, p_file: pending.id })).error).toBeTruthy();

  const ownerBrowser = await browserAccount(browser, "owner", team);
  const managerBrowser = await browserAccount(browser, "manager", team);
  const operator = ownerBrowser.page;
  const reviewer = managerBrowser.page;
  const readiness = reviewer.getByRole("region", { name: "Audit readiness checklist" });
  try {
    const certificateBytes = bytes("%PDF-1.4\n% Synthetic certificate fixture\n%%EOF\n");
    const auditBytes = bytes("Sampled 12 pre-release checklists. Retest required on three vehicles.");
    const closureBytes = bytes("Retest passed on all three vehicles. Evidence QA-42.");
    await open(reviewer, "Audits", auditTitle);
    await expect(readiness.getByRole("status")).toContainText("Missing evidence 3");
    await expect(readiness.getByRole("status")).toContainText("Open findings 1");
    await expect(readiness.getByRole("status")).toContainText("Overdue 1");
    const repair = readiness.getByRole("listitem").filter({ hasText: findingTitle });
    await expect(repair).toContainText(account("owner").email);
    await expect(repair.locator(`time[datetime="${date(-1)}"]`)).toHaveCount(1);
    const planning = readiness.getByRole("listitem").filter({ hasText: "Audit preparation evidence" });
    await expect(planning.locator(`time[datetime="${date(6)}"]`)).toHaveCount(1);
    await planning.getByRole("button", { name: "Open evidence" }).click();
    await expect(reviewer.getByRole("region", { name: "Audit evidence", exact: true })).toBeFocused();
    await repair.getByRole("button", { name: /Open Brake checklist/ }).click();
    await expect(reviewer.getByRole("heading", { name: findingTitle, exact: true })).toBeVisible();
    await reviewer.getByRole("button", { name: "Back to audit readiness" }).click();
    await expect(readiness.getByRole("status")).toContainText("Missing evidence 3");

    await open(operator, "Certificates", certificateTitle);
    await operator.getByLabel("Evidence file", { exact: true }).setInputFiles({
      name: "wrong.pdf", mimeType: "application/pdf", buffer: bytes("plain text"),
    });
    await operator.getByRole("button", { name: "Upload evidence", exact: true }).click();
    await expect(operator.getByRole("alert").getByText("The file content does not match its extension.")).toBeVisible();
    await attach(operator, "certificate.pdf", certificateBytes, "application/pdf");
    await attach(operator, "certificate.pdf", certificateBytes, "application/pdf");
    await expect(operator.getByRole("button", { name: "Download certificate.pdf", exact: true })).toHaveCount(1);

    await expect(readiness.getByRole("status")).toContainText("Missing evidence 2", { timeout: 25_000 });
    await open(reviewer, "Certificates", certificateTitle);
    const downloadCertificate = reviewer.waitForEvent("download", { timeout: 15_000 });
    await reviewer.getByRole("button", { name: "Download certificate.pdf", exact: true }).click();
    expect(await readFile((await (await downloadCertificate).path())!)).toEqual(certificateBytes);

    await open(reviewer, "Audits", auditTitle);
    await expect(readiness.getByRole("status")).toContainText("Missing evidence 2");
    await attach(reviewer, "audit-report.txt", auditBytes);
    await expect(readiness.getByRole("status")).toContainText("Missing evidence 1");
    await open(operator, "Audits", auditTitle);
    await expect(operator.getByRole("button", { name: "Download audit-report.txt", exact: true })).toBeVisible();
    await expect(operator.getByRole("button", { name: "Download audit pack", exact: true })).toHaveCount(0);
    expect((await owner.client.rpc("fleet_iso_audit_pack", { p_team: team, p_audit: audit })).error?.code).toBe("42501");

    await open(operator, "Findings", findingTitle);
    await attach(operator, "effectiveness-check.txt", closureBytes);
    await open(reviewer, "Findings", findingTitle);
    await expect(reviewer.getByRole("button", { name: "Download effectiveness-check.txt", exact: true })).toBeVisible();
    await reviewer.getByRole("button", { name: "Edit finding", exact: true }).click();
    await reviewer.getByRole("combobox", { name: "Status", exact: true }).selectOption("resolved");
    await reviewer.getByLabel("Corrective action and effectiveness evidence").fill("QA-42 verified independently.");
    await reviewer.getByRole("button", { name: "Save finding", exact: true }).click();
    await expect(reviewer.getByRole("list", { name: "ISO record history" })).toContainText("Finding resolved");

    const finished = result(await manager.client.from("fleet_iso_files").select("*").eq("iso_id", certificate))?.[0];
    expect(finished).toBeTruthy();
    expect(result(await outsider.client.from("fleet_iso_files").select("id").eq("team_id", team))).toEqual([]);
    expect((await outsider.client.storage.from(bucket).download(finished.storage_path)).error).toBeTruthy();
    expect((await outsider.client.rpc("fleet_iso_audit_pack", { p_team: team, p_audit: audit })).error?.code).toBe("42501");
    expect((await manager.client.storage.from(bucket).createSignedUrl(finished.storage_path, 60)).error).toBeTruthy();
    expect((await createClient(endpoint, key).storage.from(bucket).download(finished.storage_path)).error).toBeTruthy();
    expect((await manager.client.storage.from(bucket).upload(finished.storage_path, certificateBytes, {
      upsert: true, contentType: "application/pdf",
    })).error).toBeTruthy();

    await open(reviewer, "Audits", auditTitle);
    await expect(readiness.getByRole("status")).toContainText("Checklist complete");
    await readiness.getByLabel("Show completed checks").check();
    await expect(readiness.getByRole("listitem")).toHaveCount(4);
    await reviewer.setViewportSize({ width: 360, height: 800 });
    expect(await reviewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const evidenceRequest = `**/storage/v1/object/**/${finished.id}`;
    await reviewer.route(evidenceRequest, (route) => route.fulfill({ status: 503 }));
    await reviewer.getByRole("button", { name: "Download audit pack", exact: true }).click();
    await expect(reviewer.getByRole("alert").getByText(/Could not retrieve certificate.pdf/)).toBeVisible();
    await reviewer.unroute(evidenceRequest);

    const zipDownload = reviewer.waitForEvent("download", { timeout: 15_000 });
    await reviewer.getByRole("button", { name: "Download audit pack", exact: true }).click();
    const download = await zipDownload;
    expect(download.suggestedFilename()).toMatch(/^fleetops-audit-.*\.zip$/);
    const zip = unzipSync(await readFile((await download.path())!));
    const manifest = JSON.parse(strFromU8(zip["manifest.json"]));
    expect(manifest.certificate.id).toBe(certificate);
    expect(manifest.audit.id).toBe(audit);
    expect(manifest.findings.map((record: { id: string }) => record.id)).toEqual([finding]);
    expect(manifest.findings[0].status).toBe("resolved");
    expect(manifest.closure_records[0]).toMatchObject({
      iso_id: finding, actor: account("manager").email, action: "resolved",
      snapshot: { checked_by: account("manager").email, evidence: "QA-42 verified independently." },
    });
    expect(manifest.history.some((entry: { iso_id: string; action: string }) => entry.iso_id === finding && entry.action === "created")).toBe(true);
    expect(manifest.files).toHaveLength(3);
    const expected = new Map([["certificate.pdf", certificateBytes], ["audit-report.txt", auditBytes], ["effectiveness-check.txt", closureBytes]]);
    for (const entry of manifest.files) {
      expect(entry.sha256).toBe(digest(expected.get(entry.display_name)!));
      expect(Buffer.from(zip[entry.archive_path])).toEqual(expected.get(entry.display_name));
    }
    expect(Object.keys(zip)).toHaveLength(5);
    expect(strFromU8(zip["audit-summary.txt"])).toContain("Closure records (1)");
    expect(strFromU8(zip["audit-summary.txt"])).toContain("QA-42 verified independently.");
  } finally {
    await Promise.allSettled([ownerBrowser.context.close(), managerBrowser.context.close()]);
  }
});

test("Daily Command shows ISO reminders and manager escalations until the action is cleared", async ({ browser }) => {
  const saved = process.env.FLEETOPS_ISO_ACTIONS_TEST_TEAM;
  test.skip(!saved || !endpoint || !key || roles.some((role) => !account(role).email || !account(role).password),
    "A seeded synthetic audit team with scheduler receipts is required.");
  test.setTimeout(180_000);
  const fixture = JSON.parse(saved!) as { team: string; teamName: string; prep: string; overdueDue: string };
  const [ownerContext, managerContext, outsider] = await Promise.all([
    browserAccount(browser,"owner",fixture.team),browserAccount(browser,"manager",fixture.team),auth("outsider"),
  ]);
  const owner = ownerContext.page;
  const manager = managerContext.page;
  const auditTitle = "Readiness surveillance audit";
  const overdueTitle = "Overdue workshop finding";
  const nav = (page: Page, label: string) => page.getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: label, exact: true }).click();
  const queue = manager.getByRole("region",{ name: "ISO audit actions" });
  const row = (title: string) => queue.getByRole("listitem").filter({ hasText: title });
  const notices = (page: Page) => page.getByRole("list",{ name: "Team notifications" })
    .getByRole("listitem").filter({ hasText: fixture.teamName });
  try {
    expect(result(await outsider.client.from("fleet_iso_readiness").select("record_id").eq("team_id",fixture.team))).toEqual([]);
    await nav(manager,"Daily command");
    await expect(row(overdueTitle)).toContainText("Overdue workshop finding");
    await expect(row(overdueTitle)).toContainText("Open finding · Missing evidence");
    await expect(row(overdueTitle)).toContainText(account("owner").email);
    await expect(row(overdueTitle)).toContainText(account("manager").email);
    await expect(row(overdueTitle).locator(`time[datetime="${fixture.overdueDue}"]`)).toHaveCount(1);
    await expect(row("Upcoming sample finding").locator(`time[datetime="${fixture.prep}"]`)).toHaveCount(1);
    await expect(queue.getByRole("status")).toContainText("Overdue 1");
    await manager.setViewportSize({ width:360,height:800 });
    expect(await manager.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await manager.setViewportSize({ width:1280,height:900 });

    await nav(manager,"Team cases");
    const escalation = notices(manager).filter({ hasText: "Overdue audit action escalated" }).filter({ hasText: overdueTitle });
    await expect(escalation).toHaveCount(1);
    await expect(escalation).toContainText(fixture.overdueDue);
    await nav(manager,"Daily command");

    await nav(owner,"Team cases");
    const reminders = notices(owner).filter({ hasText: "Audit action reminder" });
    const report = reminders.filter({ hasText: "Missing audit evidence" });
    await expect(report).toHaveCount(1);
    await expect(report).toContainText(fixture.prep);
    await expect(reminders.filter({ hasText: "Upcoming sample finding" })).toHaveCount(1);
    await report.getByRole("link",{ name: "Open ISO record" }).click();
    await expect(owner.getByRole("heading",{ name: auditTitle,exact: true })).toBeVisible();
    await attach(owner,"audit-preparation.txt",bytes("Synthetic audit plan and qualified samples"));
    await expect(row("Audit preparation evidence")).toHaveCount(0,{ timeout:25_000 });

    await open(owner,"Findings",overdueTitle);
    await attach(owner,"finding-effectiveness.txt",bytes("Synthetic effectiveness proof QA-84"));
    await row(overdueTitle).getByRole("link",{ name: /Open Readiness surveillance audit/ }).click();
    const readiness = manager.getByRole("region",{ name: "Audit readiness checklist" });
    await readiness.getByRole("button",{ name: /Open Overdue workshop finding/ }).click();
    await manager.getByRole("button",{ name: "Edit finding",exact: true }).click();
    await manager.getByRole("combobox",{ name: "Status",exact: true }).selectOption("resolved");
    await manager.getByLabel("Corrective action and effectiveness evidence").fill("QA-84 verified independently.");
    await manager.getByRole("button",{ name: "Save finding",exact: true }).click();
    await expect(manager.getByRole("list",{ name: "ISO record history" })).toContainText("Finding resolved");
    await nav(manager,"Daily command");
    await expect(row("Upcoming sample finding")).toBeVisible();
    await expect(row(overdueTitle)).toHaveCount(0);
    await expect(queue.getByRole("status")).toContainText("Overdue 0");
  } finally {
    await Promise.allSettled([ownerContext.context.close(),managerContext.context.close()]);
  }
});
