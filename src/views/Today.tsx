import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { DatePicker } from '../components/Pickers';
import { anchorOf, type Anchor } from '../components/Popover';
import { TaskItem } from '../components/TaskItem';
import { QuickEntry, TaskGroup } from '../components/TaskList';
import { addDays, cap, parseYmd, plannedLabel, todayYmd, ymd } from '../lib/dates';
import { moveTasksToToday } from '../lib/taskDrag';
import { locale, t, tn } from '../lib/i18n';
import { sortTasks } from '../lib/sort';
import { useChrome } from '../store/chrome';
import { byPos, liveTasks, roots, useStore } from '../store/store';
import { Empty, Header, ViewMenu, SortNote, Planned } from './shared';

/**
 * The phone Today's facts, as chips under its head: what is due today, what is late
 * (leading to its block), and what the next seven days hold (opening Calendar).
 */
function DayChips() {
  const all = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const go = useStore((s) => s.go);
  const today = todayYmd();
  const weekEnd = ymd(addDays(parseYmd(today), 6));
  const live = roots(liveTasks(all, projects), all);
  const due = live.filter((x) => x.due?.date === today).length;
  const late = live.filter((x) => x.due && x.due.date < today).length;
  const week = live.filter((x) => x.due && x.due.date > today && x.due.date <= weekEnd).length;
  return (
    <div className="day-chips phone-only">
      {/* at nought the empty state below says it already */}
      {due > 0 && (
        <span className="day-chip">
          <Icon name="calendar" size={18} />
          {tn('dueTodayChip', due)}
        </span>
      )}
      {late > 0 && (
        <button className="day-chip late" onClick={() => document.getElementById('today-overdue')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
          <Icon name="alert" size={18} />
          {tn('overdueChip', late)}
        </button>
      )}
      <button
        className="day-chip"
        onClick={() => {
          useChrome.setState({ focus: today });
          go({ kind: 'calendar' });
        }}
      >
        <Icon name="upcoming" size={18} />
        {tn('thisWeekChip', week)}
      </button>
    </div>
  );
}

/** The day in full, in the locale's own order ("Monday, December 21"): one format on every screen. */
export function longDay(d: Date): string {
  return cap(d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }));
}

export function TodayView() {
  const all = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const updateTasks = useStore((s) => s.updateTasks);
  // Refresh both the next appointment and the day groups at the minute boundary.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refreshClock = () => setNow(new Date());
    const timer = window.setTimeout(refreshClock, 60000 - (Date.now() % 60000) + 20);
    document.addEventListener('visibilitychange', refreshClock);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshClock);
    };
  }, [now]);
  const [resched, setResched] = useState<Anchor>(null);
  const sortPrefToday = useStore((st) => st.sortOf('today'));
  const today = todayYmd();
  const open = liveTasks(all, projects);
  const pref = useStore((s) => s.sortOf('today'));
  // Default order: overdue by date, today by time; then priority, then manual order.
  const overdue = sortTasks(
    roots(
      open.filter((x) => x.due && x.due.date < today),
      all,
    ),
    pref,
    (a, b) => a.due!.date.localeCompare(b.due!.date) || a.priority - b.priority || byPos(a, b),
  );
  const todays = sortTasks(
    roots(
      open.filter((x) => x.due?.date === today),
      all,
    ),
    pref,
    (a, b) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || a.priority - b.priority || byPos(a, b),
  );
  const total = overdue.length + todays.length;

  return (
    <div className="today-wrap">
      <div className="view">
        <Header
          title={t('today')}
          phoneMenu
          // The date is said once, here; the list below needs only "Overdue" and "Today".
          // A phone has it under the title; both say it the same way.
          aside={<span className="hide-phone">{longDay(new Date())}</span>}
          caption={<span className="phone-only">{longDay(new Date())}</span>}
          sub={
            (plannedLabel(todays) || sortPrefToday.by !== 'manual') && (
              <>
                <Planned tasks={todays} />
                <SortNote sortKey="today" />
              </>
            )
          }
        >
          <ViewMenu sortKey="today" manualLabel="sortDefault" />
          <button className="icon-btn round phone-only" aria-label={t('search')} title={t('search')} onClick={() => useStore.getState().go({ kind: 'search', q: '' })}>
            <Icon name="search" size={20} />
          </button>
        </Header>
        <DayChips />
        <QuickEntry defaults={{ due: { date: today } }} />
        {overdue.length > 0 && (
          <div className="section" id="today-overdue">
            <div className="section-h">
              <h2 className="title" id="today-overdue-h" tabIndex={-1}>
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
              {overdue.map((x) => (
                <TaskItem key={x.id} task={x} showProject nested={false} />
              ))}
            </TaskGroup>
          </div>
        )}
        <div className="section">
          {overdue.length > 0 && (
            <div className="section-h">
              <h2 className="title">
                {t('today')} <span className="cnt">{todays.length || ''}</span>
              </h2>
            </div>
          )}
          <TaskGroup label={t('today')}>
            {todays.map((x) => (
              <TaskItem key={x.id} task={x} showProject day={today} nested={false} />
            ))}
          </TaskGroup>
        </div>
        {total === 0 && <Empty title={t('allClear')} hint={t('allClearHint')} />}
        {resched && (
          <DatePicker
            anchor={resched}
            onClose={() => setResched(null)}
            due={null}
            recurrence={null}
            onChange={(due) => {
              if (!due) return;
              updateTasks(overdue.map((x) => ({ id: x.id, patch: { due: { ...due, ...(x.due?.time && !due.time ? { time: x.due.time } : {}) } } })));
            }}
          />
        )}
      </div>
    </div>
  );
}
