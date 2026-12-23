---
version: alpha
name: Liquid
description: The student dashboard's Liquid theme - a dark, Apple-Liquid-Glass-inspired layout over a painted backdrop, where only floating controls and navigation get glass, and that glass really bends what is behind it. Values are the defaults (Graphite surface, Blue accent, Glass 50). Source of truth is web/src/styles/liquid.css and web/src/components/Settings/themes.ts; when they change, update this file.
colors:
  primary: "#0091ff"
  on-primary: "#ffffff"
  neutral: "#11151d"
  surface: "#11151d"
  surface-tray: "#1a212d"
  surface-raised: "#333944"
  on-surface: "#f2f2f5"
  on-surface-variant: "#a6a6ad"
  on-surface-dim: "#8b8b93"
  glass-1: "rgba(255, 255, 255, 0.06)"
  glass-2: "rgba(255, 255, 255, 0.09)"
  glass-3: "rgba(255, 255, 255, 0.13)"
  glass-4: "rgba(255, 255, 255, 0.16)"
  line: "rgba(255, 255, 255, 0.10)"
  line-strong: "rgba(255, 255, 255, 0.16)"
  error: "#ff453a"
  on-error: "#ffffff"
  warning: "#ffd60a"
  on-warning: "#2b2500"
  success: "#30d158"
  on-success: "#06210e"
typography:
  headline-lg:
    fontFamily: Inter Variable
    fontSize: 2.6rem
    fontWeight: 600
    letterSpacing: -0.008em
  headline-md:
    fontFamily: Inter Variable
    fontSize: 1.5rem
    fontWeight: 600
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter Variable
    fontSize: 1.35rem
    fontWeight: 400
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter Variable
    fontSize: 1.6rem
    fontWeight: 600
    letterSpacing: -0.006em
    fontFeature: "'tnum' 1"
  body-md:
    fontFamily: Inter Variable
    fontSize: 1.4rem
    fontWeight: 400
    letterSpacing: -0.006em
  body-md-strong:
    fontFamily: Inter Variable
    fontSize: 1.4rem
    fontWeight: 600
    letterSpacing: -0.006em
  body-sm:
    fontFamily: Inter Variable
    fontSize: 1.3rem
    fontWeight: 400
    letterSpacing: -0.006em
  label-md:
    fontFamily: Inter Variable
    fontSize: 1.1rem
    fontWeight: 600
    letterSpacing: -0.006em
    fontFeature: "'tnum' 1"
  label-sm:
    fontFamily: Inter Variable
    fontSize: 1.05rem
    fontWeight: 500
    letterSpacing: -0.006em
rounded:
  cell: 0.6rem
  meter: 0.5rem
  tray-panel: 1.6rem
  control: 1.9rem
  popover: 2rem
  tray: 2.4rem
  full: 9999px
spacing:
  page: 3rem
  page-compact: 1.2rem
  page-roomy: 5rem
  tray-padding: 0.8rem
  stack: 0.8rem
  panel-padding: 1.3rem
  control-height: 3.8rem
  icon-button: 4.2rem
  rail: 6.8rem
  sidebar-open: 31rem
  tray-width: 34rem
  popover-width: 32rem
components:
  icon-button:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.full}"
    size: 3.8rem
  icon-button-hover:
    backgroundColor: "{colors.glass-4}"
  collapse-button:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface-variant}"
    rounded: "{rounded.full}"
    size: 3.4rem
  nav-item:
    textColor: "{colors.on-surface-variant}"
    typography: "{typography.body-md}"
    rounded: "{rounded.control}"
    height: 3.8rem
    padding: 1.2rem
  nav-item-hover:
    backgroundColor: "{colors.glass-1}"
    textColor: "{colors.on-surface}"
  nav-item-selected:
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md-strong}"
  rail-item:
    textColor: "{colors.on-surface-variant}"
    rounded: "{rounded.full}"
    size: 4.2rem
  rail-item-hover:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface}"
  dropdown:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.control}"
    height: 3.8rem
  dropdown-open-content:
    backgroundColor: "{colors.surface-tray}"
    rounded: 1.5rem
  tray:
    backgroundColor: "{colors.surface-tray}"
    rounded: "{rounded.tray}"
    padding: 0.8rem
  tray-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.tray-panel}"
    padding: 1.3rem
  popover:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.popover}"
    width: 32rem
  input-field:
    backgroundColor: "{colors.glass-2}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.control}"
  chip-error:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
  chip-warning:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.on-warning}"
  chip-success:
    backgroundColor: "{colors.success}"
    textColor: "{colors.on-success}"
---

# Liquid

## Overview

A calm, dark dashboard for one student: week calendar in the middle, email under it, a floating tray of assignments, agenda and to-dos on the right, and a floating sidebar that collapses to a capsule rail. It borrows the discipline of Apple's Liquid Glass (Human Interface Guidelines and WWDC 2025 and 2026 talks), not its spectacle: **glass is a material for things that float above content (navigation and controls), never for the content itself.** Content stands on the calm, dark middle of the backdrop. The feel should be quiet, precise and native, closer to iOS than to a web template. Hierarchy comes from layout, grouping and type weight, not decoration.

## Colors

One dark painted backdrop carries everything; color in the interface is rare and means something.

- **Backdrop:** folds of cloth painted in code (`components/Liquid/backdrop.ts`), one palette per Surface: Graphite steel blue, Charcoal grey, Slate teal, Stone copper. At the sides, under the glass, each fold ends in a crisp edge, because glass only shows where there is an edge to bend. The middle is soft and dark.
- **Surface (#11151d, Graphite):** the solid ground when there is no glass, and the soft shadow under the calendar, the emails and the greeting.
- **Surface tray (#1a212d):** pop-ups, and the sidebar and tray when there is no glass.
- **Surface raised (#333944):** 11% white over the tray color, for dropdown pills and opaque popover fallbacks. On glass: 10% white.
- **On-surface (#f2f2f5), variant (#a6a6ad), dim (#8b8b93):** text in three steps. With glass on, the lower two are lighter (#c6c6d0, #b3b3bf).
- **Glass fills (white at 6, 9, 13 and 16%):** translucent fills for controls and hover states. They are the "plain translucent fill" used on top of glass, so glass never stacks on glass.
- **Primary (#0091ff, system blue):** the accent, user-selectable from Apple's system colors (blue, green, indigo, teal, orange, pink, purple, red, yellow, silver), each with a matching ink color for text on it. Reserve it for primary actions, focus rings, the active grab handle and selection. It is not decoration.
- **Status (red #ff453a, yellow #ffd60a, green #30d158):** Apple's dark-mode system colors, with dark ink on yellow and green so text stays readable. Use them only for status and due-date urgency, always with a text label too.

Contrast notes from `design.md lint` (2026-11-13): it composites translucent glass fills over white, so its warnings on glass components are false; over the real dark surfaces text contrast is about 13:1. Two warnings are real: white on the blue accent is 3.23:1 and white on red is 3.41:1. Both are fine for icons and large text (3:1) but below WCAG AA (4.5:1) for small text, so don't put small white text on those two colors without a decision (see Open decisions).

Users can switch the surface pair (Graphite, Charcoal, Slate, Stone) and the accent in Settings; the tokens above are the defaults. Write code against the CSS variables (`--lq-base`, `--lq-tray`, `--accent`, `--accent-ink`, `--text`, `--text-2`, `--text-dim`, `--glass*`, `--line*`), never hard-coded hex values.

## Typography

One family: **Inter Variable** (bundled through `@fontsource-variable/inter`, SIL Open Font License), with Apple devices using their own system font first (`-apple-system, BlinkMacSystemFont`). **SF Pro must never be bundled**: Apple's licence allows it only in mock-ups for Apple platforms.

- Slightly tight tracking everywhere (-0.006em body, -0.008em greeting, -0.01em headings) to match Apple's text optics; don't tighten further, Inter gets cramped.
- Weight carries hierarchy: 600 for headings, the greeting, selected items and numbers; 500 for secondary labels and event titles; 400 for body.
- Sentence case for headings and labels. No all-caps labels.
- Numbers that line up or change (usage, counts, times) use tabular figures (`font-variant-numeric: tabular-nums`).
- Sizes are in rem on a scaled root (`html { font-size: clamp(5.7px, 0.4206vw, 10.094px) }`), so 1rem is about 10px on the target 2560px-wide screens and the whole layout scales with the window.

## Layout

A full-height grid with no page scroll on desktop: sidebar column (31rem open, 6.8rem collapsed rail) plus the main area, with 1.2rem gaps. Outer padding follows the Edges setting: Compact 1.2rem, Comfortable 3rem (default), Roomy 5rem; only the outer edge changes, never the gaps between panels, so the mouse never travels further. The root size scales with the viewport width and with browser zoom (`--zoom`, read from outer/inner window width), so Ctrl + enlarges everything while the laptop at 100% keeps the monitor's proportions. The main area is a greeting row over a two-column page: the calendar and email column (fluid) and the tray (34rem). Inside the tray, panels stack with 0.8rem gaps. Grab handles between panels let the user resize, and the split is saved.

Spacing is tight and even, on a loose 0.2rem step; the common values are tokens above. Below 1100px wide, the page stacks into one column and the sidebar becomes sticky.

Test at the real viewports: 2560x1277 at 1x (external monitors) and 1707x903 at 1.5x (laptop), in Edge.

## Elevation & Depth

Two levels, never more:

1. **Ground:** the backdrop, with the calendar and email straight on it over a soft shadow of the surface color. No blur, no box.
2. **Floating:** two kinds.
   - **Real glass: sidebar or rail, tray (on Home and the pages), the gear.** Drawn with WebGL on one canvas behind the page (`glassPage.ts`), exactly under each element; the HTML on top stays sharp text. The renderer and its material numbers (`glass.ts`) are Sid's "Liquid glass, close match", unchanged. It bends the backdrop at the rim over 44px with a little colour split, is lightly frosted, lights up under a press and swings a little when the sidebar folds. The canvas can only bend its own backdrop, never the page's HTML.
   - **Pop-ups** (Settings, event details, rail popovers, undo toast) float over HTML, so they keep the browser's blur: the tray color at 90% by default, a soft top sheen, a large soft shadow and a 1px directional rim.

It draws only while something moves, and nothing at rest. Without WebGL, or when the system asks for less transparency or more contrast, the sidebar, tray and gear are solid. `npm run glass:check` measures the text against the real pixels behind it (at least 4.5:1) on every Surface, and checks the rest and the solid versions.

The material's strength comes from one user setting, **Glass** (`--g`, 0 to 1, default 0.5): more means clearer. For the real glass it runs from dark and frosted (0) to nearly clear (1); for pop-ups it sets transparency, blur and rim.

## Shapes

Deliberately iOS-leaning:

- **Circles** for icon-only buttons (gear, collapse, rail icons). Hover backgrounds are circles around the icon alone.
- **Capsules** for bars, pills, fields, nav items, dropdown heads and segmented controls (radius 1.9rem on a 3.8rem height; the collapsed rail is a true capsule, radius half its width, and the open sidebar keeps that radius so it reads as the same object grown).
- **Rounded rectangles** only where content needs room: calendar cells and events (0.6rem), tray panels (1.6rem), popovers (2rem), the tray (2.4rem).
- **Concentric corners:** an inner radius equals the outer radius minus the padding between them (tray 2.4rem with 0.8rem padding gives 1.6rem panels).

## Components

- **Icon buttons:** 3.8rem circles with the glass-2 fill and sheen, glass-4 on hover, and a directional rim.
- **Icons:** Phosphor (MIT), one weight for the whole app (bold), sized in rem so they scale with the text. The only custom glyph is the calendar with today's date.
- **Collapse button:** a neutral 3.4rem circle like the other icon buttons (no accent, no glow), SidebarSimple glyph in variant text, full text on hover.
- **Nav items:** capsule rows, variant text color; selection is a brighter pill behind the item with a slight inner highlight, the text turns full on-surface at weight 600, and the icon switches to its filled form in the accent. On the rail they become 4.2rem circles.
- **Rail items:** an icon in a 4.2rem circle with an optional small number under it; hovering opens a glass popover beside the rail, bridged so the cursor can travel to it.
- **Dropdowns:** a raised-gray capsule head; when open, the content sits in a darker tray-colored inset with 1.5rem corners.
- **Grab handles:** a thin bar in variant gray at 40% opacity, full accent on hover, drag or keyboard focus. The same look everywhere.
- **Calendar navigation:** previous, Today and next share one capsule with thin dividers, beside the D/5D/W/M selector.
- **Undo toast:** after deleting an event, a glass capsule in the sidebar's bottom-left corner says what was deleted with an Undo button, for 20 s (paused while hovered or focused); Ctrl+Z also undoes.
- **Add task:** the one filled accent button on the page.
- **Focus:** a 2px accent outline on every interactive element, never removed without a replacement.

## Do's and Don'ts

- Do keep glass on floating navigation and controls only; content stands on the backdrop's calm middle, never on glass of its own.
- Don't put glass on glass. Anything on a glass surface uses a plain translucent fill.
- Do use the accent only for primary actions, selection, focus and active handles; don't use it to decorate.
- Do show hierarchy with layout, grouping and weight; don't add borders, dividers or badges to fake it.
- Do make inner corners concentric with their container.
- Don't use all-caps labels, gradient decoration, or a different radius on every element.
- Do support reduced transparency, increased contrast and reduced motion: glass falls back to solid, rims and text strengthen, motion is removed or shortened.
- Do keep motion short and purposeful (0.14 to 0.26s, `cubic-bezier(0.2, 0.8, 0.2, 1)` for movement, fades for appearing), answering a user action.
- Don't bundle SF Pro or any font or asset without a licence that allows sharing the dashboard.
- Do check every new surface at both test viewports.

## Open decisions

These are not settled; don't decide them while doing other work, ask Sid. Status is tracked in `.claude/project/state.md`.

- Hover sidebar: open over the page floating or edge to edge, and whether the hover trigger is the expand button only or the whole rail.
- Small white text on blue (3.23:1) and red (3.41:1) misses WCAG AA: where it occurs (due chips, accent buttons with text), either darken the fill, use dark ink, or accept it as Apple's own pairing.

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
- **Sizes:** the shared `rem` scale, but it stops shrinking at 7.18px (Sid's laptop). Under 1100px: one column, the page scrolls. Under 720px: nav on top, 44px targets, week and month scroll sideways.
- **Calendar blocks:** the title sits at the top, where the event starts, with the time under it in the second text colour.
- **Lists:** the row under the mouse gets a faint fill to the cell's edge. A list with more below fades out at the bottom; at its end the fade is gone.
- **Collapsed nav:** the button beside `[ Alex ]` folds the nav to icons, the current page on a faint accent tile. Remembered. Offline or refused changes show as a "!" that opens it again. Tablet too; on a phone the nav stays a strip of names.
- **Motion:** quick and flat, no overshoot; reduced motion is respected as in the other themes.

# Pages (Planner, Assignments, Emails)

Shared by all themes; `web/src/components/Pages/pages.css`. First versions, Sid hasn't judged them.

- Rows are the lists' own rows: due tag that is also the tick, title, then details. Without a due date the tag is an empty box; where nothing can be ticked there is no box.
- The main list is on the left and wider, what feeds it on the right. In Liquid the right one is the floating tray; in Blueprint both are cells.
- Row buttons (`.act`) are quiet and always visible, so they work by touch and keyboard. "In your plan" is an outline and a check, never a filled button.
- Under Today is a field for a new to-do: Enter adds it at the end of today, and it is an ordinary to-do on Home too.
- The planner says where something came from ("from yesterday") in plain grey. Nothing there turns red because a day passed; only a real due date has a colour.
- From 1101px, Assignments shows class and due time in columns of their own.
