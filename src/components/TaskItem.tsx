import { useState } from 'react';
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
      className={['check', p, (task.completed_at || ticking) && 'on', ticking && 'pop', big && 'big'].filter(Boolean).join(' ')}
      aria-label={t('completed')}
      onClick={(e) => {
        e.stopPropagation();
        // In a list, completing shows the tick and lets the row slide away before it goes (as in Things).
        const row = e.currentTarget.closest('.task');
        if (task.completed_at || !row || ticking || matchMedia('(prefers-reduced-motion: reduce)').matches) return toggle(task.id);
        setTicking(true);
        row.classList.add('leaving');
        setTimeout(() => {
          toggle(task.id);
          // A repeating task stays in the list with its next date: bring the row back.
          row.classList.remove('leaving');
          setTicking(false);
        }, 560);
      }}
    >
      <Icon name="check" />
    </button>
  );
}

export function TaskMeta({ task, showProject }: { task: Task; showProject: boolean }) {
  const projects = useStore((s) => s.projects);
  const sections = useStore((s) => s.sections);
  const labels = useStore((s) => s.labels);
  const all = useStore((s) => s.tasks);
  const kids = all.filter((x) => x.parent_id === task.id && !x.deleted_at && !x.skipped);
  const done = kids.filter((x) => x.completed_at).length;
  const tone = dueTone(task.due);
  const project = projects.find((p) => p.id === task.project_id);
  const section = sections.find((s) => s.id === task.section_id);
  const tl = labels.filter((l) => task.labels?.includes(l.id));
  const hasReminder = useStore((s) => s.reminders.some((r) => r.task_id === task.id && !r.deleted_at));
  const has = kids.length || task.due || task.deadline || tl.length || showProject;
  if (!has) return null;
  return (
    <div className="meta">
      {kids.length > 0 && (
        <span className="m">
          <Icon name="sub" size={14} /> {done}/{kids.length}
        </span>
      )}
      {task.due && (
        <span className={'m tone-' + tone}>
          <Icon name="calendar" size={14} />
          {dueLabel(task.due)}
          {task.recurrence && <Icon name="repeat" size={13} />}
          {hasReminder && <Icon name="alarm" size={13} />}
        </span>
      )}
      {task.deadline && (
        <span className="m">
          <Icon name="deadline" size={14} />
          {dueLabel({ date: task.deadline })}
        </span>
      )}
      {tl.map((l) => (
        <span key={l.id} className="label-chip" style={{ color: l.color }}>
          <Icon name="tag" size={13} />
          <span style={{ color: 'var(--text-2)' }}>{l.name}</span>
        </span>
      ))}
      {showProject && (
        <span className="proj">
          {project ? project.name : t('inbox')}
          {section ? ' / ' + section.name : ''}
          <ProjectGlyph project={project} size={14} />
        </span>
      )}
    </div>
  );
}

export function TaskItem({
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
  const store = useStore();
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pop, setPop] = useState<{ kind: 'date' | 'more' | 'move'; a: Anchor } | null>(null);
  const kids = nested ? childrenOf(task.id, store.tasks).filter((x) => !x.completed_at && !x.skipped) : [];

  if (editing)
    return (
      <div style={{ marginLeft: depth * 28 }}>
        <TaskEditor
          mode="edit"
          initial={task as Partial<NewTask>}
          onCancel={() => setEditing(false)}
          onSubmit={async (f) => {
            setEditing(false);
            await store.updateTask(task.id, {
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
        onClick={() => store.set({ detailTaskId: task.id })}
        onDoubleClick={(e) => {
          e.preventDefault();
          setEditing(true);
        }}
      >
        {kids.length > 0 && (
          <button
            className="collapser tree"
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
          <div className="title">{task.title}</div>
          {task.description && <div className="desc">{task.description.split('\n')[0]}</div>}
          <TaskMeta task={task} showProject={showProject} />
        </div>
        {!task.completed_at && (
          <div className="hover-acts">
            <button
              className="icon-btn sm"
              title={t('edit')}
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
              run: () =>
                store.addTask({
                  title: task.title,
                  description: task.description,
                  project_id: task.project_id,
                  section_id: task.section_id,
                  parent_id: task.parent_id,
                  priority: task.priority,
                  due: task.due,
                  labels: task.labels,
                  recurrence: task.recurrence,
                  position: task.position + 0.5,
                }),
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
}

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
  const store = useStore();
  const [over, setOver] = useState<string | null>(null); // a task id, or '__end'
  const [dragging, setDragging] = useState<string | null>(null);

  const moveTo = (id: string, before: string | null) => {
    setOver(null);
    setDragging(null);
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
    <>
      {tasks.map((x) => (
        <div
          key={x.id}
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
    </>
  );
}
