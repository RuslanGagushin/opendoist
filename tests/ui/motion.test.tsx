import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { act, useState, type TouchEvent } from 'react';
import { ConfirmHost, confirmAsk } from '../../src/components/Dialogs';
import { openLayers } from '../../src/components/Leave';
import { TaskGroup } from '../../src/components/TaskList';
import { handleBack } from '../../src/lib/back';
import { markLocalChange } from '../../src/lib/rowMotion';
import { swipeEnd, swipeMove, swipeStart } from '../../src/lib/rowSwipe';
import { $, render } from './helpers';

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
  document.querySelectorAll('.ghost').forEach((g) => g.remove());
});

const touch = (row: HTMLElement, x: number, y = 100) =>
  ({ currentTarget: row, touches: [{ clientX: x, clientY: y }], preventDefault() {} }) as unknown as TouchEvent<HTMLElement>;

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
  const ghost = $('.ghost')!;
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
