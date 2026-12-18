import { PanelGrip } from '../components/PanelGrip';
import { useLayout } from '../store/layout';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Section, Task } from '../api/types';
import { confirmAsk } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { DatePicker, ProjectGlyph } from '../components/Pickers';
import { anchorOf, Menu, type Anchor, type MenuEntry } from '../components/Popover';
import { AddTaskRow, QuickEntry, ReorderHint, TaskGroup, TaskItem, TaskList } from '../components/TaskItem';
import { addDays, cap, dayDiff, dayHeading, parseYmd, plannedLabel, startOfWeek, todayYmd, weekdayName, ymd } from '../lib/dates';
import { copyOnDrop, moveTasksToToday, taskDragOver } from '../lib/taskDrag';
import { usePlanDialogs } from '../components/PlanDialogs';
import { locale, t, tn, type Key } from '../lib/i18n';
import { useTouchCardDrag } from '../lib/touchDrag';
import { sortTasks, type SortBy } from '../lib/sort';
import { useChrome } from '../store/chrome';
import { byPos, liveTasks, openTasks, projectPath, roots, useStore, useSlice } from '../store/store';

// ---------------------------------------------------------------- shared

function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <svg className="art" viewBox="0 0 140 120" fill="none">
        <ellipse cx="70" cy="104" rx="52" ry="8" fill="var(--line)" />
        <rect x="34" y="20" width="72" height="80" rx="8" fill="var(--bg-sidebar)" stroke="var(--line-2)" strokeWidth="2" />
        <circle cx="50" cy="42" r="6" stroke="var(--accent)" strokeWidth="2" />
        <path d="M47.5 42l2 2 3.5-4" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <rect x="62" y="39" width="32" height="6" rx="3" fill="var(--line-2)" />
        <circle cx="50" cy="62" r="6" stroke="var(--line-2)" strokeWidth="2" />
        <rect x="62" y="59" width="26" height="6" rx="3" fill="var(--line-2)" />
        <circle cx="50" cy="82" r="6" stroke="var(--line-2)" strokeWidth="2" />
        <rect x="62" y="79" width="20" height="6" rx="3" fill="var(--line-2)" />
      </svg>
      <h2>{title}</h2>
      {hint && <div>{hint}</div>}
    </div>
  );
}

// `kind` goes to the top bar's breadcrumb only; the page itself leads with its title.
export function Header({ title, kind = '', children, sub }: { title: React.ReactNode; kind?: string; children?: React.ReactNode; sub?: React.ReactNode }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  const plain = typeof title === 'string' ? title : '';
  // When the large title scrolls away, the top bar takes it over.
  useEffect(() => {
    useChrome.setState({ title: plain, kind });
    const el = h1.current;
    if (!el) return;
    const root = el.closest('.content');
    const io = new IntersectionObserver(([e]) => useChrome.setState({ condensed: !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 1 }), {
      root,
      threshold: 0,
    });
    io.observe(el);
    return () => {
      io.disconnect();
      useChrome.setState({ condensed: false });
    };
  }, [plain, kind]);
  return (
    <>
      <div className="view-h">
        <h1 ref={h1}>{title}</h1>
        {children}
      </div>
      {sub && <div className="view-sub">{sub}</div>}
    </>
  );
}

const SORTS: { by: SortBy; key: Key }[] = [
  { by: 'manual', key: 'sortManual' },
  { by: 'date', key: 'sortDate' },
  { by: 'priority', key: 'sortPriority' },
  { by: 'name', key: 'sortName' },
  { by: 'added', key: 'sortAdded' },
];

/**
 * The "View" button of a list: layout (when the view has a board), sorting, and
 * showing completed tasks. Choices are kept per view on this device.
 */
function ViewMenu({
  sortKey,
  layoutKey,
  completedKey,
  manualLabel = 'sortManual',
  extra,
}: {
  sortKey: string;
  layoutKey?: string;
  completedKey?: string;
  manualLabel?: Key;
  /** The list's own actions, after the view's choices. */
  extra?: MenuEntry[];
}) {
  const store = useSlice('projectLayout', 'set', 'setSort', 'showCompleted', 'sortOf', 'sortPrefs');
  const [anchor, setAnchor] = useState<Anchor>(null);
  const pref = store.sortOf(sortKey);
  const layout = layoutKey ? (store.projectLayout[layoutKey] ?? 'list') : null;
  const items: MenuEntry[] = [];
  if (layoutKey) {
    items.push(
      { header: true, label: t('layout') },
      { label: t('list'), icon: <Icon name="list" size={18} />, checked: layout === 'list', run: () => store.set({ projectLayout: { ...store.projectLayout, [layoutKey]: 'list' } }) },
      { label: t('board'), icon: <Icon name="board" size={18} />, checked: layout === 'board', run: () => store.set({ projectLayout: { ...store.projectLayout, [layoutKey]: 'board' } }) },
      { sep: true },
    );
  }
  items.push({ header: true, label: t('sortBy') });
  for (const o of SORTS)
    items.push({
      label: t(o.by === 'manual' ? manualLabel : o.key),
      checked: pref.by === o.by,
      run: () => store.setSort(sortKey, { by: o.by, dir: o.by === pref.by ? pref.dir : 'asc' }),
    });
  if (pref.by !== 'manual')
    items.push(
      { sep: true },
      { label: t('ascending'), icon: <Icon name="chevronUp" size={18} />, checked: pref.dir === 'asc', run: () => store.setSort(sortKey, { ...pref, dir: 'asc' }) },
      { label: t('descending'), icon: <Icon name="chevronDown" size={18} />, checked: pref.dir === 'desc', run: () => store.setSort(sortKey, { ...pref, dir: 'desc' }) },
    );
  if (completedKey) {
    const on = !!store.showCompleted[completedKey];
    items.push(
      { sep: true },
      { label: on ? t('hideCompleted') : t('showCompleted'), icon: <Icon name="checkCircle" size={18} />, run: () => store.set({ showCompleted: { ...store.showCompleted, [completedKey]: !on } }) },
    );
  }
  if (extra?.length) items.push({ sep: true }, ...extra);
  return (
    <>
      <button className={'btn ghost' + (pref.by !== 'manual' ? ' active-sort' : '')} onClick={(e) => setAnchor(anchorOf(e))}>
        <Icon name={layout === 'board' ? 'board' : 'filters'} size={16} /> {t('view')}
      </button>
      <Menu anchor={anchor} align="right" onClose={() => setAnchor(null)} items={items} />
    </>
  );
}

/** "Sorted by Priority" under the title, with a reset, when a view is not in its default order. */
function SortNote({ sortKey }: { sortKey: string }) {
  const store = useSlice('setSort', 'sortOf', 'sortPrefs');
  const pref = store.sortOf(sortKey);
  if (pref.by === 'manual') return null;
  const name = t(SORTS.find((o) => o.by === pref.by)!.key);
  return (
    <span className="sort-note">
      <Icon name={pref.dir === 'asc' ? 'chevronUp' : 'chevronDown'} size={14} />
      {t('sortedBy', { by: name })}
      <button className="icon-btn sm" title={t('clear')} onClick={() => store.setSort(sortKey, { by: 'manual', dir: 'asc' })}>
        <Icon name="close" size={14} />
      </button>
    </span>
  );
}

const byCompleted = (a: Task, b: Task) => (b.completed_at ?? 0) - (a.completed_at ?? 0);

/** The time a list's tasks are estimated at, beside its heading: "· 3h 20m planned". */
function Planned({ tasks }: { tasks: Task[] }) {
  const label = plannedLabel(tasks);
  if (!label) return null;
  return (
    <span className="planned">
      <Icon name="timer" size={13} />
      {t('plannedTime', { time: label })}
    </span>
  );
}

/** A list's completed tasks, folded under a small counted heading at its foot. */
function DoneGroup({ tasks, openKey, open }: { tasks: Task[]; openKey: string; open: boolean }) {
  const store = useSlice('set', 'showCompleted');
  if (!tasks.length) return null;
  return (
    <div className="section done-group">
      <div className="section-h">
        <button className="fold" aria-expanded={open} onClick={() => store.set({ showCompleted: { ...store.showCompleted, [openKey]: !open } })}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
          <span className="title">{t('completed')}</span>
          <span className="cnt">{tasks.length}</span>
        </button>
      </div>
      {open && <TaskList tasks={tasks} pageLabel={t('completed')} nested={false} />}
    </div>
  );
}

// ---------------------------------------------------------------- inbox

export function InboxView() {
  const all = useStore((s) => s.tasks);
  const showDone = useStore((s) => !!s.showCompleted.inbox);
  const pref = useStore((s) => s.sortOf('inbox'));
  const open = useMemo(() => sortTasks(roots(openTasks(all).filter((x) => !x.project_id), all), pref), [all, pref]);
  const done = useMemo(() => all.filter((x) => !x.project_id && x.completed_at && !x.skipped && !x.parent_id).sort(byCompleted), [all]);
  return (
    <div className="view">
      <Header title={t('inbox')} sub={pref.by !== 'manual' && <SortNote sortKey="inbox" />}>
        <ViewMenu sortKey="inbox" extra={[{ label: t('addSeveral'), icon: <Icon name="list" size={18} />, run: () => usePlanDialogs.setState({ several: { project_id: null, section_id: null } }) }]} />
      </Header>
      <QuickEntry defaults={{ project_id: null }} />
      <TaskList key={`${pref.by}:${pref.dir}`} tasks={open} pageLabel={t('inbox')} reorder={pref.by === 'manual' ? { project_id: null, section_id: null } : undefined}
      />
      {!open.length && <Empty title={t('inboxEmpty')} hint={t('inboxEmptyHint')} />}
      <DoneGroup tasks={done} openKey="inbox" open={showDone} />
    </div>
  );
}

// ---------------------------------------------------------------- today

export function TodayView() {
  const all = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const updateTasks = useStore((s) => s.updateTasks);
  const set = useStore((s) => s.set);
  const { panel, hidden } = useLayout();
  const [panelDate, setPanelDate] = useState(todayYmd);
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
  const viewing = useStore((s) => !!s.detailTaskId && s.tasks.some((x) => x.id === s.detailTaskId));
  const [resched, setResched] = useState<Anchor>(null);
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
          // The date is said once, here; the list below needs only "Overdue" and "Today".
          sub={
            <>
              <span>{cap(new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span>
              <Planned tasks={todays} />
              <SortNote sortKey="today" />
            </>
          }
        >
          <button
            className="icon-btn rail-toggle"
            aria-label={t('sidePanel')}
            aria-expanded={!hidden || viewing}
            title={t('sidePanel')}
            onClick={() => {
              if (viewing) set({ detailTaskId: null });
              useLayout.setState({ hidden: viewing || !hidden });
            }}
          >
            <Icon name="sidebar" size={18} />
          </button>
          <ViewMenu sortKey="today" manualLabel="sortDefault" />
        </Header>
        <TodaySummary overdue={overdue} todays={todays} />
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
      {!hidden && !viewing && (
        <aside className="rail" aria-label={t('sidePanel')}>
          <PanelGrip side="right" />
          <div className="panel-switch">
            {(['inbox', 'calendar'] as const).map((key) => (
              <button key={key} aria-pressed={panel === key} onClick={() => useLayout.setState({ panel: key })}>
                <Icon name={key} size={16} />
                {t(key)}
              </button>
            ))}
            <button aria-label={t('hideSidePanel')} onClick={() => useLayout.setState({ hidden: true })}>
              <Icon name="close" size={16} />
            </button>
          </div>
          {panel === 'inbox' ? <InboxRail /> : <PanelWeek date={panelDate} select={setPanelDate} />}
        </aside>
      )}
    </div>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  return t(h < 12 ? 'goodMorning' : h < 18 ? 'goodAfternoon' : 'goodEvening');
};

/** Scrolls the page instantly when the system asks for reduced motion. */
const motionBehavior = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** The day at a glance: what's late, what matters, how far along the day is, quick add, and tomorrow. */
function TodaySummary({ overdue, todays }: { overdue: Task[]; todays: Task[] }) {
  const all = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const set = useStore((s) => s.set);
  const go = useStore((s) => s.go);
  const today = todayYmd();
  const tomorrow = ymd(addDays(parseYmd(today), 1));
  const startOfToday = parseYmd(today).getTime();
  // Done today: top-level tasks completed since midnight (a recurring one counts once it moved on).
  const done = all.filter((x) => x.completed_at && x.completed_at >= startOfToday && !x.parent_id && !x.skipped && !x.deleted_at).length;
  const left = overdue.length + todays.length;
  const totalDay = done + left;
  const important = [...overdue, ...todays].filter((x) => x.priority <= 2);
  const nextImportant = [...important].sort((a, b) => (a.due?.time ?? '99').localeCompare(b.due?.time ?? '99'))[0];
  const tomorrowTasks = roots(liveTasks(all, projects).filter((x) => x.due?.date === tomorrow), all).sort(
    (a, b) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || a.priority - b.priority,
  );
  const first = tomorrowTasks[0];
  const named = (x: Task, at: Key, plain: Key) => (x.due?.time ? t(at, { name: x.title, time: x.due.time }) : t(plain, { name: x.title }));
  // `summary` in the layout store means folded, so the panel starts open.
  const collapsed = useLayout((s) => s.summary);
  const toggle = () => useLayout.setState({ summary: !collapsed });
  // Jumps to the overdue list; its heading takes focus, so a keyboard user lands on it.
  const showOverdue = () => {
    document.getElementById('today-overdue')?.scrollIntoView({ behavior: motionBehavior(), block: 'start' });
    document.getElementById('today-overdue-h')?.focus({ preventScroll: true });
  };
  // Focus the named task, including its name field when it is being edited.
  const showImportant = (task: Task) => {
    const row = document.querySelector(`.content [data-task-id="${CSS.escape(task.id)}"]`);
    const target = row?.querySelector<HTMLElement>('button.title, .editor .hl-wrap input');
    target?.scrollIntoView({ behavior: motionBehavior(), block: 'center' });
    target?.focus({ preventScroll: true });
  };
  return (
    <section className={'summary' + (collapsed ? ' collapsed' : '')} aria-label={greeting()}>
      <button className="summary-h" aria-expanded={!collapsed} aria-controls="today-tiles" onClick={toggle}>
        <b>{greeting()}</b>
        {totalDay > 0 && <span>{t('doneToday', { done, n: totalDay })}</span>}
        <Icon name="chevronDown" size={16} className="chev" />
      </button>
      <div className="tiles" id="today-tiles" hidden={collapsed}>
        <button className="tile" disabled={!overdue.length} onClick={showOverdue}>
          <span className="lbl tone-overdue">
            <Icon name="alert" size={16} /> {t('overdue')}
          </span>
          <span className="big">{overdue.length}</span>
          <span className="sub">{overdue.length ? t('oldestTask', { name: overdue[0].title }) : t('nothingOverdue')}</span>
        </button>
        <button className="tile" disabled={!nextImportant} onClick={() => nextImportant && showImportant(nextImportant)}>
          <span className="lbl prio-ink">
            <Icon name="flag" size={16} /> {t('important')}
          </span>
          <span className="big">{important.length}</span>
          <span className="sub">{nextImportant ? named(nextImportant, 'nextUpAt', 'nextUp') : t('noImportant')}</span>
        </button>
        <button className="tile" disabled={!done} onClick={() => go({ kind: 'completed' })}>
          <span className="lbl">
            <Icon name="checkCircle" size={16} /> {t('tasks')}
          </span>
          <span className="big">
            {done}
            <small> / {totalDay}</small>
          </span>
          <span className="bar" aria-hidden="true">
            <i style={{ width: totalDay ? (done / totalDay) * 100 + '%' : 0 }} />
          </span>
          <span className="sub">{left ? tn('leftToday', left) : t('allDoneShort')}</span>
        </button>
        <div className="tile wide hide-phone">
          <span className="lbl accent">
            <Icon name="plus" size={16} /> {t('quickAddTitle')}
          </span>
          <button
            className="qa-field"
            aria-label={t('quickAddOpen')}
            aria-describedby="today-quickadd-hint today-quickadd-example"
            onClick={() => set({ quickAdd: { open: true, defaults: { due: { date: today } } } })}
          >
            <span id="today-quickadd-example">{t('quickAddExample')}</span>
          </button>
          <span className="sub" id="today-quickadd-hint">{t('quickAddHint')}</span>
        </div>
        <button
          className="tile"
          onClick={() => {
            useChrome.setState({ focus: tomorrow });
            go({ kind: 'upcoming' });
          }}
        >
          <span className="lbl">
            <Icon name="upcoming" size={16} /> {t('tomorrow')}
          </span>
          <span className="big">{tomorrowTasks.length}</span>
          <span className="sub">{first ? named(first, 'firstTaskAt', 'firstTask') : t('nothingPlanned')}</span>
        </button>
      </div>
    </section>
  );
}

function PanelWeek({ date, select }: { date: string; select: (date: string) => void }) {
  const { tasks, projects, go } = useSlice('tasks', 'projects', 'go');

  const day = parseYmd(date);
  const start = startOfWeek(day);
  const list = roots(
    liveTasks(tasks, projects).filter((x) => x.due?.date === date),
    tasks,
  ).sort(byTime);
  return (
    <div className="rail-b">
      <div className="panel-week-nav">
        <button className="icon-btn" aria-label="Previous week" onClick={() => select(ymd(addDays(day, -7)))}>
          <Icon name="chevronLeft" />
        </button>
        <button onClick={() => select(todayYmd())}>{day.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</button>
        <button className="icon-btn" aria-label="Next week" onClick={() => select(ymd(addDays(day, 7)))}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <div className="panel-days">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(start, i);
          return (
            <button
              key={i}
              className={ymd(d) === todayYmd() ? 'today' : undefined}
              aria-current={ymd(d) === todayYmd() ? 'date' : undefined}
              aria-pressed={ymd(d) === date}
              onClick={() => select(ymd(d))}
            >
              {weekdayName(d, 'short')}
              <b>{d.getDate()}</b>
            </button>
          );
        })}
      </div>
      <h3 className="rail-gh">{day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
      {list.map((task) => (
        <TaskItem key={task.id} task={task} day={date} nested={false} />
      ))}
      <AddTaskRow defaults={{ due: { date } }} />
      <button
        className="link rail-more"
        onClick={() => {
          useChrome.setState({ focus: date });
          go({ kind: 'calendar' });
        }}
      >
        {t('openCalendar')}
      </button>
    </div>
  );
}

/** Beside Today on a wide window: the Inbox, to file or schedule what came in. Tasks already in
 *  Today (overdue or due today) stay out of it, so nothing shows twice. */
function InboxRail() {
  const all = useStore((s) => s.tasks);
  const go = useStore((s) => s.go);
  const today = todayYmd();
  const inbox = useMemo(
    () =>
      roots(
        openTasks(all).filter((x) => !x.project_id),
        all,
      ),
    [all],
  );
  const scheduled = inbox.filter((x) => x.due && x.due.date > today).sort((a, b) => a.due!.date.localeCompare(b.due!.date) || byTime(a, b));
  const undated = inbox.filter((x) => !x.due).sort(byPos);
  return (
    <>
      <div className="rail-h">
        <h2>
          <button onClick={() => go({ kind: 'inbox' })}>{t('inbox')}</button>
        </h2>
        {inbox.length > 0 && <span className="cnt">{inbox.length}</span>}
      </div>
      <div className="rail-b">
        <AddTaskRow defaults={{ project_id: null }} />
        {undated.length > 0 && (
          <div className="rail-g">
            <h3 className="rail-gh">{t('noDate')}</h3>
            <TaskGroup label={t('noDate')}>
              {undated.map((x) => (
                <TaskItem key={x.id} task={x} showProject={false} nested={false} />
              ))}
            </TaskGroup>
          </div>
        )}
        {scheduled.length > 0 && (
          <div className="rail-g">
            <h3 className="rail-gh">{t('scheduled')}</h3>
            <TaskGroup label={t('scheduled')}>
              {scheduled.map((x) => (
                <TaskItem key={x.id} task={x} showProject={false} nested={false} />
              ))}
            </TaskGroup>
          </div>
        )}
        {!undated.length && !scheduled.length && <p className="rail-empty">{inbox.length ? 'All inbox tasks are already in Today.' : t('inboxEmpty')}</p>}
        {inbox.length > undated.length + scheduled.length && (
          <button className="link rail-more" onClick={() => go({ kind: 'inbox' })}>
            {tn('inboxInToday', inbox.length - undated.length - scheduled.length)}
          </button>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- upcoming

const byTime = (a: Task, b: Task) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || byPos(a, b);

export function UpcomingView() {
  const store = useSlice('projectLayout', 'projects', 'sortOf', 'sortPrefs', 'tasks', 'updateTask', 'updateTasks');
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
  const [weekStart, setWeekStart] = useState(() => startOfWeek(focus ? parseYmd(focus) : new Date()));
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
    setWeekStart(startOfWeek(parseYmd(d)));
    if (days.includes(d)) scrollToDay(d);
    else {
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
      const monday = startOfWeek(parseYmd(top));
      setActive(top);
      setWeekStart((w) => (ymd(w) === ymd(monday) ? w : monday));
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

  const moveToDay = (id: string, date: string) => {
    const task = all.find((x) => x.id === id);
    if (task && task.due?.date !== date) store.updateTask(id, { due: { ...(task.due ?? {}), date } });
  };
  useTouchCardDrag(boardRef, setDragOver, (id, col) => col !== 'overdue' && moveToDay(id, col), layout === 'board');

  // The month of the marked day, or of the week's first day still ahead.
  const thisWeek = week.map(ymd);
  const monthDay = thisWeek.includes(active) ? active : (thisWeek.find((d) => d >= today) ?? thisWeek[0]);
  const month = cap(parseYmd(monthDay).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }));
  const thisMonday = ymd(startOfWeek(new Date()));
  // A week arrow scrolls a list to that week; a board starts at it.
  const toWeek = (monday: Date) => {
    const d = ymd(monday) < today ? today : ymd(monday);
    if (layout !== 'board') return goTo(d);
    setWeekStart(monday);
    setActive(d);
    setBase(d);
  };

  const nav = (
    <div className="week-nav">
      <span className="m">{month}</span>
      <button className="icon-btn sm" aria-label={t('previousWeek')} disabled={ymd(weekStart) <= thisMonday} onClick={() => toWeek(addDays(weekStart, -7))}>
        <Icon name="chevronLeft" size={18} />
      </button>
      <button
        className="btn ghost"
        onClick={() => {
          setWeekStart(startOfWeek(new Date()));
          setActive(today);
          setBase(today);
          setJump((n) => n + 1);
        }}
      >
        {t('today')}
      </button>
      <button className="icon-btn sm" aria-label={t('nextWeek2')} onClick={() => toWeek(addDays(weekStart, 7))}>
        <Icon name="chevronRight" size={18} />
      </button>
    </div>
  );

  const header = (
    <Header title={t('upcoming')} sub={pref.by !== 'manual' && <SortNote sortKey="upcoming" />}>
      <ViewMenu sortKey="upcoming" layoutKey="upcoming" manualLabel="sortDefault" />
    </Header>
  );
  const dayList = (d: string) => sortTasks(byDate.get(d) ?? [], pref, byTime);

  if (layout === 'board') {
    const drop = (date: string) => (e: React.DragEvent) => {
      setDragOver(null);
      if (copyOnDrop(e, { date })) return;
      moveToDay(e.dataTransfer.getData('text/x-task'), date);
    };
    const card = (x: Task, day?: string) => (
      <div key={x.id} className="card" data-id={x.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/x-task', x.id)}>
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
              {overdue.map((x) => card(x))}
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
                {list.map((x) => card(x, d))}
                <AddTaskRow defaults={{ due: { date: d } }} />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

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
                <span className="dot" style={{ visibility: byDate.get(s)?.length ? 'visible' : 'hidden' }} />
              </button>
            );
          })}
        </div>
      </div>
      {overdue.length > 0 && from === today && (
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
            {overdue.map((x) => (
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
        const list = dayList(d);
        return (
          <div className="section" key={d} id={'day-' + d}>
            <div className="section-h">
              <h2 className="title">{dayHeading(d)}</h2>
              <Planned tasks={list} />
            </div>
            <TaskGroup label={dayHeading(d)}>
              {list.map((x) => (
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
      <span className="dt">{d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span>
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

// ---------------------------------------------------------------- project

function SectionBlock({ section, tasks, projectId, manual }: { section: Section | null; tasks: Task[]; projectId: string; manual: boolean }) {
  const store = useSlice('deleteSection', 'tasks', 'updateSection');
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<Anchor>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(section?.name ?? '');
  const startRename = () => {
    setName(section?.name ?? '');
    setRenaming(true);
  };
  return (
    <div className="section">
      {section && (
        <div className="section-h">
          <button className="collapser" aria-expanded={!collapsed} aria-label={(collapsed ? t('expand') : t('collapse')) + ' ' + section.name} onClick={() => setCollapsed(!collapsed)}>
            <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={16} />
          </button>
          {renaming ? (
            <input
              autoFocus
              className="menu-search"
              style={{ margin: 0, flex: 1 }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                setRenaming(false);
                if (name.trim() && name !== section.name) store.updateSection(section.id, { name: name.trim() });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                else if (e.key === 'Escape') {
                  // Cancel: put the old name back, then leave (the blur saves nothing new).
                  e.stopPropagation();
                  setName(section.name);
                  setRenaming(false);
                }
              }}
            />
          ) : (
            <h2 className="title" onDoubleClick={startRename}>
              <bdi>{section.name}</bdi> <span className="cnt">{tasks.length || ''}</span>
            </h2>
          )}
          <span className="acts">
            <button className="icon-btn sm" aria-label={t('sectionActions')} aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
              <Icon name="dots" size={16} />
            </button>
          </span>
          <Menu
            anchor={menu}
            align="right"
            onClose={() => setMenu(null)}
            items={[
              { label: t('edit'), icon: <Icon name="edit" size={18} />, run: startRename },
              {
                label: t('delete'),
                danger: true,
                icon: <Icon name="trash" size={18} />,
                run: async () => {
                  const n = store.tasks.filter((x) => x.section_id === section.id && !x.completed_at && !x.parent_id).length;
                  const q = n ? tn('deleteSectionTasksQ', n, { name: section.name }) : t('deleteSectionQ', { name: section.name });
                  if (await confirmAsk(q, t('delete'))) store.deleteSection(section.id);
                },
              },
            ]}
          />
        </div>
      )}
      {!collapsed && (
        <TaskList
          tasks={tasks}
          reorder={manual ? { project_id: projectId, section_id: section?.id ?? null } : undefined}
          footer={section && <AddTaskRow defaults={{ project_id: projectId, section_id: section.id }} />}
        />
      )}
    </div>
  );
}

function SectionAdder({ projectId, board }: { projectId: string; board?: boolean }) {
  const addSection = useStore((s) => s.addSection);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open)
    return board ? (
      <button className="btn ghost" onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} /> {t('addSection')}
      </button>
    ) : (
      <button className="section-adder" onClick={() => setOpen(true)}>
        {t('addSection')}
      </button>
    );
  const submit = () => {
    if (name.trim()) addSection(projectId, name.trim());
    setName('');
    setOpen(false);
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="field" style={{ marginBottom: 8 }}>
        <input autoFocus placeholder={t('sectionName')} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? submit() : e.key === 'Escape' && setOpen(false))} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn primary" disabled={!name.trim()} onClick={submit}>
          {t('addSection')}
        </button>
        <button className="btn secondary" onClick={() => setOpen(false)}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

export function ProjectView({ id }: { id: string }) {
  const store = useSlice('archiveProject', 'go', 'projectLayout', 'projects', 'sections', 'set', 'showCompleted', 'sortOf', 'sortPrefs', 'tasks', 'updateTask');
  const [dragOver, setDragOver] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const project = store.projects.find((p) => p.id === id);
  const pref = store.sortOf('project:' + id);
  const layoutNow = store.projectLayout[id] ?? 'list';
  useTouchCardDrag(boardRef, setDragOver, (tid, col) => store.updateTask(tid, { section_id: col === '__none' ? null : col }), !!project && layoutNow === 'board');
  if (!project)
    return (
      <div className="view">
        <Empty title={t('projectNotFound')} />
      </div>
    );
  const layout = store.projectLayout[id] ?? 'list';
  const sections = store.sections.filter((s) => s.project_id === id).sort(byPos);
  const secIds = new Set(sections.map((s) => s.id));
  const open = roots(openTasks(store.tasks).filter((x) => x.project_id === id), store.tasks);
  const inSection = (sid: string | null) =>
    sortTasks(open.filter((x) => (sid ? x.section_id === sid : !x.section_id || !secIds.has(x.section_id))), pref);
  const done = store.tasks.filter((x) => x.project_id === id && x.completed_at && !x.skipped && !x.parent_id).sort(byCompleted);
  const path = projectPath(store.projects, id);
  const subs = store.projects.filter((p) => p.parent_id === id && !p.archived).sort(byPos);

  const header = (
    <Header
      title={project.name}
      kind={t('project')}
      sub={
        (path.length > 1 || pref.by !== 'manual') && (
          <>
            {/* the parent projects, as a way up: "‹ Work" or "‹ Work / Website" */}
            {path.length > 1 && <Icon name="chevronLeft" size={14} />}
            {path.slice(0, -1).map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && <span aria-hidden="true">/</span>}
                <button className="up" onClick={() => store.go({ kind: 'project', id: p.id })}>
                  {p.name}
                </button>
              </Fragment>
            ))}
            <SortNote sortKey={'project:' + id} />
          </>
        )
      }
    >
      {project.archived ? (
        <button className="btn secondary" onClick={() => store.archiveProject(id, false)}>
          <Icon name="archive" size={16} /> {t('unarchive')}
        </button>
      ) : (
        <ViewMenu
          sortKey={'project:' + id}
          layoutKey={id}
          extra={[{ label: t('addSeveral'), icon: <Icon name="list" size={18} />, run: () => usePlanDialogs.setState({ several: { project_id: id, section_id: null } }) }]}
        />
      )}
      <button className="icon-btn" aria-label={t('editProject')} onClick={() => store.set({ projectDialog: { mode: 'edit', id } })}>
        <Icon name="edit" size={18} />
      </button>
    </Header>
  );

  const archivedNote = project.archived && (
    <div className="archived-note">
      <Icon name="archive" size={16} />
      <span>
        <b>{t('projectArchived')}.</b> {t('projectArchivedHint')}
      </span>
    </div>
  );

  const subList = subs.length > 0 && (
    <div style={{ marginBottom: 16 }}>
      {subs.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
          <span className="cnt" style={{ color: 'var(--text-3)', fontSize: '0.75rem' }}>
            {openTasks(store.tasks).filter((x) => x.project_id === p.id && !x.parent_id).length || ''}
          </span>
        </button>
      ))}
    </div>
  );

  if (layout === 'board') {
    const cols: (Section | null)[] = [null, ...sections];
    return (
      <div className="view wide">
        {header}
        {archivedNote}
        <QuickEntry defaults={{ project_id: id }} />
        {subList}
        {layoutNow === 'board' && <ReorderHint id="board">{t('reorderBoardHint')}</ReorderHint>}
        <div className="board" ref={boardRef}>
          {cols.map((s) => {
            const key = s?.id ?? '__none';
            const list = inSection(s?.id ?? null);
            if (!s && !list.length && sections.length) return null;
            return (
              <div
                key={key}
                data-col={key}
                className={'column' + (dragOver === key ? ' drop' : '')}
                onDragOver={(e) => {
                  if (taskDragOver(e)) setDragOver(key);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver((cur) => (cur === key ? null : cur))}
                onDrop={(e) => {
                  setDragOver(null);
                  if (copyOnDrop(e, { project_id: id, section_id: s?.id ?? null, rows: list })) return;
                  const tid = e.dataTransfer.getData('text/x-task');
                  if (tid) store.updateTask(tid, { section_id: s?.id ?? null });
                }}
              >
                <div className="section-h">
                  <h2 className="title">
                    <bdi>{s ? s.name : t('noSection')}</bdi> <span className="cnt">{list.length || ''}</span>
                  </h2>
                </div>
                {list.map((x) => (
                  <div key={x.id} className="card" data-id={x.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/x-task', x.id)}>
                    <TaskItem task={x} nested={false} />
                  </div>
                ))}
                <AddTaskRow defaults={{ project_id: id, section_id: s?.id ?? null }} />
              </div>
            );
          })}
          <div className="column">
            <SectionAdder projectId={id} board />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="view">
      {header}
      {archivedNote}
      <QuickEntry defaults={{ project_id: id }} />
      {subList}
      {/* Tasks outside any section get their block (and its "Add task") only when there are some,
          or when there are no sections at all; otherwise each section's own row is the way in. */}
      {(inSection(null).length > 0 || !sections.length) && (
        <SectionBlock section={null} tasks={inSection(null)} projectId={id} manual={pref.by === 'manual'} />
      )}
      {!open.length && !sections.length && <Empty title={t('projectEmpty')} hint={t('projectEmptyHint')} />}
      <SectionAdder projectId={id} />
      {sections.map((s) => (
        <div key={s.id}>
          <SectionBlock section={s} tasks={inSection(s.id)} projectId={id} manual={pref.by === 'manual'} />
          <SectionAdder projectId={id} />
        </div>
      ))}
      {/* Touch screens have no hover, so the in-between adders are hidden there and this one is shown. */}
      <div className="touch-only" style={{ marginBottom: 16 }}>
        <SectionAdder projectId={id} board />
      </div>
      <DoneGroup tasks={done} openKey={id} open={!!store.showCompleted[id]} />
    </div>
  );
}

// ---------------------------------------------------------------- labels

export function LabelView({ id }: { id: string }) {
  const store = useSlice('labels', 'projects', 'set', 'sortOf', 'sortPrefs', 'tasks');
  const label = store.labels.find((l) => l.id === id);
  const pref = store.sortOf('label:' + id);
  const list = sortTasks(
    liveTasks(store.tasks, store.projects).filter((x) => x.labels?.includes(id)),
    pref,
  );
  return (
    <div className="view">
      <Header title={label ? label.name : t('labels')} kind={t('label')} sub={pref.by !== 'manual' && <SortNote sortKey={'label:' + id} />}>
        <ViewMenu sortKey={'label:' + id} />
        {label && (
          <button className="icon-btn" aria-label={t('editLabel')} onClick={() => store.set({ labelDialog: { mode: 'edit', id } })}>
            <Icon name="edit" size={18} />
          </button>
        )}
      </Header>
      <QuickEntry defaults={{ labels: [id] }} />
      <TaskGroup label={label?.name}>
        {list.map((x) => (
          <TaskItem key={x.id} task={x} showProject nested={false} />
        ))}
      </TaskGroup>
      {!list.length && <Empty title={t('noTasks')} />}
    </div>
  );
}

export function FiltersView() {
  const store = useSlice('deleteLabel', 'go', 'labels', 'projects', 'set', 'tasks');
  const [menu, setMenu] = useState<{ a: Anchor; id: string } | null>(null);
  const open = liveTasks(store.tasks, store.projects);
  const labels = [...store.labels].sort(byPos);
  return (
    <div className="view">
      <Header title={t('filtersLabels')} />
      <div className="section">
        <div className="section-h" style={{ marginLeft: 0 }}>
          <h2 className="title">{t('labels')}</h2>
          <button className="icon-btn sm" aria-label={t('addLabel')} onClick={() => store.set({ labelDialog: { mode: 'new' } })}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        {labels.map((l) => (
          <div key={l.id} className="lrow" onClick={() => store.go({ kind: 'label', id: l.id })}>
            <span style={{ color: l.color, display: 'inline-grid' }}>
              <Icon name="tag" size={18} />
            </span>
            <button className="n">{l.name}</button>
            <span style={{ color: 'var(--text-3)', fontSize: '0.75rem' }}>{open.filter((x) => x.labels?.includes(l.id)).length || ''}</span>
            <span className="acts">
              <button
                className="icon-btn sm"
                aria-label={t('labelActions')}
                aria-haspopup="menu"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu({ a: anchorOf(e), id: l.id });
                }}
              >
                <Icon name="dots" size={16} />
              </button>
            </span>
          </div>
        ))}
        {!labels.length && <Empty title={t('noLabels')} hint={t('noLabelsHint')} />}
      </div>
      {menu && (
        <Menu
          anchor={menu.a}
          align="right"
          onClose={() => setMenu(null)}
          items={[
            { label: t('editLabel'), icon: <Icon name="edit" size={18} />, run: () => store.set({ labelDialog: { mode: 'edit', id: menu.id } }) },
            {
              label: t('delete'),
              danger: true,
              icon: <Icon name="trash" size={18} />,
              run: async () => {
                const l = store.labels.find((x) => x.id === menu.id);
                if (l && (await confirmAsk(t('deleteLabelQ', { name: l.name }), t('delete')))) store.deleteLabel(l.id);
              },
            },
          ]}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- completed

export function CompletedView() {
  const all = useStore((s) => s.tasks);
  const done = all.filter((x) => x.completed_at && !x.skipped).sort((a, b) => b.completed_at! - a.completed_at!);
  const groups = new Map<string, Task[]>();
  for (const x of done.slice(0, 500)) {
    const d = ymd(new Date(x.completed_at!));
    groups.set(d, [...(groups.get(d) ?? []), x]);
  }
  return (
    <div className="view">
      <Header title={t('completed')} />
      {[...groups].map(([d, list]) => (
        <div className="section" key={d}>
          <div className="section-h" style={{ marginLeft: 0 }}>
            <h2 className="title">{dayHeading(d)}</h2>
          </div>
          <TaskGroup label={dayHeading(d)}>
            {list.map((x) => (
              <TaskItem key={x.id} task={x} showProject nested={false} />
            ))}
          </TaskGroup>
        </div>
      ))}
      {!done.length && <Empty title={t('noTasks')} />}
    </div>
  );
}

// ---------------------------------------------------------------- search

export function SearchView({ q }: { q: string }) {
  const store = useSlice('go', 'projects', 'tasks');
  const [text, setText] = useState(q);
  const needle = text.trim().toLowerCase();
  const results = needle
    ? store.tasks
        .filter((x) => !x.skipped && (x.title.toLowerCase().includes(needle) || x.description?.toLowerCase().includes(needle)))
        .sort((a, b) => (a.completed_at ? 1 : 0) - (b.completed_at ? 1 : 0) || byPos(a, b))
        .slice(0, 200)
    : [];
  const projects = needle ? store.projects.filter((p) => p.name.toLowerCase().includes(needle)) : [];
  return (
    <div className="view">
      <Header title={t('search')} />
      <label className="search-field">
        <Icon name="search" size={18} />
        <input
          autoFocus={window.innerWidth >= 768}
          type="search"
          placeholder={t('searchPlaceholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            history.replaceState(null, '', '#/search/' + encodeURIComponent(e.target.value));
          }}
        />
      </label>
      {projects.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
        </button>
      ))}
      {results.length > 0 && (
        <TaskGroup>
          {results.map((x) => (
            <TaskItem key={x.id} task={x} showProject nested={false} />
          ))}
        </TaskGroup>
      )}
      {!needle && <p className="search-hint">{t('searchHint')}</p>}
      {needle && !results.length && !projects.length && <Empty title={t('noResults')} />}
    </div>
  );
}
