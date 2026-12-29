import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { DatePicker } from '../components/Pickers';
import { anchorOf, type Anchor } from '../components/Popover';
import { TaskItem } from '../components/TaskItem';
import { QuickEntry, TaskGroup } from '../components/TaskList';
import { cap, plannedLabel, todayYmd } from '../lib/dates';
import { moveTasksToToday, redateTasks } from '../lib/taskDrag';
import { openSearch } from '../lib/search';
import { locale, t } from '../lib/i18n';
import { sortTasks } from '../lib/sort';
import { byTime, rowKey, byPos, liveTasks, roots, useStore } from '../store/store';
import { Empty, Header, ViewMenu, SortNote, Planned } from './shared';

/** The day in full, in the locale's own order ("Monday, December 21"): one format on every screen. */
export function longDay(d: Date): string {
  return cap(d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }));
}

export function TodayView() {
  const all = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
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
  const [resched, setResched] = useState<{ a: Anchor; ids: string[] } | null>(null);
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
    byTime,
  );
  const total = overdue.length + todays.length;

  return (
    <div className="today-wrap">
      <div className="view">
        <Header
          title={t('today')}
          // The date is said once, here; the list below needs only "Overdue" and "Today".
          // A phone has it under the title; both say it the same way.
          aside={<span className="hide-phone">{longDay(new Date())}</span>}
          caption={
            <span className="phone-only">
              {longDay(new Date())} <Planned tasks={todays} />
            </span>
          }
          sub={
            (plannedLabel(todays) || sortPrefToday.by !== 'manual') && (
              <>
                <span className="hide-phone">
                  <Planned tasks={todays} />
                </span>
                <SortNote sortKey="today" />
              </>
            )
          }
        >
          <ViewMenu sortKey="today" manualLabel="sortDefault" />
          <button className="icon-btn round phone-only" aria-label={t('search')} title={t('search')} onClick={openSearch}>
            <Icon name="search" size={20} />
          </button>
        </Header>
        <QuickEntry defaults={{ due: { date: today } }} />
        {overdue.length > 0 && (
          <div className="section">
            <div className="section-h">
              <h2 className="title">
                <span className="tone-overdue">{t('overdue')}</span> <span className="cnt">{overdue.length}</span>
              </h2>
              <button className="link" onClick={() => moveTasksToToday(overdue.map((x) => x.id))}>
                {t('allToToday')}
              </button>
              <button className="link" onClick={(e) => setResched({ a: anchorOf(e), ids: overdue.map((x) => x.id) })}>
                {t('reschedule')}
              </button>
            </div>
            <TaskGroup label={t('overdue')}>
              {overdue.map((x) => (
                <TaskItem key={rowKey(x.id)} task={x} showProject nested={false} />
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
              <TaskItem key={rowKey(x.id)} task={x} showProject day={today} nested={false} />
            ))}
          </TaskGroup>
        </div>
        {total === 0 && <Empty title={t('allClear')} hint={t('allClearHint')} />}
        {resched && (
          <DatePicker
            anchor={resched.a}
            onClose={() => setResched(null)}
            due={null}
            recurrence={null}
            // The day picked is for all of them, also when only a time was: they are overdue where they are.
            onChange={(due, recurrence, picked) => due && void redateTasks(resched.ids, due, recurrence, { ...picked, day: true }, () => Promise.resolve(true))}
          />
        )}
      </div>
    </div>
  );
}
