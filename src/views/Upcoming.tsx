import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Task } from '../api/types';
import { Icon } from '../components/Icon';
import { DatePicker } from '../components/Pickers';
import { anchorOf, type Anchor } from '../components/Popover';
import { TaskItem } from '../components/TaskItem';
import { AddTaskRow, QuickEntry, ReorderHint, TaskGroup } from '../components/TaskList';
import { addDays, cap, dayDiff, dayHeading, formatDay, parseYmd, todayYmd, weekdayName, ymd } from '../lib/dates';
import { copyOnDrop, dragIds, droppedTasks, moveBoardTasks, moveTasksToToday, startTaskDrag, taskDragOver } from '../lib/taskDrag';
import { locale, t } from '../lib/i18n';
import { useTouchCardDrag } from '../lib/touchDrag';
import { sortTasks } from '../lib/sort';
import { useChrome } from '../store/chrome';
import { byPos, liveTasks, roots, useStore, useSlice } from '../store/store';
import { DayTitle, Header, ViewMenu, SortNote, Planned } from './shared';

/** A long list or board opens with its first rows; the rest follow in steps, without holding up the screen. */
const FIRST_ROWS = 60;
const MORE_ROWS = 90;

const byTime = (a: Task, b: Task) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || byPos(a, b);

export function UpcomingView() {
  const store = useSlice('projectLayout', 'projects', 'sortOf', 'sortPrefs', 'tasks', 'updateTasks');
  const all = store.tasks;
  const today = todayYmd();
  const layout = store.projectLayout.upcoming ?? 'list';
  const [resched, setResched] = useState<Anchor>(null);
  // The list's first day (never before today), the week the strip shows, and the day it marks.
  // The strip follows the list as it scrolls; picking a day or a week scrolls the list.
  // Open at a day picked elsewhere, once.
  const [focus] = useState(() => {
    const f = useChrome.getState().focus;
    return f && f > today ? f : '';
  });
  useEffect(() => {
    if (useChrome.getState().focus) useChrome.setState({ focus: '' });
  }, []);
  const [base, setBase] = useState(focus || today);
  // The strip shows seven days from today, then the seven after: never days already gone.
  const stripStart = (d: string) => addDays(parseYmd(today), 7 * Math.max(0, Math.floor(dayDiff(d, today) / 7)));
  const [weekStart, setWeekStart] = useState(() => stripStart(focus || today));
  const [active, setActive] = useState(focus || today);
  useEffect(() => {
    useChrome.setState({ day: active });
    return () => useChrome.setState({ day: '' });
  }, [active]);
  const [dragOver, setDragOver] = useState<string | null>(null);
  // Bumped by the Today button, so it scrolls back even when today is already shown.
  const [jump, setJump] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  // A day to scroll to once the list has been rebuilt from a new first day.
  const pending = useRef<string | null>(null);
  // While the list scrolls to a picked day, the strip keeps that day instead of following.
  const lockUntil = useRef(0);
  // How many rows the view has mounted so far; all of them (Infinity) a moment after it opens.
  const [mounted, setMounted] = useState(FIRST_ROWS);
  const pref = store.sortOf('upcoming');
  const open = liveTasks(all, store.projects);
  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const x of roots(open.filter((x) => x.due), all)) {
      const arr = m.get(x.due!.date) ?? [];
      arr.push(x);
      m.set(x.due!.date, arr);
    }
    return m;
  }, [all, store.projects]);
  const overdue = sortTasks(
    roots(open.filter((x) => x.due && x.due.date < today), all),
    pref,
    (a, b) => a.due!.date.localeCompare(b.due!.date) || byTime(a, b),
  );

  // From the first day: five weeks as a list, two weeks as a board.
  const from = base < today ? today : base;
  const days = Array.from({ length: layout === 'board' ? 14 : 35 }, (_, i) => ymd(addDays(parseYmd(from), i)));
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const dotsOf = (d: string) => {
    const colors: string[] = [];
    for (const x of byDate.get(d) ?? []) {
      const c = (x.project_id && store.projects.find((p) => p.id === x.project_id)?.color) || 'var(--text-3)';
      if (!colors.includes(c)) colors.push(c);
      if (colors.length === 3) break;
    }
    return colors;
  };

  /** Where a day's heading sits once scrolled to: just under the stuck week strip. */
  const stuckBottom = (content: Element) => {
    const strip = stripRef.current;
    if (!strip) return content.getBoundingClientRect().top;
    return content.getBoundingClientRect().top + (parseFloat(getComputedStyle(strip).top) || 0) + strip.offsetHeight + 8;
  };

  const scrollToDay = (d: string, smooth = true) => {
    const content = document.querySelector('.content');
    if (!content) return;
    const behavior = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto';
    lockUntil.current = Date.now() + 800;
    // The first day starts at the top, so the Overdue block above it stays in view.
    if (d === days[0]) return content.scrollTo({ top: 0, behavior });
    const sec = document.getElementById('day-' + d);
    if (sec) content.scrollTo({ top: content.scrollTop + sec.getBoundingClientRect().top - stuckBottom(content), behavior });
  };

  /** Shows a day: scrolls to it, or starts the list at it when it lies outside. */
  const goTo = (d: string) => {
    setActive(d);
    setWeekStart(stripStart(d));
    if (days.includes(d)) {
      flushSync(() => setMounted(Infinity)); // the day may not be mounted yet
      scrollToDay(d);
    } else {
      pending.current = d;
      setBase(d);
    }
  };

  useEffect(() => {
    if (layout === 'board') {
      // The first day starts at the left edge, so the Overdue column stays in view.
      boardRef.current?.scrollTo({ left: 0, behavior: jump ? 'smooth' : 'auto' });
      return;
    }
    const d = pending.current;
    pending.current = null;
    if (d) scrollToDay(d, false);
    else if (jump) scrollToDay(days[0]);
  }, [base, layout, jump]);

  // The strip follows the list: it marks the day whose heading is at the top, and turns to its week.
  useEffect(() => {
    if (layout === 'board') return;
    const content = document.querySelector('.content');
    if (!content) return;
    let frame = 0;
    const follow = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      const line = stuckBottom(content) + 4;
      let top = days[0];
      for (const d of days) {
        const sec = document.getElementById('day-' + d);
        if (!sec || sec.getBoundingClientRect().top > line) break;
        top = d;
      }
      const first = stripStart(top);
      setActive(top);
      setWeekStart((w) => (ymd(w) === ymd(first) ? w : first));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(follow);
    };
    // A touch or the wheel hands the strip back to the list at once.
    const release = () => {
      lockUntil.current = 0;
    };
    content.addEventListener('scroll', onScroll, { passive: true });
    content.addEventListener('wheel', release, { passive: true });
    content.addEventListener('touchstart', release, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      content.removeEventListener('scroll', onScroll);
      content.removeEventListener('wheel', release);
      content.removeEventListener('touchstart', release);
    };
  }, [layout, from]);

  useTouchCardDrag(boardRef, setDragOver, (id, col) => col !== 'overdue' && moveBoardTasks(dragIds(id), { date: col }), layout === 'board');

  useEffect(() => {
    if (mounted === Infinity) return;
    const more = setTimeout(() => startTransition(() => setMounted(mounted + MORE_ROWS < open.length ? mounted + MORE_ROWS : Infinity)), 30);
    return () => clearTimeout(more);
  }, [mounted]);

  // The month of the marked day, or of the week's first day still ahead.
  const thisWeek = week.map(ymd);
  const monthDay = thisWeek.includes(active) ? active : (thisWeek.find((d) => d >= today) ?? thisWeek[0]);
  const month = cap(formatDay(parseYmd(monthDay), { month: 'long', year: 'numeric' }));
  const firstStrip = today;
  // A week arrow scrolls a list to that week; a board starts at it.
  const toWeek = (first: Date) => {
    const d = ymd(first) < today ? today : ymd(first);
    if (layout !== 'board') return goTo(d);
    setWeekStart(first);
    setActive(d);
    setBase(d);
  };

  const nav = (
    <div className="week-nav">
      <span className="m">{month}</span>
      <button className="icon-btn sm" aria-label={t('previousWeek')} disabled={ymd(weekStart) <= firstStrip} onClick={() => toWeek(addDays(weekStart, -7))}>
        <Icon name="chevronLeft" size={18} />
      </button>
      <button className="icon-btn sm" aria-label={t('nextWeek2')} onClick={() => toWeek(addDays(weekStart, 7))}>
        <Icon name="chevronRight" size={18} />
      </button>
      {/* Calendar's own Today: a pill on a phone, a plain button on a wide screen */}
      <button
        className="today-pill"
        onClick={() => {
          setWeekStart(stripStart(today));
          setActive(today);
          setBase(today);
          setJump((n) => n + 1);
        }}
      >
        {t('today')}
      </button>
    </div>
  );

  const header = (
    <Header
      title={t('upcoming')}
      phoneMenu
      // A phone says the week on show under the title, as Today says its day and Calendar its month.
      caption={<span className="phone-only">{new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).formatRange(week[0], week[week.length - 1])}</span>}
      sub={pref.by !== 'manual' && <SortNote sortKey="upcoming" />}
    >
      <ViewMenu sortKey="upcoming" layoutKey="upcoming" manualLabel="sortDefault" />
    </Header>
  );
  const dayList = (d: string) => sortTasks(byDate.get(d) ?? [], pref, byTime);

  if (layout === 'board') {
    const drop = (date: string) => (e: React.DragEvent) => {
      setDragOver(null);
      if (copyOnDrop(e, { date })) return;
      moveBoardTasks(droppedTasks(e), { date });
    };
    // The columns stand side by side, so each takes its share of the rows mounted so far.
    const perColumn = Math.ceil(mounted / 8);
    const card = (x: Task, day?: string) => (
      <div key={x.id} className="card" data-id={x.id} draggable onDragStart={(e) => e.target === e.currentTarget && startTaskDrag(e, x.id)}>
        <TaskItem task={x} showProject day={day} nested={false} />
      </div>
    );
    return (
      <div className="view wide">
        {header}
        <QuickEntry defaults={{ due: { date: active } }} />
        <div className="week-strip" style={{ border: 0, marginBottom: 8 }}>
          {nav}
        </div>
        {layout === 'board' && <ReorderHint id="board">{t('reorderBoardHint')}</ReorderHint>}
        <div className="board" ref={boardRef}>
          {overdue.length > 0 && from === today && (
            <div className="column" data-col="overdue">
              <div className="section-h">
                <h2 className="title tone-overdue">
                  {t('overdue')} <span className="cnt">{overdue.length}</span>
                </h2>
                <button className="link" onClick={() => moveTasksToToday(overdue.map((x) => x.id))}>
                  {t('allToToday')}
                </button>
              </div>
              {overdue.slice(0, perColumn).map((x) => card(x))}
            </div>
          )}
          {days.map((d) => {
            const list = dayList(d);
            return (
              <div
                key={d}
                id={'col-' + d}
                data-col={d}
                className={'column' + (dragOver === d ? ' drop' : '')}
                onDragOver={(e) => {
                  if (taskDragOver(e)) setDragOver(d);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver((cur) => (cur === d ? null : cur))}
                onDrop={drop(d)}
              >
                <ColumnHead date={d} open={list.length} dayTasks={list} />
                {list.slice(0, perColumn).map((x) => card(x, d))}
                <AddTaskRow defaults={{ due: { date: d } }} />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const lateRows = overdue.length > 0 && from === today ? overdue.slice(0, mounted) : [];
  let room = mounted - lateRows.length;
  return (
    <div className="view">
      {header}
      <QuickEntry defaults={{ due: { date: active } }} />
      <div className="week-strip" ref={stripRef}>
        {nav}
        <div className="week-days">
          {week.map((d) => {
            const s = ymd(d);
            return (
              <button key={s} className={(s === active ? 'sel ' : '') + (s < today ? 'past' : '')} disabled={s < today} aria-current={s === active ? 'date' : undefined} onClick={() => goTo(s)}>
                <span>{weekdayName(d, 'short')}</span>
                <b>{d.getDate()}</b>
                {/* one dot per project that day, in its colour, as Calendar's week */}
                <span className="dots" aria-hidden="true">
                  {dotsOf(s).map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {lateRows.length > 0 && (
        <div className="section">
          {/* the same head as Today's: red, counted, and one way to move them all */}
          <div className="section-h">
            <h2 className="title">
              <span className="tone-overdue">{t('overdue')}</span> <span className="cnt">{overdue.length}</span>
            </h2>
            <button className="link" onClick={() => moveTasksToToday(overdue.map((x) => x.id))}>
              {t('allToToday')}
            </button>
            <button className="link" onClick={(e) => setResched(anchorOf(e))}>
              {t('reschedule')}
            </button>
          </div>
          <TaskGroup label={t('overdue')}>
            {lateRows.map((x) => (
              <TaskItem key={x.id} task={x} showProject nested={false} />
            ))}
          </TaskGroup>
        </div>
      )}
      {resched && (
        <DatePicker
          anchor={resched}
          onClose={() => setResched(null)}
          due={null}
          recurrence={null}
          onChange={(due) => {
            if (!due) return;
            store.updateTasks(overdue.map((x) => ({ id: x.id, patch: { due: { ...due, ...(x.due?.time && !due.time ? { time: x.due.time } : {}) } } })));
          }}
        />
      )}
      {days.map((d) => {
        if (room <= 0) return null;
        const list = dayList(d);
        const rows = list.slice(0, room);
        room -= rows.length;
        return (
          <div className="section" key={d} id={'day-' + d}>
            <div className="section-h">
              <h2 className="title"><DayTitle date={d} /></h2>
              <Planned tasks={list} />
            </div>
            <TaskGroup label={dayHeading(d)}>
              {rows.map((x) => (
                <TaskItem key={x.id} task={x} showProject day={d} nested={false} />
              ))}
            </TaskGroup>
            <AddTaskRow defaults={{ due: { date: d } }} />
          </div>
        );
      })}
    </div>
  );
}

/** A board day's head: its name large (Today in the accent), the date, and a ring of how much of it is done. */
function ColumnHead({ date, open, dayTasks }: { date: string; open: number; dayTasks: Task[] }) {
  const done = useStore((s) => s.tasks.filter((x) => x.completed_at && !x.parent_id && !x.deleted_at && !x.skipped && x.due?.date === date).length);
  const today = todayYmd();
  const d = parseYmd(date);
  const diff = dayDiff(date, today);
  const name = diff === 0 ? t('today') : diff === 1 ? t('tomorrow') : cap(weekdayName(d));
  const total = done + open;
  const share = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="col-h">
      <h2 className={diff === 0 ? 'td' : ''}>{name}</h2>
      <span className="dt">{formatDay(d, { day: 'numeric', month: 'short' })}</span>
      <Planned tasks={dayTasks} />
      <span
        className="ring"
        role="img"
        aria-label={total ? t('doneToday', { done, n: total }) : t('nothingPlanned')}
        style={{ '--v': share + '%' } as React.CSSProperties}
      />
    </div>
  );
}
