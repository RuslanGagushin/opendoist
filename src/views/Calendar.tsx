import { calendarModes, useLayout } from '../store/layout';
import { useTouchCardDrag } from '../lib/touchDrag';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Task } from '../api/types';
import { Icon } from '../components/Icon';
import { Checkbox } from '../components/TaskItem';
import { addDays, cap, dueTone, parseYmd, startOfWeek, todayYmd, weekdayName, ymd } from '../lib/dates';
import { locale, t, tn } from '../lib/i18n';
import { useChrome } from '../store/chrome';
import { byPos, liveTasks, roots, useSlice, useStore } from '../store/store';
import { Header } from './Views';

/** Timed tasks first, earliest first, then untimed ones; position and id break ties. */
const byTime = (a: Task, b: Task) => (a.due!.time || '99').localeCompare(b.due!.time || '99') || byPos(a, b);

/** A task's time, red and spoken as overdue when its day has passed, like the row in Today. */
function TaskTime({ task, className = 'cal-time' }: { task: Task; className?: string }) {
  if (!task.due?.time) return null;
  const overdue = !task.completed_at && dueTone(task.due) === 'overdue';
  return (
    <span className={className + (overdue ? ' tone-overdue' : '')}>
      {task.due.time}
      {overdue && <span className="sr-only">, {t('overdue')}</span>}
    </span>
  );
}

/** Agenda lists this many days, starting from the chosen day. */
const AGENDA_DAYS = 14;

function CalendarTask({ task, onOpen }: { task: Task; onOpen: () => void }) {
  return (
    <button className="cal-task" title={task.due?.time ? `${task.due.time} ${task.title}` : task.title} onClick={onOpen}>
      <span className="cal-task-title" dir="auto">{task.title}</span>
      <TaskTime task={task} />
    </button>
  );
}

/** A row of the phone's day list: the ring to complete it, the title to open it, the time at the right. */
function AgendaRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  return (
    <div className={'cal-agenda-row' + (task.completed_at ? ' done' : '')}>
      <Checkbox task={task} />
      <button className="t" dir="auto" onClick={onOpen}>
        {task.title}
      </button>
      <TaskTime task={task} />
    </div>
  );
}

/** One-line plates a desktop day cell shows before "+N more". */
const CELL_TASKS = 3;

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

const fullDateFormat = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthFormat = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' });

function fullDate(date: string): string {
  return fullDateFormat.format(parseYmd(date));
}

const agendaFormat = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

function agendaDate(date: string): string {
  return agendaFormat.format(parseYmd(date));
}

function monthTitle(month: Date): string {
  return cap(monthFormat.format(month));
}

/** A standalone month of tasks: browse by month, open a task, or pick a date to add one. */
export function CalendarView() {
  const store = useSlice('projects', 'tasks');
  const today = todayYmd();
  const mode = useLayout((s) => s.mode);
  const [selected, setSelected] = useState(() => useChrome.getState().focus || today);
  useEffect(() => {
    useChrome.setState({ focus: '' });
  }, []);
  const [month, setMonth] = useState(() => firstOfMonth(parseYmd(selected)));
  const [expanded, setExpanded] = useState<string | null>(null);
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const dates = useRef(new Map<string, HTMLButtonElement>());
  const dayHeading = useRef<HTMLHeadingElement>(null);

  // Quick add (and the phone's + button) starts on the day highlighted here.
  useEffect(() => {
    useChrome.setState({ day: selected });
    return () => useChrome.setState({ day: '' });
  }, [selected]);

  // After an arrow crosses the edge of the month, the grid has been rebuilt: focus the new day.
  useEffect(() => {
    if (!focusDate) return;
    const el = dates.current.get(focusDate);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setFocusDate(null);
  }, [focusDate, month]);

  useEffect(() => {
    if (expanded) dayHeading.current?.focus();
  }, [expanded]);

  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const x of roots(
      liveTasks(store.tasks, store.projects).filter((x) => x.due),
      store.tasks,
    )) {
      const arr = m.get(x.due!.date) ?? [];
      arr.push(x);
      m.set(x.due!.date, arr);
    }
    for (const arr of m.values()) arr.sort(byTime);
    return m;
  }, [store.tasks, store.projects]);

  // A day's dots on the phone: one per project with tasks that day, in its colour, at most three.
  const dotsOf = (date: string) => {
    const colors: string[] = [];
    for (const x of byDate.get(date) ?? []) {
      const c = (x.project_id && store.projects.find((p) => p.id === x.project_id)?.color) || 'var(--text-3)';
      if (!colors.includes(c)) colors.push(c);
      if (colors.length === 3) break;
    }
    return colors;
  };

  // Tasks of that day already done stay in the phone's list, struck through (a repeating task
  // has moved on to its next date, so it is not among them).
  const doneOn = (date: string) =>
    store.tasks.filter((x) => x.completed_at && !x.parent_id && !x.deleted_at && !x.skipped && x.due?.date === date).sort(byTime);

  const weeks = useMemo(() => {
    const first = firstOfMonth(month);
    const start = startOfWeek(first);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    // Complete Monday–Sunday weeks, only as many as this month needs.
    const count = Math.ceil((lead + daysInMonth) / 7) * 7;
    const days = Array.from({ length: count }, (_, i) => ymd(addDays(start, i)));
    const rows: string[][] = [];
    for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
    return rows;
  }, [month]);

  const select = (date: string) => {
    const d = parseYmd(date);
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) setMonth(firstOfMonth(d));
    if (date !== selected) setExpanded(null);
    setSelected(date);
  };

  const moveMonth = (delta: number) => {
    const target = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    const day = Math.min(parseYmd(selected).getDate(), last);
    setMonth(target);
    setSelected(ymd(new Date(target.getFullYear(), target.getMonth(), day)));
    setExpanded(null);
  };

  const shift = (delta: number) => {
    if (mode === 'Month') moveMonth(delta);
    else select(ymd(addDays(parseYmd(selected), delta * (mode === 'Day' ? 1 : mode === 'Agenda' ? AGENDA_DAYS : 7))));
  };

  const goToday = () => {
    setMonth(firstOfMonth(parseYmd(selected)));
    setSelected(today);
    setExpanded(null);
    if (mode === 'Month') setFocusDate(today);
  };

  const moveFocus = (from: string, delta: number) => {
    const target = ymd(addDays(parseYmd(from), delta));
    const d = parseYmd(target);
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) setMonth(firstOfMonth(d));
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

  const onDateKey = (e: React.KeyboardEvent<HTMLButtonElement>, date: string, count: number) => {
    const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -7 : e.key === 'ArrowDown' ? 7 : 0;
    if (delta) {
      e.preventDefault();
      e.stopPropagation();
      moveFocus(date, delta);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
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
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    setExpanded(null);
    dates.current.get(date)?.focus();
  };

  const dateRef = (date: string) => (el: HTMLButtonElement | null) => {
    if (el) dates.current.set(date, el);
    else dates.current.delete(date);
  };

  const weekdays = Array.from({ length: 7 }, (_, i) => weekdayName(addDays(startOfWeek(new Date()), i), 'short'));
  const narrow = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(new Date()), i).toLocaleDateString(locale(), { weekday: 'narrow' }));
  const selectedTasks = byDate.get(selected) ?? [];
  const weekStart = startOfWeek(parseYmd(selected));
  const rangeFormat = new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric', year: 'numeric' });
  const weekLabel =
    mode === 'Agenda'
      ? rangeFormat.formatRange(parseYmd(selected), addDays(parseYmd(selected), AGENDA_DAYS - 1))
      : rangeFormat.formatRange(weekStart, addDays(weekStart, 6));
  const openTask = (task: Task, date: string) => {
    select(date);
    useStore.getState().set({ detailTaskId: task.id });
  };

  return (
    <div className="view calendar">
      <Header title={t('calendar')} />
      <div className="calendar-modes" role="group" aria-label={t('calendarView')}>
        {calendarModes.map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => useLayout.setState({ mode: m })}>
            {t(('mode' + m) as 'modeMonth')}
          </button>
        ))}
      </div>
      {/* On a phone the month is one card (nav, weekdays and days); on a desktop it is not a box of its own. */}
      <div className={mode === 'Month' ? 'cal-month' : 'schedule'}>
        <div className="week-nav cal-nav">
          <span className="m" aria-live="polite">
            {mode === 'Day' ? agendaDate(selected) : mode === 'Month' ? monthTitle(month) : weekLabel}
          </span>
          <button
            className="icon-btn sm"
            aria-label={t(mode === 'Month' ? 'previousMonth' : mode === 'Day' ? 'previousDay' : mode === 'Agenda' ? 'previousTwoWeeks' : 'previousWeek')}
            onClick={() => shift(-1)}
          >
            <Icon name="chevronLeft" size={18} />
          </button>
          <button className="btn ghost" onClick={goToday}>
            {t('today')}
          </button>
          <button className="icon-btn sm" aria-label={t(mode === 'Month' ? 'nextMonth' : mode === 'Day' ? 'nextDay' : mode === 'Agenda' ? 'nextTwoWeeks' : 'nextWeek')} onClick={() => shift(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        {mode !== 'Month' ? (
          <Schedule mode={mode} selected={selected} select={select} byDate={byDate} open={openTask} />
        ) : (
          <>
            <div className="cal-weekdays" aria-hidden="true">
              {weekdays.map((w, i) => (
                <span key={i}>
                  <span className="wd-s">{w}</span>
                  <span className="wd-n">{narrow[i]}</span>
                </span>
              ))}
            </div>
            <div className="cal-grid" role="grid" aria-label={monthTitle(month)} aria-colcount={7}>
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
                        role="gridcell"
                        aria-selected={isSelected}
                        className={['cal-cell', out ? 'out' : '', isSelected ? 'sel' : '', isToday ? 'today' : ''].filter(Boolean).join(' ')}
                      >
                        <button
                          ref={dateRef(date)}
                          className="cal-date"
                          aria-label={`${fullDate(date)} · ${tn('tasksCount', tasks.length)}`}
                          aria-current={isToday ? 'date' : undefined}
                          tabIndex={isSelected ? 0 : -1}
                          onClick={() => select(date)}
                          onKeyDown={(e) => onDateKey(e, date, tasks.length)}
                        >
                          <span className="cal-day-number">{d.getDate()}</span>
                          {tasks.length > 0 && (
                            <span className="cal-dots" aria-hidden="true">
                              {dotsOf(date).map((c) => (
                                <i key={c} style={{ background: c }} />
                              ))}
                            </span>
                          )}
                        </button>
                        {tasks.length > 0 && (
                          <div className="cal-tasks">
                            {tasks.slice(0, CELL_TASKS).map((task) => (
                              <CalendarTask key={task.id} task={task} onOpen={() => openTask(task, date)} />
                            ))}
                          </div>
                        )}
                        {hidden > 0 && (
                          <button
                            className="cal-more"
                            aria-expanded={isExpanded}
                            aria-label={`${fullDate(date)} · ${isExpanded ? t('showLess') : t('moreTasks', { n: hidden })}`}
                            onClick={() => toggleExpanded(date)}
                          >
                            {isExpanded ? t('showLess') : t('moreTasks', { n: hidden })}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {week.includes(selected) && (
                    <div
                      role="gridcell"
                      aria-colspan={7}
                      className={expanded === selected ? 'cal-day expanded' : 'cal-day'}
                      onKeyDown={(e) => onCellKey(e, selected)}
                    >
                      <h2 ref={dayHeading} tabIndex={-1}>
                        {fullDate(selected)}
                      </h2>
                      {selectedTasks.length > 0 ? (
                        <div className="cal-day-list">
                          {selectedTasks.map((task) => (
                            <CalendarTask key={task.id} task={task} onOpen={() => openTask(task, selected)} />
                          ))}
                        </div>
                      ) : (
                        <p>{t('noTasks')}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {/* Phones: the month is a picker of dots, and the chosen day's tasks sit under it. */}
      {mode === 'Month' && (
        <section className="cal-agenda" aria-label={fullDate(selected)}>
          <div className="cal-agenda-h">
            <h2>{agendaDate(selected)}</h2>
            {selected === today && <span className="today-tag">{t('today')}</span>}
            <span className="n">{tn('tasksCount', selectedTasks.length)}</span>
          </div>
          {selectedTasks.length + doneOn(selected).length > 0 ? (
            <div className="cal-agenda-list">
              {[...selectedTasks, ...doneOn(selected)].map((task) => (
                <AgendaRow key={task.id} task={task} onOpen={() => openTask(task, selected)} />
              ))}
            </div>
          ) : (
            <p>{t('noTasks')}</p>
          )}
        </section>
      )}
    </div>
  );
}

function Schedule({
  mode,
  selected,
  select,
  byDate,
  open,
}: {
  mode: 'Week' | 'Day' | 'Agenda';
  selected: string;
  select: (date: string) => void;
  byDate: Map<string, Task[]>;
  open: (task: Task, date: string) => void;
}) {
  const day = parseYmd(selected);
  const start = mode === 'Week' ? startOfWeek(day) : day;
  const dates = Array.from({ length: mode === 'Day' ? 1 : mode === 'Agenda' ? AGENDA_DAYS : 7 }, (_, i) => ymd(addDays(start, i)));
  const board = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);
  const [over, highlight] = useState<string | null>(null);
  const [phone, setPhone] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const resize = () => setPhone(window.innerWidth < 768);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const drop = (id: string, slot: string) => {
    highlight(null);
    const store = useStore.getState();
    const task = store.tasks.find((x) => x.id === id);
    if (!task?.due) return;
    const [date, hour] = slot.split('/');
    if (!dates.includes(date)) return;
    const time = hour === 'keep' ? task.due.time : hour === 'none' ? undefined : hour + ':' + (task.due.time?.slice(3, 5) || '00');
    if (task.due.date === date && task.due.time === time) return;
    const previous = task.due;
    void store.updateTask(id, { due: { ...previous, date, time } });
    store.toast(t('movedTo', { when: agendaDate(date) + (time ? ' · ' + time : '') }), {
      label: t('undo'),
      run: () => store.updateTask(id, { due: previous }),
    });
    select(date);
  };
  // On a phone a week is a list of its seven days; a timeline of seven columns would not fit.
  const asList = mode === 'Agenda' || (mode === 'Week' && phone);
  useTouchCardDrag(board, highlight, drop, !asList);
  const visible = dates;
  const hasExtra = visible.some((date) => (byDate.get(date) ?? []).filter((x) => !x.due?.time).length > 1);
  const hours = ['none', ...Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))];
  useEffect(() => {
    const el = board.current?.querySelector<HTMLElement>('.time-board');
    if (!el) return;
    const early = el.querySelector<HTMLElement>('[data-col$="/07"]');
    const top = el.querySelector<HTMLElement>('[data-col$="/00"]');
    if (early && top && !el.querySelector('[data-hour="early"] .slot-task')) el.scrollTop = early.offsetTop - top.offsetTop;
    else el.scrollTop = 0;
  }, [mode, selected, phone]);
  if (asList) return <DayList dates={dates} byDate={byDate} selected={selected} select={select} open={open} showEmpty={mode === 'Week'} />;
  return (
    <div ref={board} className="schedule-body">
      <div className="time-board" style={{ '--days': visible.length } as React.CSSProperties}>
        {!phone && visible.length > 1 && (
          <div className="time-row time-head">
            <span />
            {visible.map((date) => (
              <button
                key={date}
                className={date === todayYmd() ? 'today' : undefined}
                aria-current={date === todayYmd() ? 'date' : undefined}
                aria-pressed={date === selected}
                onClick={() => select(date)}
              >
                {weekdayName(parseYmd(date), 'short')}
                <b>{parseYmd(date).getDate()}</b>
              </button>
            ))}
          </div>
        )}
        {hours.map((hour) => (
          <div key={hour} className={'time-row' + (hour === 'none' ? ' untimed' : '')} data-hour={hour < '07' ? 'early' : hour}>
            {hour === 'none' && hasExtra ? (
              <button className="anytime" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {t('anytime')}
                <Icon name={showAll ? 'chevronUp' : 'chevronDown'} size={14} />
              </button>
            ) : (
              <span>{hour === 'none' ? t('anytime') : hour + ':00'}</span>
            )}
            {visible.map((date) => {
              const slot = date + '/' + hour;
              const tasks = (byDate.get(date) ?? []).filter((task) => (task.due?.time?.slice(0, 2) || 'none') === hour);
              return (
                <div
                  className={'time-slot' + (over === slot ? ' over' : '')}
                  key={date}
                  data-col={slot}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('application/x-opendoist')) {
                      e.preventDefault();
                      highlight(slot);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    drop(e.dataTransfer.getData('application/x-opendoist'), slot);
                  }}
                >
                  {(hour === 'none' && !showAll ? tasks.slice(0, 1) : tasks).map((task) => (
                    <button
                      draggable
                      key={task.id}
                      className="card slot-task"
                      title={task.title}
                      data-id={task.id}
                      onDragStart={(e) => e.dataTransfer.setData('application/x-opendoist', task.id)}
                      onDragEnd={() => highlight(null)}
                      onClick={() => open(task, date)}
                    >
                      <TaskTime task={task} className="slot-time" /> {task.title}
                    </button>
                  ))}
                  {hour === 'none' && !showAll && tasks.length > 1 && (
                    <button className="more-untimed" onClick={() => setShowAll(true)}>
                      {t('moreTasks', { n: tasks.length - 1 })}
                    </button>
                  )}
                  <button
                    className="slot-add"
                    aria-label={t('addTask') + ' · ' + fullDate(date) + ' ' + (hour === 'none' ? '' : hour + ':00')}
                    onClick={() =>
                      useStore.getState().set({ quickAdd: { open: true, defaults: { due: { date, ...(hour === 'none' ? {} : { time: hour + ':00' }) } } } })
                    }
                  >
                    <Icon name="plus" size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Days as a list: Agenda skips the empty ones, a phone's week keeps all seven. */
function DayList({
  dates,
  byDate,
  selected,
  select,
  open,
  showEmpty,
}: {
  dates: string[];
  byDate: Map<string, Task[]>;
  selected: string;
  select: (date: string) => void;
  open: (task: Task, date: string) => void;
  showEmpty: boolean;
}) {
  const today = todayYmd();
  const shown = showEmpty ? dates : dates.filter((date) => byDate.has(date));
  return (
    <div className={'agenda-week' + (showEmpty ? ' week-list' : '')}>
      {!shown.length && <p>{t('noTasks')}</p>}
      {shown.map((date) => {
        const tasks = byDate.get(date) ?? [];
        return (
          <section key={date} className={tasks.length ? undefined : 'empty'}>
            <button className="agenda-heading" aria-pressed={selected === date} aria-current={date === today ? 'date' : undefined} onClick={() => select(date)}>
              <span>{agendaDate(date)}</span>
              {date === today && <span className="today-tag">{t('today')}</span>}
              {tasks.length > 0 && <span className="n">{tn('tasksCount', tasks.length)}</span>}
            </button>
            {tasks.map((task) => (
              <AgendaRow key={task.id} task={task} onOpen={() => open(task, date)} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
