import { useEffect } from 'react';
import { ConfirmHost, LabelDialogHost, ProjectDialogHost, SettingsHost, Toasts } from './components/Dialogs';
import { Icon } from './components/Icon';
import { BrowseView, Sidebar } from './components/Sidebar';
import { TodayIcon } from './components/Icon';
import { todayYmd } from './lib/dates';
import { useChrome } from './store/chrome';
import { QuickAdd, TaskDetail } from './components/TaskDetail';
import { t } from './lib/i18n';
import { openTasks, useStore, viewFromHash, type View } from './store/store';
import { Login } from './views/Login';
import { CompletedView, FiltersView, InboxView, LabelView, ProjectView, SearchView, TodayView, UpcomingView } from './views/Views';

function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#19191b' : '#ffffff');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

function useShortcuts() {
  useEffect(() => {
    let g = false;
    const h = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        s.set({ sidebarOpen: !s.sidebarOpen });
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.scrim, .pop')) return;
      if (g) {
        g = false;
        const map: Record<string, Parameters<typeof s.go>[0]> = {
          i: { kind: 'inbox' },
          t: { kind: 'today' },
          u: { kind: 'upcoming' },
          v: { kind: 'filters' },
        };
        if (map[e.key]) s.go(map[e.key]);
        return;
      }
      if (e.key === 'q' || e.key === 'a') {
        e.preventDefault();
        s.set({ quickAdd: { open: true } });
      } else if (e.key === '/' || e.key === 'f') {
        e.preventDefault();
        s.go({ kind: 'search', q: '' });
      } else if (e.key === 'm') {
        s.set({ sidebarOpen: !s.sidebarOpen });
      } else if (e.key === 'g') {
        g = true;
        setTimeout(() => (g = false), 1500);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
}

function useResponsiveSidebar() {
  useEffect(() => {
    let wide = window.innerWidth >= 768;
    const h = () => {
      const w = window.innerWidth >= 768;
      if (w !== wide) useStore.getState().set({ sidebarOpen: w });
      wide = w;
    };
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
}

function useSync() {
  const token = useStore((s) => s.token);
  useEffect(() => {
    if (!token) return;
    const s = useStore.getState();
    s.refresh();
    // Every 30 s on screen; every 5 min while hidden (e.g. in the tray), so reminders
    // added on another device still reach this one.
    let tick = 0;
    const iv = setInterval(() => {
      tick++;
      if (!document.hidden || tick % 10 === 0) useStore.getState().refresh();
    }, 30_000);
    const vis = () => !document.hidden && useStore.getState().refresh();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', vis);
    const pop = () => useStore.setState({ view: viewFromHash() });
    window.addEventListener('popstate', pop);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('online', vis);
      window.removeEventListener('popstate', pop);
    };
  }, [token]);
}

function CurrentView() {
  const v = useStore((s) => s.view);
  switch (v.kind) {
    case 'inbox':
      return <InboxView />;
    case 'today':
      return <TodayView />;
    case 'upcoming':
      return <UpcomingView />;
    case 'filters':
      return <FiltersView />;
    case 'completed':
      return <CompletedView />;
    case 'browse':
      return <BrowseView />;
    case 'search':
      return <SearchView q={v.q} />;
    case 'project':
      return <ProjectView key={v.id} id={v.id} />;
    case 'label':
      return <LabelView key={v.id} id={v.id} />;
  }
}

/** Phone navigation, as in Todoist's mobile app: the main lists one tap away, everything else under Browse. */
function TabBar() {
  const v = useStore((s) => s.view);
  const go = useStore((s) => s.go);
  const tasks = useStore((s) => s.tasks);
  const today = todayYmd();
  const todayCount = openTasks(tasks).filter((x) => x.due && x.due.date <= today && !x.parent_id).length;
  const inBrowse = v.kind === 'browse' || v.kind === 'project' || v.kind === 'label' || v.kind === 'filters' || v.kind === 'completed';
  const tab = (kind: View['kind'], icon: React.ReactNode, label: string, on: boolean, badge?: number) => (
    <button className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => go(kind === 'search' ? { kind, q: '' } : ({ kind } as View))}>
      {icon}
      {label}
      {!!badge && <span className="tb-badge">{badge > 99 ? '99+' : badge}</span>}
    </button>
  );
  return (
    <nav className="tabbar">
      {tab('inbox', <Icon name="inbox" size={24} />, t('inbox'), v.kind === 'inbox')}
      {tab('today', <TodayIcon size={24} />, t('today'), v.kind === 'today', todayCount)}
      {tab('upcoming', <Icon name="upcoming" size={24} />, t('upcoming'), v.kind === 'upcoming')}
      {tab('search', <Icon name="search" size={24} />, t('search'), v.kind === 'search')}
      {tab('browse', <Icon name="grid" size={24} />, t('browse'), inBrowse)}
    </nav>
  );
}

function TopBar() {
  const set = useStore((s) => s.set);
  const view = useStore((s) => s.view);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const { title, condensed } = useChrome();
  // Each list opens at its top, not at the scroll position of the previous one.
  useEffect(() => {
    document.querySelector('.content')?.scrollTo(0, 0);
  }, [view]);
  const phone = window.innerWidth < 768;
  // On a phone, a list opened from Browse gets a way back to it.
  const back = phone && (view.kind === 'project' || view.kind === 'label' || view.kind === 'filters' || view.kind === 'completed');
  return (
    <div className={'topbar' + (condensed ? ' condensed' : '')}>
      {back ? (
        <button className="icon-btn" onClick={() => (history.length > 1 ? history.back() : useStore.getState().go({ kind: 'browse' }))} aria-label={t('browse')}>
          <Icon name="chevronLeft" size={22} />
        </button>
      ) : (
        !sidebarOpen &&
        !phone && (
          <button className="icon-btn" onClick={() => set({ sidebarOpen: true })} aria-label="menu">
            <Icon name="sidebar" size={20} />
          </button>
        )
      )}
      <span className="ttl" aria-hidden={!condensed}>
        {title}
      </span>
      <span className="sp" />
    </div>
  );
}

export function App() {
  useTheme();
  useShortcuts();
  useSync();
  useResponsiveSidebar();
  const token = useStore((s) => s.token);
  const offline = useStore((s) => s.offline);
  const pending = useStore((s) => s.pending);
  const set = useStore((s) => s.set);

  if (!token)
    return (
      <>
        <Login />
        <ConfirmHost />
      </>
    );

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {offline && <div className="banner">{pending ? t('offlinePending', { n: pending }) : t('offline')}</div>}
        <TopBar />
        <div className="content">
          <CurrentView />
        </div>
      </main>
      <TabBar />
      <button className="fab" aria-label={t('addTask')} onClick={() => set({ quickAdd: { open: true } })}>
        <Icon name="plus" size={28} />
      </button>
      <QuickAdd />
      <TaskDetail />
      <ProjectDialogHost />
      <LabelDialogHost />
      <SettingsHost />
      <ConfirmHost />
      <Toasts />
    </div>
  );
}
