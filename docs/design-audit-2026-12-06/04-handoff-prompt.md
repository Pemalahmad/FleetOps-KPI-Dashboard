```
/make-plan Redesign the FleetOps Daily command page (web/src/components/garage/garage-page.tsx, command-board.tsx, live.tsx, garage-3d.tsx). Current design failed a Dieter Rams audit at 15/30 with low scores on #3 aesthetic (1), #4 understandable (1), #5 unobtrusive (1), #9 environmentally friendly (0) and #10 as little design as possible (1).

Verdict: Daily command scores 15/30, below the 20 needed to refine, with weight at 0; the release queue and its data are sound, but the page around them needs to be rebuilt from its one task.

Why redesign and not refine: total below 20 and one principle at 0; the problems are structural (three inboxes, eleven actions before the queue), not styling.

Preserve:
- The vehicle release queue, its filters and pagination (command-board.tsx).
- The six counts: Held, Needs evidence, Ready for review, Damage deadlines overdue, Accident intake, Handovers today.
- GCC release evidence by country and the damage-recovery stages.
- Honesty labels: "simulated demo fleet", "Practice garage · actions stay in this tab", "FleetOps records actions and deadlines; it does not contact authorities, insurers or managers".
- Existing tokens (accent, good/warn/bad) and the ops-button component; reduced-motion handling.

Discard:
- Three separate counters (Alerts 99+, GCC reminders 530, Overdue escalations 94). Caused failure on #4 and #10.
- EHS and Analytics header buttons that repeat the sidebar; Shared cases and Damage SOP-09 buttons that repeat other pages. Caused failure on #10.
- 16 font sizes and 9 text colours on one page. Caused failure on #3.
- Loading the 3D scene and live feed before the queue is usable; ticker running by default. Caused failure on #5 and #9.

Top moves:
1. #10/#4 one inbox: one "Needs action" count and one inbox with filters (GCC reminder, escalation, alert).
2. #2 queue first: counts and first vehicles directly under the title; Practice, Shift handoff, SOP and Shared cases in one "More" menu.
3. #3 one type scale: 6 sizes (12, 13, 15, 20, 28, 38 px) and 4 text colours.
4. #9/#5 garage on demand: lazy-load the 3D scene and live feed on scroll, pause the ticker by default.
5. #4 numbers with context: each count shows change since yesterday and a target.

Redesign principles in priority order:
1. #2 Useful: a manager opens the page and acts on the first held vehicle without scrolling, on desktop and on a 390 px phone.
2. #10 As little design as possible: every control on the first screen is used daily; nothing repeats the sidebar.
3. #9 Environmentally friendly: the queue is usable before the 3D scene loads; first-view JavaScript cut by at least half.

Deliverables for the plan:
- New layout for the first screen (desktop and 390 px), compared side by side with the current one.
- Unified inbox data model over the three current sources.
- Type and colour tokens in one place, with the contrast test extended to them.
- States checklist: empty, loading, error, success, focus, disabled.
- README GIF re-recorded (garage, compliance scenes) and CHANGELOG entry.
- Cut-over: replace in one release; no flag.
```
