# Interface review: student dashboard (Atrium, Atrium Liquid)

Read-only review, 2026-11-01. Method: `better-interface` with accessibility, layout, typography, ui, writing. Skill `better-colors` is not installed, so color was checked by pixel sampling and WCAG math, not by that skill.

## Scope and coverage

Scope: the one screen (header, Assignments, Exams, Calendar day/week/month, Claude usage bars/gauges/rings, To-do, Settings pane, both themes) at 2560x1440 and 2560x1600, DPR 1. Stack: Vite, React, plain CSS, `motion/react`. Conventions read: `CLAUDE.md` (repo is docs-first, no UI rules), `STATUS.md`, `PLAN.md` §3-4 (tokens, 85% scale). No design-system doc. Out of scope by instruction: layout re-architecture, blank side margins. 1rem = 10.625px at 2560 wide (verified in browser).

| Domain | Evidence inspected | Result |
| --- | --- | --- |
| Accessibility | Tab walk of 22 stops (names, focus ring, size), settings open/Esc focus, source of all components | 6 findings |
| Layout | All screenshots, grid/panel CSS | 2 findings |
| Writing | Labels, aria-labels, tooltips, stub rows | 1 finding (folded into row 12) |
| Typography | Font sizes across all CSS, tabular-nums, truncation | 3 findings |
| Colors | Pixel-sampled contrast, status/usage colors | 3 findings |
| UI polish | Icons, segmented controls, settings surface, both themes | 3 findings |

## Findings (ranked)

| # | Sev | Domain | Location | Before | After | Why |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | HIGH | accessibility | `Lists/lists.css:50` (`.cb .tx`); `Calendar/calendar.css:29-30` (`.wt`,`.ws`); `calendar.css:38` (`.day .ev`) | To-do text is `white-space:nowrap; text-overflow:ellipsis`, no `title`. Verified: a 100-char task renders 225px of 787px, no way to read the rest. Week/month chips clip the same way. | To-do: drop `nowrap`/`ellipsis`, use `overflow-wrap:anywhere` so it wraps (row grows; `.cb` already has `min-height:4rem`). Calendar blocks/chips: add `title={`${i.title} ${i.subtitle}`}` on `.wev` and `.ev`. | Truncation with no route to the full value (escalation trigger). Real data from Hermes/n8n will have long titles. |
| 2 | HIGH | accessibility | `Calendar/WeekView.tsx:47-84`, `MonthView.tsx:19-26` | Events are bare `div`s. A screen reader hears "Physics lecture 9:05-9:55 AM" with no date, no day grouping. Day column headers are not associated with their column. | Wrap each `.col`/`.day` in `<ul aria-label="Monday, Nov 2">` with `<li>` per event; put `aria-current="date"` on the today header and today cell. Title text stays as is. | WCAG 1.3.1: the calendar's date structure is visual only. Read-only content, so no focus stops needed. |
| 3 | HIGH | accessibility | `Settings/SettingsMenu.tsx:124,184` | `role="dialog"` set, but focus is not moved in and not restored. Verified: open, Tab to "Appearance", Esc; `document.activeElement` is `<body>`. No `aria-modal`, no Tab containment. | On open, focus the first `.nav.on`; on close, `gearRef.current?.focus()`. Keep it non-modal (no trap needed), but return focus to the gear. | Keyboard user is dropped to the top of the page every time Esc closes settings (WCAG 2.4.3). |
| 4 | HIGH | color | `Calendar/WeekView.tsx:67,76`, `MonthView.tsx:22` | Done events are `opacity: 0.45`. Computed contrast of the faded title on its chip: red 2.3:1, yellow 3.1:1, neutral 3.6:1. The only done cue is the fade. | Keep full opacity, add `text-decoration: line-through` plus `filter: saturate(.4)` on `.ev.done,.wev.done` (set a `done` class instead of inline style). Check pair stays at or above 4.5:1. | State carried by dimming alone, and text fails WCAG 1.4.3. Computed, not seen on screen (mock data has no done events). |
| 5 | MED | accessibility | `Lists/lists.css:8-14` inside `.list-scroll` (`:54`) | `.grip` has `margin-left:-0.4rem`; `.list-scroll` is `overflow-y:auto`, so it also clips x. Screenshot `focus-2.png`: the grip's 2px focus ring loses its left edge. | `.list-scroll { padding-left: .6rem; margin-left: -.6rem }` or `.grip:focus-visible{outline-offset:-2px}`. | Focus indicator partly cut off (2.4.7 partial). Every other stop (22) showed a full 2px accent ring. |
| 6 | MED | color | `styles/base.css:70` (`.gi::placeholder`) | `color: var(--text-3)` (#7d83a6) on the input fill: sampled 3.8:1. | `.gi::placeholder { color: var(--text-dim) }` (#8d93b5, about 5:1 on the input). `--text-3` then has no users: delete it from all 10 backdrops in `tokens.css`. | Placeholder text under 4.5:1 (1.4.3). |
| 7 | MED | typography | `calendar.css:27,29,30,38,39,40`; `settings.css:30`; `lists.css:29`; `usage.css` | Seven near-equal sizes under 1.3rem: 1.0, 1.05, 1.1, 1.15, 1.2. At 10.625px rem the calendar text is 10.6-11.7px. If the 16-inch runs OS scaling, rem floors at 8.5px and these become 8.5-9.4 CSS px (not verified). | Three tokens: `--fs-xs: 1.2rem` (hour labels, `.ws`, `.mo-more`, swatch labels), `--fs-sm: 1.3rem` (`.wt`, `.ev`, `.tg`), keep 1.4rem body. Hour labels `1rem` -> `1.2rem`. | Smallest text carries times and dates people act on; four near-identical sizes read as noise. Owner chose density, so raise only the floor, not the body. |
| 8 | MED | accessibility | `Usage/UsageRings.tsx:36-37,24` | Outer and inner ring are told apart only by position. Ring color is the usage threshold (blue/yellow), not the metric, so the legend cannot be matched by color. | Add a 0.8rem dot before each `.ring-pct` filled with `v.col`, or label the SVG segments "outer"/"inner" in the legend: "Session (outer)". | Which ring is which is not stated visually (1.3.3). |
| 9 | MED | ui | `Usage/UsagePanel.tsx:84-89`, `icons.tsx:183,188,189` | The used/left toggle glyph (`UsedIcon`) and the Bars icon (`BarsIcon`) are both a pill outline with a fill; at 16px they are near-twins side by side (see rings crop). The toggle is also outside the segmented group, so it reads as a fourth style. | Replace the toggle glyph with text "Used" / "Left" in a `.gb` of `min-width:5.2rem` (the `aria-label` already matches), or add `margin-right:.6rem` and a divider line `1px var(--line-3)`. | Two adjacent controls look the same and do different things. |
| 10 | MED | accessibility | `Calendar/MonthView.tsx:24` | "+2 more" is plain text. The extra events cannot be opened from the month view. | Render as `<button>` that sets view to day with that anchor (`setAnchor(d); setCalendarView('day')`), with `aria-label="Show 2 more events on Nov 3"`. | Dead end: overflow content with no control (hidden behind a non-interactive cue). Reachable via Day view, but nothing says so. |
| 11 | MED | ui | `settings.css:4` (`.pop`), `base.css` (`--pane`) | Settings opens over the calendar with the Clear pane (6% white). Screenshot: a green blur from the Quiz 4 block shows through behind "Calendar"/"Claude usage" nav text; the pane edge is soft over busy content. | `.pop.open { background: color-mix(in srgb, var(--bg) 78%, var(--pane)); }` (about 78% opaque) in both themes; liquid keeps its rim. | Text sits on an unpredictable background; legibility depends on what is behind. |
| 12 | MED | layout | `Calendar/WeekView.tsx` (day mode), `calendar.css:9-10` | Day view stretches one column to about 1050px with no events on an empty day and no empty state; a 50-minute event would be a 1050px-wide bar. | `.wk-grid.one { max-width: 72rem }` and, when `dayItems.length===0`, a `<p class="t2">Nothing scheduled</p>` centred in the column. | Empty and extreme-width states are unfinished. Width cap stays inside the existing layout. |
| 13 | LOW | accessibility | `Lists/lists.css:9` (`.grip`), `base.css:163-175` | Grip 19x30px, glyph #5f6588 at 3.2:1; seg buttons 32px tall, icon seg 32x28. All pass 2.5.8 (24px or spacing exception), below the 40px comfort size used elsewhere. | `.grip{width:2.4rem}` with `margin-left:-.6rem` (keeps the glyph in place), `.sg{min-height:3.2rem}`, `.sg.ico{width:3.2rem}`. | Small targets on a dense UI; the owner may keep as is. |
| 14 | LOW | typography | `base.css:81` (`.sg.on`) | Selected segment goes 400 to 600 weight, so the button widens and neighbours shift a pixel or two when the pill glides. | Reserve bold width: `.sg-label::after{content:attr(data-l);font-weight:600;height:0;visibility:hidden;display:block}` with `data-l` set to the label, or use weight 500 for both states. | Layout shift on every selection; undermines the sliding pill. |
| 15 | LOW | typography | `calendar.css:27` (`.hl`), `:17` (`.wd`), `usage.css:6` (`.gv`), `UsageBars.tsx:11` | Hour labels, week dates, gauge percent, bar labels have no `tabular-nums` (only `.tg`, `.ring-pct`, `.intensity-val` do). | Add `font-variant-numeric: tabular-nums` to `.hl,.wd,.dn,.gv,.t1` in the usage components. | Numbers change width as they update. |
| 16 | LOW | ui | `calendar.css:18,34` | Today marker is a 1.5px accent inset ring: identical in look to the focus ring (`2px solid var(--accent)`). | Make today a fill (`background: color-mix(in srgb, var(--accent) 18%, transparent)`) and keep the accent ring only for focus. | A static state and a transient focus state share one signature. |

## What's already good

- Every interactive control has an accessible name (22 tab stops checked): the due tags use `Mark <name> done`, grips say `Reorder <name>, use arrow keys`, icon buttons have `aria-label` and `title`.
- Visible focus ring on all 22 stops: 2px accent, offset 1-2px, tokenised in one place (the clip in #5 is the only exception).
- Due urgency is colour plus the "3d" number and a date line, so colour is never the only carrier in the lists. Usage color is always paired with the printed percent.
- Contrast on the main text is strong: `--text-2` 8.5:1, ink-on-status tags 6.5-9.2:1, `--text-dim` 6:1.
- Keyboard reorder on the grips works with arrow keys; segmented controls use `aria-pressed`; the gear has `aria-expanded` and a changing label.
- `prefers-reduced-motion` handled twice (CSS rule in `base.css:211`, `MotionConfig reducedMotion="user"` in `main.tsx`), and the liquid theme drops its extra press/stretch motion under it.
- Type and rhythm are consistent: one family, small-caps headings at one size, 0.8rem row rhythm, light-weight large numerals for the greeting and gauges. Spacing is tokenised in rem so the 85% scale applied cleanly.
- Atrium Liquid keeps every contrast value of Atrium (same labels, same fills); the two themes differ in surface only.

## Not checked

- 320px width and 200% browser zoom (desktop-only target; under 1100px the grid stacks, not exercised).
- OS display scaling on the 16-inch (if it runs at 150-200% the rem floor of 8.5px applies; see #7).
- Real screen-reader output (VoiceOver/NVDA); names and roles were read from the DOM and source only.
- DM Sans: Google Fonts were blocked in the sandbox, so shots use the system-ui fallback; metrics and wrapping may differ slightly.
- Pointer-only behaviour: HTML5 drag-and-drop, Today/Next, intensity slider drag, Liquid pointer highlight.
- Settings sections Calendar / Claude usage / Data sources / About (placeholders), and the other nine backdrops and four panes (only Midnight + Clear seen).
- Light mode (none exists), print, high-contrast/forced-colors.
- Writing domain was a light pass (labels and tooltips only); copy such as "Session used" next to a percent was left alone.

## Verification

Passed: `npx vite build` (clean); `vite preview` at :4173; Playwright at 2560x1440 and 2560x1600 for week, month, day, gauges, rings, rings in "left" mode, Done sections open (three lists), settings open (both themes), Liquid theme week; Tab walk (22 stops, all with 2px outline); Esc-from-settings focus loss; long-text truncation (scrollWidth 787 vs clientWidth 225, no title). Screenshots: `/tmp/claude-0/-home-user-homelab-claude-workspace/a4100974-7061-5ec4-b34f-88a11be985b7/scratchpad/review/`.
Not verified: items under "Not checked".

## Verdict

Block: #1-#4 are HIGH. Approve covers only what was inspected; `better-colors` skill was not available, so color rests on sampled math.
