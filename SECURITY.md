# Security

## Reporting a vulnerability

Report security issues privately with **Security → Report a vulnerability** on this repository (private
vulnerability reporting is enabled), or message the maintainer through the LinkedIn profile linked in the README.
Please do not open a public issue. Reports are acknowledged within a few days.

## Design

FleetOps serves a static frontend. Its SQL engine (DuckDB-WASM), reader (Tesseract.js, pdf.js), fleet inputs and files run in the browser. A configured deployment offers an optional Supabase-backed team register for authenticated case metadata. Each signed-in team has its own case and membership access boundary. The browser keeps authentication tokens in memory.

## Threats and controls

Every control marked *CI* is checked on every commit by the end-to-end security tests in
[`web/e2e/security.e2e.ts`](web/e2e/security.e2e.ts), which run the production build in a real browser.

| Threat | Control | Verified by |
|---|---|---|
| Script injection (XSS) from imported files or scanned text | React escapes all rendered values; procedure Markdown escapes raw HTML and restricts link schemes; KaTeX runs in its untrusted mode; chart labels and tooltips draw text on canvas. **Strict Content Security Policy:** no `'unsafe-inline'` for scripts; each page allows only its own bootstrap scripts, pinned by SHA-256 at build time | *CI*: a hostile workbook (`<script>`, `<img onerror>`, `<svg onload>` in headers and cells) renders as text; a script injected into the page is refused |
| SQL injection through column names or values | Identifiers double-quote-escaped, literals single-quote-escaped, constants passed as literals | *CI*: id `X-001'); DROP TABLE vehicles; --` is stored literally and the table survives |
| Data exfiltration by injected code | CSP `connect-src` allows this site, the optional NHTSA VIN decoder, and exactly one Supabase project when Team cases is configured. The database engine runs in a **blob worker**, which inherits the page's policy (a URL-loaded worker would get none on GitHub Pages) | *CI*: every request from every page, worker included, goes to the app's own origin |
| Cross-team access and lost concurrent edits | The database restricts shared rows to verified active members, inbox rows to the account receiving them, and mutations to authenticated case roles. Updates check the saved revision. | `supabase/tests/shared_cases.sql` |
| Unauthorized ISO evidence access or incomplete export | A private team bucket permits authenticated reads only. Upload reservations are scoped to an ISO record and uploader and finished files are immutable in FleetOps. Audit ZIPs require an accountable manager or team administrator and verify each attachment’s size and SHA-256 before download. | `supabase/tests/iso_evidence.sql`, `web/e2e/iso-evidence.e2e.ts` |
| Code loaded from third parties at runtime | Everything is self-hosted, including DuckDB's parquet and json extensions, which are downloaded at build time, **checked against pinned SHA-256 hashes**, and served from this site | *CI*: same-origin check above; the build fails on a hash mismatch |
| Clickjacking (another site framing the app) | Pages cannot send `frame-ancestors`, so a hashed bootstrap script hides any page framed by another origin and tries to break out | *CI*: a page on another origin framing the app sees it hidden; the app's own pages are unaffected |
| Malformed or hostile input reaching parsers | **Property-based fuzzing** (fast-check) of Markdown rendering, CSV export to the engine, header detection, VIN and OCR text parsing, spreadsheet-formula escaping and encryption round-trips | `web/src/lib/fuzz.test.ts`, every CI run |
| Executable document uploads | Scanning accepts PDF, raster images and plain text; HTML and SVG are rejected, and legacy active content downloads without an executable same-origin preview | `docscan.test.ts` |
| Someone else using the same computer | **Optional passphrase:** every stored sheet, document, scan, garage record and SOP note is sealed with AES-256-GCM; key from PBKDF2-SHA-256 with 600,000 iterations and a random salt; key kept only in the tab's memory; passphrase never stored | *CI*: stored data contains no plate, VIN, name or SOP note text, and no note is left in localStorage; a wrong passphrase is refused; a reload locks again. Unit tests: tamper detection, fresh IVs |
| Lost or interleaved local writes | IndexedDB saves resolve only at transaction commit; warehouse builds are serialised; protecting and unprotecting write in an order that never leaves data sealed without its key header | `task-queue.test.ts`, storage transaction handlers |
| Other apps sharing a hosting origin | Service-worker caches are namespaced by application scope; cache cleanup never deletes another app's caches | `service-worker.test.ts` |
| Spreadsheet formula injection in exports | Text cells with a formula prefix (`= + - @`, also after whitespace) or a leading tab / CR / LF are prefixed with `'` | `exporters.test.ts` |
| Forged licence keys | Ed25519 signature checked offline; private key kept off the repository (`~/.config/fleetops/`, mode 600) | `license.test.ts` |
| Tampered offline download | SHA-256 checksum and a **signed build-provenance attestation** (Sigstore) with every release | `gh attestation verify FleetOps-offline-<version>.zip -R Pemalahmad/FleetOps-KPI-Dashboard` |
| Offline server exposed to the network | Launchers bind to `127.0.0.1` / `localhost` only; the Windows server refuses paths outside the app folder | `offline/serve.ps1` |
| Compromised build pipeline | GitHub Actions pinned to commit SHAs; workflows read-only by default, write permissions only on the job that needs them; checkouts without stored credentials; `npm ci --ignore-scripts`; every Python install `--require-hashes` from `requirements/*.txt` (CI fails if they drift from `uv.lock`); Docker base image pinned by digest and the container runs as a non-root user; branch rules: no force-push or deletion of `main`, pull requests must pass CI | [OpenSSF Scorecard](https://securityscorecards.dev/viewer/?uri=github.com/Pemalahmad/FleetOps-KPI-Dashboard), weekly |
| Vulnerable dependencies | npm audit (shipped dependencies: any high/critical fails; development tooling: fails once a fixed release exists, `web/scripts/audit-dev.mjs`) and pip-audit on pushes, pull requests and weekly; Dependabot alerts and automatic security-fix pull requests; CodeQL on every push | `.github/workflows/security-audit.yml` |
| Secrets committed by mistake | GitHub secret scanning with **push protection** (a push containing a key is blocked); history scanned; signing key never tracked | Security tab |

## Scope notes

- The demo fleet is synthetic. Do not report its data as a leak.
- `'unsafe-inline'` remains for **styles** only (charts and the maths renderer set inline styles). Styles cannot run
  code or send data under this policy.
- `'wasm-unsafe-eval'` lets the browser compile the WebAssembly engines (DuckDB, Tesseract); it does not allow
  JavaScript `eval`.
- The CSP is defence in depth, not a guarantee: same-origin requests and each explicitly configured service remain allowed.
- GitHub Pages cannot send custom headers, so the policy is delivered by `<meta>`; `frame-ancestors` (clickjacking)
  therefore cannot be enforced there. Deployments that need clickjacking protection must send `frame-ancestors` as an
  HTTP response header from a host that supports it.

## Verification boundaries

Automated checks and source review reduce risk; they do not prove the absence of vulnerabilities or bugs. Audit
results are time-dependent: check the latest dependency-security and CodeQL runs before a release.

Without a passphrase, fleet inputs and documents are stored on the device unencrypted; treat a shared browser profile
as shared access. **With** a passphrase, sheets, documents, scans, garage records and SOP review notes are encrypted (notes
that older versions kept in local storage are moved into the encrypted workspace and deleted on first load). Passphrase protection guards data at rest: while the fleet is unlocked in
a tab, anyone using that tab can see it; close or reload the tab to lock it. A forgotten passphrase cannot be recovered,
by design. "Delete my fleet data" clears the device workspace, including SOP notes. Teams manage hosted records and exported packs through their retention policy.

## No back doors

The hosted team service can access the case records an authenticated team shares. The local passphrase and fleet files stay on the device, and the shared case workflow cannot unlock the vault or change vehicle release checks. The rules below are
checked by the e2e suite and code review.
Licence keys are client-side checks: they decide which features a packaged build shows, never access to data.

### Rules for every change

These rules hold for every change. A change that breaks one is rejected, whatever it adds.

1. **Network destinations are explicit.** The app talks to its own origin, to NHTSA's VIN decoder on explicit request,
   and to the single configured HTTPS Supabase project for signed-in Team cases. Adding any other host, beacon, analytics, CDN, font or update check needs the maintainer's explicit approval
   *and* an update to the CSP in `web/scripts/postbuild.mjs`, `PRIVACY.md` and the e2e same-origin test.
2. **No hidden control.** No debug query parameters, hidden routes, master licence keys, environment-variable bypasses,
   remote configuration, kill switches or auto-update. Licence keys are verified only with the Ed25519 public key in
   `web/src/lib/license.ts`; never add an alternative path.
3. **No script execution from data.** No `eval`, `new Function`, inline event handlers or `'unsafe-inline'` scripts.
   HTML from text goes only through `web/src/lib/markdown.ts`. Every inline `<script>` is hashed into the CSP by
   postbuild; never render a CSP `<meta>` in `layout.tsx`.
4. **Local fleet data stays sealed.** The local fleet is saved through `web/src/lib/workspace.ts`, which seals it
   with the vault key when a passphrase is set. Never write owner data to `localStorage`, cookies or a new store;
   never store the passphrase or key; never write plaintext over sealed data. Demo actions live in tab memory only.
   An explicitly linked fleet shares case metadata with its authenticated team. Keep fleet files and vehicle document bytes local. Files explicitly attached to an ISO record go only to the configured private team bucket.
5. **Safety gates cannot be bought.** Garage XP, missions and badges never waive an expired document, an open repair,
   an unknown evidence gap or a missing reviewer (`web/src/lib/garage.ts`).
6. **Supply chain stays pinned.** GitHub Actions by commit SHA; least-privilege `permissions` per job; `npm ci
   --ignore-scripts`; Python installs with `--require-hashes` from `requirements/*.txt`; DuckDB extensions checked
   against pinned SHA-256 hashes in `web/scripts/copy-assets.mjs`; Docker base image by digest.
7. **Secrets never enter the repository.** The licence signing key lives at `~/.config/fleetops/license_ed25519.pem`.

## Reviewed advisories

`osv-scanner.toml` records two SheetJS advisories that do not apply (fixed in xlsx 0.20.3, which this project installs
from the SheetJS CDN; the npm registry copy is stuck at 0.18.5, so OSV flags every version).

## Current upstream finding (2026-11-17)

GHSA-fc5q-39xc-vjpf / CVE-2026-112366 affects `picomatch` (≤ 4.0.7, slow regular expression) in the development
tooling (linter and test runner). It never ships in the app, and imported fleet files are not interpreted as glob
patterns. No patched version is listed upstream; the full dependency audit fails intentionally until one is, while
production dependencies are audited separately. See
[review details](docs/SECURITY_REVIEW_2026-11-17.md#upstream-dependency-finding).
