# Calendar

**Draft feature specification**

Calendar is a standalone destination for seeing which tasks are due across a month. It has three layouts, switched by a **Month · Week · Day** control: the month grid, one week (a tall row of days on desktop, a strip of dates on phones) and one day's list. Users browse months, open tasks and add dated tasks directly from the grid.

## Entry and navigation

- Add **Calendar** below Upcoming in the desktop sidebar and as the second of the three phone tabs (**Today · Calendar · Lists**). Give it the route `#/calendar` and the page title **Calendar**. A fresh visit opens the current week with today selected; the chosen layout (Month, Week or Day) is remembered.
- Display the month and year above the grid with **Previous month**, **Next month** and **Today** controls. Previous and Next move one month, retaining the selected day number where possible and clamping to the last valid day. Today returns to the current month and selects today.
- Show Monday through Sunday in seven columns. Use as many complete weeks as the month needs. Subdue dates from adjoining months and let users select them to navigate there. Past months are browsable.

## Reading and editing the month

Each cell shows its day number and the tasks due on that date. A task title opens the existing task detail. Closing detail returns to the same month and cell. Selecting the date itself sets the default due date for **Add task**, including quick add and the phone add button. The editor lets the user change or clear that date.

Use the available width on desktop. Show up to three tasks per cell, each on one line: the due time first when present, then the title cut with an ellipsis, with the full title on hover. A **+N more** button opens the full list for that date below its week, spanning all seven columns. At narrow widths the grid becomes a date picker: an occupied date shows a dot under its number, and the selected day's full list sits below the grid. Selecting another date replaces that list. Titles in the full lists wrap at a readable size. All seven columns must fit at 320 CSS pixels.

Use distinct styling for today, the selected date and keyboard focus in light and dark themes. Give each date an accessible name containing its full date and task count. Arrow keys move between dates, including across month boundaries. Enter on an occupied date opens its full list at wide widths. Escape from the list restores focus to the date and closes the desktop list.

## Task rules

| Case | Calendar behavior |
| --- | --- |
| Dated task | Place it on the stored `due.date`. Use local calendar arithmetic for the grid and display the stored `due.time` when present. Overdue tasks appear on their original due dates. |
| Order within a date | Show timed tasks earliest first, followed by untimed tasks. Break ties by position, then ID. Calendar owns this order independently of Upcoming's sort preference. |
| Eligibility | Use the existing `liveTasks` and `roots` selectors. Exclude completed, deleted, skipped and archived-project tasks, and children with an open parent. |
| Deadline or reminder only | A cell entry requires a due date. Deadlines and reminders do not generate additional entries. |
| Recurrence | Show the current open occurrence from the store. After completion, display the next occurrence when supplied by OpenTodo. |

Read from the local task store when browsing months. Creating, rescheduling or completing a task through the existing editor or detail updates the affected cells immediately. Use the existing offline queue and sync feedback.

## Integration

Add a `calendar` view kind and hash handling in `src/store/store.ts`, render a dedicated Calendar view from `src/App.tsx`, and add the sidebar entry and phone tab in `src/components/Sidebar.tsx`. Keep the displayed month and selected date in Calendar. Wire its selection into the quick-add defaults in `src/components/TaskDetail.tsx`. Reuse the Monday-first date helpers, UI strings, theme tokens and task mutations. The feature fits the existing OpenTodo REST contract.

## Acceptance checks

1. Open Calendar from the sidebar, from the phone tab and directly at `#/calendar`. Each path opens the month grid. Upcoming remains independently accessible in its saved List or Board layout.
2. Move from March 31 into a leap February, cross December into January and use Today. Verify weekday alignment, clamping and date-only task placement across a daylight-saving transition.
3. Put four eligible tasks and one completed task on one date. Verify three one-line previews and **+1 more** on desktop with access to all four titles in a full-width list below the week, and a dot on phone. On the phone, verify that selecting the date shows its four tasks below the grid. Open the last task and close it to return to that month.
4. While offline, select an empty date, add a timed task, then reschedule it through task detail. Verify its title moves to the new cell, its time survives the date change, and the edit persists through restart and sync.
5. Check archived projects, subtasks, deadline-only tasks and recurring completion against the task rules. Verify that counts and expanded titles agree after each change.
6. At 320 CSS pixels, open a task in the seventh column without horizontal scrolling. With a keyboard, cross a month boundary, expand a date, open a task and return focus to the grid. Verify today, selection and focus in both themes.
