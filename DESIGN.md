---
name: OpenDoist
description: A quiet, Todoist-shaped task workspace for a self-hosted OpenTodo server.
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
    fontSize: "1.5rem"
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
  m: "12px"
  xl: "16px"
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
  task-card:
    backgroundColor: "{colors.page-white}"
    rounded: "{rounded.m}"
    padding: "9px 12px"
  task-group:
    backgroundColor: "{colors.page-white}"
    borderColor: "{colors.hairline}"
    rounded: "{rounded.m}"
  chip-meta:
    backgroundColor: "{colors.lane-grey}"
    textColor: "{colors.tag-grey}"
    rounded: "{rounded.xs}"
    padding: "0 6px"
    height: "20px"
  nav-item:
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.s}"
    padding: "4px 8px"
    height: "32px"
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

**Creative North Star: "The Quiet Workbench"**

OpenDoist looks like a place where work gets done, not a place that performs. A white page or a white task card is the working surface; the cool blue-grey around it is the bench. Almost everything structural is a 1px hairline or a tonal step, so the interface stays calm even when the list is long. Colour is not decoration: it belongs to the content — priority rings, overdue and today dates, project dots, label dots — while chrome stays navy, grey and white.

The voice is **calm, precise, composed**. Labels are short and literal, headings state facts ("3 tasks · Today"), and nothing exclaims. Density is deliberate: a task row is 9px/12px with a 20px title line, sized so about nine tasks fit a laptop screen; on a phone the same row relaxes to a 16px title and 44px touch targets. Corners are rectangular plates (6/8/12/16px), never pills; motion is short, functional and fades instead of sliding when reduced motion is requested.

The system keeps one signal colour, Signal Blue, for action and selection only. It is allowed to be rare: a primary button, a focus ring, the current nav item, the link in a toast. Everything else earns its colour from the task itself. The result should feel like a well-kept ledger: quiet at rest, exact under the hand.

**Key Characteristics:**
- White working surfaces on a cool blue-grey bench; navy ink, one blue accent.
- Hairlines first; shadows only on things that float (menus, dialogs, toasts, bulk bar) and on hover.
- Rectangular plates at 6/8/12/16px, circles reserved for the checkbox, avatar, dots and swatches.
- Colour belongs to content: priority, date, project, label — not to chrome.
- Compact, keyboard-friendly rows; touch grows targets to 44px without redrawing the look.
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
- **Page White** (`#ffffff`): the page, task cards, top bar, menus, dialogs.
- **Cool Paper** (`#f9fafb`): the sidebar, the login backdrop, the inside of the empty-state drawing.
- **Lane Grey** (`#f2f3f5`): the main work area behind task cards; also the plate behind chips and keycaps.
- **Panel Grey** (`#e4e7eb`): stronger plates, pressed segment tracks, the divider tone inside board columns.
- **Text Secondary** (`#4b5563`): descriptions, metadata, icons at rest, secondary buttons.
- **Muted Grey** (`#636a72`): placeholders, timestamps, separators' labels, the quietest readable text.
- **Tag Grey** (`#3b4654`): text inside chips — darker than secondary so a 12px label still reads.
- **Hairline** (`#e3e5e7`): the default 1px separator and card edge.
- **Hairline Strong** (`#d5d9de`): second-level edges, the sheet drag handle, checkbox borders at rest.
- **Field Edge** (`#808b98`): visible input outlines; deliberately darker than decorative lines so fields clear 3:1 contrast.

### Content Signals
- **Priority P1–P4** (`#c42f27`, `#c26a00`, `#4b50d2`, `#8a9099`): the checkbox ring and its 10% tint. P3 is an indigo, not the accent's blue, so a P3 ring can never be read as focus or selection.
- **Date Overdue** (`#c42f27`) and **Date Today** (`#1b6a41`): the only two date colours. Tomorrow, this week and later stay in Tag Grey; the two dates that need action are the ones that stand out.
- **Due Tint** (`#fde8e6`) with **Due Tint Ink** (`#a8251e`): the plate and text for an overdue date chip.
- **Danger Red** (`#c42f27`): destructive buttons and errors; shares its value with P1 and the overdue date by design.

### Dark Theme
The same roles, re-pointed: page `#15181e`, sidebar and lane `#111419`, panel `#20242a`, hover `#22272e`, selected nav `#282e38`; headings become `#f0f2f4`, body text `#dcdee1`, secondary `#b4bac1`, muted `#9399a0`; hairlines `#2a2e34` and `#353a42`; field edge `#667688`; accent `#4da1fe`, hover `#0054a8`, soft `#1d2d40`; P1 `#ff7c70`, P2 `#f0b47a`, P3 `#9a9cff`, P4 `#7d848c`; today `#8fd4a8`; overdue ink `#ff9d94`; due plate `#3f1f1e`. Shadows switch to pure black at 2.5× strength, because the page itself is dark.

### Named Rules
**The One Signal Rule.** Signal Blue appears only on action, selection, focus and links. If it is not clickable, chosen or current, it is not blue.

**The Content Carries Colour Rule.** Priority, date, project and label colours live inside the content. Sidebars, top bars, dialogs and empty states stay neutral.

**The Two Dates Rule.** Only overdue (red) and today (green) carry date colour. Future dates are grey; if everything is coloured, nothing is urgent.

## Typography

**Display Font:** Inter Variable (with Inter and the system UI stack)
**Body Font:** Inter Variable (same stack)

**Character:** One engineer's sans, used like UI text rather than editorial type. Hierarchy comes from weight and size alone; the narrow `cv11` alternate and `calt` are on, ligatures are off so `1:1` and arrows stay legible.

### Hierarchy
- **Headline** (700, `1.5rem`, 1.25, −0.02em): page titles ("Today", project names) and the login heading. On phones it stays 24px while body text grows to 16px, so large titles do not dominate small screens.
- **Title** (600, `1rem`, 1.5): dialog and sheet headings, brand wordmark, empty-state headings, phone task titles.
- **Body** (400, `0.875rem`, 1.5): the base. Descriptions and metadata drop to `0.75rem`; the quick-add field and search use `1rem`.
- **Task title** (500, `0.875rem` / 20px line): navy ink, wrapping anywhere; completed tasks lose weight to 400, strike through and turn muted.
- **Label** (500, `0.75rem`, 1.35): chips, counts, keyboard hints, checkbox ticks and small metadata. Group headings in menus are 600, 12px, uppercase, 0.05em tracking.

### Named Rules
**The One Family Rule.** Inter only. No display serif, no mono for data, no second sans. Weight and size do the work.

**The Rem Rule.** Every size is in `rem`, including titles and badge text. Body text at 0.875rem is the anchor; browser or OS text scaling must enlarge the whole UI without breaking the row rhythm.

**The Twenty-Pixel Line Rule.** A task title occupies a 20px line at rest and 22px on a phone. Checkboxes and hover actions centre on that first line, never on the whole row.

## Layout

The shell is a 264px sidebar on Cool Paper with a right hairline, and a Lane Grey work area. The top bar is 48px, white, with a hairline and a breadcrumb of where the list sits. Content is a single column, max-width 800px, centred with 32px padding and 120px of bottom clearance. Board layouts go full width with 280px columns and 16px gaps; the task detail dialog is 880px wide, with a 280px right-hand properties panel.

Rows and sections use a small rhythm: task rows of one list share a card and are split by 1px hairlines, with no gap between them; 8px inside cards and chips, 12px horizontal row padding, 16–24px between blocks, 32px page padding. The density is intentional — 9px vertical row padding keeps roughly nine rows on a laptop screen — and it is the thing that changes on touch, where rows grow to 11px/14px and titles to 16px.

Breakpoints: **767px** switches to the phone layout (sidebar becomes a fixed overlay at `min(320px, 86vw)`, bottom tab bar 56px, FAB 52px at 16px from the edges, popovers become bottom sheets with 16px top corners, inline add rows hide, hover actions collapse to one persistent 44px "more" button); **640px** lets the offline banner wrap; **768px** is the JS threshold that opens or closes the sidebar. Safe-area insets are respected at the top, bottom and tab bar.

### Named Rules
**The One Column Rule.** Reading and task work happen in one centred column. The board scrolls horizontally inside its own lane. The month calendar can use up to 1600px of available width for its seven day columns, and all seven fit on narrow screens.

**The Compact Row Rule.** A task row is a compact object: 9px/12px padding, a 20px title line, a hairline between rows. Do not add air to a list to make it feel "premium"; a task app earns trust by showing more of the work.

## Elevation & Depth

A hybrid of tonal layering and hairlines, with shadow reserved for things that genuinely float. At rest, a card, a row, a menu or a dialog is defined by a 1px line plus a tonal step against its backdrop; a list of task rows on the grey lane reads as one white card. Shadow appears in three situations: a floating overlay (menu, dialog, toast, bulk bar), a hovered card (one step up; a row inside a list card takes a grey wash instead), and a focused element (the 2px ring). Whenever a shadow is used, a hairline goes with it — the composed shadow tokens are `0 0 0 1px var(--line)` plus an ambient layer. In dark mode the same recipe uses pure black at 2.5× strength, since tonal contrast alone is too weak.

### Shadow Vocabulary
- **Shadow 1** (`0 1px 3px …, 0 1px 2px -1px …` at 10% shade): at rest under primary buttons, filled controls and the search field (task list cards and board cards rest on a hairline only).
- **Shadow 2** (`0 4px 6px -1px …, 0 2px 4px -2px …`): hover on a board card, or the login card.
- **Shadow 3** (`0 10px 15px -3px …, 0 4px 6px -4px …`): popovers, menus, toasts and the bulk bar, always paired with a 1px line.
- **Shadow 4** (`0 20px 25px -5px …, 0 8px 10px -6px …`): dialogs and the full task sheet.
- **Ring** (`0 0 0 2px var(--accent)`): focus on fields and search; buttons and rows use a 2px outline or inset ring instead.

### Named Rules
**The Hairline First Rule.** Structure is drawn with 1px lines and tonal steps. If a surface needs a shadow to be understood, it is not a surface — it is floating.

**The Shadow Follows the Hairline Rule.** No floating shadow without its 1px outline. The line keeps the edge legible when the shadow is soft or the background is dark.

**The State Lift Rule.** A standalone card's hover raises one shadow step and tints the hairline toward the accent (30%); a row inside a list card takes the hover wash (`#f2f4f6`, dark `#22272e`) instead, since lifting one row out of its card would split the list. Focus replaces the soft ring with a solid 2px accent. Never animate layout to fake depth.

## Shapes

The form language is rectangular and precise. Four radii cover everything: **6px** for chips, keycaps, icon buttons and small marks; **8px** for fields, menu items, standard buttons and the editor; **12px** for task cards, board cards/columns, popovers, toasts and the quick-add sheet's inner plates; **16px** for dialogs, the login card, the FAB and the top corners of phone sheets. Circles are reserved for objects that are genuinely round: the task checkbox (18px, 1.5px ring, 22px in the detail view), project and label dots (6px), avatars (28px), colour swatches and the sync dot (6px). Skewed, clipped, blob or pill shapes do not belong.

Icons are a hand-drawn line set on a 24px grid with 1.6px strokes, round caps and joins; the tick inside a completed checkbox is 12px at 2.6px stroke. The empty state is a 140×120 line drawing — a card, an accent tick and a soft ground ellipse — never a 3D illustration or stock mascot.

### Named Rules
**The Plate, Not Pill Rule.** Chips, buttons and rows are rectangles with a restrained radius. Pills are a different product's voice.

**The Radius Follows Size Rule.** Small objects get 6px, controls 8px, cards 12px, full surfaces 16px. A 24px radius on a 32px control is a costume, not a decision.

## Components

### Buttons
- **Shape:** 8px radius, 32px minimum height (40px on coarse pointers), 0 12px padding, 6px internal gap, 500 weight at 0.875rem.
- **Primary:** Signal Blue fill, white text, Shadow 1; hover darkens to Signal Blue Hover; disabled drops to 45% opacity. The same recipe, full width and 40px tall, carries the login form.
- **Secondary / Ghost / Danger:** Secondary is white with a 1px inset Hairline and navy text, hovering to a grey wash. Ghost is text-only in Text Secondary, gaining a hover plate. Danger is solid `#c42f27` for destructive actions.
- **Hover / Focus:** 0.12s background/colour/box-shadow transition; focus is a 2px accent outline offset 1px. Nothing moves or scales except the FAB and send button on press.

### Chips
- **Style:** Two families share a plate. Metadata chips are 20px tall, 6px radius, 0 6px padding, Lane Grey plate, Tag Grey text at 12px/500 — dates, labels and counts. Editor chips are 28px tall (34px in phone sheets), 8px radius, white with a Hairline border and a 0.12s hover.
- **State:** Selection is expressed by the accent plate (Signal Blue Soft) or a filled pick-box, not by a pill. Overdue dates swap the plate for Due Tint and the text for Due Tint Ink. An unsent item drops the plate and turns amber.

### Cards / Containers
- **Corner Style:** 12px for list cards, board cards and grouped panels; rows inside a list card are square, except that the first and last take the card's corners on hover.
- **Background:** white on the grey lane; in dark mode the card is page-coloured (`#15181e`) and the lane is darker, so the hairline does the separating.
- **Shadow Strategy:** 1px inset Hairline only at rest (no shadow); hover tints the line 30% toward the accent and raises to Shadow 2. Board cards carry 12px padding; task rows carry 9px/12px.
- **List cards:** each list (a day in Upcoming, Today's overdue and today blocks, a project section, a label, a day in Completed, search results) is one card: a 1px Hairline border and no resting shadow, rows split by 1px hairlines that start at a sub-task's indent. "Add task" is the card's last row, and an open editor sits inside it with a 6px inset. While a task is dragged, the target card's border turns accent and the drop line (2px, a 10px ring at its start) sits centred on the hairline between rows. On phones, where inline "Add task" is hidden, an empty day shows its heading only.
- **Internal Padding:** 8–12px in plates, 20px in modal bodies, 32px in the login card.

### Inputs / Fields
- **Style:** 1px Field Edge, 8px radius, white (or theme input) background, 7px/10px padding; placeholders in Muted Grey. The search field is a larger plate: 44px tall, 12px radius, 1px Field Edge, Shadow 1.
- **Focus:** border shifts to the accent and a 2px accent ring is drawn with a transparent outline, so high-contrast mode still sees a border.
- **Error / Disabled:** errors are 12–14px Danger Red text under the field; disabled controls drop to 40–45% opacity. Checkbox-like controls are 16px squares with a 1.5px Hairline Strong border and a filled accent state.

### Navigation
- **Sidebar:** Cool Paper, 264px, brand at 16px/700 with a 20px icon; items are 32px tall, 8px radius, 10px icon gap, secondary text. The active item gets the selected-nav grey and Ink text; counts are 12px and muted, and the current item's count inherits the ink. Hover actions stay invisible until row hover or keyboard focus.
- **Top bar:** 48px white with a hairline; breadcrumbs at 0.875rem, current title 500 in Ink. On phones the title hides until the list scrolls, then condenses into a floating 48px bar.
- **Phone:** a 56px bottom tab bar (white, top hairline, 12px labels, accent for the active tab, 16px badge with a white ring) replaces persistent sidebar navigation; the FAB is the only add affordance outside a task.

### Task Row (signature)
The recurring object: a row inside its list's white 12px-rounded card on the grey lane (a plate of its own only on the board), 9px/12px padding, 12px gap. Left: an 18px circular checkbox whose 1.5px ring is P4 at rest and 2px in the priority colour when set, with a 10% tint; completed states fill in the priority colour (or the accent when no priority), but a finished task in Completed relaxes to a grey disc. Centre: a 20px-line, 500-weight navy title, optional 12px description in Text Secondary, then a 6px-gap metadata line of 20px chips (date, labels, subtask count) and a right-aligned project name that truncates before it pushes the row. Right: hover/focus actions float on a white plate; touch shows one persistent 44px "more" button.

### Menus, Popovers, Sheets
Menus are 12px-rounded white plates with 4px padding, a 1px Hairline, Shadow 3, a 220px minimum width and 32px menu items (48px on phones). They open with a 0.14s scale/fade from the top. On phones every popover becomes a bottom sheet: full width, 16px top corners, an 8px×36px drag handle at top, 22px top padding, scrim behind, 0.32s sheet easing. Dialogs use the same language at 16px radius and Shadow 4, with a 52px header, hairline dividers and a right-aligned footer.

### Toast and Empty State
Toasts are white 12px plates with a hairline and Shadow 3, 8px/16px padding, an accent action and a 28px dismiss; they appear bottom-left above the tab bar. Empty states use the 140×120 line drawing, a 16px/600 Ink heading and a one-line secondary hint, centred with 48px vertical padding.

## Do's and Don'ts

### Do:
- **Do** keep Signal Blue for action, selection, focus and links only; a screen can be almost entirely navy, grey and white.
- **Do** draw structure with 1px hairlines and tonal steps, and pair every floating shadow with a 1px line.
- **Do** use 12px radius for task cards and 8px for controls; reserve circles for the checkbox, avatar, dots and swatches.
- **Do** colour the content — priority ring, overdue/today dates, project and label dots — and leave chrome neutral.
- **Do** keep the task row compact (9px/12px, 20px title line, hairline between rows) and grow it only for touch.
- **Do** group a list's rows into one card per day or section; keep separate cards for the board only.
- **Do** size everything in `rem` and centre the checkbox and hover actions on the title's first line.
- **Do** give touch a 44px target and one persistent row action instead of hover-only controls.
- **Do** switch to faded transitions under `prefers-reduced-motion` while keeping colour and state feedback.

### Don't:
- **Don't** use Signal Blue as decoration, a section marker or a P3 priority ring; P3 is indigo so it cannot be mistaken for focus.
- **Don't** colour future dates; only overdue (red) and today (green) carry colour.
- **Don't** turn chips, buttons or rows into pills; 6/8/12/16px rectangles are the form language.
- **Don't** add gradients, glass blur, glows, 3D illustrations or a second typeface.
- **Don't** use pure black for text; light-theme ink is navy `#0a2540`, dark-theme body text is `#dcdee1`.
- **Don't** put soft shadows on every card at rest; a shadow is a signal that something floats or is hovered.
- **Don't** rely on hover for actions on touch, and don't shrink touch targets below 44px.
- **Don't** replace the app's line icons with filled, coloured or emoji icons.
