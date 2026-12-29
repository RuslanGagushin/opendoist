import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { act, useState, type TouchEvent } from 'react';
import { ConfirmHost, confirmAsk } from '../../src/components/Dialogs';
import { openLayers } from '../../src/components/Leave';
import { Menu } from '../../src/components/Popover';
import { TaskGroup, TaskList } from '../../src/components/TaskList';
import { handleBack } from '../../src/lib/back';
import { markLocalChange } from '../../src/lib/rowMotion';
import { swipeEnd, swipeMove, swipeStart } from '../../src/lib/rowSwipe';
import { useStore } from '../../src/store/store';
import { $, render, task } from './helpers';

// jsdom has no Web Animations: count what would play.
const played: Element[] = [];
const animate = function (this: Element) {
  played.push(this);
  return { cancel() {}, id: '' } as unknown as Animation;
};
Object.assign(window.Element.prototype, { animate, getAnimations: () => [] });
let close = () => {};
afterEach(() => {
  close();
  close = () => {};
  played.length = 0;
  document.querySelectorAll('.leaving').forEach((g) => g.remove());
});

const touch = (row: HTMLElement, x: number, y = 100) =>
  ({ currentTarget: row, target: row, touches: [{ clientX: x, clientY: y }], preventDefault() {} }) as unknown as TouchEvent<HTMLElement>;

test('a swiped row follows the finger and acts only past the mark', () => {
  const row = document.createElement('div');
  const swipe = (...xs: number[]) => {
    swipeStart(touch(row, 200));
    xs.forEach((x) => swipeMove(touch(row, x)));
  };
  swipe(230, 260);
  assert.equal(row.style.transform, 'translateX(60px)');
  assert.equal(swipeEnd(touch(row, 260)), null, 'let go early');
  assert.equal(row.style.transform, '');
  swipe(230, 300);
  assert.equal(swipeEnd(touch(row, 300)), 'Complete');
  swipe(170, 100);
  assert.equal(swipeEnd(touch(row, 100)), 'Reschedule');
  swipe(300, 220);
  assert.equal(swipeEnd(touch(row, 220)), null, 'brought back');
  swipeStart(touch(row, 200));
  swipeMove(touch(row, 203, 130));
  swipeMove(touch(row, 320, 130));
  assert.equal(swipeEnd(touch(row, 320)), null, 'a scroll is not a swipe');
});

test('a closed dialog leaves a picture that is not a layer', async () => {
  close = render(<ConfirmHost />);
  let answer: Promise<boolean>;
  await act(async () => void (answer = confirmAsk('Delete?', 'Delete')));
  assert.equal(openLayers('.scrim .modal').length, 1);
  await act(async () => void handleBack());
  assert.equal(await answer!, false);
  const ghost = $('.leaving')!;
  assert.ok(ghost.querySelector('.modal'));
  assert.equal(ghost.querySelector('[id]'), null);
  assert.ok(ghost.hasAttribute('inert'));
  assert.equal(openLayers('.scrim, .modal').length, 0);
  assert.equal(handleBack(), false, 'Back does not stop at the picture');
});

test('rows move for a change made here, not for one from the server', () => {
  let set: (ids: string[]) => void = () => {};
  function List() {
    const [ids, setIds] = useState(['a', 'b']);
    set = setIds;
    return <TaskGroup>{ids.map((id) => <div key={id} className="task-wrap" id={id} />)}</TaskGroup>;
  }
  close = render(<List />);
  played.length = 0;
  act(() => set(['a', 'b', 'remote']));
  assert.equal(played.length, 0);
  act(() => {
    markLocalChange();
    set(['a', 'b', 'remote', 'mine']);
  });
  assert.deepEqual(played.map((el) => el.id), ['mine']);
});

test('a swipe whose touched element is gone lets the row go', async () => {
  const row = document.createElement('div');
  const chip = document.createElement('span'); // not on the page: React hears nothing from it
  const start = { ...touch(row, 200), target: chip } as TouchEvent<HTMLElement>;
  swipeStart(start);
  swipeMove(touch(row, 250));
  assert.notEqual(row.style.transform, '');
  chip.dispatchEvent(new window.Event('touchend'));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(row.style.transform, '');
});

test('a closed menu leaves with its own backdrop', async () => {
  close = render(<Menu anchor={document.body.getBoundingClientRect()} onClose={() => {}} items={[{ label: 'One' }]} />);
  await act(async () => close());
  close = () => {};
  const ghost = $('.leaving')!;
  assert.deepEqual([...ghost.children].map((el) => el.className.trim()), ['pop-layer', 'pop']);
});

test('rows slide from where they stood', () => {
  const real = window.Element.prototype.getBoundingClientRect;
  // Each row stands 40px under the one before it.
  window.Element.prototype.getBoundingClientRect = function () {
    const i = this.matches('.task-wrap') ? [...this.parentElement!.children].indexOf(this) : 0;
    return { top: i * 40, bottom: i * 40 + 40, left: 0, right: 0, width: 0, height: 40 } as DOMRect;
  };
  const moves: string[] = [];
  window.Element.prototype.animate = function (this: Element, frames: Keyframe[]) {
    if (String(frames[0].transform).includes('translateY')) moves.push(this.id + ' ' + frames[0].transform);
    return animate.call(this);
  } as typeof window.Element.prototype.animate;
  try {
    let set: (ids: string[]) => void = () => {};
    function List() {
      const [ids, setIds] = useState(['a', 'b', 'c']);
      set = setIds;
      return <TaskGroup>{ids.map((id) => <div key={id} className="task-wrap" id={id} />)}</TaskGroup>;
    }
    close = render(<List />);
    act(() => {
      markLocalChange();
      set(['b', 'c', 'a']);
    });
    assert.deepEqual(moves, ['b translateY(40px)', 'c translateY(40px)', 'a translateY(-80px)']);
  } finally {
    window.Element.prototype.getBoundingClientRect = real;
    Object.assign(window.Element.prototype, { animate });
  }
});

test('a new task keeps its row when the server names it, and can still be ticked by its first id', async () => {
  let answer: (item: unknown) => void = () => {};
  const client = { create: () => new Promise((r) => (answer = r)), patch: () => new Promise(() => {}), getOne: () => new Promise(() => {}) };
  useStore.setState({ token: 't', server: 'http://x', tasks: [], client: () => client as never });
  function Inbox() {
    return <TaskList tasks={useStore((s) => s.tasks).filter((x) => !x.completed_at)} />;
  }
  close = render(<Inbox />);
  await act(async () => void (await useStore.getState().addTask({ title: 'New' })));
  const row = $('.dnd-row')!;
  const tmp = row.dataset.id!;
  await act(async () => answer(task({ id: 'real', title: 'New' })));
  assert.equal($('.dnd-row')!.dataset.id, 'real');
  assert.equal($('.dnd-row'), row);
  await act(async () => void useStore.getState().toggleTask(tmp));
  assert.ok(useStore.getState().tasks.find((x) => x.id === 'real')!.completed_at);
});
