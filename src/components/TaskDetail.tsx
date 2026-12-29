import { PanelGrip } from './PanelGrip';
import { useDetailLayout, useLayout } from '../store/layout';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Comment } from '../api/types';
import { dueLabel, dueTone, minutesLabel, parseMinutes, todayYmd } from '../lib/dates';
import { useChrome } from '../store/chrome';
import { isTouch, useFocusTrap } from '../lib/a11y';
import { sayAdded } from '../lib/added';
import { DEFAULT_COLOR } from '../lib/colors';
import { hasMarks, Rich } from '../lib/markdown';
import { locale, named, t } from '../lib/i18n';
import { rowKey, byPos, childrenOf, currentId, projectPath, useStore, useSlice } from '../store/store';
import { clearTaskDate, confirmAsk } from './Dialogs';
import { Icon } from './Icon';
import { Leave, openLayers } from './Leave';
import { DatePicker, LabelPicker, PriorityFlag, priorityName, PriorityPicker, ProjectGlyph, ProjectPicker } from './Pickers';
import { anchorOf, Menu, Popover, type Anchor } from './Popover';
import { LaterMenu, TaskItem } from './TaskItem';
import { AddTaskRow } from './TaskList';
import { Checkbox } from './TaskParts';
import { TaskReminders } from './Reminders';
import { TaskEditor } from './TaskEditor';

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  // border-box: add the border, which scrollHeight leaves out
  el.style.height = el.scrollHeight + el.offsetHeight - el.clientHeight + 'px';
}

/** The estimates offered in the task panel, in minutes. */
const ESTIMATES = [5, 15, 30, 45, 60, 90, 120, 180, 240];

export function TaskDetail() {
  const store = useSlice(
    'client',
    'deleteTask',
    'detailTaskId',
    'duplicateTask',
    'labels',
    'projects',
    'sections',
    'set',
    'tasks',
    'toast',
    'updateTask',
    'user',
  );
  const simple = useStore((s) => s.simple);
  const hasReminder = useStore((s) => s.reminders.some((r) => r.task_id === s.detailTaskId && !r.deleted_at));
  const id = store.detailTaskId;
  const task = store.tasks.find((x) => x.id === id);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [pop, setPop] = useState<{ kind: 'project' | 'date' | 'prio' | 'labels' | 'more' | 'deadline' | 'estimate' | 'minutes' | 'later'; a: Anchor } | null>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [commentsFailed, setCommentsFailed] = useState(false);
  const [commentsTry, setCommentsTry] = useState(0);
  const [draft, setDraft] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);
  const [writing, setWriting] = useState(false); // the description is being edited: its text as typed, not as shown
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const dlgRef = useRef<HTMLDivElement>(null);
  const { wide, dock } = useDetailLayout();
  const drafts = useRef(new Map<string, string>());
  useEffect(() => {
    setDraft(id ? (drafts.current.get(id) ?? '') : '');
    setPop(null);
    setDoneOpen(false);
    setWriting(false);
    dlgRef.current?.querySelector('.cols')?.scrollTo(0, 0);
  }, [id]);
  const trap = useFocusTrap(dlgRef, !!task, () => dlgRef.current);

  // Size the title and description to their text after layout, and again whenever the width changes
  // (on a phone the modal's width is only known once it is on screen).
  // Only when the text changes: autosize forces a layout of the whole page, list included.
  useLayoutEffect(() => {
    autosize(titleRef.current);
    autosize(descRef.current);
  }, [id, title, desc, writing]);
  useLayoutEffect(() => {
    const el = descRef.current;
    if (!writing || !el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [writing]);
  useEffect(() => {
    const el = titleRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      autosize(titleRef.current);
      autosize(descRef.current);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [id]);

  // What was typed into the title or description and not yet saved, with the task it belongs to.
  // Closing, going back or moving elsewhere removes or refills the fields without a blur event.
  const typed = useRef<{ id: string; title?: string; description?: string } | null>(null);
  const typedIn = (taskId: string) => (typed.current?.id === taskId ? typed.current : (typed.current = { id: taskId }));
  const flush = () => {
    const w = typed.current;
    typed.current = null;
    if (!w) return;
    const s = useStore.getState();
    const cur = s.tasks.find((x) => x.id === currentId(w.id));
    if (!cur) return;
    const patch: { title?: string; description?: string } = {};
    const tt = w.title?.trim();
    if (tt && tt !== cur.title) patch.title = tt;
    if (w.description !== undefined && w.description !== (cur.description ?? '')) patch.description = w.description;
    if (patch.title !== undefined || patch.description !== undefined) void s.updateTask(cur.id, patch);
  };
  useLayoutEffect(
    () => () => {
      // The server naming a new task changes the id, not the task: keep typing.
      const w = typed.current;
      if (w && currentId(w.id) === useStore.getState().detailTaskId) w.id = currentId(w.id);
      else flush();
    },
    [id],
  );
  useLayoutEffect(() => () => flush(), []);

  // Take the task's text, but never over what is being typed: a sync can bring a change to
  // either field while the other, or the same one, is being edited here.
  const shown = useRef({ id: '', title: '', desc: '' });
  useEffect(() => {
    const was = shown.current;
    const now = { id: task?.id ?? '', title: task?.title ?? '', desc: task?.description ?? '' };
    shown.current = now;
    const same = currentId(was.id) === now.id; // a new task's own id replaces its temporary one
    // A field that takes the task's text holds nothing of the user's any more.
    const mine = typed.current?.id === now.id ? typed.current : null;
    if (!same || title === was.title) {
      setTitle(now.title);
      if (mine && title === was.title && was.title !== now.title) delete mine.title;
    }
    if (!same || desc === was.desc) {
      setDesc(now.desc);
      if (mine && desc === was.desc && was.desc !== now.desc) delete mine.description;
    }
  }, [task?.id, task?.title, task?.description]);

  useEffect(() => {
    setComments(null);
    setCommentsFailed(false);
    if (!id || id.startsWith('tmp:')) return;
    let live = true;
    store
      .client()
      .comments(id)
      .then((c) => live && setComments(c))
      .catch(() => live && setCommentsFailed(true));
    return () => {
      live = false;
    };
  }, [id, commentsTry]);

  const close = () => {
    flush();
    useStore.getState().set({ detailTaskId: null });
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!id) return;
    const h = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !openLayers('.detail-dock ~ .scrim, .scrim.sheet, .pop, .scrim.center').length
      )
        closeRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [id]);

  if (!task) return null;
  // Moving to another task (arrows, parent, sub-task) keeps what was typed here.
  const show = (next: string) => {
    flush();
    store.set({ detailTaskId: next });
  };
  const path = projectPath(store.projects, task.project_id);
  const project = path[path.length - 1];
  const section = store.sections.find((s) => s.id === task.section_id);
  const kids = childrenOf(task.id, store.tasks).filter((x) => !x.skipped);
  const openKids = kids.filter((x) => !x.completed_at);
  const doneKids = kids.filter((x) => x.completed_at);
  const parent = store.tasks.find((x) => x.id === task.parent_id);
  const tl = store.labels.filter((l) => task.labels?.includes(l.id)).sort(byPos);

  // up / down through the siblings of the current list
  const siblings = store.tasks.filter((x) => (x.project_id ?? null) === (task.project_id ?? null) && (x.parent_id ?? null) === (task.parent_id ?? null) && !x.completed_at).sort(byPos);
  const idx = siblings.findIndex((x) => x.id === task.id);

  const saveTitle = () => {
    if (title.trim()) setTitle(title.trim());
    flush();
  };

  const sendComment = async () => {
    const body = draft.trim();
    if (!body) return;
    drafts.current.delete(task.id);
    setDraft('');
    try {
      const c = await store.client().addComment(task.id, body);
      if (useStore.getState().detailTaskId === task.id) setComments((cs) => [...(cs ?? []), c]);
    } catch (e) {
      store.toast(t('syncError', { msg: String((e as Error).message) }));
      if (!drafts.current.has(task.id)) {
        drafts.current.set(task.id, body);
        if (useStore.getState().detailTaskId === task.id) setDraft(body);
      }
    }
  };

  const me = store.user;

  const commentsBlock = (
    <div className="blk">
      <div className="blk-h">
        {t('comments')} {comments && comments.length > 0 && <span className="c">{comments.length}</span>}
      </div>
      {commentsFailed && (
        <p className="hint comments-failed" role="alert">
          {t('commentsFailed')}
          <button className="link" onClick={() => setCommentsTry((n) => n + 1)}>
            {t('tryAgain')}
          </button>
        </p>
      )}
      {comments
        ?.filter((c) => !c.deleted_at)
        .map((c) => {
          const mine = c.author_id === me?.id;
          const author = mine ? me?.name || me?.email || '' : typeof c.author_name === 'string' && c.author_name ? c.author_name : t('someone');
          return (
            <div className="comment" key={c.id}>
              <span className="avatar">{author.slice(0, 1).toUpperCase()}</span>
              <div className="cb">
                <div className="ch">
                  <b>{author}</b>
                  <span className="when">
                    {new Date(c.created_at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div className="txt">{c.body}</div>
              </div>
              {mine && (
                <button
                  className="icon-btn sm del"
                  aria-label={t('deleteComment')}
                  onClick={async () => {
                    setComments((cs) => cs?.filter((x) => x.id !== c.id) ?? null);
                    try {
                      await store.client().deleteComment(c.id);
                    } catch (e) {
                      // Not deleted on the server: put it back where it was, unless another task is open by now
                      // or the comments were loaded again.
                      if (useStore.getState().detailTaskId === task.id)
                        setComments((cs) => (cs && !cs.some((x) => x.id === c.id) ? [...cs, c].sort((a, b) => a.created_at - b.created_at) : cs));
                      store.toast(t('commentDeleteFailed', { msg: String((e as Error).message) }));
                    }
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
          );
        })}
      {!task.id.startsWith('tmp:') && (
        <div className="comment-box">
          <span className="avatar">{(me?.name || me?.email || '?').slice(0, 1).toUpperCase()}</span>
          <div className="inp">
            <textarea
              rows={1}
              aria-label={t('writeComment')}
              placeholder={t('writeComment')}
              value={draft}
              onChange={(e) => {
                drafts.current.set(task.id, e.target.value);
                setDraft(e.target.value);
                autosize(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendComment();
              }}
            />
            {draft.trim() && (
              <div className="row">
                <button
                  className="btn secondary"
                  onClick={() => {
                    drafts.current.delete(task.id);
                    setDraft('');
                  }}
                >
                  {t('cancel')}
                </button>
                <button className="btn primary" onClick={sendComment}>
                  {t('comment')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
  // In the floating window the comments sit under the sub-tasks; docked (one column), last.
  const split = wide && !dock;
  const prioName = priorityName(task.priority);
  const where = (project ? path.map((p) => p.name).join(' / ') : t('inbox')) + (section ? ' / ' + section.name : '');

  const dateRow = (
    <div className="prop prop-date">
      <div className="k">{t('date')}</div>
      <button aria-haspopup="dialog" aria-label={named('date', task.due ? dueLabel(task.due) : t('noDate'))} className={'v ' + (task.due ? 'tone-' + dueTone(task.due) : '')} onClick={(e) => setPop({ kind: 'date', a: anchorOf(e) })}>
        <Icon name="calendar" size={16} />
        <span className="e">{task.due ? dueLabel(task.due) : t('noDate')}</span>
        {task.recurrence && <Icon name="repeat" size={14} />}
      </button>
    </div>
  );
  const repeatRow = task.recurrence && (
    <div className="prop">
      <div className="k">{t('repeat')}</div>
      <button aria-haspopup="dialog" aria-label={named('repeat', task.recurrence)} className="v" onClick={(e) => setPop({ kind: 'date', a: anchorOf(e) })}>
        <Icon name="repeat" size={16} />
        <span className="e">{task.recurrence}</span>
      </button>
    </div>
  );
  // what is set comes first, the offers to add the rest after it
  const extraRows = [
    {
      set: !!task.deadline,
      row: (
        <div className="prop" key="deadline">
          <div className="k">{t('deadline')}</div>
          <button
            aria-haspopup="dialog"
            aria-label={task.deadline ? named('deadline', dueLabel({ date: task.deadline })) : undefined}
            className={'v' + (task.deadline ? '' : ' empty') + (task.deadline && !task.completed_at && task.deadline < todayYmd() ? ' tone-overdue' : '')}
            onClick={(e) => setPop({ kind: 'deadline', a: anchorOf(e) })}
          >
            <Icon name="deadline" size={16} />
            <span className={task.deadline ? 'e' : 'e hint'}>{task.deadline ? dueLabel({ date: task.deadline }) : t('addDeadline')}</span>
          </button>
        </div>
      ),
    },
    {
      set: !!task.estimate_minutes,
      row: (
        <div className="prop" key="estimate">
          <div className="k">{t('estimate')}</div>
          <button aria-haspopup="menu" aria-label={task.estimate_minutes ? named('estimate', minutesLabel(task.estimate_minutes)) : undefined} className={'v' + (task.estimate_minutes ? '' : ' empty')} onClick={(e) => setPop({ kind: 'estimate', a: anchorOf(e) })}>
            <Icon name="timer" size={16} />
            <span className={task.estimate_minutes ? 'e' : 'e hint'}>{task.estimate_minutes ? minutesLabel(task.estimate_minutes) : t('addEstimate')}</span>
          </button>
        </div>
      ),
    },
    {
      set: hasReminder,
      row: (
        <div className="prop" key="reminders">
          <div className="k">{t('reminders')}</div>
          <TaskReminders task={task} />
        </div>
      ),
    },
  ]
    .sort((a, b) => Number(b.set) - Number(a.set))
    .map((x) => x.row);
  const projectRow = (
    <div className="prop prop-project">
      <div className="k">{t('project')}</div>
      <button aria-haspopup="dialog" aria-label={named('project', (project ? project.name : t('inbox')) + (section ? ' / ' + section.name : ''))} className="v" style={simple && project ? ({ '--c': project.color || DEFAULT_COLOR } as React.CSSProperties) : undefined} onClick={(e) => setPop({ kind: 'project', a: anchorOf(e) })}>
        <ProjectGlyph project={project} size={16} />
        <span className="e">
          {project ? project.name : t('inbox')}
          {section ? ' / ' + section.name : ''}
        </span>
        <Icon name="chevronDown" size={14} />
      </button>
    </div>
  );
  const priorityRow = (
    <div className="prop prop-prio">
      <div className="k">{t('priority')}</div>
      <button aria-haspopup="dialog" aria-label={named('priority', prioName)} className={'v' + (simple && task.priority < 4 ? ' prio' + task.priority : '')} onClick={(e) => setPop({ kind: 'prio', a: anchorOf(e) })}>
        <PriorityFlag p={task.priority} size={16} />
        <span className="e">{prioName}</span>
      </button>
    </div>
  );
  const labelsRow = (
    <div className="prop">
      <div className="k">{t('labels')}</div>
      {/* Like Reminders below it: with none yet, the row says what it does. */}
      <button aria-haspopup="dialog" aria-label={tl.length ? named('labels', tl.map((l) => l.name).join(', ')) : undefined} className={'v' + (tl.length ? '' : ' empty')} onClick={(e) => setPop({ kind: 'labels', a: anchorOf(e) })}>
        {tl.length ? (
          <>
            <Icon name="tag" size={16} />
            <span className="e">{simple ? tl.map((l) => '@' + l.name).join(' ') : tl.map((l) => l.name).join(', ')}</span>
            <Icon name="plus" size={14} />
          </>
        ) : (
          <>
            <Icon name="plus" size={16} />
            <span className="e">{t('addLabel')}</span>
          </>
        )}
      </button>
    </div>
  );
  const trash = (
    <button
      className="icon-btn sm"
      aria-label={t('delete')}
      title={t('delete')}
      onClick={async () => {
        if (await confirmAsk(t('deleteTaskQ', { name: task.title }), t('delete'))) store.deleteTask(task.id);
      }}
    >
      <Icon name="trash" size={16} />
    </button>
  );
  const titleField = (
    <textarea
      className="ttitle"
      dir="auto"
      rows={1}
      ref={titleRef}
      aria-label={t('taskName')}
      value={title}
      onChange={(e) => {
        const next = e.target.value.replace(/\n/g, '');
        typedIn(task.id).title = next;
        setTitle(next);
        autosize(e.target);
      }}
      onBlur={saveTitle}
      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())}
    />
  );
  // Simple mode's one table of properties, right under the description (floating: in the side column).
  const props = (
    <div className="props">
      {dateRow}
      {priorityRow}
      {projectRow}
      {labelsRow}
      {repeatRow}
      {extraRows}
    </div>
  );

  return (
    <div className={dock ? 'detail-dock' : 'scrim full'} onMouseDown={dock ? undefined : close}>
      {dock && <PanelGrip side="right" />}
      <div
        ref={dlgRef}
        className="modal detail"
        role={dock ? 'region' : 'dialog'}
        aria-modal={dock ? undefined : true}
        aria-label={task.title}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={dock ? undefined : trap}
      >
        <div className="modal-h detail-h">
          {/* The checkbox, the date (cleared from its picker's "No date"), the priority's flag, then the ways around */}
          <Checkbox task={task} />
          {/* Simple mode says the way to the task here; its date and priority are lines of the table below. */}
          {simple ? (
            <span className="detail-path">{where}</span>
          ) : (
            <>
              <span className="detail-h-sep" aria-hidden="true" />
              <button aria-haspopup="dialog" aria-label={task.due ? named('date', dueLabel(task.due)) : undefined} className={'detail-due' + (task.due && !task.completed_at ? ' tone-' + dueTone(task.due) : '')} onClick={(e) => setPop({ kind: 'date', a: anchorOf(e) })}>
                <Icon name="calendar" size={16} />
                <span>{task.due ? dueLabel(task.due) : t('noDate')}</span>
                {task.recurrence && <Icon name="repeat" size={14} />}
              </button>
            </>
          )}
          <span className="sp" />
          {!simple && (
            <button className="icon-btn sm" aria-haspopup="dialog" aria-label={named('priority', prioName)} title={prioName} onClick={(e) => setPop({ kind: 'prio', a: anchorOf(e) })}>
              <PriorityFlag p={task.priority} size={16} />
            </button>
          )}
          <button className="icon-btn sm hide-phone" aria-label={t('previousTask')} disabled={idx <= 0} onClick={() => idx > 0 && show(siblings[idx - 1].id)}>
            <Icon name="chevronUp" size={18} />
          </button>
          <button
            className="icon-btn sm hide-phone"
            aria-label={t('nextTask')}
            disabled={idx < 0 || idx >= siblings.length - 1}
            onClick={() => idx >= 0 && idx < siblings.length - 1 && show(siblings[idx + 1].id)}
          >
            <Icon name="chevronDown" size={18} />
          </button>
          <button className="icon-btn sm" aria-label={t('more')} aria-haspopup="menu" onClick={(e) => setPop({ kind: 'more', a: anchorOf(e) })}>
            <Icon name="dots" size={18} />
          </button>
          {simple && trash}
          <button className="icon-btn sm" aria-label={t('close')} onClick={close}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="cols">
          <div className="left">
            {parent && (
              <button className="btn ghost" style={{ marginBottom: 8 }} onClick={() => show(parent.id)}>
                <Icon name="sub" size={14} /> {parent.title}
              </button>
            )}
            {simple ? <div className="ttitle-row">{titleField}</div> : titleField}
            {!writing && hasMarks(desc) ? (
              <div className="tdesc rich" dir="auto" onClick={() => !getSelection()?.toString() && setWriting(true)}>
                <Rich text={desc} />
                <button className="icon-btn sm" aria-label={t('editDescription')} title={t('editDescription')} onClick={() => setWriting(true)}>
                  <Icon name="edit" size={16} />
                </button>
              </div>
            ) : (
            <textarea
              className="tdesc"
              dir="auto"
              rows={1}
              ref={descRef}
              aria-label={t('description')}
              placeholder={t('description')}
              value={desc}
              onChange={(e) => {
                typedIn(task.id).description = e.target.value;
                setDesc(e.target.value);
                autosize(e.target);
              }}
              onFocus={() => setWriting(true)}
              onBlur={() => {
                flush();
                setWriting(false);
              }}
            />
            )}
            {simple && !split && props}

            <div className="blk">
              <div className="blk-h">
                {t('subtasks')} {kids.length > 0 && <span className="c">{kids.length - openKids.length}/{kids.length}</span>}
              </div>
              {openKids.map((k) => (
                <TaskItem key={rowKey(k.id)} task={k} />
              ))}
              {doneKids.length > 0 && (
                <div className="done-group">
                  <div className="section-h">
                    <button className="fold" aria-expanded={doneOpen} onClick={() => setDoneOpen(!doneOpen)}>
                      <Icon name={doneOpen ? 'chevronDown' : 'chevronRight'} size={14} />
                      <span className="title">{t('completed')}</span>
                      <span className="cnt">{doneKids.length}</span>
                    </button>
                  </div>
                  {doneOpen && doneKids.map((k) => <TaskItem key={rowKey(k.id)} task={k} />)}
                </div>
              )}
              <AddTaskRow label={t('addSubtask')} defaults={{ parent_id: task.id, project_id: task.project_id, section_id: task.section_id }} />
            </div>
            {split && commentsBlock}
          </div>

          <div className="right">
            {simple ? (
              split && props
            ) : (
              <>
                <div className="blk">
                  <div className="blk-h">{t('when')}</div>
                  {/* the date is the header's: the body doesn't repeat it */}
                  {dateRow}
                  {repeatRow}
                  {extraRows}
                </div>
                <div className="blk">
                  <div className="blk-h">{t('details')}</div>
                  {/* the project is the foot's and the priority the header's flag: the body doesn't repeat them */}
                  {projectRow}
                  {priorityRow}
                  {labelsRow}
                </div>
              </>
            )}
            {!split && commentsBlock}
            <div className="detail-created">{t('createdOn', { date: new Date(task.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: new Date(task.created_at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) })}</div>
          </div>
        </div>
        {/* the foot: where the task lives, and a way to delete it */}
        {!simple && (
          <div className="detail-f">
            <button aria-haspopup="dialog" aria-label={named('project', where)} className="detail-proj" onClick={(e) => setPop({ kind: 'project', a: anchorOf(e) })}>
              <ProjectGlyph project={project} size={14} />
              <span>{where}</span>
            </button>
            {trash}
          </div>
        )}

        {pop?.kind === 'project' && (
          <ProjectPicker
            anchor={pop.a}
            onClose={() => setPop(null)}
            projectId={task.project_id}
            sectionId={task.section_id}
            onChange={(p, s) => store.updateTask(task.id, { project_id: p, section_id: s, ...(p !== task.project_id ? { parent_id: null } : {}) })}
          />
        )}
        {pop?.kind === 'date' && (
          <DatePicker
            anchor={pop.a}
            onClose={() => setPop(null)}
            due={task.due}
            recurrence={task.recurrence}
            onChange={(due, recurrence) => due ? store.updateTask(task.id, { due, recurrence }) : clearTaskDate(task)}
          />
        )}
        {pop?.kind === 'deadline' && (
          <DatePicker
            anchor={pop.a}
            dateOnly
            onClose={() => setPop(null)}
            due={task.deadline ? { date: task.deadline } : null}
            recurrence={null}
            onChange={(due) => store.updateTask(task.id, { deadline: due?.date ?? null })}
          />
        )}
        {pop?.kind === 'estimate' && (
          <Menu
            anchor={pop.a}
            onClose={() => setPop(null)}
            items={[
              ...ESTIMATES.map((m) => ({ label: minutesLabel(m), checked: task.estimate_minutes === m, run: () => store.updateTask(task.id, { estimate_minutes: m }) })),
              // A length from the menu, or one typed.
              { label: t('otherEstimate'), checked: !!task.estimate_minutes && !ESTIMATES.includes(task.estimate_minutes), run: () => setPop({ kind: 'minutes', a: pop.a }) },
              { sep: true },
              { label: t('noEstimate'), checked: !task.estimate_minutes, run: () => store.updateTask(task.id, { estimate_minutes: null }) },
            ]}
          />
        )}
        {pop?.kind === 'minutes' && (
          <MinutesField anchor={pop.a} value={task.estimate_minutes ?? null} onClose={() => setPop(null)} onPick={(m) => store.updateTask(task.id, { estimate_minutes: m })} />
        )}
        {pop?.kind === 'later' && (
          <LaterMenu anchor={pop.a} ids={[task.id]} onClose={() => setPop(null)} onPick={() => setPop({ kind: 'date', a: pop.a })} />
        )}
        {pop?.kind === 'prio' && (
          <PriorityPicker anchor={pop.a} onClose={() => setPop(null)} value={task.priority} onChange={(p) => store.updateTask(task.id, { priority: p })} />
        )}
        {pop?.kind === 'labels' && (
          <LabelPicker anchor={pop.a} onClose={() => setPop(null)} value={task.labels ?? []} onChange={(ids) => store.updateTask(task.id, { labels: ids })} />
        )}
        {pop?.kind === 'more' && (
          <Menu
            anchor={pop.a}
            align="right"
            onClose={() => setPop(null)}
            items={[
              { label: t('later'), icon: <Icon name="later" size={18} />, run: () => setPop({ kind: 'later', a: pop.a }) },
              // A finger has no Shift-click: from here the list's rows are ticked one by one.
              ...(isTouch() && !task.completed_at
                ? [{ label: t('select'), icon: <Icon name="checkCircle" size={18} />, run: () => (flush(), store.set({ detailTaskId: null, selected: new Set([task.id]) })) }]
                : []),
              { label: t('duplicate'), icon: <Icon name="list" size={18} />, run: () => void store.duplicateTask(task.id) },
              // Docked beside the list or floating over it: with the panel's head kept to a few buttons, the choice lives here.
              ...(wide ? [{ label: t(dock ? 'floatDetails' : 'dockDetails'), icon: <Icon name="sidebar" size={18} />, run: () => useLayout.setState({ dockDetails: !dock }) }] : []),
            ]}
          />
        )}
        <Leave of={dlgRef} />
      </div>
    </div>
  );
}

/** An estimate typed as a length: "1h 20m", "1:20", "45". */
function MinutesField({ anchor, value, onClose, onPick }: { anchor: Anchor; value: number | null; onClose: () => void; onPick: (m: number) => void }) {
  const [text, setText] = useState(value ? minutesLabel(value) : '');
  const [bad, setBad] = useState(false);
  const save = () => {
    const m = parseMinutes(text);
    if (!m) return setBad(true);
    onPick(m);
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} label={t('estimate')} className="minutes">
      <input
        className="menu-search"
        autoFocus
        aria-label={t('estimate')}
        aria-invalid={bad || undefined}
        placeholder={t('typeLength')}
        value={text}
        enterKeyHint="done"
        onChange={(e) => {
          setText(e.target.value);
          setBad(false);
        }}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      {bad && (
        <div className="hint err-hint" role="alert">
          {t('lengthNotUnderstood')}
        </div>
      )}
      <button className="btn primary" disabled={!text.trim()} onClick={save}>
        {t('save')}
      </button>
    </Popover>
  );
}

export function QuickAdd() {
  const store = useSlice('quickAdd', 'set');
  const ref = useRef<HTMLDivElement>(null);
  const trap = useFocusTrap(ref, store.quickAdd.open);
  if (!store.quickAdd.open) return null;
  const close = () => store.set({ quickAdd: { open: false } });
  return (
    <div className="scrim sheet" onMouseDown={close}>
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('addTask')}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          trap(e);
          // Escape anywhere in the sheet closes it (the title field also handles it itself).
          if (e.key === 'Escape' && !e.defaultPrevented && !openLayers('.pop').length) close();
        }}
      >
        <QuickAddEditor onClose={close} />
        <p className="quick-example">{t('quickAddExample')}</p>
        <Leave of={ref} />
      </div>
    </div>
  );
}

function QuickAddEditor({ onClose }: { onClose: () => void }) {
  const store = useSlice('addTask', 'quickAdd');
  return (
    <TaskEditor
      mode="new"
      initial={store.quickAdd.defaults ?? defaultsForView()}
      onCancel={onClose}
      onSubmit={async (f) => {
        onClose();
        sayAdded(await store.addTask(f));
      }}
    />
  );
}

/** Quick add starts in the project or date of the screen it is opened from, like the original. */
export function defaultsForView() {
  const v = useStore.getState().view;
  if (v.kind === 'project') return { project_id: v.id };
  if (v.kind === 'label') return { labels: [v.id] };
  if (v.kind === 'today') return { due: { date: todayYmd() } };
  if (v.kind === 'upcoming' || v.kind === 'calendar') return { due: { date: useChrome.getState().day || todayYmd() } };
  return {};
}
