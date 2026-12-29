import { useEffect, useRef, useState } from 'react';
import type { Task } from '../api/types';
import { Icon } from '../components/Icon';
import { anchorOf, Menu, type Anchor, type MenuEntry } from '../components/Popover';
import { TaskList } from '../components/TaskList';
import { dayHeading, plannedLabel } from '../lib/dates';
import { t, tn, type Key } from '../lib/i18n';
import { MOD } from '../lib/platform';
import { type SortBy } from '../lib/sort';
import { useChrome } from '../store/chrome';
import { useStore, useSlice } from '../store/store';

export function Empty({ title, hint }: { title: string; hint?: string }) {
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
export function Header({
  title,
  kind = '',
  children,
  sub,
  aside,
  caption,
}: {
  title: React.ReactNode;
  kind?: string;
  children?: React.ReactNode;
  sub?: React.ReactNode;
  /** A quiet line right under the title phone heads ("Dec 2026"). */
  caption?: React.ReactNode;
  /** A quiet fact on the title's line, before the actions: Today's date. */
  aside?: React.ReactNode;
}) {
  const h1 = useRef<HTMLHeadingElement>(null);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const set = useStore((s) => s.set);
  const pending = useStore((s) => s.pending);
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
        {/* With the sidebar closed on a wide screen, its toggle leads the list's head. */}
        {!sidebarOpen && (
          <button className="icon-btn sb-open" onClick={() => set({ sidebarOpen: true })} title={t('openSidebar') + ` (${MOD}+B)`} aria-label={t('openSidebar')}>
            <Icon name="sidebar" size={18} />
          </button>
        )}
        {/* Every phone head leads with the menu button, which opens the sidebar. */}
        <button
          className="icon-btn round phone-only"
          style={{ position: 'relative' }}
          onClick={() => set({ sidebarOpen: true })}
          aria-label={t('menu') + (pending ? ' · ' + tn('pendingSync', pending) : '')}
          title={t('menu')}
        >
          <Icon name="menu" size={20} />
          {/* Changes not yet on the server show here too, as on the sidebar's foot. */}
          {pending > 0 && <span className="badge">{pending}</span>}
        </button>
        {caption ? (
          <div className="view-title">
            <h1 ref={h1}>{title}</h1>
            <span className="view-caption">{caption}</span>
          </div>
        ) : (
          <h1 ref={h1}>{title}</h1>
        )}
        {aside && <span className="view-aside">{aside}</span>}
        {children}
      </div>
      {sub && <div className="view-sub">{sub}</div>}
    </>
  );
}

export const SORTS: { by: SortBy; key: Key }[] = [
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
export function ViewMenu({
  sortKey,
  layoutKey,
  completedKey,
  manualLabel = 'sortManual',
  extra,
  label = 'view',
}: {
  sortKey: string;
  layoutKey?: string;
  completedKey?: string;
  manualLabel?: Key;
  /** The list's own actions, after the view's choices. */
  extra?: MenuEntry[];
  /** What the button is called, when the menu holds more than the view's choices. */
  label?: Key;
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
      <button
        className={'icon-btn view-menu' + (pref.by !== 'manual' ? ' active-sort' : '')}
        aria-label={t(label)}
        title={t(label)}
        aria-haspopup="menu"
        onClick={(e) => setAnchor(anchorOf(e))}
      >
        <Icon name="dots" size={18} />
      </button>
      <Menu anchor={anchor} align="right" onClose={() => setAnchor(null)} items={items} />
    </>
  );
}

/** "Sorted by Priority" under the title, with a reset, when a view is not in its default order. */
export function SortNote({ sortKey }: { sortKey: string }) {
  const store = useSlice('setSort', 'sortOf', 'sortPrefs');
  const pref = store.sortOf(sortKey);
  if (pref.by === 'manual') return null;
  const name = t(SORTS.find((o) => o.by === pref.by)!.key);
  return (
    <span className="sort-note">
      <Icon name={pref.dir === 'asc' ? 'chevronUp' : 'chevronDown'} size={14} />
      {t('sortedBy', { by: name })}
      <button className="icon-btn sm" title={t('resetSort')} aria-label={t('resetSort')} onClick={() => store.setSort(sortKey, { by: 'manual', dir: 'asc' })}>
        <Icon name="close" size={14} />
      </button>
    </span>
  );
}

export const byCompleted = (a: Task, b: Task) => (b.completed_at ?? 0) - (a.completed_at ?? 0);

/** The time a list's tasks are estimated at, beside its heading: "· 3h 20m planned". */
export function Planned({ tasks }: { tasks: Task[] }) {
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
export function DoneGroup({ tasks, openKey, open }: { tasks: Task[]; openKey: string; open: boolean }) {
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

/** The arrow before a heading that folds its list (simple mode's Today). */
export function FoldArrow({ name, shut, onFold }: { name: string; shut: boolean; onFold: () => void }) {
  return (
    <button className="collapser" aria-expanded={!shut} aria-label={(shut ? t('expand') : t('collapse')) + ' ' + name} onClick={onFold}>
      <Icon name={shut ? 'chevronRight' : 'chevronDown'} size={16} />
    </button>
  );
}

/** A day's heading: its name or date in bold, the rest after it in the quiet colour. */
export function DayTitle({ date }: { date: string }) {
  const [day, ...rest] = dayHeading(date).split(' · ');
  return (
    <>
      {day}
      {rest.length > 0 && <span className="day-rest"> · {rest.join(' · ')}</span>}
    </>
  );
}
