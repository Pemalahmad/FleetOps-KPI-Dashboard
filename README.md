<div align="center">

# FleetOps KPI

**Review vehicle holds, work the damage case, and record who cleared the vehicle for return to service.**

[![CI](https://github.com/Pemalahmad/FleetOps-KPI-Dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/Pemalahmad/FleetOps-KPI-Dashboard/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-FSL--1.1--MIT-105bff)](LICENSE.md)

[Open dashboard](https://pemalahmad.github.io/FleetOps-KPI-Dashboard/) · [Dashboard screenshots](#dashboard-overview) · [Practice a damage case](#practice-the-release-workflow) · [Run locally](#run-locally) · [Read the docs](#documentation)

<img src="docs/screenshots/overview-desktop-light.png" alt="FleetOps Analytics in light mode with compact navigation, live fleet metrics, and KPI trends" width="100%" />

</div>

FleetOps KPI turns Excel, CSV, Parquet, JSON, and document scans into a device-local fleet workspace. The browser runs the same DuckDB pipeline used by the Python CLI: **71 SQL models, 47 validation rules, and 30 data tests**. Fleet files, OCR and release checks stay in the browser. Configured deployments can opt into signed-in EHS, compliance and ISO registers. The ISO register supports private evidence uploads and audit packs.

The included Sahra Mobility demo is synthetic: 6,500 vehicles, 15 workshops, 7 markets, and 18 months of operational history. It is large enough to exercise the full pipeline without presenting fictional results as industry benchmarks.

## Why I built this

I ran service and fleet operations across the GCC and Türkiye: opening service centers, bringing in outside workshops and growing corporate fleets. The hard part was never the dashboard. It was answering two questions quickly: which vehicles are off the road right now, and what has to happen before each one can go back out. That answer usually sat across a workshop export, a registration spreadsheet and whoever was chasing the car.

FleetOps is the tool I wanted then. It takes the files a fleet already has, works out which vehicles are held and why, and lets you trace every number back to the row it came from. I kept it in the browser on purpose: fleet and driver data is sensitive, and a depot manager should be able to try it without asking IT for a server.

## Practice the release workflow

1. Use [the sample fleet import](#try-it-in-30-seconds) to see how missing or expired evidence lands in the vehicle queue. Return to the built-in demo to practice a full release.
2. In **Daily command**, select **Practice a damage case**. Record the initial hold on a synthetic UAE vehicle, then assign or update the case owner and work the SOP-09 steps.
3. Record the deadline sources, evidence, approval, repairs and quality review. Use the **Overdue damage** or stage filter to find the case again.
4. Complete the current source checks and the named reviewer’s handover. Download the release record or the shift handoff directly from the browser.

The first pilot is designed for a Dubai rental depot with 20–100 vehicles, using its existing fleet and workshop exports. [Four-week pilot and scorecard](docs/CASE_STUDY.md#four-week-depot-pilot)

## Dashboard overview

The Overview starts with off-road hours, KPI trends, and the fleet activity chart. Dispatch Lab compares rules visually, Service Board shows workload by stage, and Pipeline shows measured build times. The screenshots use the synthetic Sahra Mobility demo. FleetOps shares the [EBITDA Simulator](https://github.com/Pemalahmad/ebitda-value-lever-simulator) palette and chart styling. Plus Jakarta Sans and IBM Plex Mono are bundled for offline use.

**Desktop** · [Light mode](docs/screenshots/overview-desktop-light.png) · [Dark mode](docs/screenshots/overview-desktop-dark.png)

<details>
<summary>Mobile screenshots</summary>

| Light mode | Dark mode |
| --- | --- |
| <img src="docs/screenshots/overview-mobile-light.png" alt="FleetOps Analytics on a phone in light mode" width="280" /> | <img src="docs/screenshots/overview-mobile-dark.png" alt="FleetOps Analytics on a phone in dark mode" width="280" /> |

</details>

[Open Analytics](https://pemalahmad.github.io/FleetOps-KPI-Dashboard/overview/)

<details>
<summary>Overview recording</summary>

![FleetOps Analytics recording in dark mode](docs/web-overview.gif)

</details>

## Watch it in two minutes

[![A two-minute captioned walkthrough: garage, GCC compliance by country, analytics, metric network, fleet register, pipeline, privacy and procedures](docs/walkthrough-poster.jpg)](docs/walkthrough.mp4)

**[Play the walkthrough](docs/walkthrough.mp4)** (2 min, captioned) · **[Read the case study](docs/CASE_STUDY.md)**: what FleetOps finds in a 6,500-vehicle fleet across the GCC and Türkiye, and what a real pilot would measure.

## What it answers

| Operational question | FleetOps answer |
|---|---|
| **What needs action today?** | The Daily command board puts critical holds, overdue damage deadlines, renewals, dispatch review, handovers, owners and direct vehicle actions in one operating surface. |
| **Can this vehicle legally and safely drive?** | Registration, insurance, licence class, preventive maintenance, recalls, repair gates, and source freshness resolve to one next action. |
| **Where is each car in the workshop, and what was done to it?** | The Service board follows each repair order from booking to delivery, with the job sheet, hours, parts, invoice and the vehicle's service history ([how it works](docs/SERVICE_BOARD.md)). |
| **Where in the GCC should a delivery platform enter, and how?** | GCC market entry compares the six markets on rules, summer ban hours and market size, scores three entry routes (carriers, hybrid, own fleet) with a printed formula, and ranks what has to change. |
| **Which dispatch rule should we run?** | The Dispatch lab runs one simulated day through four dispatch rules and compares on-time delivery, empty miles, utilisation and margin ([model](docs/DISPATCH_LAB.md)). |
| **Is a delivery operation in Saudi Arabia or the GCC worth fixing?** | The Last-mile deal desk builds the business case for a retailer: own fleet versus third-party carriers, the real cost of a failed delivery, and Ramadan and midday-ban capacity. |
| **Once the deal is signed, how does it launch and stay healthy?** | The same desk carries it on: integration design and a pilot with pass marks, a launch in waves until the operation runs without manual intervention, and a book of accounts scored on adoption, delivery and platform health. |
| **Is each vehicle legal in its GCC country?** | Every active vehicle is checked against the published registration, insurance, inspection and operating-card rules of the UAE, Saudi Arabia, Qatar, Kuwait, Bahrain or Oman, with the reason, the authority and a dated source. A check of your records, never a certification ([rules](docs/GCC_COMPLIANCE.md)). |
| **Who owns an overdue GCC inspection or renewal?** | Daily Command records the case owner, manager and follow-up. A confirmed upload that passes the applicable check closes the case and preserves the evidence. |
| **How do we manage ISO certification?** | A shared tracker for certificates, audit dates, findings and evidence, with reminders and an exportable audit pack ([SOP](fleetkpi/sops/SOP-10-fleet-iso-certification.md)). |
| **Can managers share a case and see their notifications on another device?** | Team cases gives invited managers a shared EHS and compliance register, assignments, a case history and overdue notifications. [Team cases setup](docs/TEAM_CASES.md) |
| **How are safety and environmental incidents handled?** | The EHS workspace provides standards, an incident SOP, severity-based escalation, an assigned case owner and independent closure review. |
| **What happens when a vehicle is damaged?** | A damage case holds the vehicle off the road until evidence, approval, repair and a quality check are recorded (SOP-09). |
| **Should we keep this vehicle or replace it, and with an EV or a petrol car?** | The Replace or keep planner prices each vehicle three ways, shows the break-even year and gives one recommendation with its reason. Every assumption is editable and every formula is on the page. |
| **Where is fleet capacity being lost?** | The visual garage and the main metric, off-road hours per vehicle per month, tie the workshop queue to availability. |
| **Why did the KPI move?** | Exact identities, month-on-month decomposition, measured drivers, confidence intervals, and what-if propagation expose the path. |
| **Can the number be trusted?** | Every dashboard value traces through the work tree to its source, validation result, SQL model, and data test. |

## Product tour

| Daily command and visual garage | Metric network |
|---|---|
| ![A 3D fleet garage with road-ready, repair, renewal, accident, dispatch, and safety zones](docs/web-garage.gif) | ![An interactive graph connecting fleet KPIs through identities and measured drivers](docs/web-metric-network.gif) |
| Vehicles appear in their registered colour and body style. Open one to inspect its documents, repair milestones, release gates, owner, and target return date. | Select any metric to inspect its definition, live identity, change decomposition, regression evidence, and downstream impact. |

**GCC compliance escalations.** Track overdue inspections and renewals through owner assignment, manager follow-up and verified document upload.

![An overdue compliance case with a named owner, accountable manager, deadline and case history](docs/web-compliance-escalations.gif)

**ISO certification.** See missing evidence, open findings and deadlines before an audit. Daily Command shows upcoming and overdue audit actions. Attach certificate files and audit evidence. Review finding closure history and download the complete audit pack from the audit record.

![A synthetic fleet's audit reminders and escalations in Daily Command and the ISO readiness checklist](docs/web-iso-certification.gif)

**Team cases.** The shared register gives signed-in managers a case owner, follow-up, history and a personal inbox.

![A synthetic FleetOps team register, shared case history and the manager notification inbox](docs/web-team-cases.gif)

**Environment, health and safety.** Report hazards and incidents, track follow-up and use the SOP and standards from the EHS workspace.

![The EHS incident register, escalation assignment and response SOP](docs/web-ehs.gif)

**Service board.** Repair orders from booking to delivery, with the check-in, tyres, work lines, hours, parts and invoice on one job sheet:

![The service board: a stage-by-stage board of repair orders and a job sheet with check-in condition, tyres, work lines, invoice and vehicle history](docs/web-service-board.gif)

**GCC market entry.** One page for go-to-market. The six GCC markets side by side (VAT, the midday ban and the rider hours it takes a year, population, online sales, and each rulebook marked official, reported or to confirm, with sources), three ways into a market scored on cost per order, payback, asset use, rules confirmed and hiring, the changes ranked by value a year and the steps from discovery to steady state. The business case and the dispatch lab below are drill-downs of this page.

![GCC market entry: the six markets compared, the Qatar rulebook, three entry routes scored, and what has to change ranked by value](docs/web-market-entry.gif)

**Dispatch lab.** The same simulated day run through four dispatch rules, for vans, buses or trucks, with 95% confidence intervals. A live replay at the top plays one shift with all four rules racing:

![The dispatch lab comparing shortest-distance, highest-margin, least-deadhead and earliest-deadline dispatch on on-time delivery, empty miles, utilisation, turnaround and margin](docs/web-dispatch-lab.gif)

**Last-mile deal desk.** The business case for a delivery operation in Saudi Arabia and the GCC. A live replay plays a trading day at the proposed mix, with orders, overflow and failure cost ticking up. Move the captive share and see the saving, payback and cost-per-order curve; build up the cost of one failed delivery; compare routing payback at 40 and 150 stores; see how Ramadan and the summer midday ban push orders to third parties. The Saudi and UAE rules it relies on read as KPIs and charts (driver cost against the Nitaqat floor, capacity through a summer day, the cash-on-delivery share, the Ramadan evening ramp and VAT), each linked to its source and marked official, reported or to confirm. The three operators are illustrative.

![The last-mile deal desk: fleet-mix saving and cost curve, a failed delivery built up, routing payback by network size, Ramadan capacity by hour, and the design constraints as KPIs and charts](docs/web-deal-desk.gif)

**Replace or keep.** Cost of ownership per vehicle from its own usage, energy and workshop records, priced against a new petrol vehicle and a new EV, with the break-even year, the reason for each recommendation and every assumption in view:

![The replace-or-keep planner: fleet capital needed and saving, a vehicle list with cost per km to date, keep, new petrol and new EV, break-even year and a recommendation, then a vehicle's five-year comparison and the editable assumptions](docs/web-replace-or-keep.gif)

The rest of the workspace covers the fleet register, drivers and trips, document OCR, import mapping, customer clock, workshop performance, ledger and assets, compliance, SQL pipeline, operating doctrine, and system design.

## Try it in 30 seconds

1. [Open the dashboard](https://pemalahmad.github.io/FleetOps-KPI-Dashboard/).
2. Download [`samples/fleet-vehicles.xlsx`](samples/fleet-vehicles.xlsx) and drop it on **Import**.
3. Download [`samples/registration-card-sample.png`](samples/registration-card-sample.png) and drop it on **Documents**.
4. Review the repaired record in **Fleet register** and its effect on compliance.

The sample deliberately includes an expired registration, an insurance renewal, a broken VIN, and a missing VIN so the import and evidence workflow can be inspected end to end.

## How it works

```mermaid
flowchart LR
    A["Fleet files<br/>Excel · CSV · Parquet · JSON"] --> I["Ingest + normalise"]
    B["Registration and insurance<br/>images · PDFs"] --> O["In-browser OCR"] --> I
    C["Telematics exports<br/>trips · idle · speeding"] --> I

    I --> V["47 validation rules"]
    V -- blocked --> E["Actionable issues<br/>last good build retained"]
    V -- valid --> D[("DuckDB-WASM<br/>71 SQL models")]
    D --> T["30 data tests"]
    T --> W["Garage · Register · Drivers"]
    T --> K["Analytics · Metric network"]
    T --> P["Pipeline · Exports · SOPs"]
    D -. optional protection .-> S[("IndexedDB<br/>AES-256-GCM")]
```

The browser is the application backend. Next.js ships a static interface, DuckDB-WASM executes the analytical warehouse, and IndexedDB holds the optional encrypted workspace. The only external data service is NHTSA's VIN decoder, called only after the user requests it and protected by a rate limiter and circuit breaker.

### The metric graph

```mermaid
flowchart TD
    N["North star<br/>off-road hours / vehicle / month"] --> A["Availability"]
    V["Visits / vehicle"] --> N
    H["Off-road hours / visit"] --> N
    W["Workshop hours"] --> H
    P["Pick-up hours"] --> H
    B["Back-to-operations hours"] --> H
    O["Still-open hours"] --> H
    PR["Productivity"] -. measured driver .-> W
    PT["Parts on time"] -. measured driver .-> W
    R["Repeat repairs"] -. measured driver .-> CS["CSAT · goodwill"]
    H -. customer impact .-> CS
```

Solid links are exact identities asserted by SQL tests. Dashed links are measured relationships with β, standard error, t, p, 95% confidence interval, R², adjusted R², and F statistics. What-if changes propagate only through drivers significant at `p < 0.05`, then every identity is recalculated exactly.

## Run locally

Prerequisites: **Python 3.11+** and **Node.js 22**.

```bash
git clone https://github.com/Pemalahmad/FleetOps-KPI-Dashboard.git
cd FleetOps-KPI-Dashboard

python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .

fleetkpi web-export --out web/public
cd web
npm ci
npm run dev
```

Open `http://localhost:3000`. The export command packages the SQL engine and synthetic demo fleet for the browser; it does not start a data service.

### Run the warehouse from the CLI

```bash
fleetkpi demo my-fleet
cd my-fleet
fleetkpi validate
fleetkpi build
fleetkpi serve
```

For an empty project, run `fleetkpi init my-fleet`. It creates `fleet.yml`, input templates, and the generated data contract.

## Bring your own fleet

Four tables are required: `sites`, `vehicles`, `work_orders`, and `usage`. Optional inputs add energy, feedback, parts, fines, documents, recalls, budgets, drivers, trips, warranties, add-ons, and service contacts.

- Common exports from Fleetio, Samsara, Motive, Geotab, Verizon Connect, and Webfleet are recognised by column synonyms.
- Powertrains, work-order types, date formats, and numeric formats are normalised before validation.
- Unknown columns can be mapped once in `fleet.yml`.
- Missing optional tables hide their dependent sections instead of breaking the build.

See the generated [data contract](docs/DATA_CONTRACT.md) for every table, field, synonym, and constraint.

## Engineering quality

| Layer | What is checked |
|---|---|
| **Warehouse** | Dependency-sorted SQL models, atomic publication, retained last-good build, validation issues with offending row identifiers, and lineage logs. |
| **Browser** | Static export, strict Content Security Policy, no inline-script escape hatch, offline package, responsive light/dark UI, and reduced-motion support. |
| **Design** | One tile system from [design principles](docs/DESIGN_PRINCIPLES.md): bundled Geist type (no font host), every text colour at WCAG AA 4.5:1 in light and dark, status in words as well as colour, an "as of" stamp on every data page, and loading, empty and error states that never hang. |
| **Untrusted input** | Property-based parser tests, spreadsheet formula neutralisation, hostile workbook rendering tests, and authenticated encryption with tamper detection. |
| **Statistics** | Implemented from first principles and tested against R, SciPy, and statsmodels reference values. |
| **CI** | Python 3.11 and 3.13, web lint/type/unit/build, Playwright security flows, dependency audits, CodeQL, OpenSSF Scorecard, and a Docker demo build. |
| **Shipping** | `npm run ship-check` checks the changelog entry, README links, GIF recording scenes and SQL counts, and prints one pass/fail line each. |

Run the same core checks locally:

```bash
pytest

cd web
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The browser test suite covers strict CSP, injected-script refusal, hostile workbook content, clickjacking protection, encrypted storage, wrong-passphrase rejection, OCR policy, and mobile overflow.

## Repository map

```text
FleetOps-KPI-Dashboard/
├── fleetkpi/              Python package, CLI, contracts, pipeline, and SQL
│   ├── sql/models/        staging → intermediate → marts
│   ├── sql/validation/    source-data rules; zero rows means pass
│   ├── sql/tests/         model grain, range, reconciliation, and identities
│   └── sops/              operating procedures and triggers
├── web/                   Next.js dashboard and DuckDB-WASM runtime
│   ├── src/app/           product pages
│   ├── src/components/    interface, charts, garage, and visual systems
│   ├── src/lib/           engine, statistics, metrics, storage, and security
│   └── e2e/               production-browser security and workflow tests
├── docs/                  architecture, doctrine, contracts, catalog, and media
├── samples/               import-ready workbook and registration-card sample
├── tests/                 Python integration and pipeline tests
└── .github/workflows/     CI, Pages, release, CodeQL, and security audits
```

## Documentation

| Document | Use it for |
|---|---|
| [Fleet software guide](docs/FLEET_SOFTWARE.md) | Owner workflow, supported exports, and product scope |
| [Garage workflow](docs/GARAGE.md) | Stages, gates, alerts, evidence, and handovers |
| [Service board](docs/SERVICE_BOARD.md) | Repair-order stages, the checks each move needs, pay types, invoices and vehicle history |
| [Dispatch lab](docs/DISPATCH_LAB.md) | The dispatch simulation: model, rules, metric definitions and limits |
| [Case study](docs/CASE_STUDY.md) | The demo fleet's findings, the build choices behind them, and a pilot plan |
| [GCC compliance rules](docs/GCC_COMPLIANCE.md) | The six countries' rules, sources, confidence and what is not confirmed |
| [Three Clocks Doctrine](docs/DOCTRINE.md) | Operating model behind the KPI system |
| [System design](docs/SYSTEM_DESIGN.md) | Architecture decisions and hosted-system comparisons |
| [Design principles](docs/DESIGN_PRINCIPLES.md) | Tiles, type, colour, motion, data states, and the UI "Done when" checklist |
| [SQL catalog](docs/SQL_CATALOG.md) | Every model, dependency, validation rule, and test |
| [Data contract](docs/DATA_CONTRACT.md) | Input schemas, accepted synonyms, and constraints |
| [Security](SECURITY.md) | Threat model, reporting, and supported versions |
| [Contributing](CONTRIBUTING.md) | Development workflow and contribution standards |
| [Changelog](CHANGELOG.md) | User-visible changes by release |

## What it does not do (yet)

- It reads telematics exports as files. It does not take live GPS feeds.
- There is no automatic accident detection. Alerts come from imported evidence and reports people file in the app.
- Live events in the demo are simulated, and the demo company, people and results are fictional.
- It has not run with a real depot yet. The [four-week pilot plan](docs/CASE_STUDY.md#four-week-depot-pilot) is how I want to test it, and the GCC rules need a local check before anyone relies on them.

## Licence

[Functional Source License 1.1 with an MIT future licence](LICENSE.md). You may use, modify, and run FleetOps for your own fleet, research, teaching, or client work. Each release becomes MIT two years after publication; versions through `0.5.0` remain MIT.

---

Built by [Mohammad Alahmad](https://linkedin.com/in/pemalahmad). Feedback from anyone running a fleet is welcome: open an issue.
