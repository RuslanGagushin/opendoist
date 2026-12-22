import { memo, useContext, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Task } from '../api/types';
import { useInlineEditorTrigger } from '../lib/a11y';
import { cap, dueLabel } from '../lib/dates';
import { locale, t } from '../lib/i18n';
import { childrenOf, useStore, type NewTask } from '../store/store';
import { laterChoices, putOff, startTaskDrag, toSomeday } from '../lib/taskDrag';
import { confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { DatePicker, PriorityFlag, ProjectPicker } from './Pickers';
import { anchorOf, Menu, type Anchor } from './Popover';
import { TaskEditor } from './TaskEditor';
import { Checkbox, InTaskGroup, RowTime, TaskMeta, askDelete, canMouseDrag, rowId, siblingTitle, toggleSelected } from './TaskParts';

export const TaskItem = memo(function TaskItem({
  task,
  showProject = false,
  day,
  depth = 0,
  nested = true,
  dragHandle = false,
  moveBefore,
  moveUpBefore,
  moveDownBefore,
  doneLog = false,
}: {
  task: Task;
  showProject?: boolean;
  /** A row of the Completed log, grouped by the day it was done: it says when it was done, not its due date. */
  doneLog?: boolean;
  /** The date (YYYY-MM-DD) named by the heading the row is listed under, if any; see TaskMeta. */
  day?: string;
  depth?: number;
  nested?: boolean;
  dragHandle?: boolean;
  moveBefore?: (id: string, before: string | null) => void;
  moveUpBefore?: string;
  moveDownBefore?: string | null;
}) {
  // Actions only: they never change, so reading them does not subscribe the row to the store.
  const store = useStore.getState();
  // A top-level row is one item of the list; its sub-tasks are read inside it.
  const inList = useContext(InTaskGroup) && depth === 0;
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const lastDue = useRef(task.due?.date + '/' + task.due?.time);
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pop, setPop] = useState<{ kind: 'date' | 'more' | 'move' | 'later'; a: Anchor } | null>(null);
  const titleRef = useInlineEditorTrigger(editing);
  useEffect(() => {
    const due = task.due?.date + '/' + task.due?.time;
    if (lastDue.current !== due && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      titleRef.current?.closest('.task')?.animate([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 650 });
    }
    lastDue.current = due;
  }, [task.due?.date, task.due?.time, titleRef]);
  const move = (before: string | null) => {
    moveBefore?.(task.id, before);
    requestAnimationFrame(() => titleRef.current?.focus());
  };
  const kids = useStore(useShallow((s) => (nested ? childrenOf(task.id, s.tasks).filter((x) => !x.completed_at && !x.skipped) : [])));
  const selected = useStore((s) => s.selected.has(task.id));
  const isOpen = useStore((s) => s.detailTaskId === task.id);
  // A click opens the task at once. Shift-, Ctrl- or Cmd-click picks it for a
  // bulk action instead; with a selection under way, a plain click adds to it too.
  const open = (e: React.MouseEvent) => {
    const s = useStore.getState();
    if (e.shiftKey || e.ctrlKey || e.metaKey || s.selected.size) return toggleSelected(task.id);
    s.set({ detailTaskId: task.id });
  };

  // The row's keys. These act on the focused task, or on the
  // selection when there is one (see the shortcut sheet, "?").
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const s = useStore.getState();
    const many = s.selected.size > 0;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const take = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const el = e.currentTarget;
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'j' || k === 'k') {
      take();
      const next = siblingTitle(el, k === 'ArrowDown' || k === 'j' ? 1 : -1);
      if (e.shiftKey) {
        const ids = new Set(s.selected).add(task.id);
        const nid = next && rowId(next);
        if (nid) ids.add(nid);
        s.set({ selected: ids });
      }
      next?.focus();
      next?.scrollIntoView({ block: 'nearest' });
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (!kids.length) return;
      take();
      setCollapsed(k === 'ArrowLeft');
    } else if (k === 'x') {
      take();
      toggleSelected(task.id);
    } else if (k === 'Escape' && many) {
      take();
      s.set({ selected: new Set() });
    } else if (k === ' ' || k === 'c') {
      take();
      if (many) return void s.completeTasks([...s.selected]);
      // Focus moves on first, so the keyboard isn't left on a row that is leaving.
      const next = siblingTitle(el, 1) ?? siblingTitle(el, -1);
      el.closest('.task')?.querySelector<HTMLButtonElement>('.check')?.click();
      if (!task.completed_at) next?.focus();
    } else if (k === 'e' && !many && !task.completed_at) {
      take();
      setEditing(true);
    } else if (k === 't') {
      take();
      if (many) s.set({ bulkPop: 'date' });
      else setPop({ kind: 'date', a: el.getBoundingClientRect() });
    } else if (['1', '2', '3', '4'].includes(k)) {
      take();
      const p = +k as 1 | 2 | 3 | 4;
      s.updateTasks((many ? [...s.selected] : [task.id]).map((id) => ({ id, patch: { priority: p } })));
    } else if (k === 'Delete' || k === 'Backspace') {
      take();
      void askDelete(many ? [...s.selected] : [task.id], el);
    } else if ((k === '.' || k === 'ContextMenu') && !many) {
      take();
      setPop({ kind: 'more', a: el.getBoundingClientRect() });
    }
  };

  if (editing)
    return (
      <div className="task-wrap editing" data-task-id={task.id} role={inList ? 'listitem' : undefined} style={{ marginLeft: depth * 28 }}>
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
    <div className="task-wrap" role={inList ? 'listitem' : undefined}>
      <div
        className={'task' + (task.completed_at ? ' done' : '') + (selected ? ' selected' : '') + (isOpen ? ' open' : '')}
        aria-current={isOpen || undefined}
        data-task-id={task.id}
        style={{ marginLeft: depth * 28 }}
        onClick={open}
        // With a mouse every row drags: into a project in the sidebar, a day on the board, or
        // (in a manually sorted list, through its row) a new place in the order.
        draggable={canMouseDrag() && !task.completed_at}
        onDragStart={(e) => {
          startTaskDrag(e, task.id, depth > 0);
          // A sub-task is not one of the list's rows: its drag must not reorder the list.
          if (depth > 0) e.stopPropagation();
        }}
        onTouchStart={(e) => {
          swipe.current = null;
          delete e.currentTarget.dataset.swipe;
          if (
            task.completed_at ||
            e.touches.length !== 1 ||
            window.innerWidth >= 768 ||
            useStore.getState().selected.size ||
            (e.target as Element).closest('.card, .check, .hover-acts, .drag-grip, .tree')
          )
            return;
          const { clientX: x, clientY: y } = e.touches[0];
          if (x > 22 && x < innerWidth - 22) swipe.current = { x, y };
        }}
        onTouchMove={(e) => {
          if (!swipe.current) return;
          const dx = e.touches[0].clientX - swipe.current.x;
          if (Math.abs(e.touches[0].clientY - swipe.current.y) > 32 || e.touches.length !== 1) {
            swipe.current = null;
            delete e.currentTarget.dataset.swipe;
          } else if (Math.abs(dx) > 64) e.currentTarget.dataset.swipe = dx > 0 ? 'Complete' : 'Reschedule';
          else delete e.currentTarget.dataset.swipe;
        }}
        onTouchCancel={(e) => {
          swipe.current = null;
          delete e.currentTarget.dataset.swipe;
        }}
        onTouchEnd={(e) => {
          const action = e.currentTarget.dataset.swipe;
          delete e.currentTarget.dataset.swipe;
          const start = swipe.current;
          swipe.current = null;
          if (!start || !action || Math.abs(e.changedTouches[0].clientX - start.x) < 65) return;
          e.preventDefault();
          if (action === 'Complete') e.currentTarget.querySelector<HTMLButtonElement>('.check')?.click();
          else setPop({ kind: 'date', a: anchorOf(e) });
        }}
      >
        {kids.length > 0 && (
          <button
            className="collapser tree"
            tabIndex={-1} // ← and → on the title fold the sub-tasks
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
        {dragHandle && (
          <button
            className="drag-grip"
            tabIndex={-1} // touch-only lift point; the row body stays a normal tap/scroll target
            aria-label={t('reorderTask', { name: task.title })}
            onClick={(e) => e.stopPropagation()}
          >
            <Icon name="grip" size={20} />
          </button>
        )}
        <Checkbox task={task} inRow />
        <div className="body">
          {/* The title is the row's keyboard handle: Enter opens the task, like a click on the row;
              Space completes it (so its keyup must not "click" the button too). */}
          <button
            ref={titleRef}
            className="title"
            dir="auto"
            aria-label={t('openTaskNamed', { name: task.title }) + (selected ? ', ' + t('selectedState') : '')}
            aria-keyshortcuts="Enter Space E T 1 2 3 4 Delete Backspace X . ContextMenu"
            onKeyDown={onKey}
            onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
          >
            {task.title}
          </button>
          {task.description && (
            <div className="desc" dir="auto">
              {task.description.split('\n').filter((l) => l.trim()).slice(0, 2).join('\n')}
            </div>
          )}
          <TaskMeta task={doneLog ? { ...task, due: null } : task} showProject={showProject} sameDay={!!day && task.due?.date === day} />
          {doneLog && task.completed_at ? (
            <time className="row-time" title={t('completed')}>
              {new Date(task.completed_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
            </time>
          ) : (
            task.due?.time && <RowTime due={task.due} done={!!task.completed_at} />
          )}
          {!nested && depth === 0 && <SubList parentId={task.id} />}
        </div>
        <ProgressBar task={task} />
        {!task.completed_at && (
          <div className="hover-acts">
            <button
              className="icon-btn sm"
              tabIndex={-1}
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
              tabIndex={-1}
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
              tabIndex={-1}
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
              className="icon-btn sm row-more"
              tabIndex={moveBefore ? undefined : -1}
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
      {pop?.kind === 'later' && <LaterMenu anchor={pop.a} ids={[task.id]} onClose={() => setPop(null)} onPick={() => setPop({ kind: 'date', a: pop.a })} />}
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
            // On touch this menu is the row's only action surface, so it must reach the date too.
            { label: t('date'), icon: <Icon name="calendar" size={18} />, run: () => setPop({ kind: 'date', a: pop.a }) },
            { label: t('later'), icon: <Icon name="later" size={18} />, run: () => setPop({ kind: 'later', a: pop.a }) },
            { sep: true },
            ...([1, 2, 3, 4] as const).map((p) => ({
              label: t('priorityN', { n: p }),
              icon: <PriorityFlag p={p} />,
              checked: task.priority === p,
              run: () => store.updateTask(task.id, { priority: p }),
            })),
            { sep: true },
            { label: t('moveTo'), icon: <Icon name="arrowRight" size={18} />, run: () => setPop({ kind: 'move', a: pop.a }) },
            ...(moveBefore && moveUpBefore !== undefined
              ? [
                  {
                    label: t('moveUp'),
                    icon: <Icon name="chevronUp" size={18} />,
                    run: () => move(moveUpBefore),
                  },
                ]
              : []),
            ...(moveBefore && moveDownBefore !== undefined
              ? [
                  {
                    label: t('moveDown'),
                    icon: <Icon name="chevronDown" size={18} />,
                    run: () => move(moveDownBefore),
                  },
                ]
              : []),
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

/** "Later": put a task off to a coming day, or onto the someday shelf. */
export function LaterMenu({ anchor, ids, onClose, onPick }: { anchor: Anchor; ids: string[]; onClose: () => void; onPick?: () => void }) {
  return (
    <Menu
      anchor={anchor}
      onClose={onClose}
      items={[
        ...laterChoices().map((c) => ({
          label: c.label,
          hint: cap(dueLabel({ date: c.date })),
          icon: <Icon name="arrowRight" size={18} />,
          run: () => putOff(ids, c.date),
        })),
        ...(onPick ? [{ label: t('laterPick'), icon: <Icon name="calendar" size={18} />, run: onPick }] : []),
        { sep: true as const },
        {
          label: t('someday'), hint: t('somedayHint'), icon: <Icon name="archive" size={18} />,
          run: () => void toSomeday(ids, () => confirmAsk(t('somedayRepeatQ'), t('stopRepeating'))),
        },
      ]}
    />
  );
}

/** A thin bar along the row's foot: how much of its sub-tasks is done. */
function ProgressBar({ task }: { task: Task }) {
  const part = useStore((s) => {
    // A done task has nothing left to fill: no bar.
    if (task.completed_at) return -1;
    const kids = childrenOf(task.id, s.tasks).filter((x) => !x.skipped);
    return kids.length ? Math.round((kids.filter((x) => x.completed_at).length / kids.length) * 100) : -1;
  });
  if (part < 0) return null;
  return (
    <span className="task-bar" aria-hidden="true">
      <span style={{ width: part + '%' }} />
    </span>
  );
}

const SUB_LIMIT = 5;

/** A flat list's row shows its open sub-tasks inside the card, each with a small box to tick. */
function SubList({ parentId }: { parentId: string }) {
  const kids = useStore(useShallow((s) => childrenOf(parentId, s.tasks).filter((x) => !x.completed_at && !x.skipped)));
  const toggle = useStore((s) => s.toggleTask);
  const set = useStore((s) => s.set);
  if (!kids.length) return null;
  return (
    <ul className="subs" onClick={(e) => e.stopPropagation()}>
      {kids.slice(0, SUB_LIMIT).map((k) => (
        <li key={k.id}>
          <button className={'check sm' + (k.priority < 4 ? ' p' + k.priority : '')} role="checkbox" aria-checked={false} tabIndex={-1} aria-label={t('completeTask', { name: k.title })} onClick={() => void toggle(k.id)}>
            <Icon name="check" />
          </button>
          <button className="sub-title" tabIndex={-1} dir="auto" onClick={() => set({ detailTaskId: k.id })}>
            {k.title}
          </button>
        </li>
      ))}
      {kids.length > SUB_LIMIT && <li className="more">{t('moreSubtasks', { n: kids.length - SUB_LIMIT })}</li>}
    </ul>
  );
}
