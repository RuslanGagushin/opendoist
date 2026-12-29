import { DEFAULT_COLOR } from '../lib/colors';
import { createContext, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Task } from '../api/types';
import { dueLabel, dueTone, minutesLabel, todayYmd } from '../lib/dates';
import { t, tn } from '../lib/i18n';
import { childrenOf, useStore } from '../store/store';
import { confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { ProjectGlyph } from './Pickers';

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
          // Held closed until the list is drawn without the row; a row that stays (done, on Calendar) opens again.
          setTimeout(() => {
            closing.cancel();
            if (block.isConnected) block.animate([{ height: '0px', overflow: 'hidden' }, { height: block.offsetHeight + 'px', overflow: 'hidden' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
          }, 0);
        };
        // A backgrounded renderer may suspend the animation before its promise settles.
        const fallback = window.setTimeout(once, 900);
        const closing = block.animate([{ height: h + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], {
          delay: 340,
          duration: Math.min(200, 120 + h),
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'forwards',
        });
        closing.finished.catch(() => {}).finally(once);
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
  // A done task is never late, and under Today's heading the repeat sign needs no "today": the plain tone.
  const tone = task.completed_at || (sameDay && dueTone(task.due) === 'today') ? '' : dueTone(task.due);
  const project = useStore((s) => s.projects.find((p) => p.id === task.project_id));
  const section = useStore((s) => s.sections.find((x) => x.id === task.section_id));
  const tl = useStore(useShallow((s) => s.labels.filter((l) => task.labels?.includes(l.id))));
  const hasReminder = useStore((s) => s.reminders.some((r) => r.task_id === task.id && !r.deleted_at));
  // Marked only while the server can't be reached: online, a change leaves the outbox in a moment.
  const unsynced = useStore((s) => s.offline && s.pendingTasks.has(task.id));
  const dueText = task.due && !sameDay ? dueLabel({ date: task.due.date }) : '';
  // Simple mode: the date and the time on one plate, right after the title and its labels.
  const simple = useStore((s) => s.simple);
  const stamp = simple ? [dueText, task.due?.time].filter(Boolean).join(' ') : '';
  const stampTone = task.completed_at ? 'done' : dueTone(task.due);
  // Under a heading that already names the day, the date is left out ("quiet").
  const quiet = !!task.due && !!sameDay;
  const showDue = !!task.due;
  const today = todayYmd();
  const deadlineTone = task.deadline && !task.completed_at ? (task.deadline < today ? 'overdue' : task.deadline === today ? 'today' : '') : '';
  const estimate = task.estimate_minutes ?? 0;
  const quietOnly = (quiet || simple) && !task.recurrence && !hasReminder;
  // The priority is the checkbox's colour, and its label says it: no meta of its own.
  const rest = unsynced || kidCount || task.deadline || estimate || tl.length || showProject || stamp;
  if (!rest && !showDue) return null;
  return (
    // Only a quiet date to say: the line takes no room.
    <div className={'meta' + (!rest && quietOnly ? ' only-quiet' : '')}>
      {unsynced && (
        <span className="m unsynced" role="img" aria-label={t('notSynced')} title={t('notSynced')}>
          <Icon name="cloudUp" size={14} />
        </span>
      )}
      {showDue && (
        <span className={'m when tone-' + (simple ? '' : tone) + (quietOnly ? ' quiet' : '')} title={sameDay ? dueLabel(task.due) : undefined}>
          {!simple && dueText}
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
      {stamp && (
        <time className={'plate ' + stampTone}>
          {stamp}
          {stampTone === 'overdue' && <span className="sr-only">, {t('overdue')}</span>}
        </time>
      )}
      {kidCount > 0 && (
        <span className="m sub" title={tn('subtasksOf', kidCount, { done })}>
          <Icon name="sub" size={14} />
          {done}/{kidCount}
        </span>
      )}
      {showProject && (
        <span className="proj" style={{ '--c': project?.color || DEFAULT_COLOR } as React.CSSProperties}>
          {project && <i className="project-dot" />}
          {!project && <ProjectGlyph project={project} size={12} />}
          <bdi>{project ? project.name : t('inbox')}</bdi>
          {section ? ' / ' : ''}
          {section && <bdi>{section.name}</bdi>}
        </span>
      )}
    </div>
  );
}

// ---- keyboard and selection helpers, shared by the rows and the bulk bar ----

/** The task id of the row a title button belongs to. */
/** The row's time, coloured by its tone; the tone is also spoken, since colour alone carries it.
    Under a heading that names the day (`sameDay`) it needs no "today": a time ahead is in ink, a past one grey. */
export function RowTime({ due, done, sameDay }: { due: NonNullable<Task['due']>; done?: boolean; sameDay?: boolean }) {
  const own = done ? '' : dueTone(due);
  const tone = sameDay && own === 'today' ? 'ahead' : own;
  return (
    <time className={'row-time tone-' + tone}>
      {due.time}
      {tone === 'overdue' && <span className="sr-only">, {t('overdue')}</span>}
    </time>
  );
}

export const rowId = (title: Element) => (title.closest('.task') as HTMLElement | null)?.dataset.taskId ?? null;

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

/** Whether rows drag with a mouse: touch keeps its own grip and swipe gestures. */
export const canMouseDrag = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Whether a row sits inside a TaskGroup, and so is one item of its list. */
export const InTaskGroup = createContext(false);
