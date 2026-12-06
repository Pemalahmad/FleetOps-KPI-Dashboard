# Verdict: REDESIGN of the Daily command surface

Daily command scores 15/30, below the 20 needed to refine, with weight at 0; the release queue and its data are sound, but the page around them needs to be rebuilt from its one task.

Scope: the Daily command page only. The engine, rules, vehicle dialog and other pages are not part of this.

Top moves:
1. **#10 / #4 — one inbox.** Merge Alerts, GCC reminders and Overdue escalations into one "Needs action" count and one inbox with filters. Evidence: three counters in the header and release desk.
2. **#2 — queue first.** Put the six counts and the first vehicles directly under the title; move Practice, Shift handoff, SOP and Shared cases into one "More" menu, and drop the EHS and Analytics buttons the sidebar already has. Evidence: 11 actions before the queue.
3. **#3 — one type scale.** Cut 16 sizes to 6 (12, 13, 15, 20, 28, 38) and 9 text colours to 4, as in the simulator. Evidence: computed styles.
4. **#9 / #5 — load the garage on demand.** Load the 3D scene and the live feed when they scroll into view, and pause the ticker by default. Evidence: 3.3 MB and 6 idle animations.
5. **#4 — numbers with context.** Each count shows its change since yesterday and a target, the way the simulator's figure strip does. Evidence: "784 Held" with no reference.
