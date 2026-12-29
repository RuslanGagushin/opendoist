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

test('simple mode is off at first, always dark while on, and gives the chosen theme back', () => {
  const sent: unknown[] = [];
  Object.assign(window.otNative!, { setSettings: async (p: object) => (sent.push(p), true) });
  assert.equal(useStore.getState().simple, false);
  const remove = render(<Theme />);
  act(() => useStore.getState().setTheme('light'));
  assert.equal(root.dataset.mode, undefined);

  act(() => useStore.getState().setSimple(true));
  assert.deepEqual([root.dataset.theme, root.dataset.mode], ['dark', 'simple']);
  assert.deepEqual(sent.at(-1), { theme: 'dark' });
  assert.deepEqual([prefs().theme, prefs().simple], ['light', true]);

  // a sign-out keeps the look, as it keeps the theme
  act(() => useStore.getState().signOut());
  assert.deepEqual([root.dataset.mode, prefs().simple], ['simple', true]);

  act(() => useStore.getState().setSimple(false));
  assert.deepEqual([root.dataset.theme, root.dataset.mode], ['light', undefined]);
  assert.deepEqual(sent.at(-1), { theme: 'light' });
  assert.deepEqual([prefs().theme, prefs().simple], ['light', false]);
  remove();
});

test('the page takes the saved mode before the app is loaded', () => {
  const early = (saved: object) => {
    delete root.dataset.mode;
    localStorage.setItem('ot.prefs', JSON.stringify(saved));
    new Function(readFileSync('public/theme.js', 'utf8'))();
    return [root.dataset.theme, root.dataset.mode];
  };
  assert.deepEqual(early({ theme: 'light', simple: true }), ['dark', 'simple']);
  assert.deepEqual(early({ theme: 'light', simple: false }), ['light', undefined]);
  assert.deepEqual(early({ theme: 'dark' }), ['dark', undefined]);
});

test('Settings turns simple mode on and off; meanwhile the theme waits, disabled, and says why', () => {
  act(() => useStore.setState({ theme: 'light', settingsOpen: true }));
  const remove = render(<SettingsHost />);
  const box = $<HTMLInputElement>('input[aria-describedby=simple-mode-hint]')!;
  const radios = () => [...document.querySelectorAll<HTMLInputElement>('input[name=settings-theme]')];
  assert.equal(box.checked, false);
  assert.ok(radios().every((r) => !r.disabled));
  assert.equal($('#theme-hint'), null);

  act(() => box.click());
  assert.equal(useStore.getState().simple, true);
  assert.ok(radios().every((r) => r.disabled));
  assert.equal(radios().find((r) => r.checked)!.value, 'light');
  assert.match($('#theme-hint')!.textContent!, /always dark/);
  assert.equal($('[role=radiogroup]')!.getAttribute('aria-describedby'), 'theme-hint');

  act(() => box.click());
  assert.equal(useStore.getState().simple, false);
  assert.ok(radios().every((r) => !r.disabled));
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
