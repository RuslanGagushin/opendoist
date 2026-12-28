import { DEFAULT_COLOR } from '../lib/colors';
import { useEffect, useRef, useState } from 'react';
import { Header } from '../views/shared';
import type { Project } from '../api/types';
import { t, tn } from '../lib/i18n';
import { serverHost, todayYmd } from '../lib/dates';
import { projectDropProps, todayDropProps } from '../lib/taskDrag';
import { usePlanDialogs } from './PlanDialogs';
import { byPos, navDepth, openTasks, todayCount, useSlice } from '../store/store';
import { askSignOut, confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { anchorOf, Menu, type Anchor } from './Popover';

function useCollapsed(key: string): [boolean, () => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem('ot.c.' + key) === '1';
    } catch {
      return false;
    }
  });
  return [
    v,
    () => {
      setV(!v);
      try {
        localStorage.setItem('ot.c.' + key, v ? '0' : '1');
      } catch {}
    },
  ];
}

function ProjectRow({ p, depth }: { p: Project; depth: number }) {
  const store = useSlice('archiveProject', 'deleteProject', 'go', 'projects', 'set', 'tasks', 'view');
  const [collapsed, toggle] = useCollapsed('p.' + p.id);
  const [menu, setMenu] = useState<Anchor>(null);
  const kids = store.projects.filter((x) => x.parent_id === p.id && !x.archived).sort(byPos);
  const count = openTasks(store.tasks).filter((x) => x.project_id === p.id && !x.parent_id).length;
  const active = store.view.kind === 'project' && store.view.id === p.id;
  return (
    <>
      {/* The row is clickable as a whole; its keyboard handle is the name button inside
          (a click on it, by Enter or Space, reaches the row), next to the other buttons. */}
      <div
        className={'nav-item' + (active ? ' active' : '') + (p.archived ? ' archived' : '')}
        style={{ paddingLeft: 10 + depth * 18 }}
        onClick={() => store.go({ kind: 'project', id: p.id })}
        {...(p.archived ? {} : projectDropProps(p.id))}
      >
        <button className="nav-link" aria-current={active ? 'page' : undefined}>
          {p.archived ? (
            <span className="ico">
              <Icon name="archive" size={18} />
            </span>
          ) : (
            <span className="ico proj-dot" style={{ color: p.color || DEFAULT_COLOR }} />
          )}
          <bdi className="lbl">{p.name}</bdi>
        </button>
        {kids.length > 0 && (
          <button
            className="collapser"
            aria-expanded={!collapsed}
            aria-label={collapsed ? t('expand') : t('collapse')}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={14} />
          </button>
        )}
        {count > 0 && <span className="cnt hide-on-hover">{count}</span>}
        <button
          className="icon-btn sm more"
          aria-label={t('projectActions')}
          aria-haspopup="menu"
          onClick={(e) => {
            e.stopPropagation();
            setMenu(anchorOf(e));
          }}
        >
          <Icon name="dots" size={16} />
        </button>
      </div>
      {!collapsed && !p.archived && kids.map((k) => <ProjectRow key={k.id} p={k} depth={depth + 1} />)}
      <Menu
        anchor={menu}
        onClose={() => setMenu(null)}
        items={[
          ...(p.archived
            ? [{ label: t('unarchive'), icon: <Icon name="archive" size={18} />, run: () => void store.archiveProject(p.id, false) }]
            : [
                { label: t('addProject'), icon: <Icon name="plus" size={18} />, run: () => store.set({ projectDialog: { mode: 'new', parentId: p.id } }) },
                { label: t('editProject'), icon: <Icon name="edit" size={18} />, run: () => store.set({ projectDialog: { mode: 'edit', id: p.id } }) },
                { sep: true },
                { label: t('archive'), icon: <Icon name="archive" size={18} />, run: () => void store.archiveProject(p.id, true) },
              ]),
          {
            label: t('delete'),
            danger: true,
            icon: <Icon name="trash" size={18} />,
            run: async () => {
              if (await confirmAsk(t('deleteProjectQ', { name: p.name }), t('delete'))) store.deleteProject(p.id);
            },
          },
        ]}
      />
    </>
  );
}

function ProjectsGroup() {
  const store = useSlice('projects', 'set');
  const [projCollapsed, toggleProj] = useCollapsed('projects');
  const [archCollapsed, toggleArch] = useCollapsed('archived');
  const live = new Set(store.projects.filter((p) => !p.archived).map((p) => p.id));
  const tops = store.projects.filter((p) => !p.archived && (!p.parent_id || !live.has(p.parent_id))).sort(byPos);
  const archived = store.projects.filter((p) => p.archived).sort(byPos);
  return (
    <div className="sb-group">
      <div className="sb-group-h">
        <span className="t">{t('myProjects')}</span>
        <span className="acts">
          <button className="icon-btn sm" title={t('addProject')} aria-label={t('addProject')} onClick={() => store.set({ projectDialog: { mode: 'new' } })}>
            <Icon name="plus" size={16} />
          </button>
        </span>
        <button className="fold" aria-expanded={!projCollapsed} aria-label={projCollapsed ? t('expand') : t('collapse')} onClick={toggleProj}>
          <Icon name={projCollapsed ? 'chevronRight' : 'chevronDown'} size={14} />
        </button>
      </div>
      {!projCollapsed && tops.map((p) => <ProjectRow key={p.id} p={p} depth={0} />)}
      {archived.length > 0 && (
        <>
          <button className="nav-item archived-toggle" aria-expanded={!archCollapsed} onClick={toggleArch}>
            <span className="ico">
              <Icon name={archCollapsed ? 'chevronRight' : 'chevronDown'} size={14} />
            </span>
            <span className="lbl">{t('archivedProjects')}</span>
            <span className="cnt">{archived.length}</span>
          </button>
          {!archCollapsed && archived.map((p) => <ProjectRow key={p.id} p={p} depth={0} />)}
        </>
      )}
    </div>
  );
}

/** One list on the phone's Lists tab: a row with its icon, its name and its open tasks. */
type Tile = 'inbox' | 'labels' | 'done' | 'grey';

/** One row of Lists. `tile` is the colour behind its icon; a project's dot stands on a grey one. */
function ListCard({ icon, label, count, depth = 0, onClick, archived, tile }: { icon: React.ReactNode; label: string; count?: number; depth?: number; onClick: () => void; archived?: boolean; tile?: Tile }) {
  return (
    <button className={'list-card' + (archived ? ' archived' : '')} style={depth ? ({ '--depth': depth } as React.CSSProperties) : undefined} onClick={onClick}>
      <span className="ico" style={tile && ({ '--tile': `var(--tile-${tile})` } as React.CSSProperties)}>
        {icon}
      </span>
      <bdi className="lbl">{label}</bdi>
      {!!count && <span className="cnt">{count}</span>}
    </button>
  );
}

/** The phone's Lists tab: Inbox, every project and "Add project" on one card, Labels and Completed on the next. */
export function BrowseView() {
  const store = useSlice('go', 'projects', 'set', 'tasks');
  const [archCollapsed, toggleArch] = useCollapsed('archived');
  const open = openTasks(store.tasks);
  const countOf = (id: string | null) => open.filter((x) => (x.project_id ?? null) === id && !x.parent_id).length;
  const live = store.projects.filter((p) => !p.archived);
  const ids = new Set(live.map((p) => p.id));
  const tree: { p: Project; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const p of live.filter((x) => (parent ? x.parent_id === parent : !x.parent_id || !ids.has(x.parent_id))).sort(byPos)) {
      tree.push({ p, depth });
      walk(p.id, depth + 1);
    }
  };
  walk(null, 0);
  const archived = store.projects.filter((p) => p.archived).sort(byPos);
  const newList = () => store.set({ projectDialog: { mode: 'new' } });
  const dot = (p: Project) => <span className="proj-dot" style={{ color: p.color || DEFAULT_COLOR }} />;
  return (
    <div className="view lists">
      {/* No "+" up here: "Add project" ends the first card, and the round + below adds a task. */}
      <Header title={t('lists')} />
      <div className="list-cards">
        <div className="list-group">
          <ListCard tile="inbox" icon={<Icon name="inbox" size={20} />} label={t('inbox')} count={countOf(null)} onClick={() => store.go({ kind: 'inbox' })} />
          {tree.map(({ p, depth }) => (
            <ListCard key={p.id} icon={dot(p)} label={p.name} count={countOf(p.id)} depth={depth} onClick={() => store.go({ kind: 'project', id: p.id })} />
          ))}
          <button className="list-card new" onClick={newList}>
            <span className="ico">
              <Icon name="plus" size={22} />
            </span>
            <span className="lbl">{t('addProject')}</span>
          </button>
        </div>
        {/* the sidebar's other places, so a phone reaches them from the tab as well */}
        <div className="list-group">
          <ListCard tile="labels" icon={<Icon name="tag" size={20} />} label={t('filtersLabels')} onClick={() => store.go({ kind: 'filters' })} />
          <ListCard tile="done" icon={<Icon name="checkCircle" size={20} />} label={t('completed')} onClick={() => store.go({ kind: 'completed' })} />
        </div>
        {archived.length > 0 && (
          <>
            <button className="list-fold" aria-expanded={!archCollapsed} onClick={toggleArch}>
              {t('archivedProjects')} <span className="cnt">{archived.length}</span>
              <Icon name={archCollapsed ? 'chevronRight' : 'chevronDown'} size={14} />
            </button>
            {!archCollapsed && (
              <div className="list-group">
                {archived.map((p) => (
                  <ListCard key={p.id} archived tile="grey" icon={<Icon name="archive" size={20} />} label={p.name} onClick={() => store.go({ kind: 'project', id: p.id })} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type Place = 'inbox' | 'today' | 'upcoming' | 'calendar' | 'filters' | 'completed';

/** One of the sidebar's own places. Kept outside Sidebar: declared inside, every render would
    make a new button in its stead, and the keyboard would lose its place. */
function NavItem({ kind, icon, label, count }: { kind: Place; icon: React.ReactNode; label: string; count?: number }) {
  const store = useSlice('go', 'view');
  const active = store.view.kind === kind;
  return (
    <button
      className={'nav-item' + (active ? ' active' : '')}
      aria-current={active ? 'page' : undefined}
      onClick={() => store.go({ kind })}
      {...(kind === 'inbox' ? projectDropProps(null) : kind === 'today' ? todayDropProps() : {})}
    >
      <span className="ico">{icon}</span>
      <span className="lbl">{label}</span>
      {!!count && <span className="cnt">{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const store = useSlice('characterShortcuts', 'go', 'offline', 'pending', 'projects', 'refresh', 'server', 'set', 'sidebarOpen', 'tasks', 'user', 'view');
  const asideRef = useRef<HTMLElement>(null);
  // A closed sidebar is off screen: take it out of the tab order and the accessibility tree.
  // (React 18 has no typed `inert` prop, so it is set on the element directly.)
  useEffect(() => {
    asideRef.current?.toggleAttribute('inert', !store.sidebarOpen);
  }, [store.sidebarOpen]);
  const [userMenu, setUserMenu] = useState<Anchor>(null);
  const host = serverHost(store.server);
  const open = openTasks(store.tasks);
  const today = todayYmd();
  const inboxCount = open.filter((x) => !x.project_id && !x.parent_id).length;
  const todayN = todayCount(store.tasks, store.projects, today);
  const v = store.view;
  const name = store.user?.name || store.user?.email || '';

  return (
    <>
      <div className={'sb-scrim' + (store.sidebarOpen ? ' on' : '')} onClick={() => store.set({ sidebarOpen: false })} />
      <aside ref={asideRef} className={'sidebar' + (store.sidebarOpen ? '' : ' closed')} aria-label={t('myProjects')}>
        <div className="sb-brand">
          <img src="./icon.png" alt="" />
          <span className="name">{t('appName')}</span>
          <button className="icon-btn sm nav-hist" onClick={() => history.back()} disabled={navDepth() === 0} aria-label={t('back')} title={t('back')}>
            <Icon name="chevronLeft" size={16} />
          </button>
          <button className="icon-btn sm nav-hist" onClick={() => history.forward()} aria-label={t('forward')} title={t('forward')}>
            <Icon name="chevronRight" size={16} />
          </button>
          <button className="icon-btn sm" title={t('closeSidebar') + ' (⌘/Ctrl+B)'} aria-label={t('closeSidebar')} onClick={() => store.set({ sidebarOpen: false })}>
            <Icon name="sidebar" size={16} />
          </button>
        </div>
        {/* Search: a grey field under the name; it opens the search list. */}
        <div className="sb-tools">
          <button className={'sb-search' + (v.kind === 'search' ? ' active' : '')} onClick={() => store.go({ kind: 'search', q: '' })}>
            <Icon name="search" size={16} />
            <span className="lbl">{t('search')}</span>
            {store.characterShortcuts && <kbd aria-hidden="true">/</kbd>}
          </button>
        </div>
        <div className="sb-scroll">
          <NavItem kind="inbox" icon={<Icon name="inbox" size={20} />} label={t('inbox')} count={inboxCount} />
          <NavItem kind="today" icon={<Icon name="sun" size={20} />} label={t('today')} count={todayN} />
          <NavItem kind="upcoming" icon={<Icon name="upcoming" size={20} />} label={t('upcoming')} />
          <NavItem kind="calendar" icon={<Icon name="calendar" size={20} />} label={t('calendar')} />
          <NavItem kind="filters" icon={<Icon name="tag" size={20} />} label={t('filtersLabels')} />
          <NavItem kind="completed" icon={<Icon name="checkCircle" size={20} />} label={t('completed')} />

          <ProjectsGroup />
        </div>
        <div className="sb-foot">
          <button className="sb-user" aria-haspopup="menu" onClick={(e) => setUserMenu(anchorOf(e))}>
            <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
            <span className="n">
              <b>{store.user?.name || name}</b>
              <small>
                <span className={'sync-dot' + (store.pending || store.offline ? ' pending' : '')} />
                <span className="st">{store.pending ? tn('pendingSync', store.pending) : store.offline ? t('offlineShort') : t('synced')}</span>
              </small>
              {/* Which server this account lives on: with several self-hosted servers, the one fact to check. */}
              {host && <small className="host">{host}</small>}
            </span>
            <Icon name="chevronsUpDown" size={16} className="chev" />
          </button>
        </div>
      </aside>
      <Menu
        anchor={userMenu}
        onClose={() => setUserMenu(null)}
        items={[
          { label: t('refresh'), icon: <Icon name="refresh" size={18} />, run: () => void store.refresh() },
          { label: t('away'), icon: <Icon name="plane" size={18} />, run: () => usePlanDialogs.setState({ away: true }) },
          { label: t('settings'), icon: <Icon name="settings" size={18} />, run: () => store.set({ settingsOpen: true }) },
          { label: t('shortcuts'), hint: store.characterShortcuts ? '?' : undefined, icon: <Icon name="keyboard" size={18} />, run: () => store.set({ shortcutsOpen: true }) },
          { sep: true },
          { label: t('signOut'), icon: <Icon name="logout" size={18} />, run: () => void askSignOut() },
        ]}
      />
    </>
  );
}
