import { useEffect } from 'react';
import { ConfirmHost, LabelDialogHost, ProjectDialogHost, SettingsHost, Toasts } from './components/Dialogs';
import { Icon } from './components/Icon';
import { Sidebar } from './components/Sidebar';
import { QuickAdd, TaskDetail } from './components/TaskDetail';
import { t } from './lib/i18n';
import { useStore, viewFromHash } from './store/store';
import { Login } from './views/Login';
import { CompletedView, FiltersView, InboxView, LabelView, ProjectView, SearchView, TodayView, UpcomingView } from './views/Views';

function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#1e1e1e' : '#ffffff');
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
    case 'search':
      return <SearchView q={v.q} />;
    case 'project':
      return <ProjectView key={v.id} id={v.id} />;
    case 'label':
      return <LabelView key={v.id} id={v.id} />;
  }
}

export function App() {
  useTheme();
  useShortcuts();
  useSync();
  useResponsiveSidebar();
  const token = useStore((s) => s.token);
  const offline = useStore((s) => s.offline);
  const pending = useStore((s) => s.pending);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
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
        <div className="topbar">
          {!sidebarOpen && (
            <button className="icon-btn" onClick={() => set({ sidebarOpen: true })} aria-label="menu">
              <Icon name={window.innerWidth < 768 ? 'menu' : 'sidebar'} size={20} />
            </button>
          )}
          <span className="sp" />
        </div>
        <div className="content">
          <CurrentView />
        </div>
      </main>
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
