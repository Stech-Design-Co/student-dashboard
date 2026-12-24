---
version: alpha
name: Liquid
description: The student dashboard's Liquid theme - a dark, Apple-Liquid-Glass-inspired layout over a painted backdrop, where only floating controls and navigation get glass, that glass really bends what is behind it, and what you read lies on dark plates. Values are the defaults (Graphite surface, Blue accent, Glass 50). Source of truth is web/src/styles/liquid.css and web/src/components/Settings/themes.ts; when they change, update this file.
colors:
  primary: "#0091ff"
  primary-fill: "#0071c7"
  on-primary: "#ffffff"
  neutral: "#11151d"
  surface: "#11151d"
  surface-tray: "#1a212d"
  surface-raised: "#242b37"
  on-surface: "#f5f5f7"
  on-surface-variant: "#c3c4cf"
  on-surface-dim: "#a9aab8"
  glass-1: "rgba(150, 156, 180, 0.12)"
  glass-2: "rgba(150, 156, 180, 0.20)"
  glass-3: "rgba(150, 156, 180, 0.27)"
  glass-4: "rgba(150, 156, 180, 0.34)"
  line: "rgba(255, 255, 255, 0.09)"
  line-strong: "rgba(255, 255, 255, 0.20)"
  error: "#ff453a"
  on-error: "#ffa7a2"
  warning: "#ffd60a"
  on-warning: "#ffea80"
  success: "#30d158"
  on-success: "#93e7a8"
typography:
  headline-lg:
    fontFamily: Inter Variable
    fontSize: 3rem
    fontWeight: 700
    letterSpacing: -0.022em
  headline-md:
    fontFamily: Inter Variable
    fontSize: 1.7rem
    fontWeight: 600
    letterSpacing: -0.016em
  headline-sm:
    fontFamily: Inter Variable
    fontSize: 1.3rem
    fontWeight: 600
    letterSpacing: -0.008em
  body-lg:
    fontFamily: Inter Variable
    fontSize: 1.6rem
    fontWeight: 600
    letterSpacing: -0.008em
    fontFeature: "'tnum' 1"
  body-md:
    fontFamily: Inter Variable
    fontSize: 1.4rem
    fontWeight: 400
    letterSpacing: -0.008em
  body-md-strong:
    fontFamily: Inter Variable
    fontSize: 1.4rem
    fontWeight: 600
    letterSpacing: -0.008em
  body-sm:
    fontFamily: Inter Variable
    fontSize: 1.3rem
    fontWeight: 400
    letterSpacing: -0.008em
  label-md:
    fontFamily: Inter Variable
    fontSize: 1.1rem
    fontWeight: 600
    letterSpacing: -0.008em
    fontFeature: "'tnum' 1"
  label-sm:
    fontFamily: Inter Variable
    fontSize: 1.05rem
    fontWeight: 500
    letterSpacing: -0.008em
rounded:
  cell: 0.7rem
  meter: 0.4rem
  group: 1.6rem
  control: 1.9rem
  popover: 2.2rem
  pane: 2.4rem
  full: 9999px
spacing:
  page: 3rem
  page-compact: 1.2rem
  page-roomy: 5rem
  gap: 1.2rem
  pane-padding: 1.8rem
  control-height: 3.6rem
  nav-item: 4.2rem
  rail: 6.8rem
  sidebar-open: 30rem
  tray-width: 35rem
  popover-width: 33rem
components:
  button:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.full}"
    height: 3.6rem
  button-hover:
    backgroundColor: "{colors.glass-4}"
  button-primary:
    backgroundColor: "{colors.primary-fill}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
  nav-item:
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.full}"
    height: 4.2rem
  nav-item-selected:
    backgroundColor: "{colors.glass-3}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md-strong}"
  plate:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.pane}"
    padding: 1.8rem
  popover:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.popover}"
  settings-group:
    backgroundColor: "{colors.glass-1}"
    rounded: "{rounded.group}"
  input-field:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.control}"
---

# Liquid

Designed afresh on 2026-12-23 around the glass, which stayed. Source of truth: `web/src/styles/liquid.css` (all of it), `components/Liquid/`, `themes.ts`.

## Overview

A calm, dark dashboard for one student: week calendar in the middle, email under it, a tray with assignments, agenda and to-dos on the right, and a sidebar that folds to a capsule. It borrows the discipline of Apple's Liquid Glass (Human Interface Guidelines and WWDC 2025 and 2026 talks), not its spectacle. **Two materials and one fill:**

- **Glass** is for what floats: sidebar, tray, a page's side list, the gear. Never for content.
- **Plates** are for what you read: calendar, email and the pages lie on the picture as dark, plain sheets (76% of the surface colour, a hairline edge, no blur, no shadow).
- **A neutral fill** is for what you press, on either of them. Never glass on glass, never a box in a box: groups in one pane are separated by a hairline.

Hierarchy comes from size, weight and grouping, not from boxes.

## Colors

- **Backdrop:** folds of cloth painted in code (`components/Liquid/backdrop.ts`), one palette per Surface: Graphite steel blue, Charcoal grey, Slate teal, Stone copper. At the sides, under the glass, each fold ends in a crisp edge, because glass only shows where there is an edge to bend. The middle is soft and dark.
- **Surface (#11151d) and tray (#1a212d):** plates and the solid ground; pop-ups, and the glass parts when there is no glass.
- **Text:** #f5f5f7, #c3c4cf, #a9aab8. One set for glass and plates.
- **Fills:** a cool grey (150, 156, 180) at 12, 20, 27 and 34%. 12% groups, 20% controls, 27% selection, 34% hover.
- **Accent (#0091ff):** ten of Apple's system colours to choose from. For the add button, today, the time line, ticks, selection and focus. Where white text stands on it, it is darkened to 78% (`--accent-fill`, blue becomes #0071c7), so the text reaches 4.5:1. As text or an icon it is mixed with white.
- **Red, yellow, green mean how soon something is due.** Always a 24% tint of the colour with light text of the same colour, never white text on a bright block, and always with words ("2d").
- **Calendar colours** work the same way: a 24% tint, light text, and a small rounded bar in the full colour. A deadline or exam has an edge all round instead of a bar, so it stands out from events.

Write code against the CSS variables, never hard-coded hex values. `npm run glass:check` measures every text against the real pixels behind it: at least 4.5:1 on every Surface and at every Glass setting. `design.md lint` composites translucent fills over white; its warnings about them are false.

## Typography

**Inter Variable** (`@fontsource-variable/inter`, SIL Open Font License); Apple devices use their own system font first. **SF Pro must never be bundled**: Apple's licence allows it only in mock-ups for Apple platforms.

- Greeting 3rem at 700, calendar title 2.2rem, group titles 1.7rem, rows 1.4 to 1.5rem, details 1.2 to 1.3rem. The larger, the tighter (-0.008 to -0.022em).
- Weight carries hierarchy: 700 greeting, 600 titles and selection, 500 rows, 400 details.
- Sentence case everywhere, no capitals, not even for weekdays.
- Numbers that line up or change use tabular figures.
- Sizes are in rem on a root that scales with the window, `clamp(7px, 0.4206vw, 10.094px)`: 10px on a 2560 screen. It stops shrinking sooner than Atrium does, so text stays readable. Under 1100px it is a fixed 10px.

## Layout

- Desktop: no page scroll. Sidebar (30rem, folded 6.8rem), then the greeting row over the page: calendar and email (fluid) and the tray (35rem). 1.2rem between panes; the outer edge follows the Edges setting (1.2, 3 or 5rem).
- **Sidebar, top to bottom:** fold button, pages, exams, calendars, and Claude usage at the foot. The icons stand on one axis, open or folded, so folding only takes the words away. Folded, exams, calendars and usage open beside it.
- **Tray:** one pane, three groups. The line between two groups is also the handle that resizes them.
- **Under 1100px:** one column (calendar, email, assignments, agenda, to-do), the page scrolls, and the sidebar is a capsule at the bottom with the same icons; its pop-ups open upwards. Under 720px a month shows a coloured line per item, a week wraps the names, and Settings fills the width.
- Test at 2560x1277 at 1x and 1707x903 at 1.5x, in Edge; then 1280x800, 900x1100 and 390x844.

## Elevation & Depth

- **Real glass** is drawn with WebGL on one canvas behind the page (`glassPage.ts`), exactly under each element; the HTML on top stays sharp. The renderer and its material (`glass.ts`) are Sid's "Liquid glass, close match", unchanged. It bends the backdrop at the rim over 44px with a little colour split, is lightly frosted, lights up under a press and swings a little when the sidebar folds. It can only bend its own backdrop, never the page's HTML.
- **Pop-ups** (Settings, event details, menus, beside the rail, the undo toast) and the bar on small screens float over text, so they use the browser's blur. All share one recipe: tray colour at 90%, a 1px light edge, a soft shadow, 2.2rem corners.
- The canvas draws only while something moves, and nothing at rest. Without WebGL, or when the system asks for less transparency or more contrast, glass and plates are solid.
- **Glass** in Settings (`--g`, 0 to 1, default 0.5): more is clearer.

## Shapes

Circles for icon buttons and ticks, capsules for everything else you press, 2.4rem corners for panes and plates, 1.6rem for a group inside one, 0.7rem for events. A row's highlight reaches into the margin and is rounded.

## Components

- **Icons:** Phosphor (MIT), regular weight, filled when selected; small arrows and ticks bold. A house, a tick in a circle, an envelope, a sunrise (planner). White on coloured tiles in Settings. No Apple artwork.
- **Due tag:** a tinted capsule that is also the tick; on hover a ring shows it can be pressed. To-dos and calendars have a round tick, calendars in their own colour.
- **Rows:** hairlines start where the text starts. The handle to drag a row hangs in the margin and shows on hover or focus, always on touch screens.
- **Today** is a filled circle around the number, as in a paper calendar, and a faintly lighter column.
- **Events:** name on the left, time on the right; where both don't fit, the time goes under the name.
- **Calendar navigation:** two round arrows and a "Today" capsule.
- **Settings:** sections with coloured tiles on the left, one inset sheet per group on the right, a white capsule on the slider.
- **Undo toast:** bottom centre, with a line that runs out over its 20 s; under the mouse or focus it waits.
- **Empty lists** say so in a few words ("Nothing due.").
- **Focus:** a 2px accent outline, never removed without a replacement.

## Motion

Short and in answer to something: 0.14 to 0.32s, `cubic-bezier(0.2, 0.8, 0.2, 1)`, springs for pills. **Never animate a width that lays out the calendar.** Folding the sidebar sets the final layout once, then stretches the content from where it was (`useFold` in `LiquidShell.tsx`); only the sidebar's own box changes width. `node scripts/smooth-check.mjs` measures it. Reduced motion removes it all.

## Do's and Don'ts

- Do keep glass on floating navigation and controls; put what is read on a plate.
- Don't put glass on glass, or a box in a box. Anything on glass or a plate uses the neutral fill.
- Do use the accent only for selection, today, ticks, focus and the one main button.
- Don't put white text on a bright colour. Tint it, or darken it.
- Don't bundle SF Pro or any font or asset without a licence that allows sharing the dashboard.

## Open decisions

Ask Sid; status is tracked in `.claude/project/state.md`.

- Hover sidebar: open over the page floating or edge to edge, and whether the hover trigger is the expand button only or the whole rail.

# Blueprint

The third theme (built 2026-12-22). Everything above is Liquid only. Source of truth: `web/src/styles/blueprint.css` and `web/src/components/Blueprint/`. Where the look came from, and what was left out: `docs/firecrawl-look.md`.

- **Idea:** one ruled frame. Panels are cells of a single grid, divided by 1px lines that run past the frame to the window's edges, with small grey stars wherever lines meet (they move with a dragged line) and a small notch in each cell's corner. No cards, no shadows.
- **Brackets:** what can be ticked stands in monospace brackets, like `[ Alex ]`: `[2D]` in the due colour, `[ ]` for a to-do, `[✓]` when done. No boxes. On hover the brackets brighten.
- **Its own icons:** Lucide (ISC licence), 1.6 line on a 24 grid with square ends, like a drafting pen; never filled. Atrium and Liquid use Phosphor. `icons.tsx` picks by theme.
- **Drafting marks:** meters are rows of ticks, like a ruler; deadlines and exams in the calendar are hatched; room left over in the nav, under Claude usage and on the pages is faintly dotted paper (`--dots`).
- **Frosted glass on pop-ups only:** event details, right-click menu, calendars list, Settings, tooltips and the undo toast. 72% tint, `blur(20px) saturate(1.5)`, a 1px edge, a soft shadow. Solid under reduced transparency or increased contrast. A panel never blurs; `npm run blueprint:check` fails if one does.
- **Resizable panes:** every line between Home's panes can be dragged, or moved with the arrow keys. Only the two panes beside it change. The line itself lights up in the accent; there is no grip. Double-click resets that column, Settings > Appearance > Pane sizes resets all and leaves the places. Each pane keeps a minimum size; under 1100px there is nothing to drag. Uses Atrium's handle (`Handle` in `Splitter.tsx`).
- **Movable panes:** hover the middle of a pane's top edge and a small grip shows. Picked up, the pane is the page's only card: 1.6rem corners, a shadow, `--surface`, and it follows the pointer 1:1 (a big one shrinks so it doesn't hide the places it can go). An accent mark shows the half of a pane it would take; near a column's side edge it becomes a column of its own, three at most. Esc or letting go elsewhere changes nothing. Keyboard: Tab to the grip, arrow keys move, Esc puts it back. Reset in Settings > Appearance > Pane places. Under 1101px there is no grip; the panes stack in the chosen order. Rules in `layout.ts`, dragging in `useLift.ts`.
- **Modes:** dark (default, `#0a0a0a`) and light (`#f9f9f9`), in Settings > Appearance. The other settings of the look are fixed.
- **Type:** Inter everywhere, weights 450 to 500; monospace for `[ Alex ]`, the brackets and the small labels. Pane headings are sentence case, 1.6rem, white, no marker. Small monospace capitals are for sections, weekdays and meter names only.
- **Nav:** icon and name; the current page is accent text on a 9% accent tile. The add button is the one control that glows: darker inside along the bottom, hairline shadows under it. Other buttons are a 6% fill without an outline, 1rem corners, and shrink 2% when pressed.
- **Accent:** orange by default, `#fa5d19` (light `#f0500f`, and `#b83604` where it is text); blue, deep crimson and black or gray in Settings > Appearance, each with its own values per mode in `blueprint.css`. Text and ink reach 4.5:1, fills 3:1 (`blueprint:check accents`). With crimson, late tags turn orange-red so they aren't taken for the accent. It marks selection: the current page, `[ Alex ]`, today, the time line, checked boxes, the add button. **It never marks a deadline.** Ink on it is near-black; white misses AA.
- **Due colours:** kept away from the accent by hue and by shape. Red leans crimson (`#ff5c77`, light `#b81035`), yellow leans lemon (`#f4dc4e`, light `#665200`), green `#4fd483` (light `#116337`). A due tag is always in brackets and always has its text (`[2D]`); the accent never is, except in `[ Alex ]`. A done tag is neutral, not accent.
- **Usage colours** stay the ones chosen for the usage panel.
- **Sizes:** the shared `rem` scale, but it stops shrinking at 7.18px (Sid's laptop). Under 1100px: one column, the page scrolls. Under 720px: nav on top, 44px targets, week and month scroll sideways, with the hours staying in view.
- **Calendar blocks:** the title sits at the top, where the event starts, with the time under it in the second text colour.
- **Lists:** the row under the mouse gets a faint fill to the cell's edge. A list with more below fades out at the bottom; at its end the fade is gone.
- **Collapsed nav:** the button beside `[ Alex ]` folds the nav to icons, the current page on a faint accent tile. Remembered. Offline or refused changes show as a "!" that opens it again. Tablet too; on a phone the nav stays a strip of names.
- **Motion:** quick and flat, no overshoot; reduced motion is respected as in the other themes.

# Pages (Planner, Assignments, Emails)

Shared by all themes; `web/src/components/Pages/pages.css`. First versions, Sid hasn't judged them.

- Rows are the lists' own rows: due tag that is also the tick, title, then details. Without a due date the tag is an empty box; where nothing can be ticked there is no box.
- The main list is on the left and wider, what feeds it on the right. In Liquid the left one is a plate and the right one floating glass; in Blueprint both are cells.
- Row buttons (`.act`) are quiet and always visible, so they work by touch and keyboard. "In your plan" is an outline and a check, never a filled button.
- Under Today is a field for a new to-do: Enter adds it at the end of today, and it is an ordinary to-do on Home too.
- The planner says where something came from ("from yesterday") in plain grey. Nothing there turns red because a day passed; only a real due date has a colour.
- From 1101px, Assignments shows class and due time in columns of their own.
