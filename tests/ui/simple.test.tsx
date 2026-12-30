import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { act } from 'react';
import { useTheme } from '../../src/App';
import { SettingsHost } from '../../src/components/Settings';
import { Sidebar } from '../../src/components/Sidebar';
import { StatusBar } from '../../src/components/StatusBar';
import { useStore } from '../../src/store/store';
import { $, render } from './helpers';

const root = document.documentElement;
const prefs = () => JSON.parse(localStorage.getItem('ot.prefs')!);
const Theme = () => (useTheme(), null);

/** Gives the system a light or dark look; `turn` changes it while the app runs. */
function system(dark: boolean) {
  const before = window.matchMedia;
  const heard = new Set<() => void>();
  const matchMedia = (query: string) => ({
    get matches() {
      return dark && query === '(prefers-color-scheme: dark)';
    },
    addEventListener: (_: string, cb: () => void) => heard.add(cb),
    removeEventListener: (_: string, cb: () => void) => heard.delete(cb),
  });
  // the app asks the window, theme.js the global
  window.matchMedia = globalThis.matchMedia = matchMedia as never;
  return {
    heard,
    turn(to: boolean) {
      dark = to;
      heard.forEach((cb) => cb());
    },
    restore: () => void (window.matchMedia = globalThis.matchMedia = before),
  };
}

const look = () => [root.dataset.theme, root.dataset.mode];

test('simple mode is off at first and keeps the chosen theme, light or dark', () => {
  const sent: unknown[] = [];
  Object.assign(window.otNative!, { setSettings: async (p: object) => (sent.push(p), true) });
  assert.equal(useStore.getState().simple, false);
  const remove = render(<Theme />);
  act(() => useStore.getState().setTheme('light'));
  assert.deepEqual(look(), ['light', undefined]);

  act(() => useStore.getState().setSimple(true));
  assert.deepEqual(look(), ['light', 'simple']);
  assert.deepEqual(sent.at(-1), { theme: 'light' });
  assert.deepEqual([prefs().theme, prefs().simple], ['light', true]);

  act(() => useStore.getState().setTheme('dark'));
  assert.deepEqual(look(), ['dark', 'simple']);
  assert.deepEqual(sent.at(-1), { theme: 'dark' });

  // a sign-out keeps the look, as it keeps the theme
  act(() => useStore.getState().signOut());
  assert.deepEqual([root.dataset.mode, prefs().simple], ['simple', true]);

  act(() => useStore.getState().setSimple(false));
  assert.deepEqual(look(), ['dark', undefined]);
  assert.deepEqual([prefs().theme, prefs().simple], ['dark', false]);
  remove();
});

test('simple mode follows the system, also when it changes', () => {
  const sent: unknown[] = [];
  Object.assign(window.otNative!, { setSettings: async (p: object) => (sent.push(p), true) });
  const sys = system(false);
  act(() => useStore.setState({ theme: 'system', simple: true }));
  const remove = render(<Theme />);
  assert.deepEqual(look(), ['light', 'simple']);
  assert.deepEqual(sent, [{ theme: 'system' }]);
  act(() => sys.turn(true));
  assert.deepEqual(look(), ['dark', 'simple']);
  act(() => sys.turn(false));
  assert.deepEqual(look(), ['light', 'simple']);

  // a chosen theme does not listen to the system
  act(() => useStore.getState().setTheme('light'));
  act(() => sys.turn(true));
  assert.deepEqual(look(), ['light', 'simple']);
  remove();
  assert.equal(sys.heard.size, 0);
  sys.restore();
  act(() => useStore.setState({ simple: false }));
});

test("the bars take simple mode's own background as it goes on and off", () => {
  const style = document.createElement('style');
  style.textContent = ":root { --lane: #111111 } [data-mode='simple'] { --lane: #222222 }";
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.append(style, meta);
  act(() => useStore.setState({ theme: 'light', simple: false }));
  const remove = render(<Theme />);
  assert.equal(meta.content, '#111111');
  act(() => useStore.getState().setSimple(true));
  assert.equal(meta.content, '#222222');
  act(() => useStore.getState().setSimple(false));
  assert.equal(meta.content, '#111111');
  remove();
  style.remove();
  meta.remove();
});

test('the page takes the saved theme and mode before the app is loaded', () => {
  const early = (saved: object) => {
    delete root.dataset.mode;
    delete root.dataset.theme;
    localStorage.setItem('ot.prefs', JSON.stringify(saved));
    new Function(readFileSync('public/theme.js', 'utf8'))();
    return look();
  };
  for (const dark of [false, true]) {
    const sys = system(dark);
    const its = dark ? 'dark' : 'light';
    for (const [simple, mode] of [[true, 'simple'], [false, undefined]] as const) {
      assert.deepEqual(early({ theme: 'light', simple }), ['light', mode]);
      assert.deepEqual(early({ theme: 'dark', simple }), ['dark', mode]);
      assert.deepEqual(early({ theme: 'system', simple }), [its, mode]);
      assert.deepEqual(early({ simple }), [its, mode]);
    }
    sys.restore();
  }
  delete root.dataset.mode;
});

test('Settings turns simple mode on and off, and the theme can be chosen in it', () => {
  act(() => useStore.setState({ theme: 'light', simple: false, settingsOpen: true }));
  const remove = render(
    <>
      <Theme />
      <SettingsHost />
    </>,
  );
  const box = $<HTMLInputElement>('input[aria-describedby=simple-mode-hint]')!;
  const radio = (theme: string) => $<HTMLInputElement>(`input[name=settings-theme][value=${theme}]`)!;
  assert.equal(box.checked, false);

  act(() => box.click());
  assert.equal(useStore.getState().simple, true);
  assert.ok(radio('light').checked);
  act(() => radio('dark').click());
  assert.ok(radio('dark').checked);
  assert.deepEqual([prefs().theme, prefs().simple], ['dark', true]);
  assert.deepEqual(look(), ['dark', 'simple']);
  act(() => radio('light').click());
  assert.deepEqual(look(), ['light', 'simple']);

  act(() => box.click());
  assert.equal(useStore.getState().simple, false);
  assert.deepEqual(look(), ['light', undefined]);
  act(() => useStore.setState({ settingsOpen: false }));
  remove();
});

test('the status bar says how the sync stands, in simple mode only', () => {
  act(() => useStore.setState({ simple: false, server: 'http://home.lan:4010', offline: false, pending: 0, view: { kind: 'today' } }));
  const remove = render(<StatusBar />);
  assert.equal($('.statusbar'), null);
  act(() => useStore.setState({ simple: true }));
  const sync = () => $('.statusbar .sync')!.textContent;
  assert.equal(sync(), 'synced · home.lan:4010');
  assert.equal($('.statusbar .waiting'), null);
  act(() => useStore.setState({ pending: 2 }));
  assert.equal(sync(), '2 pending · home.lan:4010');
  assert.ok($('.statusbar .waiting'));
  act(() => useStore.setState({ offline: true }));
  assert.equal(sync(), 'offline · 2 pending · home.lan:4010');
  act(() => useStore.setState({ pending: 0 }));
  assert.equal(sync(), 'offline · home.lan:4010');
  act(() => useStore.setState({ offline: false }));

  // the keys of the place, and none when single-key shortcuts are off
  const hints = () => $('.statusbar .hints')?.textContent;
  assert.match(hints()!, /J\/K move.*Space done.*E edit/);
  act(() => useStore.setState({ view: { kind: 'calendar' } }));
  assert.doesNotMatch(hints()!, /J\/K/);
  act(() => useStore.setState({ characterShortcuts: false }));
  assert.equal(hints(), undefined);
  act(() => useStore.setState({ characterShortcuts: true }));
  remove();
});

test("the status bar's name opens the same menu as the sidebar's foot", () => {
  act(() => useStore.setState({ simple: true, sidebarOpen: true, user: { id: 'u', name: 'Alex', email: 'a@b.c' } as never }));
  const remove = render(
    <>
      <Sidebar />
      <StatusBar />
    </>,
  );
  const items = (sel: string) => {
    act(() => $(sel)!.click());
    const labels = [...document.querySelectorAll('.pop [role=menuitem] .sp')].map((x) => x.textContent);
    act(() => void $('.pop-layer')!.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })));
    return labels;
  };
  assert.equal($('.statusbar .who')!.textContent, 'Alex');
  const menu = items('.statusbar .who');
  assert.ok(menu.includes('Settings') && menu.includes('Log out'));
  assert.deepEqual(menu, items('.sb-user'));

  act(() => $('.statusbar .who')!.click());
  act(() => [...document.querySelectorAll<HTMLElement>('.pop [role=menuitem]')].find((x) => /Settings/.test(x.textContent!))!.click());
  assert.equal(useStore.getState().settingsOpen, true);
  act(() => useStore.setState({ settingsOpen: false, simple: false }));
  remove();
});
