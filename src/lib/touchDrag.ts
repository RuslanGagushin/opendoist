import { useEffect, useRef, type RefObject } from 'react';

/**
 * Touch drag for board cards. HTML5 drag events never fire on phones, so a long press
 * lifts a card (`.card[data-id]`), it follows the finger, the board scrolls sideways near
 * its edges, and lifting the finger drops it on the column under it (`[data-col]`).
 * `onOver` reports the column under the finger, for highlighting; `onDrop` gets the card
 * and the column.
 */
export function useTouchCardDrag(
  boardRef: RefObject<HTMLElement>,
  onOver: (col: string | null) => void,
  onDrop: (taskId: string, col: string) => void,
  enabled = true,
) {
  const cb = useRef({ onOver, onDrop });
  cb.current = { onOver, onDrop };

  useEffect(() => {
    const board = boardRef.current;
    if (!board || !enabled) return;
    let timer = 0;
    let raf = 0;
    let card: HTMLElement | null = null;
    let active = false;
    let startX = 0;
    let startY = 0;
    let x = 0;
    let y = 0;
    let startScroll = 0;
    let col: string | null = null;

    const colAt = () => {
      if (!card) return null;
      card.style.visibility = 'hidden'; // look under the lifted card
      const el = document.elementFromPoint(x, y);
      card.style.visibility = '';
      return (el?.closest('[data-col]') as HTMLElement | null)?.dataset.col ?? null;
    };
    const place = () => {
      if (!card) return;
      const dx = x - startX + (board.scrollLeft - startScroll);
      card.style.transform = `translate(${dx}px, ${y - startY}px) rotate(2deg) scale(1.03)`;
      const c = colAt();
      if (c !== col) cb.current.onOver((col = c));
    };
    const tick = () => {
      if (!active) return;
      const b = board.getBoundingClientRect();
      const edge = 48;
      const dx = x < b.left + edge ? -(b.left + edge - x) / 4 : x > b.right - edge ? (x - (b.right - edge)) / 4 : 0;
      if (dx) {
        board.scrollLeft += dx;
        place();
      }
      raf = requestAnimationFrame(tick);
    };
    const reset = () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      if (card) {
        card.style.transform = '';
        card.classList.remove('lifted-card');
      }
      document.body.classList.remove('reordering');
      card = null;
      active = false;
      if (col !== null) cb.current.onOver((col = null));
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset();
      const c = (e.target as Element).closest<HTMLElement>('.card[data-id]');
      if (!c || !board.contains(c) || (e.target as Element).closest('input, textarea, .editor, .check')) return;
      card = c;
      startX = x = e.touches[0].clientX;
      startY = y = e.touches[0].clientY;
      timer = window.setTimeout(() => {
        if (!card) return;
        active = true;
        startScroll = board.scrollLeft;
        card.classList.add('lifted-card');
        document.body.classList.add('reordering');
        navigator.vibrate?.(8);
        place();
        raf = requestAnimationFrame(tick);
      }, 380);
    };
    const move = (e: TouchEvent) => {
      if (!card) return;
      const t = e.touches[0];
      if (!active) {
        if (Math.hypot(t.clientX - startX, t.clientY - startY) > 8) reset(); // a scroll, not a drag
        return;
      }
      e.preventDefault();
      x = t.clientX;
      y = t.clientY;
      place();
    };
    const end = (e: TouchEvent) => {
      if (!active) return reset();
      e.preventDefault(); // no click (which would open the task) after a drop
      const id = card?.dataset.id;
      const target = colAt();
      reset();
      if (id && target) cb.current.onDrop(id, target);
    };
    const menu = (e: Event) => card && e.preventDefault();

    board.addEventListener('touchstart', start, { passive: true });
    board.addEventListener('touchmove', move, { passive: false });
    board.addEventListener('touchend', end, { passive: false });
    board.addEventListener('touchcancel', reset);
    board.addEventListener('contextmenu', menu);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      board.removeEventListener('touchstart', start);
      board.removeEventListener('touchmove', move);
      board.removeEventListener('touchend', end);
      board.removeEventListener('touchcancel', reset);
      board.removeEventListener('contextmenu', menu);
      window.removeEventListener('blur', reset);
    };
  }, [boardRef, enabled]);
}
