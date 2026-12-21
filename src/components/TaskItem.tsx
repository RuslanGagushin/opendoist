import { DEFAULT_COLOR } from '../lib/colors';
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Task } from '../api/types';
import { useInlineEditorTrigger } from '../lib/a11y';
import { cap, dueLabel, dueTone, minutesLabel, todayYmd } from '../lib/dates';
import { locale, t, tn } from '../lib/i18n';
import { childrenOf, useStore, type NewTask } from '../store/store';
import { copyOnDrop, draggingSubTask, laterChoices, putOff, startTaskDrag, taskDragOver, toSomeday } from '../lib/taskDrag';
import { confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { DatePicker, PriorityFlag, ProjectGlyph, ProjectPicker } from './Pickers';
import { anchorOf, Menu, type Anchor } from './Popover';
import { TaskEditor } from './TaskEditor';

export function Checkbox({ task, big, inRow }: { task: Task; big?: boolean; inRow?: boolean }) {
  const toggle = useStore((s) => s.toggleTask);
  const [ticking, setTicking] = useState(false);
  // Part of the sub-tasks done: the ring fills in by that share, as a pie.
  const part = useStore((s) => {
    if (task.completed_at) return 0;
    const kids = childrenOf(task.id, s.tasks).filter((x) => !x.skipped);
    return kids.length ? Math.round((kids.filter((x) => x.completed_at).length / kids.length) * 100) : 0;
  });
  const p = task.priority < 4 ? 'p' + task.priority : '';
  return (
    <button
      className={['check', p, (task.completed_at || ticking) && 'on', ticking && 'ticked', big && 'big', part > 0 && !ticking && 'part'].filter(Boolean).join(' ')}
      style={part > 0 ? ({ '--part': part + '%' } as React.CSSProperties) : undefined}
      role="checkbox"
      tabIndex={inRow ? -1 : undefined} // in a list, Space or C on the row completes it
      aria-checked={!!(task.completed_at || ticking)}
      // Priority is otherwise shown only by the ring's colour: say it too.
      aria-label={t('completeTask', { name: task.title }) + (task.priority < 4 ? ', ' + t('priorityN', { n: task.priority }) : '')}
      title={task.priority < 4 ? t('priorityN', { n: task.priority }) : undefined}
      onClick={(e) => {
        e.stopPropagation();
        // In a list, completing shows the tick, the row slides away, and the list closes the gap
        // before the task actually goes. With reduced motion the row only fades.
        const row = e.currentTarget.closest<HTMLElement>('.task');
        if (ticking) return;
        if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(8);
        if (task.completed_at || !row) return toggle(task.id);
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
        let done = false;
        const once = () => {
          if (done) return;
          done = true;
          clearTimeout(fallback);
          finish();
        };
        // A backgrounded renderer may suspend the animation before its promise settles.
        const fallback = window.setTimeout(once, 900);
        block
          .animate([{ height: h + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], {
            delay: 340,
            duration: Math.min(200, 120 + h),
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          })
          .finished.catch(() => {})
          .finally(once);
      }}
    >
      <Icon name="check" />
    </button>
  );
}

/**
 * `sameDay`: the row sits under a heading that already names its date (a day in Upcoming,
 * Today), so the chip says only the time, the repeat and the reminder, and goes if none is set.
 */
export function TaskMeta({ task, showProject, sameDay }: { task: Task; showProject: boolean; sameDay?: boolean }) {
  // Each selector returns only what this row shows, so a change elsewhere in the store
  // (another task, the sidebar, a dialog) does not re-render it.
  const [kidCount, done] = useStore(
    useShallow((s) => {
      const kids = childrenOf(task.id, s.tasks).filter((x) => !x.skipped);
      return [kids.length, kids.filter((x) => x.completed_at).length];
    }),
  );
  // A done task is never late: its date keeps the plain tone.
  const tone = task.completed_at ? '' : dueTone(task.due);
  const project = useStore((s) => s.projects.find((p) => p.id === task.project_id));
  const section = useStore((s) => s.sections.find((x) => x.id === task.section_id));
  const tl = useStore(useShallow((s) => s.labels.filter((l) => task.labels?.includes(l.id))));
  const hasReminder = useStore((s) => s.reminders.some((r) => r.task_id === task.id && !r.deleted_at));
  // Marked only while the server can't be reached: online, a change leaves the outbox in a moment.
  const unsynced = useStore((s) => s.offline && s.pendingTasks.has(task.id));
  const dueText = task.due && !sameDay ? dueLabel({ date: task.due.date }) : '';
  // Under a heading that already names the day, the date is said only on hover ("quiet").
  const quiet = !!task.due && !!sameDay;
  const showDue = !!task.due;
  const today = todayYmd();
  const deadlineTone = task.deadline && !task.completed_at ? (task.deadline < today ? 'overdue' : task.deadline === today ? 'today' : '') : '';
  const estimate = task.estimate_minutes ?? 0;
  const quietOnly = quiet && !task.recurrence && !hasReminder;
  // The priority is the checkbox's colour, and its label says it: no meta of its own.
  const rest = unsynced || kidCount || task.deadline || estimate || tl.length || showProject;
  if (!rest && !showDue) return null;
  return (
    // Only a quiet date to say: the line shows on hover alone, and takes no room otherwise.
    <div className={'meta' + (!rest && quietOnly ? ' only-quiet' : '')}>
      {unsynced && (
        <span className="m unsynced" role="img" aria-label={t('notSynced')} title={t('notSynced')}>
          <Icon name="cloudUp" size={14} />
        </span>
      )}
      {showDue && (
        <span className={'m when tone-' + tone + (quietOnly ? ' quiet' : '')} title={sameDay ? dueLabel(task.due) : undefined}>
          {dueText || (quiet && <span className="quiet-date">{dueLabel({ date: task.due!.date })}</span>)}
          {task.recurrence && <Icon name="repeat" size={12} />}
          {hasReminder && <Icon name="alarm" size={12} />}
        </span>
      )}
      {task.deadline && (
        <span className={'m deadline' + (deadlineTone ? ' tone-' + deadlineTone : '')} title={deadlineTone === 'overdue' ? t('deadlinePassed') : undefined}>
          <Icon name="deadline" size={12} />
          {t('deadlineN', { date: dueLabel({ date: task.deadline }) })}
        </span>
      )}
      {estimate > 0 && (
        <span className="m est" title={t('estimateN', { time: minutesLabel(estimate) })}>
          <Icon name="timer" size={12} />
          {minutesLabel(estimate)}
        </span>
      )}

      {tl.map((l) => (
        <span key={l.id} className="task-label" style={l.color ? ({ '--c': l.color } as React.CSSProperties) : undefined}>
          {l.name}
        </span>
      ))}
      {showProject && (
        <span className="proj" style={{ '--c': project?.color || DEFAULT_COLOR } as React.CSSProperties}>
          {project && <i className="project-dot" />}
          {!project && <ProjectGlyph project={project} size={12} />}
          <bdi>{project ? project.name : t('inbox')}</bdi>
          {section ? ' / ' : ''}
          {section && <bdi>{section.name}</bdi>}
        </span>
      )}
      {kidCount > 0 && (
        <span className="m sub" title={tn('subtasksOf', kidCount, { done })}>
          <Icon name="sub" size={14} />
          {done}/{kidCount}
        </span>
      )}
    </div>
  );
}

// ---- keyboard and selection helpers, shared by the rows and the bulk bar ----

/** The task id of the row a title button belongs to. */
/** The row's time, coloured by its tone; the tone is also spoken, since colour alone carries it. */
function RowTime({ due, done }: { due: NonNullable<Task['due']>; done?: boolean }) {
  const tone = done ? '' : dueTone(due);
  return (
    <time className={'row-time tone-' + tone}>
      {due.time}
      {tone === 'overdue' && <span className="sr-only">, {t('overdue')}</span>}
    </time>
  );
}

const rowId = (title: Element) => (title.closest('.task') as HTMLElement | null)?.dataset.taskId ?? null;

/** The next (1) or previous (-1) task title in the list on screen, in reading order. */
export function siblingTitle(from: Element | null, dir: 1 | -1): HTMLButtonElement | null {
  const all = [...document.querySelectorAll<HTMLButtonElement>('.content .task .title')].filter((el) => el.getClientRects().length > 0);
  if (!from) return dir === 1 ? (all[0] ?? null) : (all[all.length - 1] ?? null);
  const i = all.indexOf(from as HTMLButtonElement);
  return all[i + dir] ?? null;
}

export function toggleSelected(id: string) {
  const s = useStore.getState();
  const next = new Set(s.selected);
  if (!next.delete(id)) next.add(id);
  s.set({ selected: next });
}

/** Ask once, then delete; the keyboard moves on to the next row first. */
export async function askDelete(ids: string[], from?: Element | null) {
  const s = useStore.getState();
  const one = ids.length === 1 ? s.tasks.find((x) => x.id === ids[0]) : null;
  const q = one ? t('deleteTaskQ', { name: one.title }) : tn('deleteTasksQ', ids.length);
  if (!(await confirmAsk(q, t('delete')))) return from && (from as HTMLElement).focus();
  const next = from ? (siblingTitle(from, 1) ?? siblingTitle(from, -1)) : null;
  await s.deleteTask(ids);
  s.set({ selected: new Set() });
  next?.focus();
}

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

/** Whether rows drag with a mouse: touch keeps its own grip and swipe gestures. */
const canMouseDrag = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Whether a row sits inside a TaskGroup, and so is one item of its list. */
const InTaskGroup = createContext(false);

/** One card for a list's rows (a day, a section), split by hairlines. Its rows form a named list. */
export function TaskGroup({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <InTaskGroup.Provider value={true}>
      <div className="task-group" role="list" aria-label={label}>
        {children}
      </div>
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
}: {
  tasks: Task[];
  showProject?: boolean;
  nested?: boolean;
  reorder?: { project_id: string | null; section_id: string | null };
  pageLabel?: string;
  /** The last row of the list's card, usually its "Add task". */
  footer?: ReactNode;
}) {
  const [over, setOver] = useState<string | null>(null); // a task id, or '__end'
  const [dragging, setDragging] = useState<string | null>(null);
  const [moveStatus, setMoveStatus] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const [requestedPage, setPage] = useState(0);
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

  const pageControls = (announce = false) => {
    if (!lastPage) return null;
    const change = (direction: -1 | 1) => {
      pageFocus.current = { edge: 'first' };
      setPage(page + direction);
    };
    return (
      <nav className="task-pages" aria-label={t('taskPages', { list: pageLabel ?? '' })}>
        <span aria-live={announce ? 'polite' : undefined}>{t('taskPageRange', { first: startIndex + 1, last: endIndex, total: tasks.length })}</span>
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
    if (task.project_id !== reorder.project_id) Object.assign(patch, { project_id: reorder.project_id, parent_id: null });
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
      const dragId = moved ? id : null;
      const before = target ?? root.dataset.nextTask ?? null;
      reset();
      if (dragId) moveRef.current(dragId, before);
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
            const id = e.dataTransfer.getData('text/x-task');
            if (id) moveTo(id, target);
          },
        }
      : {};

  return (
    <>
      {reorder && <ReorderHint id="list">{t('reorderHint')}</ReorderHint>}
      {pageControls(true)}
      <TaskGroup label={pageLabel}>
      <div role="none" ref={listRef} className="dnd-list" data-next-task={nextPageTask ?? undefined} onKeyDownCapture={onBoundaryKey}>
        {visibleTasks.map((x, indexOnPage) => {
          const index = startIndex + indexOnPage;
          return (
            <div
              key={x.id}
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
      </TaskGroup>
      {footer}
      {pageControls()}
      {reorder && <div className="sr-only" role="status">{moveStatus}</div>}
    </>
  );
}
