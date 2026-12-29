# Firecrawl's look, and how Blueprint uses it

Studied 2026-12-22 from the signed-in user dashboard (overview, usage, activity logs, one menu), the public
playground and its mega menu, and the branding data for the site and docs. Look only: nothing was changed.
Not opened: billing, API keys, and Settings (its page can open on billing or show keys). Light mode was read
from the CSS tokens and branding data, not from the signed-in dashboard, which was in dark mode.

This is a style reference. No logo, name, flame, icons, artwork or licensed font goes into the app.

## What it looks like

| Thing | Dark | Light |
|---|---|---|
| Ground | `#0a0a0a` | `#f9f9f9` |
| Surface (menus, cards) | `#171717` | `#ffffff` |
| Raised surface | `#1f1f1f` | `#ffffff` |
| Text | `#f5f5f5`, then white at 72%, 56% | `#262626`, then the same at 72%, 56% |
| Section labels | white at 24% (too faint to copy) | `#262626` at about 24-32% |
| Hairline: faint / muted / loud | `#2a2a2a` / `#333333` / `#404040` | `#ededed` / `#e8e8e8` / `#e6e6e6` |
| Accent | `#fa5d19` | `#fa5d19` (`#ff4c00` as measured on the page) |
| Status red / yellow / green | `#f05545` / `#f0c550` / `#5cd47f` | `#eb3424` / `#ecb730` / `#42c366` |

- **Layout:** 256px sidebar, 64px top bar, content in a ruled frame with 24px gutters. Panels are not cards: they
  are cells of one grid, split by 1px hairlines that run past the frame, with a small cross where lines meet.
- **Density:** low. One headline number or one table per cell, 24px padding, log rows about 80px tall.
- **Type:** Suisse (licensed) for text, Geist Mono for code. Page title about 40px/500, cell title 20px/450,
  controls 14px/450, secondary 13px, section labels 11px/500 uppercase with 0.05em tracking. Weights stay
  between 400 and 500; size and grey do the work.
- **Spacing:** 4px steps. Controls are 32 or 36px tall, padding 8px 12px.
- **Corners:** 8px on small controls, 10px on buttons and nav rows, 16px on menus, 20px on the big input card.
  Cells have square corners.
- **Controls:** white at 4% fill, no border. Selected segment: a lighter pill. Selected nav row: accent text and
  icon on an 8% accent tint; hover uses the same tint. Primary button: solid accent with an inner glow.
- **Pop-ups:** opaque `#171717`, 1px `#2a2a2a` border, 16px corners, shadow `0 12px 24px` at 32% plus
  `0 4px 8px` at 16%. **No blur.** They open under their button; no slide was visible.
- **Motion:** 0.2s colour changes, 0.1s press scale. Content fades in.
- **Focus:** 2px accent outline, 2px offset.

Check of the first reading (Dec 22): `#F9F9F9`, `#262626`, 4px steps, hairlines, soft shadows and Suisse are
right for light mode. Corners are 8 to 20px by element, not a flat 8. The accent token is `#fa5d19`.

## Compared with the Blueprint wireframe

| | Wireframe decides | Firecrawl | Used |
|---|---|---|---|
| Ground, lines | `#0a0a0a`, `#2a2a2a` | the same | the same |
| Accent | `#ff5a1f` | `#fa5d19` | wireframe |
| Grid | lines past the frame, `+` in accent at the six corners | same idea, grey crosses | wireframe |
| Nav | left, text only, uppercase monospace, `[ Alex ]`, `>` on the current page | icons, sentence case | wireframe |
| Headings | uppercase monospace, small accent square | sentence case, large | wireframe |
| Columns | 1.2 / 2 / 1.1, four equal rows | n/a | wireframe |
| Cells | square corners, no fill | same | the same |
| Pop-ups | nothing | opaque | frosted (the owner's ask; Slab shows glass on overlays only) |

## Choices neither one answers

See `DESIGN.md`, "Blueprint", for the values. The reasons:

- **Notes has no panel in the app,** and the wireframe's "Calendar (cont.) / Agenda" cell offers two readings.
  The calendar continues to full height and the agenda takes the Notes cell, so no cell is empty.
- **Gutter 3.2rem, not 8rem.** The wireframe was drawn at 2560x1440; the real page is 1277px tall.
- **Text font:** Inter, already bundled and free. **Label font:** the system monospace font. Geist Mono is free
  (SIL OFL) but would be a new package.
- **Orange against the due tags:** the accent only marks structure and selection, never a deadline. Due colours move away
  from orange (red toward crimson, yellow toward lemon), always sit in a tinted box, and always carry "2d".
- **Smallest text:** the shared scale shrinks with the window. Blueprint keeps it at the owner's screens but stops
  shrinking at the laptop's size, and uses larger steps on tablets and phones.

## Second pass, 2026-12-23

The owner asked for Blueprint to sit closer to the console. No browser was signed in, so this used the notes above plus a new look
at the public playground and pricing pages (dark). Changed from the wireframe's choices to Firecrawl's: grey stars instead of
accent crosses, at every crossing; sentence-case Inter headings without the accent square; icons and sentence case in the nav,
the current page on a 9% accent tile; Inter for hours and times; accent `#fa5d19`; a primary button lit from inside; 16px corners
on pop-ups. Kept: the wireframe's columns and `[ Alex ]`, monospace due tags, frosted pop-ups (the owner's ask; theirs are opaque).

## Third pass, 2026-12-23: the signed-in console again

Overview, monitoring, activity logs and playground, dark, look only. API keys, settings and billing were not opened.
The owner's point: Blueprint still used Atrium's icons and small parts. What the console does with each:

| Part | Console | Blueprint |
|---|---|---|
| Icons | one thin line set on a 24 grid, about 1.5px at 18px, never filled, grey until the row is current | Lucide (ISC licence), 1.5px, square ends like a drafting pen. Not theirs |
| Buttons | 36px, white at 4%, no border, 10px corners, icon + label 14/450; pressed 0.98 | same |
| Main button | accent, dark glow inside along the bottom (`inset 0 -6px 12px`), three hairline shadows under it | same, in the chosen accent |
| Fields | `#141414`, hairline, 8px corners, icon inside at the left | same |
| Segments | one 4% groove, the current one a lighter pill, counts beside the label, hairline between groups | same |
| Group and column labels | 11-12px capitals, spaced, very faint | same, but readable (4.5:1) |
| States and codes | monospace capitals in the state's colour, **no box** | due tags lose their box and get brackets, like `[ Alex ]`: `[2D]` |
| Rows | hairline between, code left, value, state, then one quiet square button | same |
| Cells | lines meet in a small star, and each cell's corner is notched round | stars kept, notches added |
| Numbers | mono label, big 24/500 figure, faint note under it | Claude usage |
| Empty | one centred line in the text colour, the frame stays | same |
| Behind charts | a field of faint typed characters | our own dot field behind empty space |

## Fourth pass, 2026-12-23: from the owner's two screen recordings

The console was signed out, so nothing was read live; everything here is measured from the recordings.

- **Moving characters:** small dim grey monospace on near-black, mostly dots and short upright ticks, busier marks along the
  edges of drifting shapes; ten steps a second, a 2 s loop. Ours is drawn from its own waves and has no code or artwork of theirs.
- **Hover:** one highlight slides between items in about 200 ms, eased out, and fades in 100 to 130 ms.
- **Pop-ups:** a strong soft blur, almost no tint, a thin light edge, about 20px corners. This replaces the opaque pop-ups noted above.

## Fifth pass, 2026-12-24: signed in, element by element

Taken over in our own way: colours in display-P3; filters in one ruled strip; a current-page tile that slides; quiet row buttons;
bigger page titles; a red glow inside the add button instead of a black one; taller menu rows; a short menu opening; fainter
scrollbars; a floor under the smallest text; blank strips between columns (ours sets apart the calendar's views and dates).

Kept, because ours is as good or better: bracket selectors, due tags, ruler meters, the calendar, readable label contrast,
near-black ink on orange, frosted pop-ups, denser lists. Left out: names that fade instead of ending in "…".
