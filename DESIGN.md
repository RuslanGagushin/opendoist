---
name: OpenDoist
description: A quiet task workspace for a self-hosted OpenTodo server, styled after Tickbase.
colors:
  accent: "#2563eb"
  accent-hover: "#1d4ed8"
  accent-soft: "#dbeafe"
  accent-dark: "#60a5fa"
  accent-soft-dark: "#1e2f57"
  ink: "#16161c"
  text-secondary: "#5c5c66"
  text-muted: "#6e6e78"
  tag-grey: "#3d3d47"
  surface: "#ffffff"
  page-grey: "#f5f5f7"
  plate-grey: "#f1f1f4"
  plate-strong: "#e4e4ea"
  hairline: "#e4e4ea"
  hairline-strong: "#d9d9e0"
  field-edge: "#8a8a95"
  danger-red: "#dc2626"
  priority-high: "#ef4444"
  priority-medium: "#f59e0b"
  priority-low: "#3b82f6"
  priority-none: "#9a9aa5"
  date-overdue: "#dc2626"
  date-today: "#2563eb"
  due-tint: "#fde8e9"
  due-tint-ink: "#b91c1c"
  dark-page: "#0f0f12"
  dark-surface: "#1b1b21"
  dark-plate: "#26262e"
  dark-hairline: "#2b2b34"
  dark-ink: "#f3f3f6"
  dark-text-secondary: "#a9a9b5"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter Variable', Inter, Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.02em"
  section:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "0.9375rem"
    fontWeight: 700
    letterSpacing: "-0.01em"
  task-title:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: "1.375rem"
  body:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  meta:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "0.78125rem"
    fontWeight: 400
  caps-label:
    fontFamily: "{typography.headline.fontFamily}"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.06em"
    textTransform: uppercase
rounded:
  xs: "6px"
  s: "8px"
  field: "10px"
  card: "12px"
  dialog: "14px"
  pill: "999px"
components:
  sidebar:
    backgroundColor: "{colors.surface}"
    borderRight: "1px solid {colors.hairline}"
    width: "248px"
  nav-item:
    rounded: "{rounded.s}"
    height: "36px"
    padding: "4px 10px"
  nav-item-active:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
  list-card:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.card}"
  task-row:
    padding: "13px 12px"
    gap: "14px"
    hover: "{colors.plate-grey}"
    open: "{colors.accent-soft}"
  checkbox:
    size: "20px"
    rounded: "50%"
    border: "1.5px solid (priority colour)"
  quick-add:
    backgroundColor: "{colors.plate-grey}"
    rounded: "{rounded.card}"
    height: "54px"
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
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-grey}"
    rounded: "10px"
---

# Design System: OpenDoist

The look follows [Tickbase](https://app.tickbase.app): a soft grey page, a white sidebar and side
panel split off by hairlines, every list a white card with hairline rows, round checkboxes
in the priority's colour and one blue accent.

Rules:
- The One Signal Rule. The accent (`#2563eb`, dark `#60a5fa`) marks action, selection, focus, links and today's date.
- The Page and Surface Rule. The main column is the page grey (`#f5f5f7`, dark `#0f0f12`); the sidebar, side panel, list cards, menus and dialogs are the white surface (dark `#1b1b21`).
- The Hairline Rule. Panels are separated by 1px hairlines (`#e4e4ea`, dark `#2b2b34`), never by a floating card or a gradient.
- The List Card Rule. Each list (a day, a section) is one white card: a 1px hairline, 12px corners, no shadow; rows take 13px by 12px padding and a hairline between them. On a wide screen a row is one line: the title left, the project, labels and date right, the date last.
- The Round Check Rule. A checkbox is a 20px circle edged in the priority colour: high red, medium amber, low blue, none grey. Done fills it with a white tick.
- The No Topbar Rule. Desktop has no top bar: back, forward and collapse sit in the sidebar brand row, search is the first sidebar row (`/`), and the view title line carries the date (Today) and an icon-only view menu. Phones keep their top bar and tab bar.
- The Priority Ring Rule. Priority shows only as the checkbox ring; rows carry no priority text.
- The Detail Blocks Rule. Task detail puts the date and priority in its header, subtasks under the description, and When and Details as caps-labelled blocks of grey plates; the footer names the project and holds delete. A field that is set is a grey plate; an unset optional one (deadline, estimate, labels) is a plain accent link ("Add a deadline"). On a phone the header drops the previous/next arrows, the title sits on the column's edge at 26px, and the body doesn't repeat the date, project or priority that the header and foot already hold.
- The Settings Nav Rule. Settings is Tickbase's window: on a wide screen 1000×740 with no title bar, "Settings" heading the grouped section list on the left on the page grey (version at its foot), and one section on the right under its own title and close. Each group is a caps label over one bordered card of rows (13×16px, label 14px, hint 12.5px under it, control on the right). On a phone there is no section list: every section is in one scroll, named in caps over its cards, and touch screens leave out Keyboard.
- The Two Dates Rule. Only overdue (red) and today (blue) carry date colour.
- The Plain Meta Rule. Project, labels and priority in a row's meta are plain text, not tinted plates; a project leads with its colour dot.
- The Grey Field Rule. Quick add and the task description are grey filled fields; focused, they turn white with an accent edge and a 3px soft accent ring.
- The Active Place Rule. The sidebar's current place is the accent's soft tint with the accent text.
- The Caps Label Rule. Small block headings in the task panel are uppercase, 12px, bold, letter-spaced, muted.
- The Dark Toast Rule. A toast is the ink colour with the page colour as text.
- The Rem Rule. Every size is in `rem`, including titles and badge text.

Don't:
- Don't add gradients, glass blur, glows or a second accent.
- Don't give each row its own card, or put shadows on list cards at rest.
- Don't rely on hover for actions on touch, and don't shrink touch targets below 44px.
- Don't replace the app's line icons with filled, coloured or emoji icons.
