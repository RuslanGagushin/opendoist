---
name: OpenDoist
description: A quiet task workspace for a self-hosted OpenTodo server: white cards on a grey page, controls floating over it in pills and glass.
colors:
  accent: "#0071e3"
  accent-hover: "#0064c8"
  accent-text: "#0062c4"
  accent-soft: "#dcebfd"
  accent-dark: "#409cff"
  accent-text-dark: "#5cabff"
  accent-soft-dark: "#10305a"
  ink: "#16161c"
  text-secondary: "#5c5c66"
  text-muted: "#686872"
  surface: "#ffffff"
  page-grey: "#f2f2f7"
  nav: "#fbfbfd"
  plate-grey: "#eeeef2"
  plate-strong: "#e0e0e6"
  hairline: "#e3e3e8"
  hairline-strong: "#d5d5db"
  field-edge: "#8a8a95"
  danger-red: "#dc2626"
  priority-high: "#ef4444"
  priority-medium: "#f59e0b"
  priority-low: "#0071e3"
  priority-none: "#9a9aa5"
  date-overdue: "#dc2626"
  date-today: "#0066cc"
  due-tint: "#fde8e9"
  due-tint-ink: "#b91c1c"
  tile-inbox: "#0071e3"
  tile-labels: "#c2570c"
  tile-done: "#1d8040"
  tile-grey: "#6c6c76"
  dark-page: "#000000"
  dark-surface: "#1c1c1e"
  dark-nav: "#202023"
  dark-plate: "#2c2c2e"
  dark-hairline: "#2f2f32"
  dark-ink: "#f3f3f6"
  dark-text-secondary: "#a9a9b5"
materials: # what floats; glass only where a list passes under it
  glass: "rgba(255, 255, 255, 0.72) (dark rgba(44, 44, 48, 0.72))" # --glass
  blur: "blur(24px)" # --blur, none under prefers-reduced-transparency
  float: "0 0 0 1px rgba(0, 0, 0, 0.07), 0 6px 24px rgba(0, 0, 0, 0.1)" # --float, a light edge in the dark theme
  press: "rgba(118, 118, 128, 0.15) (dark 0.32)" # --press, the chosen or grey part on a floating control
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
    fontSize: "11px" # --fs-2xs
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
  xl: "40px" # small phone controls
  touch: "44px" # phone head buttons, icon buttons under a coarse pointer
  row: "52px" # rows of Lists, the closed To plan sheet
  bar: "56px" # the phone's tab bar and add button
rounded:
  3xs: "2px" # grab bars
  2xs: "4px" # marks, tiny icons
  xs: "6px" # keys, small marks
  s: "8px" # rows and plates inside a form
  field: "16px" # fields, menus, toasts (--r-f)
  card: "20px" # list cards, the month (--r-m)
  panel: "26px" # the sidebar, the task panel, dialogs, sheets (--r-xl)
  pill: "999px" # buttons, chips, search, quick add, sidebar places, segmented controls, the tab bar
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
    shadow: "{materials.float}"
    rounded: "{rounded.panel}"
    margin: "10px"
    width: "248px"
  nav-item:
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "4px 12px"
    count: "a pill of {materials.press}"
  nav-item-active:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff" # --on-accent
    count: "white pill, {colors.accent} figures"
  list-card:
    backgroundColor: "{colors.surface}"
    border: "none"
    rounded: "{rounded.card}"
  task-row:
    padding: "12px 12px"
    gap: "14px"
    divider: "1px {colors.hairline}, from the title's edge"
    open: "{colors.accent-soft}"
  checkbox:
    size: "20px"
    rounded: "50%"
    border: "1.5px solid (priority colour)"
  quick-add:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    height: "32px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.plate-grey}"
    rounded: "{rounded.pill}"
    height: "32px"
    padding: "0 14px"
  chip:
    backgroundColor: "{colors.plate-grey}"
    rounded: "{rounded.pill}"
    height: "32px"
  menu:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.field}"
  dialog:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
  task-panel:
    backgroundColor: "{colors.surface}"
    shadow: "{materials.float}"
    rounded: "{rounded.panel}"
    margin: "10px"
  tab-bar:
    backgroundColor: "{materials.glass}"
    backdropFilter: "{materials.blur}"
    shadow: "{materials.float}"
    rounded: "{rounded.pill}"
    height: "56px"
    padding: "4px"
    items: "Today, Upcoming, Calendar, Lists"
  tab-item-active:
    backgroundColor: "{materials.press}"
    rounded: "{rounded.pill}"
    textColor: "{colors.accent-text} (dark {colors.accent-text-dark})"
  head-button:
    size: "44px"
    rounded: "50%"
    backgroundColor: "{colors.surface}"
    shadow: "{materials.float}"
    pair: "two side by side are one pill split by a hairline"
  fab:
    size: "56px"
    rounded: "50%"
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
  lists-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    rowHeight: "52px"
    tile: "30px, {rounded.s} corners"
    gap: "16px"
  segmented:
    backgroundColor: "{colors.plate-grey} (dark {colors.dark-plate})"
    chosen: "{colors.surface} (dark #3a3a3c, --panel-strong)"
    rounded: "{rounded.pill}"
    padding: "2px"
  today-pill: # on a phone
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-text}"
    rounded: "{rounded.pill}"
    height: "32px"
  to-plan-sheet:
    backgroundColor: "{materials.glass}"
    backdropFilter: "{materials.blur}"
    shadow: "{materials.float}"
    rounded: "{rounded.panel}"
    height: "52px collapsed, list up to 50dvh"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-grey}"
    rounded: "{rounded.field}"
---

# Design System: OpenDoist

A personal task list that works offline and says plainly what it has sent, drawn in two layers. The
content lies on a plain grey page: every list a white card without an outline, its rows split by hairlines,
round checkboxes in the priority's colour. The controls float over it: the sidebar and the task panel are
rounded panels set in from the window's edges, buttons and fields are pills, and on a phone a glass
capsule holds the four tabs (Today, Upcoming, Calendar, Lists) beside a round add button. One blue accent.
The sync line at the sidebar's foot and the mark on an unsent row are part of the look, not chrome to
hide. The manner is that of Apple's current systems and the messengers drawn for them; it does not
imitate another task app.

Rules:
- The One Signal Rule. The accent (`#0071e3`, dark `#409cff`) marks action, selection, focus, links and today's date. What is filled with it and carries words (the main button, the add button, the sidebar's current place) is `--accent-strong`, `#0071e3` in both themes, under white. Accent words (links, the current tab, the Today pill) use `--accent-text` (`#0062c4`, dark `#5cabff`), which holds 4.5:1 on white and on the soft tint. Information is never in the accent: a hint is a grey plate, only its action is blue, and the "Synced" dot is grey (amber while something waits).
- The Page and Surface Rule. The page is grey (`#f2f2f7`, dark plain black); list cards, the task panel, menus and dialogs are the white surface (dark `#1c1c1e`). The step between the two is what sets a card off, so it needs no outline. The sidebar is a shade off the surface (`--bg-nav`, `#fbfbfd`, dark `#202023`), with muted icons: once you have arrived, the list leads.
- The Two Layers Rule. Content lies, controls float. Lists, the month and the board lie on the page without a shadow. The sidebar, the task panel, the phone's head buttons, the tab bar and Calendar's controls stand over it with `--float`: a hairline edge and one wide soft shadow. A panel stands 10px in from the window's edges and has 26px corners; a control is a pill or a circle. Nothing floats on something that floats: inside a panel or a dialog, controls are grey plates.
- The Glass Rule. Glass (`--glass` with `--blur`) is only for what a list scrolls under: the phone's tab bar, the condensed title and the closed or open "To plan" sheet. Everywhere else a floating part is solid, because there is nothing to see through it. Text on glass is ink, `--text-2` or `--accent-text`, never `--text-3`. Under the tab bar and behind the floating title the list fades into the page, the only gradients in the app. With `prefers-reduced-transparency` glass turns solid.
- The Hairline Rule. Hairlines (`#e3e3e8`, dark `#2f2f32`) split the rows of a card and the columns of a board; in a list card they start at the title's edge, not at the card's. Panels are set apart by the gap around them, never by a line across the window.
- The List Card Rule. Each list (a day, a section) is one white card: 20px corners, no outline, no shadow; rows take 12px padding and a hairline between them. On a wide screen a row is one line: the title left, the project, labels and date right, the date last. In a card up to 620px wide, facts that don't fit take a second line instead of being cut. The hover buttons lie over the facts, which fade out before them; a row keeps its last 128px for them, so the title never moves. The checkbox stands by the title's first line.
- The Round Check Rule. A checkbox is a 20px circle edged in the priority colour: high red, medium amber, low blue, none grey. Done fills it with a white tick.
- The No Topbar Rule. Desktop has no toolbar at the top: back, forward and collapse sit in the sidebar brand row, search is the first sidebar row (`/`), and the view title line carries the date (Today) and an icon-only view menu, always the last button. A touch screen hides back, forward and key hints in the sidebar. The desktop window is at least 768px wide, so it always has the desktop layout. No screen has a strip above the head: once the large title scrolls away, a glass pill (36px, 10px from the top, as the sidebar) floats over the middle of the list with the condensed title alone, on desktop as on a phone. Quick add scrolls away with the list (`Q` adds from anywhere); only Upcoming's week strip sticks, under that pill.
- The Four Tabs Rule. A phone has four tabs: Today (sun), Upcoming (calendar with an arrow forward), Calendar (plain calendar) and Lists. They stand in one glass capsule, 56px tall and 14px in from the edges, with the round add button of the same height beside it. A tab is as wide as its name asks, at least 54px (48px on a 320px screen). The current one, icon and label together, sits on a grey pill (`--press`), never taller than wide and clear of the name, and is written in the accent at the same weight; the others are in ink. The bar never hides or moves while the list scrolls. Today and Search belong to Today; Inbox, projects, Labels and Completed to Lists. A phone opens at Today. Today has the same sun icon in the sidebar.
- The Phone Head Rule. Every phone screen has the same head at the same height: the 24px title in the middle, on some with a muted 14px caption under it (Today: "Monday, December 21" and the time planned under it; Upcoming: the week on show, "Dec 21 – 27"; Calendar: "Dec 2026"), between 44px round floating buttons. Two buttons side by side are one pill split by a hairline. The menu (opening the sidebar, with the unsent-changes badge) leads on every screen; the view menu or search follow. There is no Back button: nested screens are left through the tabs, the menu or the system's Back. The head is as tall without a caption as with one, and content starts the same step under it. A screen never has a second "+": adding a task is the round add button.
- The Lists Rule. The Lists tab is one card of 52px rows split by hairlines from the name on: Inbox and every project (a 30px tile, name, open count), sub-projects indented, then "Add project" in the accent. A tile is the place's own colour behind its white line icon (Inbox blue, Labels orange, Completed green), or grey behind a project's colour dot; tiles are only here. Labels and Completed are a second card; archived projects fold under a caps label. The Labels page is the same kind of card without tiles, its icons in the labels' colours; with a mouse a row's ⋯ takes the count's place.
- The Month Rule. Calendar is one month, nothing else; the week ahead is Upcoming's. A phone has its own row of ‹ › and a Today pill; its month is a card of numbers with project dots, the chosen day a filled accent disc, and under the grid the chosen day's tasks sit under a caps label ("TODAY, DEC 21") or "Nothing on this day". Where the view is up to 620px wide beside the sidebar or a docked task, ‹ month › and Today take a line of their own under the title. On desktop ‹ month › and Today are one floating pill, with Plan and the time-away button beside it; today's number is on a filled accent disc, and the chosen day has no frame. Each day cell lists up to four one-line pills (a project-coloured dot, the title, the time) before "+N more"; where the month is up to 1100px wide a pill leaves its time to the pointer, the focus and the tooltip, so the title reads (a late time and a touch screen keep it); past days' numbers go muted, and another month's days show only their dots. A dot in Calendar is always the project's colour, as in Upcoming's strip. The head's one action of its own is "Plan time away…".
- The Upcoming Strip Rule. Upcoming's sticky week strip is Calendar's week: caps weekdays, the numbers on discs with the chosen one filled in the accent, project-coloured dots, and Calendar's Today (a pill on a phone). It sticks right under the floating title, and a day with no tasks is its heading alone. A day's heading leads with what it is called: "Today · Thu, Dec 24", "Dec 26 · Saturday".
- The To Plan Rule. On a phone, tasks without a date wait in a "To plan" sheet, a glass panel floating over the tab bar with the bar's margins; "+" on a row schedules it for the chosen day. Desktop keeps the Plan side panel.
- The Said Once Rule. A fact stands in one place on a screen: sub-tasks have their "0/3" and the ring's pie, no bar; what the block headings count isn't counted again above them.
- The Priority Ring Rule. Priority shows only as the checkbox ring; rows carry no priority text.
- The Detail Blocks Rule. On a wide screen the task panel floats at the window's right edge like the sidebar at its left. Task detail puts the date and priority in its header, subtasks under the description, and When and Details as caps-labelled blocks of grey plates; the footer names the project and holds delete. The body never repeats the date, project or priority that the header and foot already hold; a repeat shows as its own plate under When. The date is cleared from its picker ("No date"), not from a button beside it. A field that is set is a grey plate; an unset optional one (deadline, estimate, labels, a sub-task) is a grey line of text ("Add a deadline"), in the accent only when pointed at; what is set comes first, the offers after it. A task with no priority says "No priority", never "Priority 4". On a phone the header drops the previous/next arrows and the title sits on the column's edge at 22px.
- The Settings Nav Rule. Settings is its own window: on a wide screen 1000×740 with no title bar, "Settings" heading the grouped section list on the left on the page grey (version at its foot), and one section on the right under its own title and close. The chosen section is a pill of the accent's soft tint. Each group is a caps label over one card of rows on the page grey, without an outline (12×16px, label 14px, hint 12.5px under it, control on the right). On a phone there is no section list: every section is in one scroll, named in caps over its cards, and touch screens leave out Keyboard.
- The Tinted Plate Rule. On a hovered, open or selected row and on grey plates (Calendar's tasks, the task panel's fields) dates take their deeper shades (`--due-fg`, `--accent-text`), and on the accent's soft tint muted text becomes `--text-2`: everything keeps 4.5:1. What sits on a fill of `--accent` (a calendar's chosen day) is `--on-today`: white in the light theme, near-black in the dark one; on `--accent-strong` it is `--on-accent`, white in both.
- The Two Dates Rule. Only overdue (red) and today (blue) carry date colour, and only on open tasks: a done task is never overdue. Under a heading that names today, a time still ahead is in ink and a past one grey: the heading has said "today". The Completed log says when a task was done, not when it was due.
- The Plain Meta Rule. Project and labels in a row's meta are plain text at the meta size (12.5px), not tinted plates; a project leads with its colour dot. A label's name keeps its own hue, only its OKLCH lightness is held in range (`--label-l-max` 0.49 in the light theme, `--label-l-min` 0.74 in the dark one), so every colour of the palette keeps 4.5:1 on every row state. A row's time is the same size, set apart by weight and tabular figures. The priority has no meta of its own: the ring shows it and the checkbox's label speaks it.
- The Bare Quick Add Rule. On a wide screen a new task opens as its name, date and project; the description, priority, labels and reminders come with the first letter and stay.
- The Grey Field Rule. The task description and the comment field are grey filled fields with 16px corners; focused, they turn white with an accent edge and a 3px soft accent ring. A field on the page grey (quick add, Search) is a white pill without an outline instead, and the sidebar's search is a grey pill; dialog forms keep bordered inputs.
- The Active Place Rule. The sidebar's current place is a pill filled with the accent, its icon, dot and words white, its count accent figures on a white pill. Other places show their count on a grey pill (`--press`). The fill is the sidebar's alone: Settings' chosen section and an open or picked row take the soft tint.
- The Pill Rule. Whatever is pressed is a pill or a circle: buttons, chips, segmented controls, selects, quick add, the sidebar's places. A secondary button is a grey plate, not an outline; a dialog has one filled button. Corners nest: a part inside a rounded one has a smaller radius, and cards (20px) never take the panels' 26px.
- The Caps Label Rule. Small block headings (the task panel's blocks, Calendar's day labels) are uppercase, 12px, bold, letter-spaced, muted.
- The Dark Toast Rule. A toast is the ink colour with the page colour as text.
- The One Grid Rule. Quick add stands 24px over the list, the step between the list's blocks. Every padding, margin and gap is a `--sp-*` token (4px steps with 2, 6, 10 and 14 between); control heights are 24, 28, 32, 36, 40 or 44px, on a phone also 52px (rows of Lists) and 56px (the bar and the add button); corners are a `--r-*` token; tracking is a `--ls-*` token; line height is a `--lh-*` token (three ratios for wrapping text, the title's, and fixed lines for rows); colours are the theme's variables, a project's colour falling back to `DEFAULT_COLOR`. A raw px value is left only for geometry (an offset, a hairline, a fixed width).
- The Board Rule. Board columns are all one width (280px, the first without its left padding narrower by it so the cards match), split by hairlines; "Add section" after them is only as wide as its button.
- The Centred Column Rule. A list (Today, Upcoming, Inbox, a project's list, Labels, Completed, Search) is a column of up to 860px, its head and quick add with it, centred in the room beside the sidebar and the docked task panel. Calendar and boards take the full width, so their title starts at the left: the change says the view is a wide one.
- The Type Scale Rule. Every font size comes from the `--fs-*` tokens in px (10, 11, 12, 12.5, 13, 13.5, 14, 15, 17, 20, 22, 24), the same on every screen: titles 24px, task titles and section heads 15px, body 14px, controls and chips 13px, meta 12.5px, caps labels 12px, tab labels 11px, as four of them share a capsule with room for the add button beside it. No phone-only enlargement, and the app does not scale text from the system font size.
- The Motion Rule. Movement explains what the user just did: a row follows the finger, makes room, slides to its new place or fades in lit; a closed layer leaves as a picture of itself. A change from the server never moves rows with an animation. Focus, keys and clicks never wait: the state changes at once and the movement only follows. Nothing takes longer than 360ms, a list never comes in row by row, and with reduced motion things only fade.

Don't:
- Don't add gradients, glows or a second accent, and don't use glass where nothing scrolls beneath it. The fades of the list under the phone's tab bar and behind the floating title are the only gradients (masks and progress rings are geometry, not decoration).
- Don't copy another task app's look or name it as the model.
- Don't give each row its own card, and don't put shadows or outlines on list cards.
- Don't run a panel to the window's edge or split it off with a line; it floats, with the page around it.
- Don't rely on hover for actions on touch, and don't shrink touch targets below 32px (chips, pills and segmented controls sit at that minimum). A control drawn smaller keeps its size and gets a wider invisible tap area (`::before`/`::after` under `pointer: coarse`), which never reaches over a neighbouring control.
- Don't enlarge type for phones or override a `--fs-*` size with a fixed one; pick the token for the element's kind.
- Don't replace the app's line icons with filled or emoji icons. The coloured tiles of Lists stand behind the same line icons and stay on that screen.
