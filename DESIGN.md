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

<!-- impeccable:design-map -->
Name: OpenDoist
Colors: primary: signal-blue #0061c2; neutral: navy-ink #0a2540; content: danger-red #c42f27; primary: signal-blue-hover #0054a8; primary: signal-blue-soft #e7f3fe; primary: signal-blue-dark #4da1fe (+23 more in the sidecar)
Fonts: Inter Variable (headline, title, body, label)
Spacing: xs 6px, sm 8px, md 12px, lg 16px, xl 24px, 2xl 32px
Radius: xs 6px, s 8px, nav 9px, row 10px, m 12px, tile 14px, xl 16px, plate 18px, pill 999px
North Star: "The Calm Daily Planner"
Rules:
- The One Signal Rule. Signal Blue appears only on action, selection, focus and links.
- The Content Carries Colour Rule. Priority, date, project and label colours live inside the content.
- The Two Dates Rule. Only overdue (red) and today (green) carry date colour.
- The One Family Rule. Inter only.
- The Rem Rule. Every size is in `rem`, including titles and badge text.
- The Twenty-Pixel Line Rule. A task title occupies a 20px line at rest and 22px on a phone.
- The One Column Rule. Reading and task work happen in one centred column; Today's Inbox rail sits beside it, never inside it.
- The List Card Rule. Each list (a day, a section) is one card: a 1px hairline edge, 12px corners, no shadow; rows inside take 10px by 14px padding, a 20px title line and a hairline between them. The card is white on the pale grey light page (`#f6f7f9`) and `#1a1e25` on the dark one. On a wide screen a row is one line: title left, meta right; a date the heading already names shows only on hover.
- The Flat Page Rule. Rows, sections and board cards have no shadow at rest.
- The Shadow Follows the Hairline Rule. No floating shadow without its 1px outline.
- The Wash, Not Lift Rule. Hover on a row or board card is a grey wash (`#f2f4f6`, dark `#22272e`); only a summary tile lifts.
- (+1 more)
Elevation:
- Island: 0 1px 3px
- Ring: 0 0 0 2px var(--accent)
- (+4 more)
Don't:
- Don't use Signal Blue as decoration, a section marker or a P3 priority ring; P3 is indigo so it cannot be mistaken for focus.
- Don't colour future dates; only overdue (red) and today (green) carry colour.
- Don't give each row its own card, or put shadows on list cards or board cards at rest.
- Don't add gradients beyond the sidebar's wash, glass blur, glows, 3D illustrations or a second typeface.
- Don't use pure black for text; light-theme ink is navy `#0a2540`, dark-theme body text is `#dcdee1`.
- Don't rely on hover for actions on touch, and don't shrink touch targets below 44px.
- Don't replace the app's line icons with filled, coloured or emoji icons.
Full: .impeccable/design-full.md (read a section when you need its detail)
