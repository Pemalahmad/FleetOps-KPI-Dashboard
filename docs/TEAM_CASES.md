# Team cases

Open **Team cases** in FleetOps and sign in with the verified account issued by your team administrator. An administrator creates the team and a single-use invitation for each manager's work email. The manager signs in on any device and redeems the code. Use **Remove access** to revoke a member's access to that team's records.

## Share cases and assign responsibility

- Create an EHS report directly in the shared register or link an existing browser fleet under **Link this browser’s fleet**. Linking is an explicit choice. When that fleet is open with a signed-in team member, FleetOps shares its active case summaries and newly opened cases. The team copy owns assignments, shared notes and EHS progress. Browser-only case notes and document files stay in the local workspace. Keep personal medical details in authorized records.
- Choose a case owner, an accountable manager and a follow-up date. Both accounts receive an assignment in their notifications inbox. A shared update records the signed-in actor, assignment, date, stage and note. A stale update asks the user to refresh before trying again.
- The server checks overdue cases every five minutes, including while nobody has the dashboard open. The same account and deadline produce one overdue notice per case. Compliance notices cover the statutory date and the assigned follow-up. EHS notices use the current follow-up date. The inbox travels with the account. Desktop notifications are optional while FleetOps is open.
- EHS follows escalation, containment, corrective action and independent closure. The reviewer records the external reporting decision and reference.
- For registration or inspection closure, confirm the updated document on a linked fleet device and open Daily Command. Its existing vehicle and evidence checks verify the upload. The shared case receives the accepted reference and expiry. The upload itself, fleet data and vehicle release review remain in that browser.

## Deploy

Use a dedicated Supabase project in an approved data region. Apply the migrations in `supabase/migrations` in order. Verify the `fleetops-overdue-cases` Cron job is running. Leave the `fleet_private` schema out of the Data API's exposed schemas. Review authentication settings. Issue individual verified email/password accounts through Supabase Auth. The default Supabase email service has restricted delivery, so configure an approved SMTP provider if the organization wants email account invitations or password recovery.

Set GitHub Actions variables `FLEETOPS_TEAM_URL` and `FLEETOPS_TEAM_KEY` to the project HTTPS URL and its **publishable** API key. GitHub Pages compiles the two into the client and adds the single project origin to the CSP's `connect-src`. Never use a secret or service-role key in a build variable. Provide neither value for a local-only build.

Test the browser flow with two separate signed-in browser contexts and a synthetic fleet. Assign a case from the reporter context and verify both assignment and overdue events in the manager context. Test authenticated team isolation, candidate revision checks, notification deduplication and access removal with `supabase/tests/shared_cases.sql` against a disposable PostgreSQL database configured with Supabase Auth roles and functions.

The browser session stays in memory. Reopen Team cases and sign in again after closing or reloading a tab. Unlinking or clearing the local fleet stops sharing from that device. Ask the team's service administrator about hosted case retention or deletion.

To refresh the README recording, use a synthetic team with test cases and assignment notices. Set `FLEETOPS_TEAM_GIF_EMAIL`, `FLEETOPS_TEAM_GIF_PASSWORD` and `FLEETOPS_TEAM_GIF_TEAM` in the recording process, then run `npm --prefix web run gifs teams` against a configured build.

## ISO certification

Use **ISO certification** after signing in to a team. Add the certificate and its scope, then schedule linked audits and assign any findings. An authorized reviewer records issuer verification and an independent manager or administrator verifies finding closure. The inbox receives renewal reminders on entry to the 90-, 60- and 30-day windows, audit reminders within 30 days, and overdue finding escalations. Deadlines are evaluated in Dubai time by the hosted five-minute job. The [master procedure](../fleetkpi/sops/SOP-10-fleet-iso-certification.md) links the operational checks and certification lifecycle.

On an ISO record, upload the issuer certificate, audit report or corrective action and effectiveness evidence. Record editors can upload PDF, JPG, PNG, WebP, DOCX, XLSX, CSV and TXT files up to 15 MiB each. Active members can download finished attachments. If an upload is interrupted, reselect the same file to resume the operation without creating a duplicate. Keep the verification or closure reference on the record so the reviewer can identify the evidence they accepted.

Open a scheduled audit in **ISO certification → Audits** and use **Audit readiness checklist**. It checks the linked certificate, the audit’s finished uploads and findings from that audit. Surveillance and recertification checks flag a certificate that does not cover the audit date. Initial and internal audits check supporting scope evidence. Each action shows the assigned owner and due date. Preparation is due the preceding calendar day in Dubai time. An earlier record deadline takes priority, and a later finding deadline remains visible. Open a listed record to address the issue, or choose **Show completed checks** to review the full list.

Daily Command lists open audit actions due in the next seven days and overdue actions for the selected team. The hosted five-minute job checks Dubai dates and sends the owner one reminder in the seven-day window and one in the one-day window. Overdue actions go to the action manager and the audit manager. An active team administrator receives escalations when neither manager is available. Upload the missing evidence or complete independent finding closure to clear the corresponding check. Inbox notices remain available as history.

Open the audit and select **Download audit pack**. The audit or certificate’s accountable manager and team administrators can export it. The ZIP contains a text summary, a JSON manifest with all linked findings and record events, independent closure snapshots, and finished attachments from the audit, its certificate and its findings. FleetOps verifies the size and SHA-256 of each attachment before making the ZIP available. Exported packs contain team data and should follow the organization’s retention and sharing rules.

The `fleet-iso-evidence` bucket is private and uses the same project as Team cases. The migration configures authenticated Storage operations and role checks. Evidence downloads are attachment-only in FleetOps. Follow your organization’s document handling rules when opening files. The dashboard keeps finished documents in the record history. Apply approved retention or correction through the project's Storage API and related record metadata under administrator control. A removed file must be accounted for before the next audit export.

Record the ISO README scene with a synthetic team that has a certificate, scheduled audit, open finding, unfinished readiness actions and finished audit attachment. Set the same recording credentials and run `npm --prefix web run gifs iso`.
