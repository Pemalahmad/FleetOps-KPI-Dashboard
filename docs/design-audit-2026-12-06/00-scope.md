# Scope

- **Audited:** Daily command (`/`), the garage: `web/src/components/garage/garage-page.tsx`, `command-board.tsx`, `garage-3d.tsx`, `live.tsx`, styles in `web/src/app/garage.css` and `globals.css`. Static build with a fresh engine export, demo fleet, 1440×900 light and dark, 390×844 mobile.
- **Primary user:** a fleet or workshop manager at the start of a shift.
- **Primary task:** see which vehicles cannot be released and act on the next one.
- **Constraints:** Next.js static export, DuckDB-WASM in the browser, existing FleetOps tokens, GCC rule pack.
- **Reference:** the lessons already applied in the EBITDA simulator: paper-style restraint, not the "AI dashboard" look; numbers and charts before paragraphs; one type scale; reuse accepted components; one place for each action.
