---
version: alpha
name: Liquid
description: The student dashboard's Liquid theme - a dark, Apple-Liquid-Glass-inspired layout over a painted backdrop. Navigation and controls are glass that really bends what is behind it; the calendar, email and the pages are frosted sheets. Every corner is a squircle. Values are the defaults (Graphite surface, Blue accent, Glass 50). Source of truth is web/src/styles/liquid.css and web/src/components/Settings/themes.ts; when they change, update this file.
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
  page: 1.2rem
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
  sheet:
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

The two older themes. Their code stays, but only a build made with `VITE_ALL_THEMES=1` has them (`docs/dev.md`), and nothing new is built for them. What they share with Blueprint (fields, panes, lists, pages, and the rules for all themes) is in `DESIGN.md` at the top of the repo.

# Liquid

Designed afresh on 2026-12-23 around the glass, which stayed; reworked the same day after the owner's review (squircles, sheets, glass controls, own icons, movable panes). Source of truth: `web/src/styles/liquid.css` (all of it), `components/Liquid/`, `themes.ts`.

## Overview

A calm, dark dashboard for one student: week calendar in the middle, email under it, a tray with assignments, today’s plan and to-dos on the right, and a sidebar that folds to a rail. It borrows the discipline of Apple's Liquid Glass (Human Interface Guidelines and WWDC 2025 and 2026 talks), not its spectacle. **Two materials and one fill:**

- **Clear glass** is for what floats: sidebar, side panes, a page's side list, Settings, and the calendar's controls.
- **Sheets** are for what you read most: calendar, email and the pages' main list are the same glass, frosted and tinted 35%, so the picture is only a glow behind them. Apple's own rule is no clear glass under content.
- **A gloss** is for small buttons on a pane: a neutral fill, lit along the top with a thin rim, drawn in CSS. It lights up and gives way when pressed. The calendar's controls are the one place where real glass lies on a sheet; nothing else is glass on glass.

Hierarchy comes from size, weight and grouping, not from boxes.

## Colors

- **Backdrop:** folds of cloth painted in code (`components/Liquid/backdrop.ts`), one palette per Surface: Graphite steel blue, Charcoal grey, Slate teal, Stone copper. At the sides, under the glass, each fold ends in a crisp edge, because glass only shows where there is an edge to bend. The middle is soft and dark.
- **Surface (#11151d) and tray (#1a212d):** the solid ground; pop-ups, and every pane when there is no glass.
- **Text:** #f5f5f7, #c3c4cf, #a9aab8. One set for glass and sheets.
- **Fills:** a cool grey (150, 156, 180) at 12, 20, 27 and 34%. 12% groups, 20% controls, 27% selection, 34% hover.
- **Accent (#0091ff):** ten of Apple's system colours to choose from. For the add button, today, the time line, ticks, selection and focus. Where white text stands on it, it is darkened to 78% (`--accent-fill`, blue becomes #0071c7), so the text reaches 4.5:1. As text or an icon it is mixed with white.
- **Red, yellow, green mean how soon something is due.** Always a 24% tint of the colour with light text of the same colour, never white text on a bright block, and always with words ("2d").
- **Calendar colours** fill the event: a 44 to 27% tint from top to bottom with a thin edge and light text. A deadline or exam starts with a small ring, so it is told apart without its colour.

`npm run glass:check` measures every text against the real pixels behind it: at least 4.5:1 on every Surface and at every Glass setting. `design.md lint` composites translucent fills over white; its warnings about them are false.

## Typography

**Inter Variable** (`@fontsource-variable/inter`, SIL Open Font License); Apple devices use their own system font first. **SF Pro must never be bundled**: Apple's licence allows it only in mock-ups for Apple platforms.

- Greeting 3rem at 700, calendar title 2.2rem, group titles 1.7rem, rows 1.4 to 1.5rem, details 1.2 to 1.3rem. The larger, the tighter (-0.008 to -0.022em).
- Weight carries hierarchy: 700 greeting, 600 titles and selection, 500 rows, 400 details.
- Sentence case everywhere, no capitals, not even for weekdays.
- Sizes are in rem on a root that scales with the window, `clamp(7px, 0.4206vw, 10.094px)`: 10px on a 2560 screen. It stops shrinking sooner than Atrium does, so text stays readable. Under 1100px it is a fixed 10px.

## Layout

- Desktop: no page scroll. Sidebar (30rem, folded 6.8rem), then the greeting row over the panes: calendar over email, and beside them assignments, today’s plan and to-do. 1.2rem between panes and at the window's edge; there is no setting for it.
- **Sidebar, top to bottom:** fold button, pages, exams, calendars, and Claude usage at the foot. The icons stand on one axis, open or folded, so folding only takes the words away. Folded, exams, calendars and usage open beside it.
- **Panes** move and resize as in the other themes (see Panes, below). Exams and usage stay in the sidebar. In the hand a pane is drawn by the browser, because it floats over text; landed, it is real glass again.
- **Under 1100px:** one column (calendar, email, assignments, today’s plan, to-do), the page scrolls, and the sidebar is a capsule at the bottom with the same icons; its pop-ups open upwards. Under 720px a month shows a coloured line per item, a week wraps the names, and Settings fills the width.

## Elevation & Depth

- **Real glass** is drawn with WebGL on one canvas behind the page (`glassPage.ts`), exactly under each element, in two layers: panes first, then the controls on them; the HTML on top stays sharp. The renderer and its material (`glass.ts`) are the owner's "Liquid glass, close match"; only its corner now follows the same curve as the CSS. It bends the backdrop at the rim over 44px with a little colour split, is lightly frosted, lights up under a press and swings a little when the sidebar folds. It can only bend its own backdrop, never the page's HTML.
- **Pop-ups** (Settings, event details, menus, beside the rail, the undo toast) and the bar on small screens float over text, so they use the browser's blur. All share one recipe: tray colour at 90%, a 1px light edge, a soft shadow, 2.2rem corners (times the squircle factor).
- The canvas draws only while something moves, and nothing at rest. Without WebGL, or when the system asks for less transparency or more contrast, every pane is solid.
- **Glass** in Settings (`--g`, 0 to 1, default 0.5): more is clearer.

## Shapes

**Squircles everywhere** (`corner-shape: squircle`; radii are multiplied by `--rk`, 1.8, because a squircle of the same radius looks smaller). Capsules are `superellipse(1.4)`. The glass uses the same two exponents, so a pane and its glass share one edge. Only ticks, dots and rings are circles. Where a browser has no `corner-shape`, plain round corners of the old size come back.

An inner corner is the outer one minus the gap. A row's highlight reaches into the margin and is rounded the same way.

## Components

- **Icons:** the pages, Settings and the sidebar button have their own, drawn for this theme (`components/Liquid/icons.tsx`): 1.7 line, squircle corners, filled when selected. The rest is Phosphor (MIT). No Apple artwork.
- **Due tag:** a tinted capsule that is also the tick; on hover a ring shows it can be pressed. To-dos and calendars have a round tick, calendars in their own colour.
- **Rows:** hairlines start where the text starts. The handle to drag a row hangs in the margin and shows on hover or focus, always on touch screens.
- **Today** is a filled squircle around the number and one lane of light from its name down to the last hour. The time stands in a small pill at the hours, with a thin line across the week that is strong only today.
- **Events:** name on the left, time on the right; where both don't fit, the time goes under the name.
- **Email:** cards in one, two or three columns by the pane's width: the sender's initials in a squircle, sender, subject, reason.
- **Calendar controls:** three pieces of glass: the views, then an arrow, "Today", an arrow. At most three groups in a bar.
- **Settings button:** a glass pill with a gear and its name, centred to within a hundredth of a pixel.
- **Settings:** sections with coloured tiles on the left, one inset sheet per group on the right, a white capsule on the slider.
- **Undo toast:** bottom centre, with a line that runs out over its 20 s; under the mouse or focus it waits.
- **Empty lists** say so in a few words ("Nothing due.").

## Motion

Short and in answer to something: 0.14 to 0.32s, `cubic-bezier(0.2, 0.8, 0.2, 1)`, springs for pills. **Never animate a width that lays out the calendar.** Folding the sidebar sets the final layout once, then stretches the content from where it was (`useFold` in `LiquidShell.tsx`); only the sidebar's own box changes width. `node scripts/smooth-check.mjs` measures it. Reduced motion removes it all.

## Do's and Don'ts

- Do keep clear glass on navigation and controls; put what is read on a sheet.
- Don't put glass on glass, except the calendar's controls. Don't put a box in a box.
- Do use the accent only for selection, today, ticks, focus and the one main button.
- Don't put white text on a bright colour. Tint it, or darken it.

## Open decisions

Waiting on the owner.

- Hover sidebar: open over the page floating or edge to edge, and whether the hover trigger is the expand button only or the whole rail.

# Atrium

The first theme. Source of truth: `web/src/styles/atrium.css` over the shared `base.css` and `tokens.css`; ten backdrops and five pane surfaces in `themes.ts`.

- **Corners:** the same squircles as Liquid (`corner-shape: squircle`, `--rk` 1.8). Radii are concentric: a panel's is a control's plus the 1.6rem between them, and what sits in a strip has the strip's radius minus the gap. **The gap is multiplied by `--rk` too**, or the curves don't run parallel. A control's is half a small button's height, so a small square button is one whole squircle.
- **Buttons:** one quiet fill, no outline, no bevel. What is on is a lighter fill inside its strip, with the same gap on all four sides. Strips and gaps are whole pixels (`round()`), so icons stand in the middle on every screen.
- **The bar at the top right** is a panel in small: pages, then the gear as one more button of the same size.
- **Panes** move and resize; default sizes are the old layout's.
