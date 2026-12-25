import { Children, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import type { Task } from '../api/types';
import { useInlineEditorTrigger } from '../lib/a11y';
import { t } from '../lib/i18n';
import { currentId, rowKey, useStore, type NewTask } from '../store/store';
import { reducedMotion } from '../lib/motion';
import { RowMotion } from '../lib/rowMotion';
import { copyOnDrop, draggingSubTask, startTaskDrag, taskDragOver } from '../lib/taskDrag';
import { Icon } from './Icon';
import { TaskEditor } from './TaskEditor';
import { InTaskGroup, rowId } from './TaskParts';
import { TaskItem } from './TaskItem';

export function QuickEntry({ defaults }: { defaults: Partial<NewTask> }) {
  return (
    <div className="quick-entry">
      <AddTaskRow defaults={defaults} label={t('quickEntryHint')} />
    </div>
  );
}

export function AddTaskRow({ defaults, label }: { defaults: Partial<NewTask>; label?: string }) {
  const [open, setOpen] = useState(false);
  const addTask = useStore((s) => s.addTask);
  const buttonRef = useInlineEditorTrigger(open);
  if (open)
    return (
      <TaskEditor
        mode="new"
        keepOpen
        initial={defaults}
        onCancel={() => setOpen(false)}
        onSubmit={async (f) => {
          await addTask(f);
        }}
      />
    );
  return (
    <button ref={buttonRef} className="add-task-row" onClick={() => setOpen(true)}>
      <span className="plus">
        <Icon name="plus" size={16} />
      </span>
      {label ?? t('addTask')}
    </button>
  );
}



/** One card for a list's rows (a day, a section), split by hairlines. Its rows form a named list. */
export function TaskGroup({ children, label }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const order = Children.toArray(children).map((c) => (isValidElement(c) ? c.key : '')).join('|');
  return (
    <InTaskGroup.Provider value={true}>
      <RowMotion order={order} root={ref}>
        <div ref={ref} className="task-group" role="list" aria-label={label}>
          {children}
        </div>
      </RowMotion>
    </InTaskGroup.Provider>
  );
}

/**
 * One-time, dismissible touch hint. Each surface keeps its own seen flag, and a page shows it
 * once: when several lists on one page carry the same hint (a project's sections), only the
 * first one mounted draws it, and "Got it" dismisses it everywhere.
 */
const hintOwners = new Map<string, symbol[]>();
const hintSeen = new Set<string>();
const hintSubs = new Set<() => void>();
const hintChanged = () => hintSubs.forEach((f) => f());
const hintSubscribe = (f: () => void) => {
  hintSubs.add(f);
  return () => void hintSubs.delete(f);
};
function hintWasSeen(id: string) {
  if (hintSeen.has(id)) return true;
  try {
    if (localStorage.getItem('ot.reorderHint.' + id) === '1') hintSeen.add(id);
  } catch {}
  return hintSeen.has(id);
}

export function ReorderHint({ id, children }: { id: string; children: ReactNode }) {
  const [me] = useState(() => Symbol(id));
  useEffect(() => {
    hintOwners.set(id, [...(hintOwners.get(id) ?? []), me]);
    hintChanged();
    return () => {
      hintOwners.set(id, (hintOwners.get(id) ?? []).filter((x) => x !== me));
      hintChanged();
    };
  }, [id, me]);
  const shown = useSyncExternalStore(hintSubscribe, () => !hintWasSeen(id) && hintOwners.get(id)?.[0] === me);
  if (!shown) return null;
  return (
    <div className="reorder-hint" role="note">
      <Icon name="grip" size={16} />
      <span>{children}</span>
      <button
        className="reorder-hint-got"
        onClick={() => {
          try {
            localStorage.setItem('ot.reorderHint.' + id, '1');
          } catch {}
          hintSeen.add(id);
          hintChanged();
        }}
      >
        {t('gotIt')}
      </button>
    </div>
  );
}

const TASK_PAGE_SIZE = 60;
type PageFocus = { edge: 'first' | 'last'; extendFrom?: string } | { id: string };

/** A sorted list. Manual moves use the full list even when only one page is mounted. */
export function TaskList({
  tasks,
  showProject = false,
  nested = true,
  reorder,
  pageLabel,
  footer,
  sort,
}: {
  tasks: Task[];
  showProject?: boolean;
  nested?: boolean;
  reorder?: { project_id: string | null; section_id: string | null };
  pageLabel?: string;
  /** The last row of the list's card, usually its "Add task". */
  footer?: ReactNode;
  /** How the rows are sorted: another order starts at the first page. */
  sort?: string;
}) {
  const [over, setOver] = useState<string | null>(null); // a task id, or '__end'
  const [dragging, setDragging] = useState<string | null>(null);
  const [moveStatus, setMoveStatus] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const motion = useRef<RowMotion>(null);

  const [requestedPage, setPage] = useState(0);
  const [sorted, setSorted] = useState(sort);
  if (sorted !== sort) {
    setSorted(sort);
    setPage(0);
  }
  const lastPage = pageLabel ? Math.max(0, Math.ceil(tasks.length / TASK_PAGE_SIZE) - 1) : 0;
  const page = Math.min(requestedPage, lastPage);
  const startIndex = page * TASK_PAGE_SIZE;
  const endIndex = lastPage ? Math.min(startIndex + TASK_PAGE_SIZE, tasks.length) : tasks.length;
  const visibleTasks = lastPage ? tasks.slice(startIndex, endIndex) : tasks;
  const nextPageTask = tasks[endIndex]?.id ?? null;
  const pageFocus = useRef<PageFocus | null>(null);

  useLayoutEffect(() => {
    const pageDisappeared = requestedPage !== page;
    if (pageDisappeared) setPage(page);
    const fallback = pageDisappeared && document.activeElement === document.body ? { edge: 'last' } as const : null;
    const request = pageFocus.current ?? fallback;
    const root = listRef.current;
    if (!request || !root) return;
    pageFocus.current = null;
    const titles = root.querySelectorAll<HTMLButtonElement>('.task .title');
    const next = 'id' in request
      ? root.querySelector<HTMLButtonElement>(`.dnd-row[data-id="${CSS.escape(request.id)}"] .task .title`)
      : titles[request.edge === 'first' ? 0 : titles.length - 1];
    if (!next) return;
    if ('extendFrom' in request && request.extendFrom) {
      const store = useStore.getState();
      const selected = new Set(store.selected).add(request.extendFrom);
      const nextId = rowId(next);
      if (nextId) selected.add(nextId);
      store.set({ selected });
    }
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'center' });
  });

  const onBoundaryKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!lastPage || e.altKey || e.ctrlKey || e.metaKey) return;
    const title = e.target as HTMLElement;
    if (!title.matches('.task .title')) return;
    const key = e.key.toLowerCase();
    const forward = key === 'arrowdown' || key === 'j';
    const backward = key === 'arrowup' || key === 'k';
    if (!(forward && page < lastPage) && !(backward && page > 0)) return;
    const titles = e.currentTarget.querySelectorAll('.task .title');
    if (title !== titles[forward ? titles.length - 1 : 0]) return;
    e.preventDefault();
    e.stopPropagation();
    pageFocus.current = { edge: forward ? 'first' : 'last', extendFrom: e.shiftKey ? rowId(title) ?? undefined : undefined };
    setPage(page + (forward ? 1 : -1));
  };

  const pageControls = (top: boolean) => {
    if (!lastPage) return null;
    const change = (direction: -1 | 1) => {
      pageFocus.current = { edge: 'first' };
      setPage(page + direction);
    };
    return (
      <nav className="task-pages" aria-label={t(top ? 'taskPages' : 'taskPagesEnd', { list: pageLabel ?? '' })}>
        <span aria-live={top ? 'polite' : undefined}>{t('taskPageRange', { first: startIndex + 1, last: endIndex, total: tasks.length })}</span>
        <button className="icon-btn" aria-label={t('previousPage')} title={t('previousPage')} disabled={page === 0} onClick={() => change(-1)}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <button className="icon-btn" aria-label={t('nextPage')} title={t('nextPage')} disabled={page === lastPage} onClick={() => change(1)}>
          <Icon name="chevronRight" size={18} />
        </button>
      </nav>
    );
  };

  const moveTo = (id: string, before: string | null) => {
    setOver(null);
    setDragging(null);
    // A new task may have got its server id during the drag.
    id = currentId(id);
    before = before && currentId(before);
    const store = useStore.getState();
    const task = store.tasks.find((x) => x.id === id);
    if (!task || !reorder || id === before) return;
    const rest = tasks.filter((x) => x.id !== id);
    const i = before ? rest.findIndex((x) => x.id === before) : rest.length;
    if (i < 0 || tasks[i]?.id === id) return;
    const prev = rest[i - 1];
    const next = rest[i];
    // Midpoint between the new neighbours, as the server's manual-order contract asks.
    const position = prev && next ? (prev.position + next.position) / 2 : next ? next.position - 1000 : prev ? prev.position + 1000 : Date.now();
    const patch: Partial<Task> = { position };
    if ((task.project_id ?? null) !== reorder.project_id) Object.assign(patch, { project_id: reorder.project_id, parent_id: null });
    if ((task.section_id ?? null) !== reorder.section_id) patch.section_id = reorder.section_id;
    if ((prev && position <= prev.position) || (next && position >= next.position)) {
      // Equal positions (or a rounded midpoint) leave no room to insert.
      rest.splice(i, 0, task);
      store.updateTasks(rest.flatMap((row, index) => {
        const position = (index + 1) * 1000;
        if (row.id !== id && row.position === position) return [];
        return [{ id: row.id, patch: row.id === id ? { ...patch, position } : { position } }];
      }));
      return { name: task.title, position: i + 1, total: rest.length };
    }
    void store.updateTask(id, patch);
    return { name: task.title, position: i + 1, total: rest.length + 1 };
  };

  const moveRef = useRef(moveTo);
  moveRef.current = moveTo;
  const moveBefore = useCallback((id: string, before: string | null) => {
    const result = moveRef.current(id, before);
    if (!result) return;
    setMoveStatus(t('taskMoved', result));
    const movedPage = pageLabel ? Math.floor((result.position - 1) / TASK_PAGE_SIZE) : 0;
    if (movedPage !== page) {
      pageFocus.current = { id };
      setPage(movedPage);
    }
  }, [page, pageLabel]);
  const canReorder = !!reorder;

  // Touch: HTML5 drag events never fire on phones, so a long press lifts the row and it
  // follows the finger; lifting it drops it before the row under the finger. Touch events
  // (not pointer events) are used so the move can cancel scrolling once a row is lifted.
  useEffect(() => {
    const root = listRef.current;
    if (!root || !canReorder) return;
    const scroller = root.closest('.content') as HTMLElement | null;
    let timer = 0;
    let raf = 0;
    let id: string | null = null;
    let row: HTMLElement | null = null;
    let active = false;
    let moved = false;
    let target: string | null = null;
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let startScroll = 0;
    // Where the rows stand without the drag, from the list's top.
    let slots: { el: HTMLElement; top: number; height: number }[] = [];
    let home = 0; // the lifted row's own place when it was lifted

    const rows = () => [...root.querySelectorAll<HTMLElement>(':scope > .dnd-row')];
    // Offsets leave the drag's own transforms out, so this is right in the middle of one too.
    const measure = () => {
      const base = root.contains(row?.offsetParent ?? null) ? 0 : root.offsetTop;
      slots = rows().map((el) => ({ el, top: el.offsetTop - base, height: el.offsetHeight }));
    };
    const topOf = (el: HTMLElement | null) => slots.find((s) => s.el === el)?.top ?? 0;
    /** A sync has added, removed or moved rows since they were measured. */
    const stale = () => {
      const now = rows();
      return now.length !== slots.length || now.some((el, i) => el !== slots[i].el);
    };
    const place = () => {
      if (!row) return;
      if (!row.isConnected) return reset(); // deleted elsewhere
      if (stale()) {
        for (const s of slots) if (s.el !== row) s.el.style.transform = '';
        measure();
      }
      // It stays under the finger, also when rows above it came or went.
      const dy = lastY - startY + (scroller ? scroller.scrollTop - startScroll : 0) - (topOf(row) - home);
      row.style.transform = `translateY(${dy}px) scale(1.02)`;
      target = null;
      const y = lastY - root.getBoundingClientRect().top;
      let to = slots.findIndex((s) => s.el !== row && y < s.top + s.height / 2);
      if (to < 0) to = slots.length;
      else target = slots[to].el.dataset.id ?? null;
      if (reducedMotion()) return setOver(target ?? '__end');
      // The other rows make room where this one would land.
      const from = slots.findIndex((s) => s.el === row);
      slots.forEach((s, i) => {
        if (i === from) return;
        const dy = i > from && i < to ? -slots[from].height : i < from && i >= to ? slots[from].height : 0;
        s.el.style.transform = dy ? `translateY(${dy}px)` : '';
      });
    };
    // Near the top or bottom edge the list scrolls under the lifted row.
    const tick = () => {
      if (!active) return;
      if (!row?.isConnected) return reset();
      if (stale()) place();
      if (!scroller) return void (raf = requestAnimationFrame(tick));
      const b = scroller.getBoundingClientRect();
      const bottom = Math.min(b.bottom, window.innerHeight - ((document.querySelector('.tabbar') as HTMLElement | null)?.offsetHeight ?? 0));
      const edge = 72;
      const dy = lastY < b.top + edge ? -(b.top + edge - lastY) / 5 : lastY > bottom - edge ? (lastY - (bottom - edge)) / 5 : 0;
      if (dy) {
        scroller.scrollTop += dy;
        place();
      }
      raf = requestAnimationFrame(tick);
    };
    const reset = () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      if (row) {
        row.style.transform = '';
        row.classList.remove('lifted');
      }
      for (const s of slots) s.el.style.transform = '';
      slots = [];
      document.body.classList.remove('reordering');
      id = null;
      row = null;
      active = false;
      moved = false;
      setOver(null);
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset();
      const el = e.target as Element;
      const r = el.closest<HTMLElement>('.dnd-row');
      if (!r || r.parentElement !== root || el.closest('input, textarea, .editor')) return;
      // When a layout shows a grip, the row body is a tap/scroll surface only: a finger that
      // pauses while scrolling must never lift the row. The grip is the explicit lift point.
      const gripped = !!r.querySelector('.drag-grip');
      if (gripped && !el.closest('.drag-grip')) return;
      id = r.dataset.id ?? null;
      row = r;
      moved = false;
      startX = e.touches[0].clientX;
      startY = lastY = e.touches[0].clientY;
      const lift = () => {
        if (!row) return;
        active = true;
        startScroll = scroller?.scrollTop ?? 0;
        measure();
        home = topOf(row);
        row.classList.add('lifted');
        document.body.classList.add('reordering');
        navigator.vibrate?.(8);
        place();
        raf = requestAnimationFrame(tick);
      };
      // The grip lifts on touch straight away (no hold-to-scroll race). Layouts without a
      // grip keep the old 380 ms hold so touch reordering still works there.
      if (gripped) lift();
      else timer = window.setTimeout(lift, 380);
    };
    const move = (e: TouchEvent) => {
      if (!id) return;
      const t = e.touches[0];
      if (!active) {
        // Without a grip, moving before the hold completes is a scroll, not a drag.
        if (Math.hypot(t.clientX - startX, t.clientY - startY) > 8) reset();
        return;
      }
      e.preventDefault();
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > 4) moved = true;
      lastY = t.clientY;
      place();
    };
    const end = (e: TouchEvent) => {
      if (!active) return reset();
      e.preventDefault(); // no click (which would open the task) after a drop
      place(); // the rows may have changed since the last move
      if (!active) return;
      const dragId = moved ? row?.dataset.id : null;
      const before = target ?? root.dataset.nextTask ?? null;
      motion.current?.hold(row ?? undefined);
      reset();
      if (!dragId || !moveRef.current(dragId, before)) motion.current?.release();
    };
    const menu = (e: Event) => id && e.preventDefault(); // the long press must not open the WebView's context menu

    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end, { passive: false });
    root.addEventListener('touchcancel', reset);
    root.addEventListener('contextmenu', menu);
    window.addEventListener('blur', reset);
    return () => {
      reset();
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', reset);
      root.removeEventListener('contextmenu', menu);
      window.removeEventListener('blur', reset);
    };
  }, [canReorder]);

  const dropProps = (target: string | null, highlight = target ?? '__end') =>
    reorder
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (draggingSubTask() || !taskDragOver(e)) return;
            e.stopPropagation();
            setOver(highlight);
          },
          onDragLeave: () => setOver((cur) => (cur === highlight ? null : cur)),
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(null);
            if (copyOnDrop(e, { ...reorder, rows: tasks, before: target })) return;
            const id = currentId(e.dataTransfer.getData('text/x-task'));
            const row = [...(listRef.current?.children ?? [])].find((el): el is HTMLElement => (el as HTMLElement).dataset.id === id);
            if (row) motion.current?.hold(row, e.clientY - row.offsetHeight / 2);
            if (id) moveTo(id, target);
          },
        }
      : {};

  return (
    <>
      {reorder && <ReorderHint id="list">{t('reorderHint')}</ReorderHint>}
      {pageControls(true)}
      <TaskGroup label={pageLabel}>
      <RowMotion ref={motion} order={visibleTasks.map((x) => rowKey(x.id)).join('|')} root={listRef}>
      <div role="none" ref={listRef} className="dnd-list" data-next-task={nextPageTask ?? undefined} onKeyDownCapture={onBoundaryKey}>
        {visibleTasks.map((x, indexOnPage) => {
          const index = startIndex + indexOnPage;
          return (
            <div
              key={rowKey(x.id)}
              data-id={x.id}
              role="none"
              className={'dnd-row' + (over === x.id ? ' drop-before' : '') + (dragging === x.id ? ' dragging' : '')}
              draggable={!!reorder}
              onDragStart={
                reorder
                  ? (e) => {
                      e.stopPropagation();
                      startTaskDrag(e, x.id);
                      setDragging(x.id);
                      // Opens the end-of-list drop zone, which otherwise would cover the "Add task" row.
                      document.body.classList.add('task-dragging');
                    }
                  : undefined
              }
              onDragEnd={() => {
                document.body.classList.remove('task-dragging');
                setDragging(null);
                setOver(null);
              }}
              {...dropProps(x.id)}
            >
              <TaskItem
                task={x}
                showProject={showProject}
                nested={nested}
                moveBefore={reorder && tasks.length > 1 ? moveBefore : undefined}
                moveUpBefore={reorder ? tasks[index - 1]?.id : undefined}
                moveDownBefore={reorder && index + 1 < tasks.length ? tasks[index + 2]?.id ?? null : undefined}
              />
            </div>
          );
        })}
        {reorder && <div role="none" className={'drop-end' + (over === '__end' ? ' on' : '')} {...dropProps(nextPageTask, '__end')} />}
        {/* An empty list still takes a task: its card opens as a drop zone while one is dragged. */}
        {reorder && !visibleTasks.length && (
          <div role="none" className={'drop-empty' + (over === '__end' ? ' on' : '')} {...dropProps(null, '__end')}>
            {t('dropTaskHere')}
          </div>
        )}
      </div>
      </RowMotion>
      </TaskGroup>
      {footer}
      {pageControls(false)}
      {reorder && <div className="sr-only" role="status">{moveStatus}</div>}
    </>
  );
}
