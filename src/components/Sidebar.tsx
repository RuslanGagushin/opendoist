import { useState } from 'react';
import type { Project } from '../api/types';
import { t } from '../lib/i18n';
import { todayYmd } from '../lib/dates';
import { byPos, openTasks, useStore } from '../store/store';
import { confirmAsk } from './Dialogs';
import { Icon, TodayIcon } from './Icon';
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
  const store = useStore();
  const [collapsed, toggle] = useCollapsed('p.' + p.id);
  const [menu, setMenu] = useState<Anchor>(null);
  const kids = store.projects.filter((x) => x.parent_id === p.id && !x.archived).sort(byPos);
  const count = openTasks(store.tasks).filter((x) => x.project_id === p.id && !x.parent_id).length;
  const active = store.view.kind === 'project' && store.view.id === p.id;
  return (
    <>
      <div
        className={'nav-item' + (active ? ' active' : '')}
        style={{ paddingLeft: 8 + depth * 18 }}
        role="button"
        tabIndex={0}
        onClick={() => store.go({ kind: 'project', id: p.id })}
        onKeyDown={(e) => e.key === 'Enter' && store.go({ kind: 'project', id: p.id })}
      >
        <span className="ico" style={{ color: p.color || '#808080' }}>
          <Icon name="hash" size={18} />
        </span>
        <span className="lbl">{p.name}</span>
        {kids.length > 0 && (
          <button
            className="collapser"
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
          onClick={(e) => {
            e.stopPropagation();
            setMenu(anchorOf(e));
          }}
        >
          <Icon name="dots" size={16} />
        </button>
      </div>
      {!collapsed && kids.map((k) => <ProjectRow key={k.id} p={k} depth={depth + 1} />)}
      <Menu
        anchor={menu}
        onClose={() => setMenu(null)}
        items={[
          { label: t('addProject'), icon: <Icon name="plus" size={18} />, run: () => store.set({ projectDialog: { mode: 'new', parentId: p.id } }) },
          { label: t('editProject'), icon: <Icon name="edit" size={18} />, run: () => store.set({ projectDialog: { mode: 'edit', id: p.id } }) },
          { sep: true },
          { label: t('archive'), icon: <Icon name="archive" size={18} />, run: () => store.updateProject(p.id, { archived: true }) },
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

export function Sidebar() {
  const store = useStore();
  const [projCollapsed, toggleProj] = useCollapsed('projects');
  const [userMenu, setUserMenu] = useState<Anchor>(null);
  const open = openTasks(store.tasks);
  const today = todayYmd();
  const inboxCount = open.filter((x) => !x.project_id && !x.parent_id).length;
  const todayCount = open.filter((x) => x.due && x.due.date <= today).length;
  const ids = new Set(store.projects.map((p) => p.id));
  const tops = store.projects.filter((p) => !p.archived && (!p.parent_id || !ids.has(p.parent_id))).sort(byPos);
  const v = store.view;
  const name = store.user?.name || store.user?.email || '';

  const Item = ({ kind, icon, label, count }: { kind: 'inbox' | 'today' | 'upcoming' | 'filters' | 'completed'; icon: React.ReactNode; label: string; count?: number }) => (
    <button className={'nav-item' + (v.kind === kind ? ' active' : '')} onClick={() => store.go({ kind })}>
      <span className="ico">{icon}</span>
      <span className="lbl">{label}</span>
      {!!count && <span className="cnt">{count}</span>}
    </button>
  );

  return (
    <>
      <div className={'sb-scrim' + (store.sidebarOpen ? ' on' : '')} onClick={() => store.set({ sidebarOpen: false })} />
      <aside className={'sidebar' + (store.sidebarOpen ? '' : ' closed')}>
        <div className="sb-top">
          <button className="sb-user" onClick={(e) => setUserMenu(anchorOf(e))}>
            <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
            <span className="n">{name}</span>
            <Icon name="chevronDown" size={14} />
          </button>
          <button
            className="icon-btn"
            style={{ position: 'relative' }}
            title={store.pending ? t('pendingSync', { n: store.pending }) : t('refresh')}
            onClick={() => store.refresh()}
          >
            <Icon name="refresh" size={20} />
            {store.pending > 0 && <span className="badge">{store.pending}</span>}
          </button>
          <button className="icon-btn" title="⌘/Ctrl+B" onClick={() => store.set({ sidebarOpen: false })}>
            <Icon name="sidebar" size={20} />
          </button>
        </div>
        <div className="sb-scroll">
          <button className="nav-item nav-add" onClick={() => store.set({ quickAdd: { open: true } })}>
            <span className="ico">
              <span>
                <Icon name="plus" size={16} />
              </span>
            </span>
            <span className="lbl">{t('addTask')}</span>
          </button>
          <button className={'nav-item' + (v.kind === 'search' ? ' active' : '')} onClick={() => store.go({ kind: 'search', q: '' })}>
            <span className="ico">
              <Icon name="search" size={20} />
            </span>
            <span className="lbl">{t('search')}</span>
          </button>
          <Item kind="inbox" icon={<Icon name="inbox" size={20} />} label={t('inbox')} count={inboxCount} />
          <Item kind="today" icon={<TodayIcon size={20} />} label={t('today')} count={todayCount} />
          <Item kind="upcoming" icon={<Icon name="upcoming" size={20} />} label={t('upcoming')} />
          <Item kind="filters" icon={<Icon name="grid" size={20} />} label={t('filtersLabels')} />
          <Item kind="completed" icon={<Icon name="checkCircle" size={20} />} label={t('completed')} />

          <div className="sb-group">
            <div className="sb-group-h">
              <span className="t">{t('myProjects')}</span>
              <span className="acts">
                <button className="icon-btn sm" title={t('addProject')} onClick={() => store.set({ projectDialog: { mode: 'new' } })}>
                  <Icon name="plus" size={16} />
                </button>
              </span>
              <button className="icon-btn sm" onClick={toggleProj}>
                <Icon name={projCollapsed ? 'chevronRight' : 'chevronDown'} size={16} />
              </button>
            </div>
            {!projCollapsed && tops.map((p) => <ProjectRow key={p.id} p={p} depth={0} />)}
          </div>
        </div>
      </aside>
      <Menu
        anchor={userMenu}
        onClose={() => setUserMenu(null)}
        items={[
          { label: t('settings'), icon: <Icon name="settings" size={18} />, run: () => store.set({ settingsOpen: true }) },
          { sep: true },
          { label: t('signOut'), icon: <Icon name="logout" size={18} />, run: () => store.signOut() },
        ]}
      />
    </>
  );
}
