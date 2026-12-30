---
name: OpenDoist
description: A quiet task workspace for a self-hosted OpenTodo server: plain lists, honest sync, keyboard first.
colors:
  accent: "#2563eb"
  accent-hover: "#1d4ed8"
  accent-text: "#1d4ed8"
  accent-soft: "#dbeafe"
  accent-dark: "#60a5fa"
  accent-soft-dark: "#1e2f57"
  ink: "#16161c"
  text-secondary: "#5c5c66"
  text-muted: "#6c6c76"
  tag-grey: "#3d3d47"
  surface: "#ffffff"
  page-grey: "#f5f5f7"
  nav: "#fafafb"
  plate-grey: "#f1f1f4"
  plate-strong: "#e4e4ea"
  hairline: "#e4e4ea"
  hairline-strong: "#d9d9e0"
  field-edge: "#8a8a95"
  danger-red: "#dc2626"
  priority-high: "#ef4444"
  priority-medium: "#c86a04"
  priority-low: "#3b82f6"
  priority-none: "#80808b"
  date-overdue: "#dc2626"
  date-today: "#2563eb"
  due-tint: "#fde8e9"
  due-tint-ink: "#b91c1c"
  dark-page: "#0f0f12"
  dark-surface: "#1b1b21"
  dark-nav: "#15151a"
  dark-plate: "#26262e"
  dark-hairline: "#2b2b34"
  dark-ink: "#f3f3f6"
  dark-text-secondary: "#a9a9b5"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter Variable', Inter, Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "24px" # --fs-3xl
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.02em"
  section:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "15px" # --fs-md
    fontWeight: 700
    letterSpacing: "-0.01em"
  task-title:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "15px" # --fs-md
    fontWeight: 400
    lineHeight: "1.375rem"
  body:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "14px" # --fs-base
    fontWeight: 400
    lineHeight: 1.45
  meta:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "12.5px" # --fs-meta
    fontWeight: 400
  caps-label:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "12px" # --fs-xs
    fontWeight: 700
    letterSpacing: "0.06em"
    textTransform: uppercase
  control:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "13px" # --fs-sm: buttons, segmented controls, chips
    fontWeight: 500
  tab-label:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "12px" # --fs-xs
    fontWeight: 500
  calendar-number:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "12px" # --fs-xs; weekdays 11px (--fs-2xs) in caps
    fontWeight: 600
spacing: # --sp-N = N×4px; every padding, margin and gap is one of these
  "0-5": "2px"
  "1": "4px"
  "1-5": "6px"
  "2": "8px"
  "2-5": "10px"
  "3": "12px"
  "3-5": "14px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "7": "28px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "16": "64px"
sizes: # control heights, on the same 4px grid
  xs: "24px" # inline icon buttons
  s: "28px" # calendar numbers, small chips
  m: "32px" # buttons, chips, pills, segmented controls (the touch minimum)
  l: "36px" # sidebar rows, search, inline add rows, detail plates
  xl: "40px" # phone head buttons
  touch: "44px" # icon buttons under a coarse pointer
rounded:
  3xs: "2px" # grab bars
  2xs: "4px" # marks, tiny icons
  xs: "6px" # chips, keys
  s: "8px" # buttons, rows, plates
  field: "10px" # fields, menus, toasts (--r-f)
  card: "12px" # list cards, the phone's month card (--r-m)
  dialog: "14px" # (--r-xl)
  sheet: "24px" # bottom sheets (--r-2xl)
  pill: "999px"
tracking:
  title: "-0.02em" # --ls-title
  head: "-0.01em" # --ls-head
  caps: "0.06em" # --ls-caps
leading: # line heights, --lh-*
  tight: "1.25" # names, numbers, the task panel's title
  snug: "1.35" # card titles and meta
  body: "1.45" # prose: the page's default, descriptions, notes
  title: "1.4" # the 24px view title
  xs: "1rem" # badges
  s: "1.25rem" # one-line chips and calendar plates
  m: "1.375rem" # task titles
  l: "1.5rem" # date picker and calendar numbers
  xl: "2rem" # a fact on the title's line
components:
  sidebar:
    backgroundColor: "{colors.nav} (dark {colors.dark-nav})"
    borderRight: "1px solid {colors.hairline}"
    width: "248px"
  nav-item:
    rounded: "{rounded.s}"
    height: "36px"
    padding: "4px 10px"
  nav-item-active:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-text}"
  list-card:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.card}"
  task-row:
    padding: "12px 12px"
    gap: "14px"
    hover: "{colors.plate-grey}"
    open: "{colors.accent-soft}"
  checkbox:
    size: "20px"
    rounded: "50%"
    border: "1.5px solid (priority colour)"
  quick-add:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.card}"
    height: "44px"
    focus: "white, 1px accent edge, 3px accent-soft ring"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.s}"
    height: "32px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.s}"
    height: "32px"
  menu:
    backgroundColor: "{colors.surface}"
    rounded: "10px"
    padding: "4px"
  dialog:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.dialog}"
  tab-bar:
    backgroundColor: "{colors.surface}"
    borderTop: "1px solid {colors.hairline}"
    height: "64px"
    items: "Today, Upcoming, Calendar, Lists"
  tab-item-active:
    pill: "60x32px, {colors.accent-soft} (dark {colors.accent-soft-dark})"
    textColor: "{colors.accent-text} (dark {colors.accent-dark})"
  head-button:
    size: "40px"
    rounded: "50%"
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
  fab:
    size: "52px"
    rounded: "50%"
    backgroundColor: "{colors.accent} (dark {colors.accent-dark})"
    textColor: "#ffffff (dark {colors.dark-page})" # --on-today
  lists-card:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.card}"
    rowHeight: "48px"
    gap: "16px"
  segmented:
    backgroundColor: "{colors.plate-grey} (dark {colors.dark-plate})"
    chosen: "{colors.surface} (dark #33333d, --panel-strong)"
    rounded: "{rounded.s}"
    padding: "2px"
  today-pill:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-text}"
    rounded: "{rounded.pill}"
    height: "32px"
  to-plan-sheet:
    backgroundColor: "{colors.surface}"
    rounded: "24px 24px 0 0"
    height: "52px collapsed, list up to 50dvh"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-grey}"
    rounded: "10px"
---

# Design System: OpenDoist

OpenDoist's own look, built from what the app is for: a personal task list that works offline
and says plainly what it has sent. A soft grey page, a quiet sidebar and a white side panel split off by
hairlines, every list a white card with hairline rows, round checkboxes in the priority's colour
and one blue accent. The sync line at the sidebar's foot and the mark on an unsent row are part
of the look, not chrome to hide. On a phone: four tabs (Today, Upcoming, Calendar, Lists), round
head buttons and a round add button. It does not imitate another task app.

Rules:
- The One Signal Rule. The accent (`#2563eb`, dark `#60a5fa`) marks action, selection, focus, links and today's date. Accent words (links, the active place, the Today pill) use `--accent-text` (`#1d4ed8`), which holds 4.5:1 on white and on the soft tint. Information is never in the accent: a hint is a grey plate, only its action is blue, and the "Synced" dot is grey (amber while something waits).
- The Page and Surface Rule. The main column is the page grey (`#f5f5f7`, dark `#0f0f12`); the side panel, list cards, menus and dialogs are the white surface (dark `#1b1b21`). The sidebar stands between the two (`--bg-nav`, `#fafafb`, dark `#15151a`), with muted icons and counts: once you have arrived, the list leads.
- The Hairline Rule. Panels are separated by 1px hairlines (`#e4e4ea`, dark `#2b2b34`), never by a floating card or a gradient.
- The List Card Rule. Each list (a day, a section) is one white card: a 1px hairline, 12px corners, no shadow; rows take 12px padding and a hairline between them. On a wide screen a row is one line: the title left, the project, labels and date right, the date last. In a card up to 620px wide, facts that don't fit take a second line instead of being cut. The hover buttons lie over the facts, which fade out before them; a row keeps its last 128px for them, so the title never moves. The checkbox stands by the title's first line.
- The Round Check Rule. A checkbox is a 20px circle edged in the priority colour: high red, medium amber, low blue, none grey, each at least 3:1 on a card, on hover and on a chosen row, in both themes (none is `#80808b` in both). The edge thickens with the priority (3, 2.5, 2 and 1.5px), so the level reads without its colour. Done fills it with a white tick.
- The No Topbar Rule. Desktop has no top bar: back, forward and collapse sit in the sidebar brand row, search is the first sidebar row (`/`), and the view title line carries the date (Today) and an icon-only view menu, always the last button. A touch screen hides back, forward and key hints in the sidebar. The desktop window is at least 768px wide, so it always has the desktop layout. A phone has no strip above the head: a bar floats over the list, unseen until the large title scrolls away, then holds the condensed title alone.
- The Four Tabs Rule. A phone has four tabs: Today (sun), Upcoming (calendar with an arrow forward), Calendar (plain calendar) and Lists. The current tab's icon sits on a soft accent pill with the label in the accent; the others are muted. Today and Search belong to Today; Inbox, projects, Labels and Completed to Lists. A phone opens at Today. Today has the same sun icon in the sidebar.
- The Phone Head Rule. Every phone screen has the same head at the same height: the 24px title, on some with a muted 14px caption under it (Today: "Monday, December 21" and the time planned under it; Upcoming: the week on show, "Dec 21 – 27"; Calendar: "Dec 2026"), between 40px round buttons on the surface with a hairline. The menu (opening the sidebar, with the unsent-changes badge) leads on every screen; the view menu or search follow. There is no Back button: nested screens are left through the tabs, the menu or the system's Back. The head is as tall without a caption as with one, and content starts the same step under it. A screen never has a second "+": adding a task is the round add button.
- The Lists Rule. The Lists tab is one card of 48px rows split by hairlines: Inbox and every project (icon or colour dot, name, open count), sub-projects indented, then "Add project" in the accent. Labels and Completed are a second card; archived projects fold under a caps label. The Labels page is the same kind of card; with a mouse a row's ⋯ takes the count's place.
- The Month Rule. Calendar is one month, nothing else; the week ahead is Upcoming's. A phone has its own row of ‹ › and a Today pill; its month is a card of numbers with project dots, the chosen day a filled accent disc, and under the grid the chosen day's tasks sit under a caps label ("TODAY, DEC 21") or "Nothing on this day". Where the view is up to 620px wide beside the sidebar or a docked task, ‹ month › and Today take a line of their own under the title. On desktop each day cell lists up to four one-line plates (a project-coloured dot, the title, the time) before "+N more"; where the month is up to 1100px wide a plate leaves its time to the pointer, the focus and the tooltip, so the title reads (a late time and a touch screen keep it); past days' numbers go muted, and another month's days show only their dots. A dot in Calendar is always the project's colour, as in Upcoming's strip. The head's one action of its own is "Plan time away…", with the suitcase icon.
- The Upcoming Strip Rule. Upcoming's sticky week strip is Calendar's week: caps weekdays, the numbers on discs with the chosen one filled in the accent, project-coloured dots, and Calendar's Today (a pill on a phone). It sticks right under the top bar, and a day with no tasks is its heading alone. A day's heading leads with what it is called: "Today · Thu, Dec 24", "Dec 26 · Saturday".
- The Unscheduled Rule. Tasks without a date are called "Unscheduled" everywhere: on a phone a sheet over the tab bar, on desktop a side panel opened from Calendar's head. "+" on a row schedules it for the chosen day.
- The Said Once Rule. A fact stands in one place on a screen: sub-tasks have their "0/3" and the ring's pie, no bar; what the block headings count isn't counted again above them.
- The Priority Ring Rule. Priority shows only as the checkbox ring, by its colour and its thickness; rows carry no priority text.
- The Detail Blocks Rule. Task detail puts the date and priority in its header, subtasks under the description, and When and Details as caps-labelled blocks of grey plates; the footer names the project and holds delete, the only one in the panel. Completed sub-tasks fold under the open ones. A description with Markdown marks shows formatted, and turns into its text when clicked. The body never repeats the date, project or priority that the header and foot already hold; a repeat shows as its own plate under When. The date is cleared from its picker ("No date"), not from a button beside it. A field that is set is a grey plate; an unset optional one (deadline, estimate, labels, a sub-task) is a grey line of text ("Add a deadline"), in the accent only when pointed at; what is set comes first, the offers after it. A task with no priority says "No priority", never "Priority 4". On a phone the header drops the previous/next arrows and the title sits on the column's edge at 22px.
- The Settings Nav Rule. Settings is its own window: on a wide screen 1000×740 with no title bar, "Settings" heading the grouped section list on the left on the page grey (version at its foot), and one section on the right under its own title and close. Each group is a caps label over one bordered card of rows (12×16px, label 14px, hint 12.5px under it, control on the right). On a phone there is no section list: every section is in one scroll, named in caps over its cards, and touch screens leave out Keyboard. Keyboard is a group of Appearance and Updates a group of About: a section of one row does not get a place in the list.
- The Tinted Plate Rule. On a hovered, open or selected row and on grey plates (Calendar's tasks, the task panel's fields) dates take their deeper shades (`--due-fg`, `--accent-text`), and on the accent's soft tint muted text becomes `--text-2`: everything keeps 4.5:1. What sits on a fill of `--accent` is `--on-today`: white in the light theme, near-black in the dark one.
- The Two Dates Rule. Only overdue (red) and today (blue) carry date colour, and only on open tasks: a done task is never overdue. Under a heading that names today, a time still ahead is in ink and a past one grey: the heading has said "today". The Completed log says when a task was done, not when it was due.
- The Plain Meta Rule. Project and labels in a row's meta are plain text at the meta size (12.5px), not tinted plates; a project leads with its colour dot. A label's name keeps its own hue, only its OKLCH lightness is held in range (`--label-l-max` 0.49 in the light theme, `--label-l-min` 0.74 in the dark one), so every colour of the palette keeps 4.5:1 on every row state. A row's time is the same size, set apart by weight and tabular figures. The priority has no meta of its own: the ring shows it and the checkbox's label speaks it.
- The Bare Quick Add Rule. On a wide screen a new task opens as its name, date and project; the description, priority, labels and reminders come with the first letter and stay. A "#" or "@" being typed offers names in a row of chips under the line; a marked word becomes plain again when clicked, on Backspace right after it, or when its date is cleared.
- The Grey Field Rule. The task description and the comment field are grey filled fields; focused, they turn white with an accent edge and a 3px soft accent ring. A field on the page grey (quick add, Search, the sidebar's search) is a white one with a hairline instead; dialog forms keep bordered inputs.
- The Active Place Rule. The sidebar's current place is the accent's soft tint with the accent text.
- The Caps Label Rule. Small block headings (the task panel's blocks, Calendar's day labels) are uppercase, 12px, bold, letter-spaced, muted.
- The Dark Toast Rule. A toast is the ink colour with the page colour as text. It names what changed and offers Undo (completing, a new date, deleting), or Open for a task that landed out of sight; a run of completions is one toast. It stands beside the sidebar, never over it.
- The One Grid Rule. Quick add stands 24px over the list, the step between the list's blocks. Every padding, margin and gap is a `--sp-*` token (4px steps with 2, 6, 10 and 14 between); control heights are 24, 28, 32, 36, 40 or 44px; corners are a `--r-*` token; tracking is a `--ls-*` token; line height is a `--lh-*` token (three ratios for wrapping text, the title's, and fixed lines for rows); colours are the theme's variables, a project's colour falling back to `DEFAULT_COLOR`. A raw px value is left only for geometry (an offset, a hairline, a fixed width).
- The Board Rule. Board columns are all one width (280px, the first without its left padding narrower by it so the cards match), split by hairlines; "Add section" after them is only as wide as its button.
- The Centred Column Rule. A list (Today, Upcoming, Inbox, a project's list, Labels, Completed, Search) is a column of up to 860px, its head and quick add with it, centred in the room beside the sidebar and the docked task panel. Calendar and boards take the full width, so their title starts at the left: the change says the view is a wide one.
- The Type Scale Rule. Every font size comes from the `--fs-*` tokens in px (10, 11, 12, 12.5, 13, 13.5, 14, 15, 17, 20, 22, 24), the same on every screen: titles 24px, task titles and section heads 15px, body 14px, controls and chips 13px, meta 12.5px, caps labels and tab labels 12px. No phone-only enlargement, and the app does not scale text from the system font size.
- The Phone Bulk Bar Rule. Picked tasks on a phone get a bar with the count and ✕ over five equal actions, an icon above an 11px word; nothing is off its edge.
- The High Contrast Rule. What a tint, a shadow or transparency says gets an outline under `forced-colors` (`src/styles/forced.css`): focus, the chosen place, picked rows, layers. An open checkbox shows no tick there.
- The Motion Rule. Movement explains what the user just did: a row follows the finger, makes room, slides to its new place or fades in lit; a closed layer leaves as a picture of itself. A change from the server never moves rows with an animation. Focus, keys and clicks never wait: the state changes at once and the movement only follows. Nothing takes longer than 360ms, a list never comes in row by row, and with reduced motion things only fade.

Don't:
- Don't add gradients, glass blur, glows or a second accent (masks for fades and progress rings are geometry, not decoration).
- Don't copy another task app's look or name it as the model.
- Don't give each row its own card, or put shadows on list cards at rest.
- Don't rely on hover for actions on touch, and don't shrink touch targets below 32px (chips, pills and segmented controls sit at that minimum). A control drawn smaller keeps its size and gets a wider invisible tap area (`::before`/`::after` under `pointer: coarse`), which never reaches over a neighbouring control.
- Don't enlarge type for phones or override a `--fs-*` size with a fixed one; pick the token for the element's kind.
- Don't replace the app's line icons with filled, coloured or emoji icons.

## Simple mode

An optional look over the same app, switched on in Settings → Appearance and kept on the device. It is not a third theme: it follows the chosen one, light, dark or the system's. `<html>` carries `data-mode="simple"` beside the usual `data-theme`; the look is `src/styles/simple.css` (tokens for both themes, sidebar, status bar), `simple-lists.css` (rows, headings, quick add, task panel) and `simple-views.css` (calendar, board, dialogs, phone). Everything above describes the normal look; here these rules replace it:

- One font, JetBrains Mono, and one ground (`--bg` in `simple.css`; `#0c0c11` in dark). Hierarchy is `#` and `##` before headings, not cards or sizes. Corners are square; what floats has a 1px border instead of a shadow.
- A checkbox is a 16px square (20px on a phone) in the priority's colour with the priority's number inside, the same as its key.
- On a wide screen the list is a centred column, as in the other themes; a row's labels stand by its title, the project and then the date at the right end, so dates line up. On a phone they follow under the title.
- Colour carries meaning only: times and dates cyan, overdue red, a project its own colour, the accent for action, focus and the current place (on a quiet blue ground, `#1c2740` in dark). The colours of both themes are tokens in `simple.css`; a rule for the mode takes a token, never a colour of one theme.
- On a wide screen a status bar holds the account's menu, the sync state (amber while something waits) and the keys that work in the view; the sidebar's foot is gone. On a phone the tabs are words and an add line replaces the round button.
- Signs such as `#` and `›` and the number in a checkbox are decoration: they come from CSS with an empty alternative text, so screen readers skip them.
- A new screen must work in light and dark, each with simple mode off and on.
