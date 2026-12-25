import type { TouchEvent } from 'react';
import { reducedMotion } from './motion';

/**
 * A phone's row swipe: the row follows the finger and draws the action in behind it (motion.css).
 * Past ARM the action is set, with a short buzz; let go earlier, or come back, and the row
 * only returns. One finger swipes one row, so the state is shared by all of them.
 */
type Action = 'Complete' | 'Reschedule';
const ARM = 84; // the action's word is whole by then
const EDGE = 22; // the system's own back gesture starts here

let at: { row: HTMLElement; x: number; y: number; dx: number; on: boolean } | null = null;
const settling = new WeakMap<HTMLElement, Animation>();

/** Past the mark the row gives way slower: there is nothing more to reach. */
const follow = (dx: number) => Math.sign(dx) * (Math.abs(dx) <= ARM ? Math.abs(dx) : ARM + (Math.abs(dx) - ARM) * 0.4);

const clear = (row: HTMLElement) => {
  delete row.dataset.swipe;
  delete row.dataset.armed;
};

/** The row goes back to its place; the action's pane stays on until it has. */
function settle(row: HTMLElement, dx: number) {
  row.style.transform = '';
  if (reducedMotion() || !row.animate) return clear(row);
  const back = row.animate([{ transform: `translateX(${follow(dx)}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  settling.set(row, back);
  back.onfinish = () => clear(row);
}

export function swipeStart(e: TouchEvent<HTMLElement>) {
  swipeCancel();
  const row = e.currentTarget;
  settling.get(row)?.cancel();
  clear(row);
  const { clientX: x, clientY: y } = e.touches[0];
  if (x <= EDGE || x >= innerWidth - EDGE) return;
  const mine = (at = { row, x, y, dx: 0, on: false });
  // A sync can take away the very element under the finger (a date, a label). Its events then no
  // longer reach React, only the element itself; after React's turn, a swipe still on is let go.
  const { target } = e;
  const up = () => {
    target.removeEventListener('touchend', up);
    target.removeEventListener('touchcancel', up);
    setTimeout(() => at === mine && swipeCancel(), 0);
  };
  target.addEventListener('touchend', up);
  target.addEventListener('touchcancel', up);
}

export function swipeMove(e: TouchEvent<HTMLElement>) {
  if (!at) return;
  // A second finger, or a long press that has lifted the row to reorder it.
  if (e.touches.length !== 1 || document.body.classList.contains('reordering')) return swipeCancel();
  const dx = e.touches[0].clientX - at.x;
  const dy = e.touches[0].clientY - at.y;
  if (!at.on) {
    if (Math.hypot(dx, dy) < 8) return;
    if (Math.abs(dy) >= Math.abs(dx)) return void (at = null); // a scroll
    at.on = true;
  }
  at.dx = dx;
  const { row } = at;
  row.style.transform = `translateX(${follow(dx)}px)`;
  row.dataset.swipe = (dx > 0 ? 'Complete' : 'Reschedule') satisfies Action;
  const armed = Math.abs(dx) > ARM;
  if (armed && !('armed' in row.dataset)) navigator.vibrate?.(8);
  if (armed) row.dataset.armed = '';
  else delete row.dataset.armed;
}

/** The finger is up: the row returns; says what was chosen, if anything. */
export function swipeEnd(e: TouchEvent<HTMLElement>): Action | null {
  const was = at;
  at = null;
  if (!was?.on) return null;
  e.preventDefault(); // not a tap on the row
  settle(was.row, was.dx);
  return Math.abs(was.dx) > ARM ? (was.dx > 0 ? 'Complete' : 'Reschedule') : null;
}

export function swipeCancel() {
  if (at?.on) settle(at.row, at.dx);
  at = null;
}
