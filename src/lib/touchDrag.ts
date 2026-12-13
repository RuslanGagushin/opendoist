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
    const timeline = board.querySelector<HTMLElement>('.time-board');
    let timer = 0;
    let raf = 0;
    let card: HTMLElement | null = null;
    let layer: HTMLDivElement | null = null;
    let preview: HTMLElement | null = null;
    let startX = 0;
    let startY = 0;
    let x = 0;
    let y = 0;
    let col: string | null = null;

    const colAt = () => {
      const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-col]');
      return target && board.contains(target) ? target.dataset.col ?? null : null;
    };
    const highlight = () => {
      const c = colAt();
      if (c !== col) cb.current.onOver((col = c));
    };
    const reset = () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      card?.classList.remove('drag-source');
      if (layer) {
        layer.remove();
        document.body.classList.remove('reordering');
      }
      card = null;
      layer = null;
      preview = null;
      if (col !== null) cb.current.onOver((col = null));
    };
    const tick = () => {
      if (!card?.isConnected) return reset();
      if (timeline) {
        const rect = timeline.getBoundingClientRect();
        if (y > rect.top && y < rect.bottom) {
          const before = timeline.scrollTop;
          timeline.scrollTop += (Math.max(0, y - rect.bottom + 48) - Math.max(0, rect.top + 48 - y)) / 4;
          if (before !== timeline.scrollTop) highlight();
        }
      }
      const b = board.getBoundingClientRect();
      const edge = Math.min(48, b.width / 2);
      const left = Math.min(edge, Math.max(0, b.left + edge - x));
      const right = Math.min(edge, Math.max(0, x - (b.right - edge)));
      const dx = (right - left) / 4;
      if (dx && y >= b.top && y <= b.bottom) {
        const before = board.scrollLeft;
        board.scrollLeft = Math.max(0, Math.min(board.scrollWidth - board.clientWidth, before + dx));
        if (board.scrollLeft !== before) highlight();
      }
      raf = requestAnimationFrame(tick);
    };
    const lift = () => {
      if (!card?.isConnected) return reset();
      const bounds = card.getBoundingClientRect();
      // The preview must not contribute to the board's scrollable width.
      layer = document.createElement('div');
      layer.className = 'card-drag-layer';
      layer.setAttribute('inert', '');
      layer.setAttribute('aria-hidden', 'true');
      preview = card.cloneNode(true) as HTMLElement;
      preview.classList.add('lifted-card');
      preview.removeAttribute('data-id');
      Object.assign(preview.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px` });
      layer.append(preview);
      document.body.append(layer);
      card.classList.add('drag-source');
      document.body.classList.add('reordering');
      navigator.vibrate?.(8);
      highlight();
      raf = requestAnimationFrame(tick);
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset();
      const c = (e.target as Element).closest<HTMLElement>('.card[data-id]');
      if (!c || !board.contains(c) || (e.target as Element).closest('input, textarea, .editor, .check, .hover-acts')) return;
      card = c;
      startX = x = e.touches[0].clientX;
      startY = y = e.touches[0].clientY;
      timer = window.setTimeout(lift, 380);
    };
    const move = (e: TouchEvent) => {
      if (!card) return;
      if (e.touches.length !== 1) return reset();
      const t = e.touches[0];
      if (!preview) {
        if (Math.hypot(t.clientX - startX, t.clientY - startY) > 8) reset(); // a scroll, not a drag
        return;
      }
      e.preventDefault();
      x = t.clientX;
      y = t.clientY;
      preview.style.transform = `translate(${x - startX}px, ${y - startY}px)`;
      highlight();
    };
    const end = (e: TouchEvent) => {
      if (!preview) return reset();
      e.preventDefault(); // no click (which would open the task) after a drop
      const id = card?.dataset.id;
      const source = card?.closest<HTMLElement>('[data-col]')?.dataset.col;
      const target = colAt();
      reset();
      if (id && target && target !== source) cb.current.onDrop(id, target);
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
