import { useEffect, useMemo, useRef, useState } from "react";
import { carriesTask, droppedTasks, redateTask, TASK_TYPE } from "../lib/taskDrag";
import type { Task } from "../api/types";
import { clearTaskDate } from "../components/Dialogs";
import { Icon } from "../components/Icon";
import { PanelGrip } from "../components/PanelGrip";
import { TaskItem } from "../components/TaskItem";
import { QuickEntry, TaskGroup } from "../components/TaskList";
import { Checkbox } from "../components/TaskParts";
import {
  addDays,
  cap,
  dueTone,
  parseYmd,
  startOfWeek,
  todayYmd,
  weekdayName,
  ymd,
} from "../lib/dates";
import { locale, t, tn } from "../lib/i18n";
import { ALT } from "../lib/platform";
import { usePhone } from "../lib/usePhone";
import { useDetailLayout } from "../store/layout";
import { usePlanDialogs } from "../components/PlanDialogs";
import { useChrome } from "../store/chrome";
import { byTime, rowKey, byPos, liveTasks, roots, useSlice, useStore } from "../store/store";
import { Header } from "./shared";

/** A task's time, red and spoken as overdue when its day has passed, like the row in Today. */
function TaskTime({
  task,
  className = "cal-time",
}: {
  task: Task;
  className?: string;
}) {
  if (!task.due?.time) return null;
  const overdue = !task.completed_at && dueTone(task.due) === "overdue";
  return (
    <span className={className + (overdue ? " tone-overdue" : "")}>
      {task.due.time}
      {overdue && <span className="sr-only">, {t("overdue")}</span>}
    </span>
  );
}

const taskType = "application/x-opendoist-calendar-task";

function dragTask(task: Task) {
  return {
    draggable: true,
    onDragStart(e: React.DragEvent) {
      e.dataTransfer.effectAllowed = "copyMove";
      e.dataTransfer.setData(taskType, task.id);
      e.dataTransfer.setData(TASK_TYPE, task.id); // the sidebar's places take it too
    },
    onDragEnd() {
      document.querySelectorAll(".cal-target").forEach(el => el.classList.remove("cal-target"));
    },
  };
}

function CalendarTask({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const current = useStore(s => s.detailTaskId === task.id);
  const late = !task.due?.time && !task.completed_at && dueTone(task.due) === "overdue";
  // The dot is the project's colour, as in Upcoming's strip and the phone's month; the ring of
  // the checkbox elsewhere says the priority.
  const simple = useStore(s => s.simple);
  const color = useStore(s => (task.project_id && s.projects.find(p => p.id === task.project_id)?.color) || "var(--text-3)");
  return (
    <button
      {...dragTask(task)}
      aria-current={current || undefined}
      className="cal-task"
      data-task-id={task.id}
      title={task.due?.time ? `${task.due.time} ${task.title}` : task.title}
      onClick={onOpen}
    >
      <span className={"cal-task-title" + (late ? " tone-overdue" : "")} dir="auto">
        <i className="cal-task-dot" style={simple ? { color } : { background: color }} aria-hidden="true" />
        {/* one run of text there, "# 10:30 Title", so it wraps as a sentence does */}
        {simple && task.due?.time && <><TaskTime task={task} className="cal-when" />{" "}</>}
        {task.title}
        {late && <span className="sr-only">, {t("overdue")}</span>}
      </span>
      {!simple && <TaskTime task={task} />}
    </button>
  );
}

/** One-line plates a desktop day cell shows before "+N more". */
const CELL_TASKS = 4;

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

const fullDateFormat = new Intl.DateTimeFormat(locale(), {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const monthFormat = new Intl.DateTimeFormat(locale(), {
  month: "long",
  year: "numeric",
});

function fullDate(date: string): string {
  return fullDateFormat.format(parseYmd(date));
}

const agendaFormat = new Intl.DateTimeFormat(locale(), {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function agendaDate(date: string): string {
  return agendaFormat.format(parseYmd(date));
}

function monthTitle(month: Date): string {
  return cap(monthFormat.format(month));
}

const shortMonthFormat = new Intl.DateTimeFormat(locale(), { month: "short", year: "numeric" });
const dayLabelParts = (date: string) => {
  const d = parseYmd(date);
  return {
    wd: d.toLocaleDateString(locale(), { weekday: "short" }),
    // the locale's own order, as every other short date in the app ("Dec 21")
    md: d.toLocaleDateString(locale(), { day: "numeric", month: "short" }),
  };
};

/** A day's caps label: "TODAY, DEC 21" and "TUE, DEC 22". */
function dayLabel(date: string, today: string): string {
  const { wd, md } = dayLabelParts(date);
  const tomorrow = ymd(addDays(parseYmd(today), 1));
  return `${date === today ? t("today") : date === tomorrow ? t("tomorrow") : wd}, ${md}`;
}

/** A standalone month of tasks: browse by month, open a task, or pick a date to add one. */
export function CalendarView() {
  const store = useSlice("projects", "tasks");
  // Simple mode on a wide screen: the month is the page's title, "# December 2026".
  const simple = useStore(s => s.simple);
  const phone = usePhone();
  const toPlan = simple ? t("simpleToPlan") : t("unscheduled");
  const today = todayYmd();
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(() => firstOfMonth(parseYmd(selected)));
  const [sheet, setSheet] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const dates = useRef(new Map<string, HTMLButtonElement>());
  const dayHeading = useRef<HTMLHeadingElement>(null);

  // Quick add (and the phone's + button) starts on the day highlighted here.
  useEffect(() => {
    useChrome.setState({ day: selected });
    return () => useChrome.setState({ day: "" });
  }, [selected]);

  // After an arrow crosses the edge of the month, the grid has been rebuilt: focus the new day.
  useEffect(() => {
    if (!focusDate) return;
    const el = dates.current.get(focusDate);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    setFocusDate(null);
  }, [focusDate, month]);

  useEffect(() => {
    if (expanded) dayHeading.current?.focus();
  }, [expanded]);

  const [planning, setPlanning] = useState(false);
  const planner = useRef<HTMLElement>(null);
  const showingDetails = useStore(s => !!s.detailTaskId);
  const { wide, dock } = useDetailLayout();
  const plannerHidden = showingDetails && dock;
  useEffect(() => {
    if (planning && !wide)
      planner.current?.scrollIntoView({ block: "nearest" });
  }, [planning, wide]);
  const tasks = useMemo(() => roots(liveTasks(store.tasks, store.projects), store.tasks),
    [store.tasks, store.projects]);
  const unscheduled = useMemo(() => tasks.filter(task => !task.due).sort(byPos), [tasks]);

  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const x of tasks) {
      if (!x.due) continue;
      const arr = m.get(x.due!.date) ?? [];
      arr.push(x);
      m.set(x.due!.date, arr);
    }
    for (const arr of m.values()) arr.sort(byTime);
    return m;
  }, [tasks]);

  // A day's dots on the phone: one per project with tasks that day, in its colour, at most three.
  const dotsOf = (date: string) => {
    const colors: string[] = [];
    for (const x of byDate.get(date) ?? []) {
      const c =
        (x.project_id &&
          store.projects.find((p) => p.id === x.project_id)?.color) ||
        "var(--text-3)";
      if (!colors.includes(c)) colors.push(c);
      if (colors.length === 3) break;
    }
    return colors;
  };

  // Tasks of that day already done stay in the phone's list, struck through (a repeating task
  // has moved on to its next date, so it is not among them).
  const doneOn = (date: string) =>
    store.tasks
      .filter(
        (x) =>
          x.completed_at &&
          !x.parent_id &&
          !x.deleted_at &&
          !x.skipped &&
          x.due?.date === date,
      )
      .sort(byTime);

  const weeks = useMemo(() => {
    const first = firstOfMonth(month);
    const start = startOfWeek(first);
    const daysInMonth = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0,
    ).getDate();
    const lead = (first.getDay() + 6) % 7;
    // Complete Monday–Sunday weeks, only as many as this month needs.
    const count = Math.ceil((lead + daysInMonth) / 7) * 7;
    const days = Array.from({ length: count }, (_, i) =>
      ymd(addDays(start, i)),
    );
    const rows: string[][] = [];
    for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
    return rows;
  }, [month]);

  const select = (date: string) => {
    const d = parseYmd(date);
    if (
      d.getMonth() !== month.getMonth() ||
      d.getFullYear() !== month.getFullYear()
    )
      setMonth(firstOfMonth(d));
    if (date !== selected) setExpanded(null);
    setSelected(date);
  };

  const moveMonth = (delta: number) => {
    const target = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    const last = new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0,
    ).getDate();
    const day = Math.min(parseYmd(selected).getDate(), last);
    setMonth(target);
    setSelected(ymd(new Date(target.getFullYear(), target.getMonth(), day)));
    setExpanded(null);
  };

  // Under the title: the month.
  const caption = cap(shortMonthFormat.format(parseYmd(selected)));

  const goToday = () => {
    setMonth(firstOfMonth(parseYmd(today)));
    setSelected(today);
    setExpanded(null);
    setFocusDate(today);
  };

  const moveFocus = (from: string, delta: number) => {
    const target = ymd(addDays(parseYmd(from), delta));
    const d = parseYmd(target);
    if (
      d.getMonth() !== month.getMonth() ||
      d.getFullYear() !== month.getFullYear()
    )
      setMonth(firstOfMonth(d));
    setSelected(target);
    setExpanded(null);
    setFocusDate(target);
  };

  const toggleExpanded = (date: string) => {
    const open = expanded === date;
    select(date);
    setExpanded(open ? null : date);
    if (open) setFocusDate(date);
  };

  const onDateKey = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    date: string,
    count: number,
  ) => {
    const delta =
      e.key === "ArrowLeft"
        ? -1
        : e.key === "ArrowRight"
          ? 1
          : e.key === "ArrowUp"
            ? -7
            : e.key === "ArrowDown"
              ? 7
              : 0;
    if (delta) {
      e.preventDefault();
      e.stopPropagation();
      moveFocus(date, delta);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (count) toggleExpanded(date);
      else {
        select(date);
        setFocusDate(date);
      }
    }
  };

  const onCellKey = (e: React.KeyboardEvent<HTMLDivElement>, date: string) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    setExpanded(null);
    dates.current.get(date)?.focus();
  };

  const dateRef = (date: string) => (el: HTMLButtonElement | null) => {
    if (el) dates.current.set(date, el);
    else dates.current.delete(date);
  };

  const weekdays = Array.from({ length: 7 }, (_, i) =>
    weekdayName(addDays(startOfWeek(new Date()), i), "short"),
  );
  const narrow = Array.from({ length: 7 }, (_, i) =>
    addDays(startOfWeek(new Date()), i).toLocaleDateString(locale(), {
      weekday: "narrow",
    }),
  );
  const selectedTasks = byDate.get(selected) ?? [];
  const schedule = (task: Task, date: string | null, copy = false) => {
    const due = date ? { ...task.due, date } : null;
    const s = useStore.getState();
    if (copy) void s.duplicateTask(task.id, due);
    else if (!due) void clearTaskDate(task);
    else if (task.due?.date !== date) redateTask(task.id, due, task.recurrence ?? null);
    if (date) select(date);
  };

  const dropZone = (date: string | null) => ({
    onDragOver(e: React.DragEvent) {
      // Calendar's own plates, and the task rows of its day lists.
      if (!e.dataTransfer.types.includes(taskType) && !carriesTask(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = e.ctrlKey || e.altKey ? "copy" : "move";
      e.currentTarget.classList.add("cal-target");
    },
    onDragLeave(e: React.DragEvent) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        e.currentTarget.classList.remove("cal-target");
    },
    onDrop(e: React.DragEvent) {
      e.currentTarget.classList.remove("cal-target");
      const id = e.dataTransfer.getData(taskType) || droppedTasks(e)[0];
      const task = tasks.find(x => x.id === id);
      if (!task) return;
      e.preventDefault();
      schedule(task, date, e.ctrlKey || e.altKey);
    },
  });

  const openTask = (task: Task, date: string) => {
    select(date);
    useStore.getState().set({ detailTaskId: task.id });
  };

  const todayButton = (
    <button className="btn secondary" onClick={goToday}>
      {t("today")}
    </button>
  );

  return (
    <div className="calendar-wrap">
    <div className="view calendar">
      <Header title={simple && !phone ? monthTitle(month) : t("calendar")} caption={<span className="phone-only">{caption}</span>}>
        {/* The month's way around on the title's line (a phone has its own row under it). */}
        <span className="cal-head-nav hide-phone">
          <button className="icon-btn sm" aria-label={t("previousMonth")} onClick={() => moveMonth(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span className="m" aria-live="polite">{monthTitle(month)}</span>
          {simple && todayButton}
          <button className="icon-btn sm" aria-label={t("nextMonth")} onClick={() => moveMonth(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
          {!simple && todayButton}
        </span>
        <button className="btn secondary hide-phone" aria-pressed={planning && !plannerHidden} onClick={() => {
          if (plannerHidden) useStore.setState({ detailTaskId: null });
          setPlanning(plannerHidden || !planning);
        }}>
          {simple ? `${toPlan} ${unscheduled.length}` : <><Icon name="sidebar" size={16} /> {toPlan} ({unscheduled.length})</>}
        </button>
        {/* The month's one action of its own; the other places are in the sidebar and the tabs. */}
        <button className="icon-btn round" aria-label={t("away")} title={t("away")} onClick={() => usePlanDialogs.setState({ away: true })}>
          <Icon name="suitcase" size={18} />
        </button>
      </Header>
      {/* The phone's way around: ‹ › and a Today pill. */}
      <div className="cal-phone-nav phone-only">
        <button className="icon-btn" aria-label={t("previousMonth")} onClick={() => moveMonth(-1)}>
          <Icon name="chevronLeft" size={22} />
        </button>
        <button className="icon-btn" aria-label={t("nextMonth")} onClick={() => moveMonth(1)}>
          <Icon name="chevronRight" size={22} />
        </button>
        <button className="today-pill" onClick={goToday}>
          {t("today")}
        </button>
      </div>
      <QuickEntry defaults={{ due: { date: selected } }} />
      {/* On a phone the month is one card (nav, weekdays and days); on a desktop it is not a box of its own. */}
      <div className="cal-month">
        <>
          <div className="cal-weekdays" aria-hidden="true">
            {weekdays.map((w, i) => (
              <span key={i}>
                <span className="wd-s">{w}</span>
                <span className="wd-n">{narrow[i]}</span>
              </span>
            ))}
          </div>
          <div
            className="cal-grid"
            role="grid"
            aria-label={monthTitle(month)}
            aria-colcount={7}
          >
            {weeks.map((week) => (
              <div className="cal-week" role="row" key={week[0]}>
                {week.map((date) => {
                  const d = parseYmd(date);
                  const tasks = byDate.get(date) ?? [];
                  const out = d.getMonth() !== month.getMonth();
                  const isSelected = date === selected;
                  const isToday = date === today;
                  const isExpanded = expanded === date;
                  const hidden = tasks.length - CELL_TASKS;
                  return (
                    <div
                      key={date}
                      {...dropZone(date)}
                      role="gridcell"
                      aria-selected={isSelected}
                      className={[
                        "cal-cell",
                        out ? "out" : "",
                        isSelected ? "sel" : "",
                        isToday ? "today" : "",
                        date < today ? "past" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <button
                        ref={dateRef(date)}
                        className="cal-date"
                        aria-label={`${fullDate(date)} · ${tn("tasksCount", tasks.length)}`}
                        aria-current={isToday ? "date" : undefined}
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => select(date)}
                        onKeyDown={(e) => onDateKey(e, date, tasks.length)}
                      >
                        <span className="cal-day-number">{d.getDate()}</span>
                        {simple && isToday && <span className="cal-today-word">{t("today")}</span>}
                        {tasks.length > 0 && (
                          <span className="cal-dots" aria-hidden="true">
                            {dotsOf(date).map((c) => (
                              <i key={c} style={{ background: c }} />
                            ))}
                          </span>
                        )}
                      </button>
                      {/* another month's day shows its dots only: this month's tasks lead */}
                      {tasks.length > 0 && !out && (
                        <div className="cal-tasks">
                          {tasks.slice(0, CELL_TASKS).map((task) => (
                            <CalendarTask
                              key={task.id}
                              task={task}
                              onOpen={() => openTask(task, date)}
                            />
                          ))}
                        </div>
                      )}
                      {hidden > 0 && !out && (
                        <button
                          className="cal-more"
                          aria-expanded={isExpanded}
                          aria-label={`${fullDate(date)} · ${isExpanded ? t("showLess") : t("moreTasks", { n: hidden })}`}
                          onClick={() => toggleExpanded(date)}
                        >
                          {isExpanded
                            ? t("showLess")
                            : t("moreTasks", { n: hidden })}
                        </button>
                      )}
                    </div>
                  );
                })}
                {week.includes(selected) && (
                  <div
                    role="gridcell"
                    aria-colspan={7}
                    className={
                      expanded === selected ? "cal-day expanded" : "cal-day"
                    }
                    onKeyDown={(e) => onCellKey(e, selected)}
                  >
                    <h2 ref={dayHeading} tabIndex={-1}>
                      {fullDate(selected)}
                    </h2>
                    {selectedTasks.length > 0 ? (
                      <div className="cal-day-list">
                        {selectedTasks.map((task) => (
                          <CalendarTask
                            key={task.id}
                            task={task}
                            onOpen={() => openTask(task, selected)}
                          />
                        ))}
                      </div>
                    ) : (
                      <p>{t("noTasks")}</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      </div>
      {/* Phones: the month is a picker of dots, and the chosen day's tasks sit under it. */}
      <section className="cal-agenda" aria-label={fullDate(selected)}>
        {[selected].map((date) => {
          const open = byDate.get(date) ?? [];
          const rows = [...open, ...doneOn(date)];
          return (
            <div className="cal-agenda-day" key={date} data-date={date} {...dropZone(date)}>
              <h2 className="cal-agenda-h" aria-label={fullDate(date)}>
                <span className={date === today ? "is-today" : undefined}>{dayLabel(date, today)}</span>
              </h2>
              {rows.length > 0 ? (
                // The same rows as Today and Upcoming: time, repeat and project under the title.
                // Opening one also picks its day, so closing it returns there.
                <div className="cal-agenda-list" onClickCapture={() => date !== selected && select(date)}>
                  <TaskGroup label={fullDate(date)}>
                    {rows.map((task) => (
                      <TaskItem key={rowKey(task.id)} task={task} showProject day={date} nested={false} />
                    ))}
                  </TaskGroup>
                </div>
              ) : (
                <div className="cal-empty">
                  <b>{t("nothingThisDay")}</b>
                  <span>{t("nothingThisDayHint")}</span>
                </div>
              )}
            </div>
          );
        })}
      </section>
      {/* Phones: the dateless tasks wait in a sheet over the tab bar, "Unscheduled". */}
      <section className={"cal-sheet" + (sheet ? " open" : "")} aria-label={toPlan}>
        <button className="cal-sheet-h" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
          <span className="grab" aria-hidden="true" />
          <span className="t">{toPlan}</span>
          {unscheduled.length > 0 && <span className="n">{unscheduled.length}</span>}
        </button>
        {sheet && (
          <div className="cal-sheet-list">
            <p>{t("planHint", { date: agendaDate(selected) })}</p>
            {unscheduled.map((task) => (
              <div className="cal-agenda-row" key={task.id}>
                <Checkbox task={task} />
                <button className="t" dir="auto" onClick={() => useStore.getState().set({ detailTaskId: task.id })}>
                  {task.title}
                </button>
                <button className="icon-btn" aria-label={t("scheduleFor", { title: task.title, date: agendaDate(selected) })} onClick={() => schedule(task, selected)}>
                  <Icon name="plus" size={20} />
                </button>
              </div>
            ))}
            {!unscheduled.length && <p>{t("noTasks")}</p>}
          </div>
        )}
      </section>
    </div>
    {planning && !plannerHidden && (
      <aside ref={planner} className="cal-plan" aria-label={toPlan} {...dropZone(null)}>
        <PanelGrip side="right" />
        <div className="rail-h">
          <h2>{toPlan}</h2>
          <button className="icon-btn sm" aria-label={t("close")} onClick={() => setPlanning(false)}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <p>{t("planHint", { date: agendaDate(selected) })} <span className="drag-hint">{t("dragHint", { key: ALT })}</span></p>
        <div className="plan-list">
          {unscheduled.map(task => (
            <div className="plan-row" key={task.id}>
              <Checkbox task={task} />
              <CalendarTask task={task} onOpen={() => openTask(task, selected)} />
              <button className="icon-btn" title={t("scheduleFor", { title: task.title, date: agendaDate(selected) })}
                onClick={() => schedule(task, selected)}>
                <Icon name="plus" size={16} />
              </button>
            </div>
          ))}
          {!unscheduled.length && <p>{t("noTasks")}</p>}
        </div>
      </aside>
    )}
    </div>
  );
}
