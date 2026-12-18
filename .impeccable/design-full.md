---
name: OpenDoist
description: A quiet task workspace for a self-hosted OpenTodo server.
colors:
  signal-blue: "#0061c2"
  signal-blue-hover: "#0054a8"
  signal-blue-soft: "#e7f3fe"
  signal-blue-dark: "#4da1fe"
  navy-ink: "#0a2540"
  navy-ink-deep: "#061a2e"
  text-secondary: "#4b5563"
  text-muted: "#636a72"
  tag-grey: "#3b4654"
  page-white: "#ffffff"
  cool-paper: "#f9fafb"
  lane-grey: "#f2f3f5"
  sidebar-wash-top: "#eef4fc"
  sidebar-wash-bottom: "#e6eefa"
  sidebar-edge: "#dbe4f0"
  card-grey: "#f5f5f6"
  panel-grey: "#e4e7eb"
  hairline: "#e3e5e7"
  hairline-strong: "#d5d9de"
  field-edge: "#808b98"
  danger-red: "#c42f27"
  priority-p1: "#c42f27"
  priority-p2: "#c26a00"
  priority-p3: "#4b50d2"
  priority-p4: "#8a9099"
  date-overdue: "#c42f27"
  date-today: "#1b6a41"
  due-tint: "#fde8e6"
  due-tint-ink: "#a8251e"
typography:
  headline:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
rounded:
  xs: "6px"
  s: "8px"
  nav: "9px"
  row: "10px"
  m: "12px"
  tile: "14px"
  xl: "16px"
  plate: "18px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.s}"
    padding: "0 12px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.signal-blue-hover}"
  button-secondary:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.s}"
    padding: "0 12px"
    height: "32px"
  button-ghost:
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.s}"
    padding: "0 12px"
    height: "32px"
  button-danger:
    backgroundColor: "{colors.danger-red}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.s}"
    padding: "0 12px"
    height: "32px"
  input-field:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.s}"
    padding: "7px 10px"
    width: "100%"
  task-row:
    backgroundColor: "transparent"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.row}"
    padding: "8px 8px"
  board-card:
    backgroundColor: "{colors.card-grey}"
    rounded: "{rounded.m}"
    padding: "11px 12px"
  chip-tint:
    rounded: "{rounded.xs}"
    padding: "0 7px"
    height: "20px"
  nav-item:
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.nav}"
    padding: "4px 8px"
    height: "34px"
  sidebar-card:
    backgroundColor: "{colors.sidebar-wash-top}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.tile}"
    width: "248px"
  toolbar-island:
    backgroundColor: "{colors.page-white}"
    rounded: "{rounded.pill}"
    padding: "3px"
    height: "36px"
  summary-tile:
    backgroundColor: "{colors.page-white}"
    rounded: "{rounded.tile}"
    padding: "14px 16px"
  summary-plate:
    backgroundColor: "{colors.lane-grey}"
    rounded: "{rounded.plate}"
  calendar-month-card:
    backgroundColor: "{colors.cool-paper}"
    rounded: "{rounded.plate}"
    padding: "12px 10px 8px"
  calendar-day-today:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.pill}"
    size: "2.125rem"
  menu:
    backgroundColor: "{colors.page-white}"
    rounded: "{rounded.m}"
    padding: "4px"
    width: "220px"
  login-card:
    backgroundColor: "{colors.page-white}"
    rounded: "{rounded.xl}"
    padding: "32px"
    width: "420px"
---

# Design System: OpenDoist

## Overview

**Creative North Star: "The Calm Daily Planner"**

OpenDoist looks like a quiet Mac planner: a white page, a floating sidebar card in a pale blue wash, and a toolbar of small floating islands. The look follows Sencillo Daily Planner's interface (lowworks.co.uk), carried over to a task-only app and kept in OpenDoist's own Signal Blue. Rows sit flat on the white page with no cards around them; colour belongs to the content: priority rings, tinted priority, label and project chips, and the overdue and today dates.

The voice is **calm, precise, composed**. Labels are short and literal, headings state facts ("3 of 8 done today"), and nothing exclaims. Density is deliberate: a task row is 8px/8px padding with a 20px title line; on a phone it relaxes to a 16px title and 44px touch targets. Shapes are soft: 10–14px corners on rows, tiles and cards, pills for the toolbar islands, the search field and filled buttons. Motion is short and functional, and fades instead of sliding when reduced motion is requested.

One signal colour, Signal Blue, marks action and selection: a primary button, the focus ring, the selected day in Upcoming, the current nav item's icon. Everything else earns its colour from the task itself.

**Key Characteristics:**
- A white page; the sidebar is a floating card in a pale blue wash, inset 8px from the window's edge.
- The desktop toolbar is islands, not a bar: back and forward on the left, a search pill in the middle, add on the right.
- Today leads with a grey summary plate of white tiles that folds down to its greeting line; the Inbox sits beside it on wide windows.
- Rows flat on the page, a soft grey plate on hover; board cards are grey plates without shadows.
- Chips are soft tints of their own colour; dates and counts are plain text.
- Two full themes (light/dark) driven by the same semantic tokens.

## Colors

A cool, restrained palette: navy ink on white and blue-grey paper, with one blue accent and a small set of content signals.

### Primary
- **Signal Blue** (`#0061c2`): the only brand accent. Primary buttons, links, focus rings, the selected calendar day, the current nav item's icon, the app's add button. Also the fill of a completed task whose priority is none.
- **Signal Blue Hover** (`#0054a8`): pressed/hover state for filled primary controls.
- **Signal Blue Soft** (`#e7f3fe`): selected task rows, drop targets, the soft plate behind the avatar and toast actions.
- **Signal Blue Dark** (`#4da1fe`): the accent for text, links, focus and icons in the dark theme, where `#0061c2` would sink into the near-black page. Filled primary buttons keep `#0061c2` in both themes so white text stays legible.

### Neutral
- **Navy Ink** (`#0a2540`): titles, task titles, brand name, the strongest text. Almost-black with a blue cast; never pure black.
- **Deep Navy** (`#061a2e`): wordmark and modal/section headings that need one more step of weight than body titles.
- **Page White** (`#ffffff`): the page and the main column, toolbar islands, summary tiles, menus, dialogs.
- **Sidebar Wash** (`#eef4fc` to `#e6eefa`, edge `#dbe4f0`): the sidebar card's top-to-bottom wash. The current nav item is navy at 8% over it.
- **Cool Paper** (`#f9fafb`): the Inbox rail beside Today, the login backdrop, calendar cells, the inside of the empty-state drawing.
- **Lane Grey** (`#f2f3f5`): the summary plate behind Today's tiles, the task title's plate in the detail view, keycaps, segment tracks.
- **Card Grey** (`#f5f5f6`): board cards.
- **Panel Grey** (`#e4e7eb`): stronger plates, pressed segment tracks, the divider tone inside board columns.
- **Text Secondary** (`#4b5563`): descriptions, metadata, icons at rest, secondary buttons.
- **Muted Grey** (`#636a72`): placeholders, timestamps, separators' labels, the quietest readable text.
- **Tag Grey** (`#3b4654`): text inside chips — darker than secondary so a 12px label still reads.
- **Hairline** (`#e3e5e7`): the default 1px separator and card edge.
- **Hairline Strong** (`#d5d9de`): second-level edges, the sheet drag handle, checkbox borders at rest.
- **Field Edge** (`#808b98`): visible input outlines; deliberately darker than decorative lines so fields clear 3:1 contrast.

### Content Signals
- **Priority P1–P4** (`#c42f27`, `#c26a00`, `#4b50d2`, `#8a9099`): the checkbox ring (no fill) and the tinted "Priority N" chip. P3 is an indigo, not the accent's blue, so a P3 ring can never be read as focus or selection.
- **Date Overdue** (`#c42f27`) and **Date Today** (`#1b6a41`): the only two date colours, as plain text. Tomorrow, this week and later stay in Text Secondary.
- **Tinted chips**: a priority, label or project chip is its own colour at 14% over the page, with text in that colour mixed 45% with Navy Ink (in the dark theme: 22% plate, text mixed 55% with white), so even a yellow label stays readable.
- **Danger Red** (`#c42f27`): destructive buttons and errors; shares its value with P1 and the overdue date by design.

### Dark Theme
The same roles, re-pointed: page and lane `#15181e`, sidebar wash `#1f242c` to `#1b1f26` (edge `#2c323c`), board cards `#20242a`, cool paper `#111419`, panel `#20242a`, hover `#22272e`, selected nav `#282e38`; headings become `#f0f2f4`, body text `#dcdee1`, secondary `#b4bac1`, muted `#9399a0`; hairlines `#2a2e34` and `#353a42`; field edge `#667688`; accent `#4da1fe`, hover `#0054a8`, soft `#1d2d40`; P1 `#ff7c70`, P2 `#f0b47a`, P3 `#9a9cff`, P4 `#7d848c`; today `#8fd4a8`; overdue ink `#ff9d94`; due plate `#3f1f1e`. Shadows switch to pure black at 2.5× strength, because the page itself is dark.

### Named Rules
**The One Signal Rule.** Signal Blue appears only on action, selection, focus and links. If it is not clickable, chosen or current, it is not blue.

**The Content Carries Colour Rule.** Priority, date, project and label colours live inside the content. The sidebar's pale blue wash is the one tint in the chrome; toolbar, dialogs and empty states stay neutral.

**The Two Dates Rule.** Only overdue (red) and today (green) carry date colour. Future dates are grey; if everything is coloured, nothing is urgent.

## Typography

**Display Font:** Inter Variable (with Inter and the system UI stack)
**Body Font:** Inter Variable (same stack)

**Character:** One engineer's sans, used like UI text rather than editorial type. Hierarchy comes from weight and size alone; the narrow `cv11` alternate and `calt` are on, ligatures are off so `1:1` and arrows stay legible.

### Hierarchy
- **Headline** (700, `2.125rem`, 1.25, −0.02em): page titles ("Today", project names). Board day names are 700 at `1.1875rem`, the Inbox rail's title `1.5rem`, a summary tile's number 700 at `1.875rem`.
- **Title** (600, `1rem`, 1.5): dialog and sheet headings, brand wordmark, empty-state headings, phone task titles.
- **Body** (400, `0.875rem`, 1.5): the base. Metadata is `0.8125rem`, chips `0.78125rem`, descriptions `0.75rem`; the quick-add field uses `1rem`.
- **Task title** (500, `0.875rem` / 20px line): navy ink, wrapping anywhere; completed tasks lose weight to 400, strike through and turn muted.
- **Label** (500, `0.75rem`, 1.35): chips, counts, keyboard hints, checkbox ticks and small metadata. Group headings in menus are 600, 12px, uppercase, 0.05em tracking.

### Named Rules
**The One Family Rule.** Inter only. No display serif, no mono for data, no second sans. Weight and size do the work.

**The Rem Rule.** Every size is in `rem`, including titles and badge text. Body text at 0.875rem is the anchor; browser or OS text scaling must enlarge the whole UI without breaking the row rhythm.

**The Twenty-Pixel Line Rule.** A task title occupies a 20px line at rest and 22px on a phone. Checkboxes and hover actions centre on that first line, never on the whole row.

## Layout

The desktop shell is a 248px sidebar card (8px from the window's top, left and bottom edges, 14px corners, 1px edge) beside a white main column. The toolbar above the main column is 56px of floating islands: a pill holding the sidebar toggle (while the sidebar is closed), back and forward; a 36px search pill centred, up to 460px wide; a pill holding Add task. Pages lead with their own title, so the toolbar shows no title. Content is a single column, max-width 860px, with 16px/40px padding and 120px of bottom clearance.

Today is a dashboard over its list: the summary plate first (a greeting and "N of M done today" that folds the plate down to that line, then white tiles three to a row for Overdue, Important, Tasks with a progress bar, a wide Quick Add and Tomorrow), then the Overdue and Today lists. From 1240px the Inbox sits beside it as a 320px sticky rail on Cool Paper with a hairline at its left.

Upcoming's board is full width: 280px day columns split by 1px hairlines, each headed by the day's name (Today in the accent), its date and a 16px ring of how much of the day is done. The task detail dialog is 880px wide, with a 300px properties table on its right.

Breakpoints: **767px** switches to the phone layout (sidebar becomes a fixed overlay at `min(320px, 86vw)`, bottom tab bar 56px, FAB 52px at 16px from the edges, popovers become bottom sheets, inline add rows hide, the toolbar is a floating condensed title, summary tiles go two to a row and Quick Add hides); **1240px** shows the Inbox rail; **720px** of container width (a container query, not the viewport) switches the calendar to its month card and agenda; **768px** is the JS threshold that opens or closes the sidebar. Safe-area insets are respected at the top, bottom and tab bar.

### Named Rules
**The One Column Rule.** Reading and task work happen in one centred column; Today's Inbox rail sits beside it, never inside it. The board scrolls horizontally. The month calendar can use up to 1600px; when its container is under 720px it turns into the phone calendar (a month card with dots, then the selected day's agenda).

**The List Card Rule.** Each list (a day, a section) is one card with a 1px hairline edge and 12px corners; its rows take 10px by 14px padding, a 20px title line and a hairline between them. Do not add air to a list to make it feel "premium"; a task app earns trust by showing more of the work.

## Elevation & Depth

Flat at rest. The page is white, rows sit on it without cards, and grouping comes from headings and space. Tonal steps do the rest: the grey summary plate behind white tiles, grey board cards on white, the sidebar's wash. Shadow appears in four places: the toolbar islands (a 1px 6% outline and a 3px 8% ambient shadow), floating overlays (menus, dialogs, toasts, the bulk bar), a hovered tile, and focus (the 2px ring). In dark mode islands keep only a 7% white outline, and overlays use pure black at 2.5× strength.

### Shadow Vocabulary
- **Island** (`0 1px 3px` 8% shade with a 1px 6% outline): the toolbar islands and the search pill.
- **Shadow 1**: filled controls at rest.
- **Shadow 2**: a hovered summary tile.
- **Shadow 3**: popovers, menus, toasts and the bulk bar, always paired with a 1px line.
- **Shadow 4**: dialogs and the full task sheet.
- **Ring** (`0 0 0 2px var(--accent)`): focus on fields; rows use a 2px inset ring.

### Named Rules
**The Flat Page Rule.** Rows, sections and board cards have no shadow at rest. If something casts a shadow, it floats.

**The Shadow Follows the Hairline Rule.** No floating shadow without its 1px outline. The line keeps the edge legible when the shadow is soft or the background is dark.

**The Wash, Not Lift Rule.** Hover on a row or board card is a grey wash (`#f2f4f6`, dark `#22272e`); only a summary tile lifts. Never animate layout to fake depth.

## Shapes

Soft and rounded. Radii: **6px** for chips and keycaps; **8px** for fields, menu items and the editor; **9–10px** for nav items and task rows; **12px** for board cards and popovers; **14px** for the sidebar card and summary tiles; **16–18px** for dialogs, the summary plate and the phone calendar's month card. Pills are for the toolbar islands, the search pill, icon buttons inside islands and filled page buttons ("New task"). Circles: the task checkbox (18px, 1.5px ring, 1.75px in a priority colour; a pie fill shows how many sub-tasks are done), the board's day ring, project and label dots, avatars, swatches and the sync dot.

Icons are a hand-drawn line set on a 24px grid with 1.6px strokes, round caps and joins. The empty state is a 140×120 line drawing — never a 3D illustration or stock mascot.

### Named Rules
**The Radius Follows Size Rule.** Small objects get 6px, rows 10px, cards and tiles 12–14px, full surfaces 16–18px, toolbar controls a full pill.

## Components

### Buttons
- **Shape:** 8px radius, 32px minimum height (40px on coarse pointers), 0 12px padding, 6px internal gap, 500 weight at 0.875rem.
- **Primary:** Signal Blue fill, white text, Shadow 1 (as a pill on a page's head, e.g. Today's "New task"); hover darkens to Signal Blue Hover; disabled drops to 45% opacity. The same recipe, full width and 40px tall, carries the login form.
- **Secondary / Ghost / Danger:** Secondary is white with a 1px inset Hairline and navy text, hovering to a grey wash. Ghost is text-only in Text Secondary, gaining a hover plate. Danger is solid `#c42f27` for destructive actions.
- **Hover / Focus:** 0.12s background/colour/box-shadow transition; focus is a 2px accent outline offset 1px. Nothing moves or scales except the FAB and send button on press.

### Chips
- **Tinted chips:** 20px tall, 6px radius, 0 7px padding, 500 at `0.78125rem`: "Priority N" in the priority colour, each label in its own colour, the project (and section) in the project's colour. Overdue tasks are not chipped: their date is red text.
- **Plain metadata:** the date or time (500, in its date colour), and "2 of 4 subtasks", are text without a plate.
- **Editor chips:** 28px tall (34px in phone sheets), 8px radius, white with a Hairline border and a 0.12s hover. An unsent item shows an amber cloud.

### Cards / Containers
- **Rows:** flat on the page, 10px corners, a grey wash on hover, the accent's soft tint when selected for a bulk action. "Add task" is a plain row led by an accent plus.
- **Board cards:** Card Grey plates, 12px radius, 11px/12px padding, no shadow; hover darkens the grey a step.
- **Summary:** a Lane Grey plate (18px radius) holding white tiles (14px radius, 1px hairline): a coloured label with an icon, a large number, one line of context. Every tile is a shortcut: Overdue scrolls to its list, Important jumps to the next priority 1-2 task, Tasks opens Completed, Tomorrow opens Upcoming at tomorrow, and Quick Add opens the quick-add sheet for today.
- **Phone calendar:** under 720px of container width the month becomes a Cool Paper card (18px radius, 1px hairline, 12px/10px padding) with a 1.0625rem/700 month title and a pill "Today" button on Panel Grey. Days are round 2.125rem numbers at 400 weight: today filled with Signal Blue, white and 700; another selected day gets an inset accent ring. Under each number sit up to three 5px dots in the colours of that day's projects instead of task titles. Below the card the day's agenda: a 1.0625rem/700 heading with the full date, a Signal Blue "Today" badge (6px radius) and a task count, then 48px rows with the checkbox, the title and the time on the right; completed tasks follow with a grey disc and a struck title.
- **Drag:** while a task is dragged, the target list gets a 1px accent outline and the drop line sits between rows.

### Inputs / Fields
- **Style:** 1px Field Edge, 8px radius, white (or theme input) background, 7px/10px padding; placeholders in Muted Grey. The search field is a larger plate: 44px tall, 12px radius, 1px Field Edge, Shadow 1.
- **Focus:** border shifts to the accent and a 2px accent ring is drawn with a transparent outline, so high-contrast mode still sees a border.
- **Error / Disabled:** errors are 12–14px Danger Red text under the field; disabled controls drop to 40–45% opacity. Checkbox-like controls are 16px squares with a 1.5px Hairline Strong border and a filled accent state.

### Navigation
- **Sidebar:** the floating card. Brand at 16px/700 with a 20px icon; "Add task" as a row led by a filled accent disc; items 34px tall, 9px radius, Navy Ink text; the current item is navy at 8% with a 600 weight and an accent icon; counts in Text Secondary. Group headings are sentence case, 600 at `0.8125rem`. The account row sits at the bottom without a divider.
- **Toolbar (desktop):** islands as described under Layout. The search pill opens Search; `/` is its key.
- **Phone:** a 56px bottom tab bar replaces the sidebar; the top bar is only the condensed title (and a back button on lists opened from Browse); the FAB is the add affordance.

### Task Row (signature)
The recurring object: a flat row on the white page, 8px padding, 12px gap, 10px corners. Left: an 18px circular checkbox, a P4 ring at rest and a 1.75px ring in the priority colour when set, filled as a pie by the share of sub-tasks done; completed states fill in the priority colour (or the accent when no priority), and a finished task in Completed relaxes to a grey disc. Centre: a 20px-line, 500-weight navy title, an optional 12px description, then a 6px-gap metadata line: the date as coloured text, then tinted chips for priority, labels and project, then "N of M subtasks". Right: hover/focus actions float on a white plate; touch shows one persistent 44px "more" button.

### Menus, Popovers, Sheets
Menus are 12px-rounded white plates with 4px padding, a 1px Hairline, Shadow 3, a 220px minimum width and 32px menu items (48px on phones). They open with a 0.14s scale/fade from the top. On phones every popover becomes a bottom sheet: full width, 16px top corners, an 8px×36px drag handle at top, 22px top padding, scrim behind, 0.32s sheet easing. Dialogs use the same language at 16px radius and Shadow 4, with a 52px header, hairline dividers and a right-aligned footer.

### Toast and Empty State
Toasts are white 12px plates with a hairline and Shadow 3, 8px/16px padding, an accent action and a 28px dismiss; they appear bottom-left above the tab bar. Empty states use the 140×120 line drawing, a 16px/600 Ink heading and a one-line secondary hint, centred with 48px vertical padding.

## Do's and Don'ts

### Do:
- **Do** keep Signal Blue for action, selection, focus and links, plus the selected day in Upcoming and the board.
- **Do** keep the page white and rows flat; group with headings and space, not cards.
- **Do** tint a chip in its own colour and keep dates and counts as plain text.
- **Do** keep the toolbar as islands and the sidebar as a floating card on desktop.
- **Do** keep the task row compact (8px padding, 20px title line) and grow it only for touch.
- **Do** size everything in `rem` and centre the checkbox and hover actions on the title's first line.
- **Do** give touch a 44px target and one persistent row action instead of hover-only controls.
- **Do** switch to faded transitions under `prefers-reduced-motion` while keeping colour and state feedback.

### Don't:
- **Don't** use Signal Blue as decoration, a section marker or a P3 priority ring; P3 is indigo so it cannot be mistaken for focus.
- **Don't** colour future dates; only overdue (red) and today (green) carry colour.
- **Don't** put cards or hairlines around and between list rows, or shadows on board cards at rest.
- **Don't** add gradients beyond the sidebar's wash, glass blur, glows, 3D illustrations or a second typeface.
- **Don't** use pure black for text; light-theme ink is navy `#0a2540`, dark-theme body text is `#dcdee1`.
- **Don't** rely on hover for actions on touch, and don't shrink touch targets below 44px.
- **Don't** replace the app's line icons with filled, coloured or emoji icons.
