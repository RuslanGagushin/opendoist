import { useEffect, useMemo, useRef, useState } from "react";
import { carriesTask, droppedTasks } from "../lib/taskDrag";
import type { Task } from "../api/types";
import { clearTaskDate } from "../components/Dialogs";
import { Icon } from "../components/Icon";
import { PanelGrip } from "../components/PanelGrip";
import { Checkbox, QuickEntry, TaskGroup, TaskItem } from "../components/TaskItem";
import { DEFAULT_COLOR } from "../lib/colors";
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
import { useDetailLayout, useLayout, type CalMode } from "../store/layout";
import { anchorOf, Menu, type Anchor } from "../components/Popover";
import { usePlanDialogs } from "../components/PlanDialogs";
import { useChrome } from "../store/chrome";
import { byPos, liveTasks, roots, useSlice, useStore } from "../store/store";
import { Header, longDay } from "./Views";

/** Timed tasks first, earliest first, then untimed ones; position and id break ties. */
const byTime = (a: Task, b: Task) =>
  (a.due!.time || "99").localeCompare(b.due!.time || "99") || byPos(a, b);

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
    },
    onDragEnd() {
      document.querySelectorAll(".cal-target").forEach(el => el.classList.remove("cal-target"));
    },
  };
}

function CalendarTask({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const current = useStore(s => s.detailTaskId === task.id);
  return (
    <button
      {...dragTask(task)}
      aria-current={current || undefined}
      className="cal-task"
      title={task.due?.time ? `${task.due.time} ${task.title}` : task.title}
      onClick={onOpen}
    >
      <span className="cal-task-title" dir="auto">
        <i className={'cal-task-dot p' + task.priority} aria-hidden="true" />
        {task.title}
      </span>
      <TaskTime task={task} />
    </button>
  );
}

/**
 * A task in a wide week's column: the ring to complete it, the title (wrapping) to open it, and
 * the row's own meta under it, as a grey plate like the board's cards.
 */
function WeekCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const current = useStore((s) => s.detailTaskId === task.id);
  const project = useStore((s) => s.projects.find((p) => p.id === task.project_id));
  return (
    <div {...dragTask(task)} className={"cal-card" + (current ? " open" : "")} onClick={onOpen}>
      <Checkbox task={task} />
      <div className="cal-card-body">
        <button className="t" dir="auto" aria-current={current || undefined} onClick={(e) => (e.stopPropagation(), onOpen())}>
          {task.title}
        </button>
        <div className="cal-card-meta">
          <TaskTime task={task} />
          {task.recurrence && <Icon name="repeat" size={12} />}
          {/* the column already names the day: only the time, a repeat and the project */}
          <span className="cal-card-proj">
            <i style={{ background: project?.color || DEFAULT_COLOR }} />
            <bdi>{project ? project.name : t("inbox")}</bdi>
          </span>
        </div>
      </div>
    </div>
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
    md: `${d.getDate()} ${d.toLocaleDateString(locale(), { month: "short" })}`,
  };
};

/** A day's caps label, as Tickbase's "TODAY, 21 DEC" and "TUE, 22 DEC". */
function dayLabel(date: string, today: string): string {
  const { wd, md } = dayLabelParts(date);
  const tomorrow = ymd(addDays(parseYmd(today), 1));
  return `${date === today ? t("today") : date === tomorrow ? t("tomorrow") : wd}, ${md}`;
}

/** "21 – 27 Dec", or "29 Dec – 4 Jan" across a month's end. */
function weekSpan(from: string, to: string): string {
  const a = dayLabelParts(from).md.split(" ");
  const b = dayLabelParts(to).md;
  return a[1] === b.split(" ")[1] ? `${a[0]} – ${b}` : `${a.join(" ")} – ${b}`;
}

const MODES: CalMode[] = ["month", "week", "day"];

/** Month, Week or Day: a segmented control, as Tickbase's. */
function ModeSwitch({ mode, onPick, className = "" }: { mode: CalMode; onPick: (m: CalMode) => void; className?: string }) {
  return (
    <div className={"segmented cal-modes " + className} role="group" aria-label={t("calendarMode")}>
      {MODES.map((m) => (
        <button key={m} aria-pressed={mode === m} onClick={() => onPick(m)}>
          {t(m)}
        </button>
      ))}
    </div>
  );
}

/** A standalone month of tasks: browse by month, open a task, or pick a date to add one. */
export function CalendarView() {
  const store = useSlice("projects", "tasks");
  const today = todayYmd();
  const [selected, setSelected] = useState(
    () => useChrome.getState().focus || today,
  );
  useEffect(() => {
    useChrome.setState({ focus: "", calMode: "" });
  }, []);
  const [month, setMonth] = useState(() => firstOfMonth(parseYmd(selected)));
  // A visit may ask for a mode (Today's "this week" chip) without changing the saved one.
  const savedMode = useLayout((s) => s.calMode);
  const [visitMode, setVisitMode] = useState<CalMode | null>(() => useChrome.getState().calMode || null);
  const mode = visitMode ?? savedMode;
  const pickMode = (m: CalMode) => {
    setVisitMode(null);
    useLayout.setState({ calMode: m });
  };
  const [menu, setMenu] = useState<Anchor>(null);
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
    if (mode !== "month") {
      const start = startOfWeek(parseYmd(selected));
      return [Array.from({ length: 7 }, (_, i) => ymd(addDays(start, i)))];
    }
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
  }, [month, mode, mode === "month" ? "" : selected]);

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

  /** One step back or on: a month, a week or a day, as the view shows. */
  const shift = (delta: number) => {
    if (mode === "month") return moveMonth(delta);
    const target = ymd(addDays(parseYmd(selected), delta * (mode === "week" ? 7 : 1)));
    setMonth(firstOfMonth(parseYmd(target)));
    setSelected(target);
    setExpanded(null);
  };
  const stepLabel =
    mode === "month"
      ? [t("previousMonth"), t("nextMonth")]
      : mode === "week"
        ? [t("previousWeek"), t("nextWeek2")]
        : [t("previousDay"), t("nextDay")];
  const listed = [selected];
  const pick = select;
  // Under the title, as Tickbase's: the month, the week's span, or the day.
  const caption =
    mode === "month"
      ? cap(shortMonthFormat.format(parseYmd(selected)))
      : mode === "week"
        ? weekSpan(weeks[0][0], weeks[0][6])
        : longDay(parseYmd(selected));
  const cellTasks = mode === "month" ? CELL_TASKS : Infinity;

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
    else if (task.due?.date !== date) void s.updateTask(task.id, { due });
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

  return (
    <div className="calendar-wrap">
    <div className="view calendar">
      <Header title={t("calendar")} phoneMenu caption={<span className="phone-only">{caption}</span>}>
        {/* As Tickbase: the month's way around on the title's line (a phone has its own row under it). */}
        <span className="cal-head-nav hide-phone">
          <button className="icon-btn sm" aria-label={stepLabel[0]} onClick={() => shift(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span className="m" aria-live="polite">{monthTitle(month)}</span>
          <button className="icon-btn sm" aria-label={stepLabel[1]} onClick={() => shift(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
          <button className="btn secondary" onClick={goToday}>
            {t("today")}
          </button>
        </span>
        <ModeSwitch mode={mode} onPick={pickMode} className="hide-phone" />
        <button className="btn secondary hide-phone" aria-pressed={planning && !plannerHidden} onClick={() => {
          if (plannerHidden) useStore.setState({ detailTaskId: null });
          setPlanning(plannerHidden || !planning);
        }}>
          <Icon name="sidebar" size={16} /> {t("plan")} ({unscheduled.length})
        </button>
        <button className="icon-btn round" aria-label={t("view")} title={t("view")} aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
          <Icon name="dots" size={18} />
        </button>
        <Menu
          anchor={menu}
          align="right"
          onClose={() => setMenu(null)}
          items={[
            { label: t("upcoming"), icon: <Icon name="upcoming" size={18} />, run: () => useStore.getState().go({ kind: "upcoming" }) },
            { label: t("completed"), icon: <Icon name="checkCircle" size={18} />, run: () => useStore.getState().go({ kind: "completed" }) },
            { label: t("awayTitle"), icon: <Icon name="plane" size={18} />, run: () => usePlanDialogs.setState({ away: true }) },
          ]}
        />
      </Header>
      {/* The phone's way around, as Tickbase's: ‹ ›, a Today pill, then Month · Week · Day. */}
      <div className="cal-phone-nav phone-only">
        <button className="icon-btn" aria-label={stepLabel[0]} onClick={() => shift(-1)}>
          <Icon name="chevronLeft" size={22} />
        </button>
        <button className="icon-btn" aria-label={stepLabel[1]} onClick={() => shift(1)}>
          <Icon name="chevronRight" size={22} />
        </button>
        <button className="today-pill" onClick={goToday}>
          {t("today")}
        </button>
      </div>
      <ModeSwitch mode={mode} onPick={pickMode} className="phone-only wide-seg" />
      <QuickEntry defaults={{ due: { date: selected } }} />
      {/* On a phone the month is one card (nav, weekdays and days); on a desktop it is not a box of its own. */}
      <div className={"cal-month mode-" + mode}>
        <>
          <div className="cal-weekdays" aria-hidden="true">
            {weekdays.map((w, i) => (
              <span key={i} className={mode === "week" && i === (parseYmd(selected).getDay() + 6) % 7 ? "on" : undefined}>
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
                {week.map((date, col) => {
                  const d = parseYmd(date);
                  const tasks = byDate.get(date) ?? [];
                  const out = d.getMonth() !== month.getMonth();
                  const isSelected = date === selected;
                  const isToday = date === today;
                  const isExpanded = expanded === date;
                  const hidden = tasks.length - cellTasks;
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
                        onClick={() => pick(date)}
                        onKeyDown={(e) => onDateKey(e, date, tasks.length)}
                      >
                        {/* a wide week names each column's day in its own head */}
                        {mode === "week" && <span className="cal-wd" aria-hidden="true">{weekdays[col]}</span>}
                        <span className="cal-day-number">{d.getDate()}</span>
                        {tasks.length > 0 && (
                          <span className="cal-dots" aria-hidden="true">
                            {dotsOf(date).map((c) => (
                              <i key={c} style={{ background: c }} />
                            ))}
                          </span>
                        )}
                      </button>
                      {mode === "week" && (
                        <div className="cal-cards">
                          {tasks.map((task) => (
                            <WeekCard key={task.id} task={task} onOpen={() => openTask(task, date)} />
                          ))}
                          <button
                            className="cal-add"
                            aria-label={t("addTaskOn", { date: fullDate(date) })}
                            onClick={() => {
                              select(date);
                              useChrome.setState({ day: date });
                              useStore.getState().set({ quickAdd: { open: true } });
                            }}
                          >
                            <Icon name="plus" size={16} />
                            {t("addTask")}
                          </button>
                        </div>
                      )}
                      {mode !== "week" && tasks.length > 0 && (
                        <div className="cal-tasks">
                          {tasks.slice(0, cellTasks).map((task) => (
                            <CalendarTask
                              key={task.id}
                              task={task}
                              onOpen={() => openTask(task, date)}
                            />
                          ))}
                        </div>
                      )}
                      {hidden > 0 && (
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
                {mode === "month" && week.includes(selected) && (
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
      {/* Phones: the month is a picker of dots, and the chosen day's tasks (or its week's) sit under
          it; a wide window shows this list only in the Day view, where it is the whole page. */}
      <section className={"cal-agenda" + (mode === "day" ? " always" : "")} aria-label={fullDate(selected)}>
        {listed.map((date) => {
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
                      <TaskItem key={task.id} task={task} showProject day={date} nested={false} />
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
      {/* Phones: the dateless tasks wait in a sheet over the tab bar, as Tickbase's "To plan". */}
      <section className={"cal-sheet" + (sheet ? " open" : "")} aria-label={t("toPlan")}>
        <button className="cal-sheet-h" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
          <span className="grab" aria-hidden="true" />
          <span className="t">{t("toPlan")}</span>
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
      <aside ref={planner} className="cal-plan" aria-label={t("unscheduled")} {...dropZone(null)}>
        <PanelGrip side="right" />
        <div className="rail-h">
          <h2>{t("unscheduled")}</h2>
          <button className="icon-btn sm" aria-label={t("close")} onClick={() => setPlanning(false)}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <p>{t("planHint", { date: agendaDate(selected) })} <span className="drag-hint">{t("dragHint")}</span></p>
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
