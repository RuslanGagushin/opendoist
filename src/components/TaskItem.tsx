import { memo, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Task } from '../api/types';
import { dueLabel, dueTone } from '../lib/dates';
import { t } from '../lib/i18n';
import { childrenOf, useStore, type NewTask } from '../store/store';
import { confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { DatePicker, PriorityFlag, ProjectGlyph, ProjectPicker } from './Pickers';
import { anchorOf, Menu, type Anchor } from './Popover';
import { TaskEditor } from './TaskEditor';

export function Checkbox({ task, big }: { task: Task; big?: boolean }) {
  const toggle = useStore((s) => s.toggleTask);
  const [ticking, setTicking] = useState(false);
  const p = task.priority < 4 ? 'p' + task.priority : '';
  return (
    <button
      className={['check', p, (task.completed_at || ticking) && 'on', ticking && 'ticked', big && 'big'].filter(Boolean).join(' ')}
      role="checkbox"
      aria-checked={!!(task.completed_at || ticking)}
      // Priority is otherwise shown only by the ring's colour: say it too.
      aria-label={t('completeTask', { name: task.title }) + (task.priority < 4 ? ', ' + t('priorityN', { n: task.priority }) : '')}
      title={task.priority < 4 ? t('priorityN', { n: task.priority }) : undefined}
      onClick={(e) => {
        e.stopPropagation();
        // In a list, completing shows the tick, the row slides away, and the list closes the gap
        // before the task actually goes (as in Things). With reduced motion the row only fades.
        const row = e.currentTarget.closest<HTMLElement>('.task');
        if (task.completed_at || !row || ticking) return toggle(task.id);
        setTicking(true);
        row.classList.add('leaving');
        const finish = () => {
          toggle(task.id);
          // A repeating task stays in the list with its next date: bring the row back.
          row.classList.remove('leaving');
          setTicking(false);
        };
        const block = row.closest<HTMLElement>('.dnd-row') ?? row.parentElement;
        if (!block || matchMedia('(prefers-reduced-motion: reduce)').matches) {
          // Reduced motion: the row only fades; it goes when the fade ends (a timer backs this up
          // in case the animation never runs, e.g. a hidden tab).
          let done = false;
          const once = () => !done && ((done = true), finish());
          const onEnd = (ev: AnimationEvent) => {
            if (ev.target !== row || ev.animationName !== 'fade-out') return; // only the row's own fade
            row.removeEventListener('animationend', onEnd);
            once();
          };
          row.addEventListener('animationend', onEnd);
          setTimeout(once, 900);
          return;
        }
        // Once the row has left, collapse it (with its sub-tasks) so the rows below move up
        // instead of jumping. Scheduled now, with a delay, so the whole sequence starts on the click.
        const h = block.offsetHeight;
        block
          .animate([{ height: h + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], {
            delay: 480,
            duration: Math.min(260, 120 + h),
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          })
          .finished.catch(() => {})
          .finally(finish);
      }}
    >
      <Icon name="check" />
    </button>
  );
}

export function TaskMeta({ task, showProject }: { task: Task; showProject: boolean }) {
  // Each selector returns only what this row shows, so a change elsewhere in the store
  // (another task, the sidebar, a dialog) does not re-render it.
  const [kidCount, done] = useStore(
    useShallow((s) => {
      const kids = childrenOf(task.id, s.tasks).filter((x) => !x.skipped);
      return [kids.length, kids.filter((x) => x.completed_at).length];
    }),
  );
  const tone = dueTone(task.due);
  const project = useStore((s) => s.projects.find((p) => p.id === task.project_id));
  const section = useStore((s) => s.sections.find((x) => x.id === task.section_id));
  const tl = useStore(useShallow((s) => s.labels.filter((l) => task.labels?.includes(l.id))));
  const hasReminder = useStore((s) => s.reminders.some((r) => r.task_id === task.id && !r.deleted_at));
  const has = kidCount || task.due || task.deadline || tl.length || showProject;
  if (!has) return null;
  return (
    <div className="meta">
      {kidCount > 0 && (
        <span className="m">
          <Icon name="sub" size={12} /> {done}/{kidCount}
        </span>
      )}
      {task.due && (
        <span className={'m tone-' + tone}>
          <Icon name="calendar" size={12} />
          {dueLabel(task.due)}
          {task.recurrence && <Icon name="repeat" size={12} />}
          {hasReminder && <Icon name="alarm" size={12} />}
        </span>
      )}
      {task.deadline && (
        <span className="m">
          <Icon name="deadline" size={12} />
          {dueLabel({ date: task.deadline })}
        </span>
      )}
      {tl.map((l) => (
        <span key={l.id} className="label-chip">
          <span className="dot" style={{ color: l.color }} />
          {l.name}
        </span>
      ))}
      {showProject && (
        <span className="proj">
          <ProjectGlyph project={project} size={14} />
          <bdi>{project ? project.name : t('inbox')}</bdi>
          {section ? ' / ' : ''}
          {section && <bdi>{section.name}</bdi>}
        </span>
      )}
    </div>
  );
}

export const TaskItem = memo(function TaskItem({
  task,
  showProject = false,
  depth = 0,
  nested = true,
}: {
  task: Task;
  showProject?: boolean;
  depth?: number;
  nested?: boolean;
}) {
  // Actions only: they never change, so reading them does not subscribe the row to the store.
  const store = useStore.getState();
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pop, setPop] = useState<{ kind: 'date' | 'more' | 'move'; a: Anchor } | null>(null);
  const kids = useStore(useShallow((s) => (nested ? childrenOf(task.id, s.tasks).filter((x) => !x.completed_at && !x.skipped) : [])));
  // With a mouse, a click opens the task a moment later so that a double click can edit it
  // in place instead; touch and keyboard open it at once.
  const openTimer = useRef(0);
  useEffect(() => () => clearTimeout(openTimer.current), []);
  const open = (e: React.MouseEvent) => {
    clearTimeout(openTimer.current);
    if (e.detail > 1) return;
    const mouse = e.detail === 1 && matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!mouse) return store.set({ detailTaskId: task.id });
    openTimer.current = window.setTimeout(() => useStore.getState().set({ detailTaskId: task.id }), 250);
  };

  if (editing)
    return (
      <div style={{ marginLeft: depth * 28 }}>
        <TaskEditor
          mode="edit"
          initial={task as Partial<NewTask>}
          onCancel={() => setEditing(false)}
          onSubmit={async (f) => {
            setEditing(false);
            const moved = (f.project_id ?? null) !== (task.project_id ?? null);
            await store.updateTask(task.id, {
              // A sub-task moved to another project leaves its parent, as in the task card.
              ...(moved ? { parent_id: null } : {}),
              title: f.title,
              description: f.description ?? '',
              due: f.due ?? null,
              recurrence: f.recurrence ?? null,
              priority: f.priority ?? 4,
              labels: f.labels ?? [],
              project_id: f.project_id ?? null,
              section_id: f.section_id ?? null,
            });
          }}
        />
      </div>
    );

  return (
    <div className="task-wrap">
      <div
        className={'task' + (task.completed_at ? ' done' : '')}
        style={{ marginLeft: depth * 28 }}
        onClick={open}
        onDoubleClick={(e) => {
          e.preventDefault();
          clearTimeout(openTimer.current);
          setEditing(true);
        }}
      >
        {kids.length > 0 && (
          <button
            className="collapser tree"
            aria-expanded={!collapsed}
            aria-label={collapsed ? t('expand') : t('collapse')}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed(!collapsed);
            }}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={16} />
          </button>
        )}
        <Checkbox task={task} />
        <div className="body">
          {/* The title is the row's keyboard handle: Enter opens the task, like a click on the row. */}
          <button className="title" dir="auto" aria-label={t('openTaskNamed', { name: task.title })}>
            {task.title}
          </button>
          {task.description && <div className="desc" dir="auto">{task.description.split('\n')[0]}</div>}
          <TaskMeta task={task} showProject={showProject} />
        </div>
        {!task.completed_at && (
          <div className="hover-acts">
            <button
              className="icon-btn sm"
              title={t('edit')}
              aria-label={t('edit')}
              onClick={(e) => {
                e.stopPropagation();
                setEditing(true);
              }}
            >
              <Icon name="edit" size={18} />
            </button>
            <button
              className="icon-btn sm"
              title={t('date')}
              aria-label={t('date')}
              onClick={(e) => {
                e.stopPropagation();
                setPop({ kind: 'date', a: anchorOf(e) });
              }}
            >
              <Icon name="calendar" size={18} />
            </button>
            <button
              className="icon-btn sm"
              title={t('comment')}
              aria-label={t('comment')}
              onClick={(e) => {
                e.stopPropagation();
                store.set({ detailTaskId: task.id });
              }}
            >
              <Icon name="comment" size={18} />
            </button>
            <button
              className="icon-btn sm"
              title={t('more')}
              aria-label={t('more')}
              aria-haspopup="menu"
              onClick={(e) => {
                e.stopPropagation();
                setPop({ kind: 'more', a: anchorOf(e) });
              }}
            >
              <Icon name="dots" size={18} />
            </button>
          </div>
        )}
      </div>
      {!collapsed && kids.map((k) => <TaskItem key={k.id} task={k} depth={depth + 1} showProject={false} />)}

      {pop?.kind === 'date' && (
        <DatePicker
          anchor={pop.a}
          onClose={() => setPop(null)}
          due={task.due}
          recurrence={task.recurrence}
          onChange={(due, recurrence) => store.updateTask(task.id, { due, recurrence })}
        />
      )}
      {pop?.kind === 'move' && (
        <ProjectPicker
          anchor={pop.a}
          onClose={() => setPop(null)}
          projectId={task.project_id}
          sectionId={task.section_id}
          onChange={(p, s) => store.updateTask(task.id, { project_id: p, section_id: s, parent_id: null })}
        />
      )}
      {pop?.kind === 'more' && (
        <Menu
          anchor={pop.a}
          align="right"
          onClose={() => setPop(null)}
          items={[
            { label: t('edit'), icon: <Icon name="edit" size={18} />, run: () => setEditing(true) },
            { label: t('openTask'), icon: <Icon name="arrowRight" size={18} />, run: () => store.set({ detailTaskId: task.id }) },
            { sep: true },
            ...([1, 2, 3, 4] as const).map((p) => ({
              label: t('priorityN', { n: p }),
              icon: <PriorityFlag p={p} />,
              checked: task.priority === p,
              run: () => store.updateTask(task.id, { priority: p }),
            })),
            { sep: true },
            { label: t('moveTo'), icon: <Icon name="arrowRight" size={18} />, run: () => setPop({ kind: 'move', a: pop.a }) },
            {
              label: t('duplicate'),
              icon: <Icon name="list" size={18} />,
              run: () => void store.duplicateTask(task.id),
            },
            { sep: true },
            {
              label: t('delete'),
              danger: true,
              icon: <Icon name="trash" size={18} />,
              run: async () => {
                if (await confirmAsk(t('deleteTaskQ', { name: task.title }), t('delete'))) store.deleteTask(task.id);
              },
            },
          ]}
        />
      )}
    </div>
  );
});

/** "+ Add task" row that turns into an inline editor. */
export function AddTaskRow({ defaults, label }: { defaults: Partial<NewTask>; label?: string }) {
  const [open, setOpen] = useState(false);
  const addTask = useStore((s) => s.addTask);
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
    <button className="add-task-row" onClick={() => setOpen(true)}>
      <span className="plus">
        <Icon name="plus" size={16} />
      </span>
      {label ?? t('addTask')}
    </button>
  );
}

/**
 * A list of tasks in the order given. With `reorder`, rows can be dragged to a
 * new place (manual order): the moved task gets a position between its new
 * neighbours and the list's project and section.
 */
export function TaskList({
  tasks,
  showProject = false,
  nested = true,
  reorder,
}: {
  tasks: Task[];
  showProject?: boolean;
  nested?: boolean;
  reorder?: { project_id: string | null; section_id: string | null };
}) {
  const [over, setOver] = useState<string | null>(null); // a task id, or '__end'
  const [dragging, setDragging] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const moveTo = (id: string, before: string | null) => {
    setOver(null);
    setDragging(null);
    const store = useStore.getState();
    const task = store.tasks.find((x) => x.id === id);
    if (!task || !reorder || id === before) return;
    const rest = tasks.filter((x) => x.id !== id);
    const i = before ? rest.findIndex((x) => x.id === before) : rest.length;
    const prev = rest[i - 1];
    const next = rest[i];
    // Midpoint between the new neighbours, as the server's manual-order contract asks.
    const position = prev && next ? (prev.position + next.position) / 2 : next ? next.position - 1000 : prev ? prev.position + 1000 : Date.now();
    const patch: Partial<Task> = { position };
    if (task.project_id !== reorder.project_id) Object.assign(patch, { project_id: reorder.project_id, parent_id: null });
    if ((task.section_id ?? null) !== reorder.section_id) patch.section_id = reorder.section_id;
    store.updateTask(id, patch);
  };

  const moveRef = useRef(moveTo);
  moveRef.current = moveTo;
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
    let target: string | null = null;
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let startScroll = 0;

    const rows = () => [...root.querySelectorAll<HTMLElement>(':scope > .dnd-row')];
    const place = () => {
      if (!row) return;
      const dy = lastY - startY + (scroller ? scroller.scrollTop - startScroll : 0);
      row.style.transform = `translateY(${dy}px) scale(1.02)`;
      target = null;
      for (const r of rows()) {
        if (r === row) continue;
        const b = r.getBoundingClientRect();
        if (lastY < b.top + b.height / 2) {
          target = r.dataset.id ?? null;
          break;
        }
      }
      setOver(target ?? '__end');
    };
    // Near the top or bottom edge the list scrolls under the lifted row.
    const tick = () => {
      if (!active || !scroller) return;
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
      document.body.classList.remove('reordering');
      id = null;
      row = null;
      active = false;
      setOver(null);
    };

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset();
      const r = (e.target as Element).closest<HTMLElement>('.dnd-row');
      if (!r || r.parentElement !== root || (e.target as Element).closest('input, textarea, .editor')) return;
      id = r.dataset.id ?? null;
      row = r;
      startX = e.touches[0].clientX;
      startY = lastY = e.touches[0].clientY;
      timer = window.setTimeout(() => {
        if (!row) return;
        active = true;
        startScroll = scroller?.scrollTop ?? 0;
        row.classList.add('lifted');
        document.body.classList.add('reordering');
        navigator.vibrate?.(8);
        place();
        raf = requestAnimationFrame(tick);
      }, 380);
    };
    const move = (e: TouchEvent) => {
      if (!id) return;
      const t = e.touches[0];
      if (!active) {
        // Moving before the press completes is a scroll, not a drag.
        if (Math.hypot(t.clientX - startX, t.clientY - startY) > 8) reset();
        return;
      }
      e.preventDefault();
      lastY = t.clientY;
      place();
    };
    const end = (e: TouchEvent) => {
      if (!active) return reset();
      e.preventDefault(); // no click (which would open the task) after a drop
      const moved = id;
      const before = target;
      reset();
      if (moved) moveRef.current(moved, before);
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

  const dropProps = (target: string | null) =>
    reorder
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes('text/x-task')) return;
            e.preventDefault();
            e.stopPropagation();
            setOver(target ?? '__end');
          },
          onDragLeave: () => setOver((cur) => (cur === (target ?? '__end') ? null : cur)),
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            const id = e.dataTransfer.getData('text/x-task');
            if (id) moveTo(id, target);
          },
        }
      : {};

  return (
    <div ref={listRef} className="dnd-list">
      {tasks.map((x) => (
        <div
          key={x.id}
          data-id={x.id}
          className={'dnd-row' + (over === x.id ? ' drop-before' : '') + (dragging === x.id ? ' dragging' : '')}
          draggable={!!reorder}
          onDragStart={
            reorder
              ? (e) => {
                  e.stopPropagation();
                  e.dataTransfer.setData('text/x-task', x.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragging(x.id);
                }
              : undefined
          }
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          {...dropProps(x.id)}
        >
          <TaskItem task={x} showProject={showProject} nested={nested} />
        </div>
      ))}
      {reorder && <div className={'drop-end' + (over === '__end' ? ' on' : '')} {...dropProps(null)} />}
    </div>
  );
}
