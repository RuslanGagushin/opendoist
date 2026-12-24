import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { ColorField, Modal, Toasts } from '../../src/components/Dialogs';
import { PriorityPicker, ProjectPicker } from '../../src/components/Pickers';
import { Sidebar } from '../../src/components/Sidebar';
import { PALETTE } from '../../src/lib/colors';
import { useStore } from '../../src/store/store';
import { $, render, task } from './helpers';

const fire = (el: Element, type: string, init: object = {}) =>
  act(() => void el.dispatchEvent(Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), init)));

test("the sidebar's places keep the focus when a task changes and when one is opened", () => {
  useStore.setState({ sidebarOpen: true, view: { kind: 'today' }, tasks: [] });
  const remove = render(<Sidebar />);
  const [inbox, today] = document.querySelectorAll<HTMLButtonElement>('.sb-scroll > .nav-item');
  assert.equal(today.getAttribute('aria-current'), 'page');
  inbox.focus();
  act(() => useStore.setState({ tasks: [task({ id: 'new' })] }));
  assert.equal(document.activeElement, inbox);
  assert.match(inbox.textContent!, /1/);
  act(() => inbox.click());
  assert.equal(document.activeElement, inbox);
  assert.equal(inbox.getAttribute('aria-current'), 'page');
  assert.equal(today.getAttribute('aria-current'), null);
  remove();
});

test('a message waits while pointed at or focused, then goes; the one about storage stays', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const wait = (ms: number) => act(() => t.mock.timers.tick(ms));
  useStore.setState({ toasts: [] });
  const remove = render(
    <>
      <button id="from" />
      <Toasts />
    </>,
  );
  const say = () => act(() => useStore.getState().toast('Task completed', { label: 'Undo', run() {} }));

  say();
  wait(5_900);
  assert.ok($('.toast'));
  wait(200);
  assert.equal($('.toast'), null);

  say();
  fire($('.toast')!, 'pointerover');
  wait(60_000);
  assert.ok($('.toast'), 'stays under the pointer');
  fire($('.toast')!, 'pointerout');
  wait(6_000);
  assert.equal($('.toast'), null);

  say();
  act(() => $('#from')!.focus());
  act(() => $('.toast .a')!.focus());
  wait(60_000);
  assert.ok($('.toast'), 'stays while focused');
  act(() => $('.toast .a')!.click());
  assert.equal($('.toast'), null);
  assert.equal(document.activeElement, $('#from'), 'the focus goes back');

  act(() => useStore.setState({ toasts: [{ id: -1, text: 'Storage is full', stays: true }] }));
  wait(60_000);
  assert.ok($('.toast'));
  act(() => useStore.setState({ toasts: [] }));
  remove();
});

test('the palette is one Tab stop, and the arrows move the choice around it', () => {
  const Field = () => {
    const [c, set] = useState(PALETTE[0].hex);
    return <ColorField value={c} onChange={set} />;
  };
  const remove = render(<Field />);
  const stops = () => [...document.querySelectorAll<HTMLElement>('.swatches button')].filter((b) => b.tabIndex === 0);
  act(() => stops()[0].focus());
  for (const [key, i] of [['ArrowRight', 1], ['ArrowLeft', 0], ['ArrowLeft', PALETTE.length - 1], ['ArrowDown', 0]] as const) {
    fire(document.activeElement!, 'keydown', { key });
    assert.equal(document.activeElement!.getAttribute('aria-label'), PALETTE[i].name);
    assert.equal(document.activeElement!.getAttribute('aria-checked'), 'true');
    assert.deepEqual(stops(), [document.activeElement]);
  }
  remove();
});

test('pickers say what they pick and which choice is current', () => {
  const anchor = document.body.getBoundingClientRect();
  const chosen = () => [...document.querySelectorAll('.pop [aria-pressed=true]')].map((x) => x.textContent);
  let remove = render(<PriorityPicker anchor={anchor} onClose={() => {}} value={2} onChange={() => {}} />);
  assert.equal($('.pop')!.getAttribute('aria-label'), 'Priority');
  assert.deepEqual(chosen(), ['Priority 2']);
  remove();
  remove = render(<ProjectPicker anchor={anchor} onClose={() => {}} projectId={null} sectionId={null} onChange={() => {}} />);
  assert.equal($('.pop')!.getAttribute('aria-label'), 'Project');
  assert.equal($('.pop input')!.getAttribute('aria-label'), 'Project');
  assert.deepEqual(chosen(), ['Inbox']);
  remove();
});

test('Tab that slips out of a dialog, as in WebKit, lands on its next control', async () => {
  const shown = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'offsetParent')!;
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => document.body }); // jsdom has no layout
  const remove = render(
    <Modal title="Dialog" onClose={() => {}}>
      <input id="one" />
      <button id="skipped" tabIndex={-1} />
      <button id="two" />
      <button id="three" />
    </Modal>,
  );
  const tab = async (from: string, shiftKey: boolean) => {
    act(() => $(from)!.focus());
    fire($(from)!, 'keydown', { key: 'Tab', shiftKey });
    act(() => $(from)!.blur()); // the engine's own move: out of the dialog
    await act(() => new Promise((r) => setTimeout(r, 5)));
    return document.activeElement!.id;
  };
  assert.equal(await tab('#one', false), 'two');
  assert.equal(await tab('#two', true), 'one');
  remove();
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', shown);
});
