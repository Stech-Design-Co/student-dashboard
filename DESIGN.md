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

Write code against the CSS variables, never hard-coded hex values. `npm run glass:check` measures every text against the real pixels behind it: at least 4.5:1 on every Surface and at every Glass setting. `design.md lint` composites translucent fills over white; its warnings about them are false.

## Typography

**Inter Variable** (`@fontsource-variable/inter`, SIL Open Font License); Apple devices use their own system font first. **SF Pro must never be bundled**: Apple's licence allows it only in mock-ups for Apple platforms.

- Greeting 3rem at 700, calendar title 2.2rem, group titles 1.7rem, rows 1.4 to 1.5rem, details 1.2 to 1.3rem. The larger, the tighter (-0.008 to -0.022em).
- Weight carries hierarchy: 700 greeting, 600 titles and selection, 500 rows, 400 details.
- Sentence case everywhere, no capitals, not even for weekdays.
- Numbers that line up or change use tabular figures.
- Sizes are in rem on a root that scales with the window, `clamp(7px, 0.4206vw, 10.094px)`: 10px on a 2560 screen. It stops shrinking sooner than Atrium does, so text stays readable. Under 1100px it is a fixed 10px.

## Layout

- Desktop: no page scroll. Sidebar (30rem, folded 6.8rem), then the greeting row over the panes: calendar over email, and beside them assignments, today’s plan and to-do. 1.2rem between panes and at the window's edge; there is no setting for it.
- **Sidebar, top to bottom:** fold button, pages, exams, calendars, and Claude usage at the foot. The icons stand on one axis, open or folded, so folding only takes the words away. Folded, exams, calendars and usage open beside it.
- **Panes** move and resize as in the other themes (see Panes, below). Exams and usage stay in the sidebar. In the hand a pane is drawn by the browser, because it floats over text; landed, it is real glass again.
- **Under 1100px:** one column (calendar, email, assignments, today’s plan, to-do), the page scrolls, and the sidebar is a capsule at the bottom with the same icons; its pop-ups open upwards. Under 720px a month shows a coloured line per item, a week wraps the names, and Settings fills the width.
- Test at 2560x1277 at 1x and 1707x903 at 1.5x, in Edge; then 1280x800, 900x1100 and 390x844.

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
- **Focus:** a 2px accent outline, never removed without a replacement.

## Motion

Short and in answer to something: 0.14 to 0.32s, `cubic-bezier(0.2, 0.8, 0.2, 1)`, springs for pills. **Never animate a width that lays out the calendar.** Folding the sidebar sets the final layout once, then stretches the content from where it was (`useFold` in `LiquidShell.tsx`); only the sidebar's own box changes width. `node scripts/smooth-check.mjs` measures it. Reduced motion removes it all.

## Do's and Don'ts

- Do keep clear glass on navigation and controls; put what is read on a sheet.
- Don't put glass on glass, except the calendar's controls. Don't put a box in a box.
- Do use the accent only for selection, today, ticks, focus and the one main button.
- Don't put white text on a bright colour. Tint it, or darken it.
- Don't bundle SF Pro or any font or asset without a licence that allows sharing the dashboard.

## Open decisions

Waiting on the owner.

- Hover sidebar: open over the page floating or edge to edge, and whether the hover trigger is the expand button only or the whole rail.

# Blueprint

The third theme (built 2026-12-22). Everything above is Liquid only. Source of truth: `web/src/styles/blueprint.css` and `web/src/components/Blueprint/`. Where the look came from, and what was left out: `design/firecrawl-look.md`. The owner's favourite: refine it, don't rework it.

- **Idea:** one ruled frame. Panels are cells of a single grid, divided by 1px lines that run past the frame to the window's edges, with small grey stars wherever lines meet (they move with a dragged line) and a small notch in each cell's corner. No cards, no shadows.
- **Brackets:** what can be ticked or chosen stands in monospace brackets, like `[ Alex ]`: `[2D]` in the due colour, `[ ]` for a to-do, `[✓]` when done. In a row of choices (`D 5D [W] M`) the brackets are in the accent and slide to the one you pick.
- **Its own icons:** Lucide (ISC licence), 1.6 line on a 24 grid with square ends, like a drafting pen; never filled. Atrium and Liquid use Phosphor. `icons.tsx` picks by theme.
- **Drafting marks:** meters are rows of ticks, like a ruler; deadlines and exams in the calendar are hatched.
- **Moving characters:** room left over in the nav, under Claude usage and Home's assignments, and on the pages is a window onto one sheet of characters behind the whole page (`drift.ts` works the sheet out, `Drift.tsx` draws it), so a shape that leaves one pane carries on in the next and everything moves at one pace. Three sheets to choose from: Dunes (default), bands that thicken and thin; Clouds, rounder shapes with more empty room; and K curves, the contour lines of slowly shifting hills drawn with `-` `\` `|` `/`, every fourth one stronger, as on a printed map. They never repeat, and a character fades instead of blinking. Settings > Appearance: which one, strength 0 to 200%, speed 0 to 300% (0 stands still). It rests when out of sight or in a hidden tab, and stands still with reduced motion. Only what changed is drawn: 1 to 4 ms a step, 15 steps a second (2026-12-24, 2560x1277). Original drawings, not Firecrawl's.
- **Clear glass on pop-ups only:** event details, right-click menu, calendars list, profile, Settings, tooltips and the undo toast. A 30% tint with a touch of white in it (light 40%), `blur(10px) saturate(1.7)`, a thin light edge, squircle corners, so bright things behind glow through. Settings > Appearance > Frosted pop-ups moves tint and blur together; those are its middle, 50%. Text on it stays at 4.5:1 or more over a busy calendar at every setting (measured 2026-12-27); dark mode's red is lighter there for that. Solid under reduced transparency or increased contrast. A panel never blurs; `npm run blueprint:check` fails if one does.
- **Corners inside corners:** what lights up along a menu's edge has the menu's radius less its padding, so the two curves run side by side. Settings closes with a round X whose centre is the centre of the dialog's corner. Its sizes and gaps are rounded to whole pixels: uneven rounding is what makes a centred thing look off.
- **Settings** is a dialog of 104 by 80rem, or the window less 1.6rem a side. Its text is a step larger than other pop-ups': 1.5rem for what is read and pressed, 1.35rem for what is said about it, 1.3rem headings, 1.9rem for its name. Each section has a line icon, as the pages in the sidebar. On a phone the sections stand in two columns with 44px targets.
- **Lines in menus** (profile, calendars, right-click) stop short of the edges: they start and end where the rows' text does.
- **Drop-down menus** (calendars, profile) are native popovers: the button stays where it is, the menu opens 0.6rem under (or over) it with a 0.13 s fade and a few px of movement.
- **An event is a small ruled sheet:** name, when with `[ CHANGE ]`, calendar, notes, and two cells to press, with lines from edge to edge.
- **The form for assignments and exams** is one dialog, built like the event sheet: heading, fields (dates, times and class are our own, below), and a foot of cells to press, with lines from edge to edge. A round plus in the pane's head and on the Assignments page adds; a pencil at the end of a row edits (on hover or keyboard focus, always on touch), as does Edit in the calendar's pop-up. What's wrong is said in one plain line under the fields, and the field it's about is marked. A click outside closes it only when nothing was typed. An evening exam may end after midnight; the form then says "next day". Code: `WorkForm.tsx`.
- **Settings > Classes** (after Profile, all themes; `ClassesSection.tsx`): a field and add button, then a ruled row per class with how much work it has ("Nothing yet" if none), a pencil, and a remove button only for a class with no work, said once under the list. Rename in place (the name or the pencil; Enter or leaving saves, Esc doesn't). Onto a name that exists, the row asks first, with Cancel focused. A long list scrolls inside the pane; the dialog keeps its size.
- **Repeating events** (`series.ts`): in the event pop-up's time form, a Repeats box opens seven day buttons (from your week start; a pressed one is filled and bold), every week or every other week, and Until, with a line saying how many meetings that makes. The pop-up of a meeting says "One of 19" and asks This one, This and later or All, preset to This one; its edits are saved together when it closes, so the choice can come after the typing. Delete from the key or the right-click menu offers the same three. Editing many, each detail (time, name, calendar, notes) goes to the meetings that have its usual value or the edited one’s old value; one changed on its own keeps it, and the toast says how many did (it wraps to show all of that). On History the meetings changed together are one row that opens.
- **Calendars** are added, renamed, recoloured and deleted in Settings > Calendar (also added from the calendars drop-down, and renamed or recoloured from the line at the end of its row; a long name takes two lines there). Deleting one with events asks: delete them too, or move them to Personal. A feed's calendar keeps its own name and colour; only how you see it changes.
- **Sign-in page** (always Blueprint; `SignIn/`): the frame and moving characters fill the window, and one pop-up box of clear glass stands in the middle, the same as Settings. It looks as this device last did (`sd.look`), so there is no flash. Every other screen (invite, reset, used link) is the same box. What's wrong is said in red under its field, and the focus goes there. A wait counts down in the button's brackets.
- **Settings > Security** (all themes; `SignInSection.tsx`, stored as `signin`): tabs across the top, Sign-in (signing in and devices), Agents, and Messages where the server allows hosts for them; arrows move between them. Agents: a row for each agent with its last use and what it may see as two boxes, Can read and Read emails; the second stays faint until the first is ticked. Boxes are changed together and applied once, under the row: seeing more asks for a passkey or the password, seeing less for neither. Then the keys for scripts, if there are any. New key and How to connect stand at the head; the form for a new key, and the key once made, take the lists' place, so nothing scrolls. A new key stands there once, with a way to the guide, which has it filled in. Ruled rows, words on the left, `[ CHANGE ]` or `[ SIGN OUT ]` on the right. Forms open under their row. Where a passkey will do instead of the password (a new key, letting an agent see more, the address for messages) and you have one that works here, the form shows no password field: its button says "Make key with passkey", and `[ USE PASSWORD ]` at the left brings the field. Closing the system's dialog changes nothing and says nothing. A new password, email address or passkey asks for the password only. Taking something away asks by a second press, "click again". Afterwards the focus goes back to what opened it, or to the next row.
- **History** (from the menu under your name, not in the sidebar; `HistoryPage.tsx`): a page like Emails, ruled rows under a heading per day. Who, the time in monospace, what in words, `[ UNDO ]` at the end; a press on the row opens its changes, each with a sign (+ − ~ ✓). An undo is told by what it did: "20 put back". While something asks for its second press, the line at the foot says what that press will do.
- **Settings > About**: the version, the docs website and the code on GitHub, each opening in a new tab, and at the foot who designed it, small and in monospace. Security's How to connect opens the website's guide with this dashboard's address; a key never goes along.
- **Import and export** (beside History in that menu, and from Settings > Connected services; `ImportPage.tsx`): a page like History. Export and Import side by side, one column on a phone. Under Export, What works: headings, dates, times and repeats with an example each, a sample to copy and an empty Excel file. A schedule that only names weekdays is asked for its first and last day. Files dropped anywhere on the start screen are taken. A preview says what was read, then lists what can’t be read, what is for you to decide, changes and new rows, each with its sign and its tab and row; 100 of a group at a time. The list scrolls and Import stays under it with what stays out.
- **Nothing there yet** is said in words ("No upcoming exams", "Not connected"), never filled with sample data.
- **Corners:** what is round is a squircle (`corner-shape: squircle`, radii times `--rk` 1.8), with concentric radii inside menus. What is square stays square: cells, calendar events, meters, brackets.
- **Resizable panes:** every line between Home's panes can be dragged, or moved with the arrow keys. Only the two panes beside it change. Out of the box: today’s plan, assignments, exams | calendar | to-do, email highlights, Claude usage, the owner's own arrangement and heights (`BLUEPRINT` in `Panes/layout.ts`). The line itself lights up in the accent; there is no grip. Double-click resets that column, Settings > Appearance > Pane sizes resets all and leaves the places. Each pane keeps a minimum size; under 1100px there is nothing to drag. Uses Atrium's handle (`Handle` in `Splitter.tsx`).
- **Movable panes:** hover the middle of a pane's top edge and a small grip shows. Picked up, the pane is the page's only card: 1.6rem corners, a shadow, `--surface`, and it follows the pointer 1:1 (a big one shrinks so it doesn't hide the places it can go). An accent mark shows the half of a pane it would take; near a column's side edge it becomes a column of its own, three at most. Esc or letting go elsewhere changes nothing. Keyboard: Tab to the grip, arrow keys move, Esc puts it back. Reset in Settings > Appearance > Pane places. Under 1101px there is no grip; the panes stack in the chosen order. Rules in `layout.ts`, dragging in `useLift.ts`.
- **Ticks in the calendars list** are brackets, as in the lists, with a heavy tick in the accent: what is shown is plain at a glance.
- **Modes:** dark (default, `#0a0a0a`) and light (`#f9f9f9`), in Settings > Appearance. The other settings of the look are fixed.
- **Type:** Inter everywhere, weights 450 to 500; monospace (Geist Mono, shipped with the app) for `[ Alex ]`, the brackets and the small labels. Pane headings are sentence case, 1.6rem, white, no marker. Small monospace capitals are for sections, weekdays and meter names only.
- **Nav, top to bottom:** greeting and date with the fold button beside them, the pages, the texture, `[ Alex ]`. The current page is accent text on a 9% accent tile that slides to the page you go to. `[ Alex ]` opens the profile, in four blocks: your name (yours to change) with light or dark beside it; History, Import and export; Profile, Security, Appearance, All settings; Sign out. That is the only way into Settings; the accent is in there.
- **Hover:** one highlight slides from item to item, also across a gap or divider (`BlueprintHover.tsx`): 0.2 s, eased out, no bounce; it fades in and out in 0.11 to 0.13 s. It is only a little lighter than the ground, and the text never moves. Menus and every list share it; in a list it runs from edge to edge and stays with its row when the list changes.
- **Buttons:** a thin outline that fills under the mouse and shrinks 2% when pressed. A row's own buttons are quiet until you are on the row. The add button is square, as high as its field, its plus drawn heavier (2.4) than the other icons (1.6), and the one that glows: red inside along the bottom, hairline shadows under it.
- **Accent:** blue by default, `#0026ff` (the owner, 2026-12-29; before that orange). In dark mode it is lifted to `#4763ff`, and to `#7388ff` where it is text, so it can be seen and read on black. Most of Blueprint's other colours are display-P3, so they are more vivid on a wide-colour screen and nearly the same on others. Orange, deep crimson and black or gray in Settings > Appearance, each with its own values per mode in `blueprint.css`. The rainbow dot opens a picker of our own that pops out beside it (`AccentPicker.tsx`, a native popover over Settings): a square for saturation and brightness, a hue strip, the hex in brackets, and an eyedropper where the browser has one (Chrome, Edge). The page follows while you pick. Done, Enter or a click elsewhere keeps the colour among the last five; Esc puts the old accent back. `accent.ts` moves such a colour toward white or black only as far as text, ink and fills need to stay readable, so a very dark one looks lighter in dark mode. Text and ink reach 4.5:1, fills 3:1 (`blueprint:check accents`). With crimson, or a red of your own, late tags turn orange-red so they aren't taken for the accent. It marks selection: the current page, `[ your name ]`, today, the time line, checked boxes, the add button. **It never marks a deadline.** Ink on the blue is white; on orange it is near-black, since white misses AA there.
- **Due colours:** kept away from the accent by hue and by shape. Red leans crimson, yellow leans lemon, green is clear green; values per mode in `blueprint.css`, all at 4.5:1 or more on the ground and on their own tint. A due tag is always in brackets and always has its text (`[2D]`); the accent never is, except around your name at the foot of the sidebar. A done tag is neutral, not accent.
- **Usage colours** stay the ones chosen for the usage panel.
- **Sizes:** the shared `rem` scale, but it stops shrinking at 7.18px (the owner's laptop). Under 1100px: one column, the page scrolls. Under 720px: nav on top, 44px targets, week and month scroll sideways, with the hours staying in view.
- **Calendar:** drawn into the frame, out to the pane's edges. The head is a row of ruled cells and its buttons are cells too. The hours are a ruler with a mark every quarter. Now is an accent flag at the ruler, and a line across today that starts in one of the frame's stars. Today has an accent rule on top and a 4% tint. An event is an outline with two marked corners, 3px thick, in its calendar's colour (lifted when it would be too dark, or too pale in light mode), title first, time under it in monospace (Inter in narrow columns); selected, its outline turns accent.
- **Calendars list:** a calendar's colour is a short line at the end of its row, away from the accent. Clicked, or the row right-clicked, it opens the colour picker with a name field: how you show that calendar here (`calendarLooks`); its own name and colour stay as they came.
- **Lists:** a list with more below fades out at the bottom; at its end the fade is gone.
- **Collapsed nav:** the greeting always stands on two lines, clear of the button beside it; that button, an arrow in a fine ring that turns to point the way the sidebar will go, folds the nav to icons, the current page on a faint accent tile. Remembered, like the width: the line beside the nav can be dragged from 19.5rem down to 14, or moved with the arrow keys, and let go under 10 it settles on icons only (6.2rem); double-click puts back the default, 17rem. It takes 0.32s, easing in and out. On the way icons keep their place, sideways and up and down, and names and greeting fade at their edge; what may not fit has its name on hover. All of it follows one number, `--nav` (`BlueprintNavEdge.tsx`, `nav.ts`). Offline or refused changes show as a "!" that opens it again. A tablet folds too (at most 16rem, nothing to drag); on a phone the nav stays a strip of names.
- **Motion:** quick and flat, no overshoot; reduced motion is respected as in the other themes.

# Atrium

The first theme. Source of truth: `web/src/styles/atrium.css` over the shared `base.css` and `tokens.css`; ten backdrops and five pane surfaces in `themes.ts`.

- **Corners:** the same squircles as Liquid (`corner-shape: squircle`, `--rk` 1.8). Radii are concentric: a panel's is a control's plus the 1.6rem between them, and what sits in a strip has the strip's radius minus the gap. **The gap is multiplied by `--rk` too**, or the curves don't run parallel. A control's is half a small button's height, so a small square button is one whole squircle.
- **Buttons:** one quiet fill, no outline, no bevel. What is on is a lighter fill inside its strip, with the same gap on all four sides. Strips and gaps are whole pixels (`round()`), so icons stand in the middle on every screen.
- **The bar at the top right** is a panel in small: pages, then the gear as one more button of the same size.
- **Panes** move and resize; default sizes are the old layout's.

# Fields and their drop-downs (all three themes)

`web/src/components/Fields/`. No picker is drawn by the browser: no `select`, `datalist`, date or time input.

- **Date:** typed (12/28, dec 28, tomorrow, 2026-12-28) or picked from a month that looks like the one beside the Day view, the chosen day in the accent, today ringed, a Today cell at the foot. A date without a year is the coming one, unless it went by in the last 30 days. Shown as "Mon, Dec 28, 2026", shorter where the field is narrow. Arrows, Home, End, PageUp and PageDown (with Shift: a year), Enter.
- **Time:** typed (7:45, 745, 7:45p, 19:45, noon; without am or pm the 24-hour clock) or picked from columns of hours, minutes in fives, and AM or PM; any other minute typed shows in its place. A pick keeps it open until AM or PM.
- **Class:** free text. A click shows every class, typing narrows it, a new name has an Add row.
- **Fixed lists:** hours, the time zone (typed to search) and the Planner's rough length.
- **One recipe** (`fields.css`, `Drop.tsx`): the theme's pop-up glass and edge, squircle corners with choices rounded concentrically, the menus' sliding highlight, 0.13 s in. It is a popover in the top layer, one edge in line with its field, at least as wide, 0.5rem under it, above when there is no room. One is open at a time. Esc closes only it, Tab moves on, a click elsewhere closes it and nothing else.
- What can't be read is kept as typed and named in the form's error line on save. An exam that is over says "This date has passed." on a line the exam form keeps free, so the buttons don't move.

# Panes (all three themes)

`web/src/components/Panes/`. Home is columns of panes with a handle between any two; hover the middle of a pane's top edge for the grip that moves it. Rules in `layout.ts`, dragging in `useLift.ts`; each theme's stylesheet sets the gap and the look of a pane in the hand. Each theme remembers its own places and sizes, and resets them in Settings > Appearance. `npm run panes:check` tries it in all three.

# Lists: whose order it is

One word for everything dealt with, emails, tasks, assignments and exams alike: Resolve, Resolved, Reopen. It means that it no longer needs you, finished or not. "Done" is only the button that closes a small window, and the name of the field for agents and spreadsheets.

Rows with six dots can be dragged, or moved with the arrow keys on the handle.

- **Assignments, to-dos:** your order, saved with the data.
- **Today’s plan** (the `agenda` pane in the code and in saved layouts): the plan's order. Moving a row here moves it in the Planner. Drag an assignment, exam, to-do or (Blueprint) email in from its own list; it stays there too. Each says what it belongs to: "Lab report" or "Midterm" with its course in small print, "Send Priya the lab data" (an email is named by what it needs, "Reply to Priya Nair" when it doesn't say) with the email's subject. An assignment or exam in today’s plan is a reference: ticking it means today's work on it is done, and it can have its own name there. A to-do is the to-do itself. An email is what it asks of you: ticking it marks the email as dealt with, so it folds into Done there too. Unticked in either Done, it is back in both.
- **Click and double-click:** the box or due tag ticks at once; a click on the words ticks after 0.25 s, so a double click doesn't. To-dos and today’s plan: a double click renames (F2 from the keyboard; Enter or leaving saves, Esc doesn't). Assignments and exams (Home, Assignments page, Resolved folds): it opens their form, and so does a double click on their block in the calendar, whose pop-up waits the same 0.25 s.
- **Right-click menu** (`RowMenu.tsx`; also the menu key or Shift+F10): one menu for rows and calendar blocks, offering only what fits the row, Delete last behind its line. Arrows, Home and End move; Esc, Tab, scrolling or a click elsewhere close it and the focus goes back. The row it belongs to stays lit. Text fields and empty space keep the browser's menu.
- **Exams** that are over go to Resolved unticked, with "Over" where the days stand; Resolved lists exams latest first.
- **Email highlights:** your own emails that aren't resolved or snoozed: sender, when it came ("2h", "Yesterday", "Mon", then the date), subject, and what it needs from you, if anything; that last line stands out when it is due within two days. In Blueprint, what is due within six days or late has its due tag (`[2D]`, in the lists' colours) left of the time. Long ones are cut. In Blueprint, a row whose text is kept on the server shows one of two views (Settings > Emails): **Summary**, the agent's one or two lines under the sender, or **Plain**, the subject and then how the text starts on one line; neither shows what it needs. A row without a summary is Plain, and one without text is as before.
- **The email card** (Blueprint; `Email/EmailCard.tsx`): a press on a row here or on the Emails page (only where that shows the lists alone; there and in Resolved, on its words: the box still ticks) opens a frosted sheet 40rem wide beside it, its middle on the row's middle and 1.6rem clear of the pane's line (right of it where there is no room on the left; on a phone as wide as the screen). Near an edge it shifts to stay whole on screen. From the top: "Email · Yesterday", subject, sender and date; the text, plain, which scrolls inside; the names of attachments after an (i); the draft; the due date in brackets; and Resolve, Add to today's plan, Snooze in cells (news has Resolve and Snooze). Snooze puts its choices where the cells were. The draft is a field to edit with `[ COPY ]`; it saves itself after a pause and as the card closes, and if it can't, the card and the row say so. Esc or a click elsewhere closes the card and the focus goes back to the row. A round X in the top right corner closes it, as in Settings. An email is **resolved** or reopened, never "done", so no button can be taken for a way out; everything else on the dashboard stays "done".
- **Draft button:** only with automatic drafts off and no draft: a filled accent square like the add button, with a network mark (`DraftIcon`), at the right of the due line. Pressed, signals run through the mark (its left column fills, sends along its lines, and the next column fills as they come in), the draft section unfolds, and characters like the backdrop's drift in the accent where the words will be (`Writing.tsx`); the draft then unrolls from the top. With less motion asked for, all of it stands still. "No draft came, try again" beside the button if none did. Only the sample data has an agent that answers so far; elsewhere it says that none is connected.
- **Exams** (by date) and, in Blueprint, **email highlights** (newest first) sort themselves until you move one. Your order then holds (on every device with the API), and new ones go where they belong by date. Put them back in the list's own order and it sorts itself again.

# Pages (Planner, Assignments, Emails)

Shared by all themes; `web/src/components/Pages/pages.css`. First versions, the owner hasn't judged them.

- **Emails in Blueprint** (`EmailDesk.tsx`, `desk.css`; the owner's idea, 2026-12-28) is read like a mail app, but nothing is sent from it. Four panes, which move and resize like Home's and are remembered on their own: "Just so you know" at the far left, "Needs something from you" (with Snoozed and Resolved under it), the open email, and the reply. The first email that needs something is open; resolving, snoozing or making a to-do goes on to the next. What you can do with an email stands above its text, so rows stay two texts and a tag.
- The reply pane always keeps its place, so nothing jumps from one email to the next: a draft to edit, quick changes (Shorter, More formal, Friendlier, Start over), your own words, then Copy and Copy and resolve. Without a draft: what it should say, quick answers, Draft a reply. News only has the button.
- **Long subjects:** one line that fades out under "Just so you know", two lines under "Needs something from you", three above the text. What is cut off shows in full on hover (`cut.ts`), eight lines at most.
- In a window up to 1100px wide the page is the two lists alone, and an email opens as the card.

- Rows are the lists' own rows: due tag that is also the tick, title, then details. Without a due date the tag is an empty box; where nothing can be ticked there is no box.
- The main list is on the left and wider, what feeds it on the right. In Liquid the left one is a sheet and the right one clear glass; in Blueprint both are cells.
- Row buttons (`.act`) are quiet and always visible, so they work by touch and keyboard. "In your plan" is an outline and a check, never a filled button.
- Under Today is a field for a new to-do: Enter adds it at the end of today, and it is an ordinary to-do on Home too.
- **A day of the plan** begins at 3 AM (or 2, or midnight; Settings > Daily plan). The head of the main list names it: Today, Yesterday, a weekday within the last week, then the date; the date in small mono beside it; at the right the total and two arrows. The right arrow is off on today, the left one where History begins, with why on hover. An arrow that is off can still be reached (`aria-disabled`), so the keyboard is never left nowhere.
- **A past day** is a record: "Resolved" with the time of each tick, "Left over" with what became of it (Rolled over, or Back in the list), "3 of 4 resolved" and `[ BACK TO TODAY ]` in the head. Boxes and names stand where today's do. No handles, actions, menu or field; Pick from stays and still adds to today. It is asked from the server each time and kept nowhere; loading, nothing planned, before History and no connection are each said in words.
- **What rolled over** (`Rolled.tsx`): on a day's first visit, on any device, words on an accent tint, "Rolled over from yesterday", "from Friday", "from Dec 12": beside the second line on the Planner, under the name in Today's plan, for the whole of that visit. Afterwards a small turning arrow right after the name, with the same words on hover and for screen readers. Nothing turns red because a day passed; only a real due date has a colour.
- What the plan cleared by itself says so in Pick from ("was planned for yesterday"); a cleared email stands there under Emails.
- From 1101px, Assignments shows class and due time in columns of their own.
