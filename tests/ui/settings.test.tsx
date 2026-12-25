import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { SettingsHost } from '../../src/components/Settings';
import { focusClickedControls } from '../../src/lib/a11y';
import { useStore } from '../../src/store/store';
import { $, render } from './helpers';

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
const click = (sel: string) => act(() => $(sel)!.click());

test('a setting the system refuses says so and stays as it was', async () => {
  let background = true;
  let refuse = true;
  let asked = 0;
  Object.assign(window.otNative!, {
    getSettings: async () => ({ background, openAtLogin: false, notifications: 'denied', platform: 'macos' }),
    setSettings: async (p: { background?: boolean }) => {
      if (refuse) throw new Error('disk full');
      background = p.background ?? background;
      return true;
    },
    allowNotifications: async () => void asked++,
  });
  const remove = render(<SettingsHost />);
  act(() => useStore.setState({ settingsOpen: true }));
  await settle();
  const box = () => $<HTMLInputElement>('input[aria-describedby=background-run-hint]')!;
  const alert = () => $('.settings-error')!;
  assert.equal(alert().hidden, true);

  click('input[aria-describedby=background-run-hint]');
  await settle();
  assert.equal(box().checked, true);
  assert.match(alert().textContent!, /disk full/);

  refuse = false;
  click('input[aria-describedby=background-run-hint]');
  await settle();
  assert.equal(box().checked, false);
  assert.equal(alert().hidden, true);

  const allow = [...document.querySelectorAll('button')].find((b) => /Open System Settings/.test(b.textContent!))!;
  act(() => allow.click());
  await settle();
  assert.equal(asked, 1);
  act(() => useStore.setState({ settingsOpen: false }));
  remove();
});

test('a clicked button has the focus by the time the app hears of the click, as WebKit leaves it out', () => {
  focusClickedControls();
  let at: Element | null = null;
  const remove = render(<button onClick={() => (at = document.activeElement)}><span id="in">Open</span></button>);
  act(() => $('#in')!.click());
  assert.equal(at, $('button'));
  remove();
});
