import { PanelGrip } from './components/PanelGrip';
import { useLayout } from './store/layout';
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { confirmAsk, ConfirmHost, LabelDialogHost, ProjectDialogHost, SettingsHost, Toasts } from './components/Dialogs';
import { PlanDialogsHost } from './components/PlanDialogs';
import { Icon } from './components/Icon';
import { BrowseView, Sidebar } from './components/Sidebar';
import { lastSyncedLabel } from './lib/dates';
import { useChrome } from './store/chrome';
import { QuickAdd, TaskDetail } from './components/TaskDetail';
import { BulkBar, ShortcutsHost } from './components/Keyboard';
import { siblingTitle } from './components/TaskParts';
import { t, tn } from './lib/i18n';
import { deviceId, navDepth, useStore, viewFromHash, type View } from './store/store';
import { startLive } from './lib/live';
import { setSystemBars } from './lib/widget';
import { Login } from './views/Login';
import { CompletedView } from './views/Completed';
import { InboxView } from './views/Inbox';
import { FiltersView, LabelView } from './views/Labels';
import { ProjectView } from './views/Project';
import { SearchView } from './views/Search';
import { TodayView } from './views/Today';
import { UpcomingView } from './views/Upcoming';
import { CalendarView } from './views/Calendar';

function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      const bg = dark ? '#0f0f12' : '#f5f5f7';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
      // Android's WebView ignores theme-color: the status and navigation bars are set natively.
      setSystemBars(dark, bg);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

function useShortcuts() {
  const characterShortcuts = useStore((s) => s.characterShortcuts);
  useEffect(() => {
    let goUntil = 0;
    const h = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (!s.token || e.defaultPrevented || e.isComposing) return;
      // A key sent to the window or document has no element target.
      const el = e.target instanceof Element ? e.target : document.body;
      const typing = el.closest('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        s.set({ sidebarOpen: !s.sidebarOpen });
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.scrim, .pop')) return;
      if (e.key === 'Escape' && s.selected.size) {
        s.set({ selected: new Set() });
        return;
      }
      if (!characterShortcuts && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (Date.now() < goUntil) {
        goUntil = 0;
        const map: Record<string, Parameters<typeof s.go>[0]> = {
          i: { kind: 'inbox' },
          t: { kind: 'today' },
          u: { kind: 'upcoming' },
          v: { kind: 'filters' },
          c: { kind: 'calendar' },
          d: { kind: 'completed' },
        };
        if (map[e.key]) s.go(map[e.key]);
        return;
      }
      if (e.key === 'q' || e.key === 'a') {
        e.preventDefault();
        s.set({ quickAdd: { open: true } });
      } else if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        // "?" (Shift+/ on most layouts, reported as "/" by some keyboards)
        e.preventDefault();
        s.set({ shortcutsOpen: true });
      } else if (e.key === '/' || e.key === 'f') {
        e.preventDefault();
        s.go({ kind: 'search', q: '' });
      } else if (e.key === 'm') {
        s.set({ sidebarOpen: !s.sidebarOpen });
      } else if (e.key === 'g') {
        goUntil = Date.now() + 1500;
      } else if (!el.closest('.task')) {
        // Into the list from anywhere outside it: J or ↓ takes the first task, K or ↑ the last.
        // The arrows only when nothing else has focus, so they still scroll and work in menus.
        const free = el === document.body;
        const down = e.key === 'j' || (e.key === 'ArrowDown' && free);
        const up = e.key === 'k' || (e.key === 'ArrowUp' && free);
        if (!down && !up) return;
        const first = siblingTitle(null, down ? 1 : -1);
        if (!first) return;
        e.preventDefault();
        first.focus();
        first.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [characterShortcuts]);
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
    // Start from the cached cursor and reload through REST if the log is unavailable.
    void useStore.getState().pull({ onStartup: true });
    const pull = () => void useStore.getState().pull();
    // The live channel wakes this device as soon as another one changes something; where it
    // cannot be opened (Android) or while it is down, polling keeps the lists current.
    const stopLive = startLive(() => useStore.getState().client().liveRequest(deviceId()), {
      onUp: () => (useStore.setState({ live: true }), pull()),
      onCursor: pull,
      onDown: () => useStore.setState({ live: false }),
      onUnauthorized: () => useStore.setState({ live: false }),
    });
    // Every 30 s on screen without the channel; every 5 min with it, or while hidden (e.g. in
    // the tray), so reminders added on another device still reach this one.
    let tick = 0;
    const iv = setInterval(() => {
      tick++;
      const st = useStore.getState();
      if ((!document.hidden && (!st.live || st.offline)) || tick % 10 === 0) pull();
    }, 30_000);
    const resume = () => {
      stopLive?.reconnect(); // its onUp pulls too once the stream is back
      pull();
    };
    const vis = () => !document.hidden && resume();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', resume);
    // The Android WebView does not reliably fire visibilitychange when the app comes back.
    let stopApp: (() => void) | null = null;
    let gone = false;
    if (Capacitor.isNativePlatform())
      void import('@capacitor/app').then(({ App }) =>
        App.addListener('appStateChange', (st) => st.isActive && resume()).then((h) => {
          if (gone) void h.remove();
          else stopApp = () => void h.remove();
        }),
      );
    const pop = () => useStore.setState({ view: viewFromHash(), detailTaskId:null, selected: new Set() });
    window.addEventListener('popstate', pop);
    return () => {
      gone = true;
      stopApp?.();
      stopLive?.();
      useStore.setState({ live: false });
      clearInterval(iv);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('online', resume);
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
    case 'calendar':
      return <CalendarView />;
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

type Tab = 'today' | 'upcoming' | 'calendar' | 'browse';

/** Which phone tab a place belongs to: Today, Upcoming, Calendar, or Lists (Inbox, projects and the rest). */
export function tabOf(kind: View['kind']): Tab {
  if (kind === 'upcoming') return 'upcoming';
  if (kind === 'calendar') return 'calendar';
  if (kind === 'today' || kind === 'search') return 'today';
  return 'browse';
}

/** The places the phone's tabs open: with nothing above them, they carry no back button. */
const TAB_ROOTS: View['kind'][] = ['today', 'upcoming', 'calendar', 'browse'];

/** Phone navigation: four tabs, the current one's icon on a soft accent pill. */
function TabBar() {
  const v = useStore((s) => s.view);
  const go = useStore((s) => s.go);
  const on = tabOf(v.kind);
  const tab = (kind: Tab, icon: string, label: string) => (
    <button className={on === kind ? 'on' : ''} aria-current={on === kind ? 'page' : undefined} onClick={() => go({ kind })}>
      <span className="tb-pill">
        <Icon name={icon} size={24} />
      </span>
      <span className="tb-l">{label}</span>
    </button>
  );
  return (
    <nav className="tabbar" aria-label={t('menu')}>
      {tab('today', 'sun', t('today'))}
      {tab('upcoming', 'upcoming', t('upcoming'))}
      {tab('calendar', 'calendar', t('calendar'))}
      {tab('browse', 'list', t('lists'))}
    </nav>
  );
}

/**
 * The phone's add button. It steps aside while a list scrolls down, so it never sits on the
 * row being read, and comes back on the way up or at the end of the list.
 */
function Fab() {
  const set = useStore((s) => s.set);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const last = new WeakMap<Element, number>();
    const onScroll = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement)) return;
      const prev = last.get(el) ?? el.scrollTop;
      last.set(el, el.scrollTop);
      const delta = el.scrollTop - prev;
      if (Math.abs(delta) < 6) return;
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
      setAway(delta > 0 && el.scrollTop > 48 && !atEnd);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);
  return (
    <button className={'fab' + (away ? ' away' : '')} aria-label={t('addTask')} onClick={() => set({ quickAdd: { open: true } })}>
      <Icon name="plus" size={28} />
    </button>
  );
}

/** Phone layout (under 768 px wide), following window resizes. */
function usePhone() {
  const [phone, setPhone] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const h = () => setPhone(window.innerWidth < 768);
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  return phone;
}

/** The tab's own name, for a back button that leads to it. */
const tabName = { today: 'today', upcoming: 'upcoming', calendar: 'calendar', browse: 'lists' } as const;

/** Back: through the app's own history, or with none to the tab the place belongs to. */
function goBack() {
  if (navDepth() > 0) history.back();
  else useStore.getState().go({ kind: tabOf(useStore.getState().view.kind) });
}

function TopBar() {
  const view = useStore((s) => s.view);
  const { title, condensed } = useChrome();
  const phone = usePhone();
  // Each list opens at its top, not at the scroll position of the previous one.
  useEffect(() => {
    document.querySelector('.content')?.scrollTo(0, 0);
  }, [view]);
  // Desktop: no bar at all. Search, back and forward live in the sidebar's head,
  // the sidebar's own toggle in the list's head when it is closed.
  if (!phone) return null;
  // On a phone, every place but the tabs' own gets a way back.
  const back = !TAB_ROOTS.includes(view.kind);
  return (
    // With nothing to go back to, the bar holds only the condensed title: it floats over
    // the list, invisible until the large title scrolls away, instead of taking a blank strip.
    <div className={'topbar' + (condensed ? ' condensed' : '') + (!back ? ' float' : '')}>
      {back && (
        <button className="back-btn" onClick={goBack}>
          <Icon name="chevronLeft" size={22} />
          {navDepth() > 0 ? t('back') : t(tabName[tabOf(view.kind)])}
        </button>
      )}
      <span className="ttl" aria-hidden={!condensed}>
        {title}
      </span>
      <span className="sp" />
    </div>
  );
}

/** While the server can't be reached: what that means for your changes, how fresh the data is, and a way to retry now. */
export function OfflineBanner() {
  const offline = useStore((s) => s.offline);
  const pending = useStore((s) => s.pending);
  const syncedAt = useStore((s) => s.syncedAt);
  const refresh = useStore((s) => s.refresh);
  const [expanded, expand] = useState(false);
  const stuck = useStore((s) => s.stuck);
  const phone = usePhone();
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    try {
      await refresh();
    } finally {
      setTrying(false);
    }
  };
  if (stuck)
    return (
      <div className="banner">
        <span className="msg" role="status">
          {tn('stuckChange', pending, { name: stuck.text })}
        </span>
        <button
          className="retry"
          onClick={async () => {
            if (await confirmAsk(t('stuckSkipQ', { name: stuck.text }), t('stuckSkip'))) await useStore.getState().skipStuck();
          }}
        >
          {t('stuckSkip')}
        </button>
      </div>
    );
  // The status text stays mounted so screen readers hear it when it changes.
  return (
    <div className="banner" hidden={!offline}>
      {phone && (
        <button className="offline-toggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {t('offlineShort')}
          {pending ? ' · ' + pending + ' pending' : ''}
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={14} />
        </button>
      )}
      <span className={phone && !expanded ? 'sr-only' : 'msg'} role="status">
        {offline ? (pending ? tn('offlinePending', pending) : t('offline')) : null}
      </span>
      {offline && (!phone || expanded) && syncedAt && <span className="when">{lastSyncedLabel(syncedAt)}</span>}
      {offline && (
        <button className="retry" onClick={retry} disabled={trying}>
          {trying ? t('connecting') : t('tryAgain')}
        </button>
      )}
    </div>
  );
}

export function App() {
  const sidebarWidth = useLayout(s => s.sidebarWidth);
  const panelWidth = useLayout(s => s.panelWidth);
  const density = useLayout(s => s.density);
  useTheme();
  useShortcuts();
  useSync();
  useResponsiveSidebar();
  const token = useStore((s) => s.token);

  if (!token)
    return (
      <>
        <Login />
        <ConfirmHost />
      </>
    );

  return (
    <div className="app" data-density={density} style={{ '--sidebar-width': sidebarWidth + 'px', '--panel-width': panelWidth + 'px' } as React.CSSProperties}>
      <Sidebar />
      <PanelGrip side="left" />
      <main className="main">
        <OfflineBanner />
        <TopBar />
        <div className="content">
          <CurrentView />
        </div>
        <BulkBar />
      </main>
      <TabBar />
      <Fab />
      <QuickAdd />
      <TaskDetail />
      <ProjectDialogHost />
      <LabelDialogHost />
      <PlanDialogsHost />
      <SettingsHost />
      <ShortcutsHost />
      <ConfirmHost />
      <Toasts />
    </div>
  );
}
