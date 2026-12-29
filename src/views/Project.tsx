import { Fragment, useRef, useState } from 'react';
import type { Section, Task } from '../api/types';
import { confirmAsk } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { ProjectGlyph } from '../components/Pickers';
import { anchorOf, Menu, type Anchor } from '../components/Popover';
import { TaskItem } from '../components/TaskItem';
import { AddTaskRow, QuickEntry, ReorderHint, TaskList } from '../components/TaskList';
import { copyOnDrop, dragIds, droppedTasks, moveBoardTasks, startTaskDrag, taskDragOver } from '../lib/taskDrag';
import { usePlanDialogs } from '../components/PlanDialogs';
import { t, tn } from '../lib/i18n';
import { useTouchCardDrag } from '../lib/touchDrag';
import { sortTasks } from '../lib/sort';
import { rowKey, byPos, openTasks, projectPath, roots, useStore, useSlice } from '../store/store';
import { Empty, Header, ViewMenu, SortNote, byCompleted, DoneGroup } from './shared';

function SectionBlock({ section, tasks, projectId, manual }: { section: Section | null; tasks: Task[]; projectId: string; manual: boolean }) {
  const store = useSlice('deleteSection', 'tasks', 'updateSection');
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<Anchor>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(section?.name ?? '');
  const startRename = () => {
    setName(section?.name ?? '');
    setRenaming(true);
  };
  return (
    <div className="section">
      {section && (
        <div className="section-h">
          <button className="collapser" aria-expanded={!collapsed} aria-label={(collapsed ? t('expand') : t('collapse')) + ' ' + section.name} onClick={() => setCollapsed(!collapsed)}>
            <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size={16} />
          </button>
          {renaming ? (
            <input
              autoFocus
              className="menu-search"
              style={{ margin: 0, flex: 1 }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                setRenaming(false);
                if (name.trim() && name !== section.name) store.updateSection(section.id, { name: name.trim() });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                else if (e.key === 'Escape') {
                  // Cancel: put the old name back, then leave (the blur saves nothing new).
                  e.stopPropagation();
                  setName(section.name);
                  setRenaming(false);
                }
              }}
            />
          ) : (
            <h2 className="title" onDoubleClick={startRename}>
              <bdi>{section.name}</bdi> <span className="cnt">{tasks.length || ''}</span>
            </h2>
          )}
          <span className="acts">
            <button className="icon-btn sm" aria-label={t('sectionActions')} aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
              <Icon name="dots" size={16} />
            </button>
          </span>
          <Menu
            anchor={menu}
            align="right"
            onClose={() => setMenu(null)}
            items={[
              { label: t('edit'), icon: <Icon name="edit" size={18} />, run: startRename },
              {
                label: t('delete'),
                danger: true,
                icon: <Icon name="trash" size={18} />,
                run: async () => {
                  const n = store.tasks.filter((x) => x.section_id === section.id && !x.completed_at && !x.parent_id).length;
                  const q = n ? tn('deleteSectionTasksQ', n, { name: section.name }) : t('deleteSectionQ', { name: section.name });
                  if (await confirmAsk(q, t('delete'))) store.deleteSection(section.id);
                },
              },
            ]}
          />
        </div>
      )}
      {!collapsed && (
        <TaskList
          tasks={tasks}
          reorder={manual ? { project_id: projectId, section_id: section?.id ?? null } : undefined}
          footer={section && <AddTaskRow defaults={{ project_id: projectId, section_id: section.id }} />}
        />
      )}
    </div>
  );
}

function SectionAdder({ projectId, board }: { projectId: string; board?: boolean }) {
  const addSection = useStore((s) => s.addSection);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open)
    return board ? (
      <button className="btn ghost" onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} /> {t('addSection')}
      </button>
    ) : (
      <button className="section-adder" onClick={() => setOpen(true)}>
        {t('addSection')}
      </button>
    );
  const submit = () => {
    if (name.trim()) addSection(projectId, name.trim());
    setName('');
    setOpen(false);
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="field" style={{ marginBottom: 8 }}>
        <input autoFocus placeholder={t('sectionName')} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? submit() : e.key === 'Escape' && setOpen(false))} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn primary" disabled={!name.trim()} onClick={submit}>
          {t('addSection')}
        </button>
        <button className="btn secondary" onClick={() => setOpen(false)}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

export function ProjectView({ id }: { id: string }) {
  const store = useSlice('archiveProject', 'go', 'projectLayout', 'projects', 'sections', 'set', 'showCompleted', 'sortOf', 'sortPrefs', 'tasks');
  const [dragOver, setDragOver] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const project = store.projects.find((p) => p.id === id);
  const pref = store.sortOf('project:' + id);
  const layoutNow = store.projectLayout[id] ?? 'list';
  useTouchCardDrag(boardRef, setDragOver, (tid, col) => moveBoardTasks(dragIds(tid), { section_id: col === '__none' ? null : col }), !!project && layoutNow === 'board');
  if (!project)
    return (
      <div className="view">
        {/* A head even here: on a phone it holds the menu. */}
        <Header title={t('project')} />
        <Empty title={t('projectNotFound')} />
      </div>
    );
  const layout = store.projectLayout[id] ?? 'list';
  const sections = store.sections.filter((s) => s.project_id === id).sort(byPos);
  const secIds = new Set(sections.map((s) => s.id));
  const open = roots(openTasks(store.tasks).filter((x) => x.project_id === id), store.tasks);
  const inSection = (sid: string | null) =>
    sortTasks(open.filter((x) => (sid ? x.section_id === sid : !x.section_id || !secIds.has(x.section_id))), pref);
  const done = store.tasks.filter((x) => x.project_id === id && x.completed_at && !x.skipped && !x.parent_id).sort(byCompleted);
  const path = projectPath(store.projects, id);
  const subs = store.projects.filter((p) => p.parent_id === id && !p.archived).sort(byPos);

  const header = (
    <Header
      title={project.name}
      kind={t('project')}
      sub={
        (path.length > 1 || pref.by !== 'manual') && (
          <>
            {/* the parent projects, as a way up: "‹ Work" or "‹ Work / Website" */}
            {path.length > 1 && <Icon name="chevronLeft" size={14} />}
            {path.slice(0, -1).map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && <span aria-hidden="true">/</span>}
                <button className="up" onClick={() => store.go({ kind: 'project', id: p.id })}>
                  {p.name}
                </button>
              </Fragment>
            ))}
            <SortNote sortKey={'project:' + id} />
          </>
        )
      }
    >
      {project.archived ? (
        <button className="btn secondary" onClick={() => store.archiveProject(id, false)}>
          <Icon name="archive" size={16} /> {t('unarchive')}
        </button>
      ) : (
        <ViewMenu
          label="projectOptions"
          sortKey={'project:' + id}
          layoutKey={id}
          extra={[
            { label: t('editProject'), icon: <Icon name="edit" size={18} />, run: () => store.set({ projectDialog: { mode: 'edit', id } }) },
            { label: t('addSeveral'), icon: <Icon name="list" size={18} />, run: () => usePlanDialogs.setState({ several: { project_id: id, section_id: null } }) },
          ]}
        />
      )}
      {project.archived && (
        <button className="icon-btn" aria-label={t('editProject')} title={t('editProject')} onClick={() => store.set({ projectDialog: { mode: 'edit', id } })}>
          <Icon name="edit" size={18} />
        </button>
      )}
    </Header>
  );

  const archivedNote = project.archived && (
    <div className="archived-note">
      <Icon name="archive" size={16} />
      <span>
        <b>{t('projectArchived')}.</b> {t('projectArchivedHint')}
      </span>
    </div>
  );

  const subList = subs.length > 0 && (
    <div style={{ marginBottom: 16 }}>
      {subs.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
          <span className="cnt" style={{ color: 'var(--text-3)', fontSize: 'var(--fs-xs)' }}>
            {openTasks(store.tasks).filter((x) => x.project_id === p.id && !x.parent_id).length || ''}
          </span>
        </button>
      ))}
    </div>
  );

  if (layout === 'board') {
    const cols: (Section | null)[] = [null, ...sections];
    return (
      <div className="view wide">
        {header}
        {archivedNote}
        <QuickEntry defaults={{ project_id: id }} />
        {subList}
        {layoutNow === 'board' && <ReorderHint id="board">{t('reorderBoardHint')}</ReorderHint>}
        <div className="board" ref={boardRef}>
          {cols.map((s) => {
            const key = s?.id ?? '__none';
            const list = inSection(s?.id ?? null);
            if (!s && !list.length && sections.length) return null;
            return (
              <div
                key={key}
                data-col={key}
                className={'column' + (dragOver === key ? ' drop' : '')}
                onDragOver={(e) => {
                  if (taskDragOver(e)) setDragOver(key);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragOver((cur) => (cur === key ? null : cur))}
                onDrop={(e) => {
                  setDragOver(null);
                  if (copyOnDrop(e, { project_id: id, section_id: s?.id ?? null, rows: list })) return;
                  moveBoardTasks(droppedTasks(e), { section_id: s?.id ?? null });
                }}
              >
                <div className="section-h">
                  <h2 className="title">
                    <bdi>{s ? s.name : t('noSection')}</bdi> <span className="cnt">{list.length || ''}</span>
                  </h2>
                </div>
                {list.map((x) => (
                  <div key={rowKey(x.id)} className="card" data-id={x.id} draggable onDragStart={(e) => e.target === e.currentTarget && startTaskDrag(e, x.id)}>
                    <TaskItem task={x} nested={false} />
                  </div>
                ))}
                <AddTaskRow defaults={{ project_id: id, section_id: s?.id ?? null }} />
              </div>
            );
          })}
          <div className="column col-adder">
            <SectionAdder projectId={id} board />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="view">
      {header}
      {archivedNote}
      <QuickEntry defaults={{ project_id: id }} />
      {subList}
      {/* Tasks outside any section get their block (and its "Add task") only when there are some,
          or when there are no sections at all; otherwise each section's own row is the way in. */}
      {(inSection(null).length > 0 || !sections.length) && (
        <SectionBlock section={null} tasks={inSection(null)} projectId={id} manual={pref.by === 'manual'} />
      )}
      {!open.length && !sections.length && <Empty title={t('projectEmpty')} hint={t('projectEmptyHint')} />}
      <SectionAdder projectId={id} />
      {sections.map((s) => (
        <div key={s.id}>
          <SectionBlock section={s} tasks={inSection(s.id)} projectId={id} manual={pref.by === 'manual'} />
          <SectionAdder projectId={id} />
        </div>
      ))}
      {/* Touch screens have no hover, so the in-between adders are hidden there and this one is shown. */}
      <div className="touch-only" style={{ marginBottom: 16 }}>
        <SectionAdder projectId={id} board />
      </div>
      <DoneGroup tasks={done} openKey={id} open={!!store.showCompleted[id]} />
    </div>
  );
}
