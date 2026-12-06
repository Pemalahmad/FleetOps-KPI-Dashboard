# Evidence (measured 2026-12-06)

| Measure | Value | Source |
|---|---|---|
| Interactive elements in main | 103 | browser count of a, button, input, select |
| Distinct font sizes rendered | 16 (10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 17, 18, 20, 22, 23, 30, 38 px) | computed styles of text nodes |
| Distinct text colours | 9 | computed styles |
| Running animations on an idle page | 6 (live ticker, sparkline, garage scene) | `document.getAnimations()` |
| JavaScript loaded for the first view | 3.3 MB over 128 requests, about 8 s to settle | Playwright response sizes |
| Page height | 5,003 px; 1,389 words | browser |
| Header actions before the queue | 4 (EHS, Analytics, Alerts 99+, Report accident) + 7 on the release desk (GCC rules, GCC reminders 530, Overdue escalations 94, Shared cases, Damage SOP-09, Practice a damage case, Download shift handoff) | `garage-page.tsx:124-128`, `command-board.tsx:200-210` |
| Duplicated destinations | EHS and Analytics buttons repeat sidebar links; Shared cases and Damage SOP-09 repeat EHS and System pages | same |
| Three alert counters for one inbox idea | Alerts 99+, GCC reminders 530, Overdue escalations 94 | screenshots |
| Empty band under the title | 250 px reserved for an illustration the page never shows; fixed in PR #65 (`globals.css:315`) | layout measurement 250 → 68 px |
| States | error (pipeline and garage evidence, with Review pipeline / Reload), loading, empty (0 cases), disabled (Report accident while loading), focus via shared ops-button | `garage-page.tsx:131-136` |
| Reduced motion | honoured in 22 places, including scroll and the 3D scene | grep `prefers-reduced-motion` |
| Honesty labels | "simulated demo fleet", "Practice garage · actions stay in this tab", "FleetOps records actions and deadlines; it does not contact authorities, insurers or managers" | screenshots |
| Mobile | 7 desk buttons stack into 4 rows before the first number; top tabs scroll sideways | `garage-mobile.png` |
