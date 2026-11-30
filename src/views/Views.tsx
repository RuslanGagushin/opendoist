import { useEffect, useMemo, useState } from 'react';
import type { Section, Task } from '../api/types';
import { confirmAsk } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { DatePicker, ProjectGlyph } from '../components/Pickers';
import { anchorOf, Menu, type Anchor } from '../components/Popover';
import { AddTaskRow, TaskItem, TaskList } from '../components/TaskItem';
import { addDays, cap, dayHeading, parseYmd, startOfWeek, todayYmd, weekdayName, ymd } from '../lib/dates';
import { locale, t } from '../lib/i18n';
import { byPos, openTasks, projectPath, roots, useStore } from '../store/store';

// ---------------------------------------------------------------- shared

function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="empty">
      <svg className="art" viewBox="0 0 140 120" fill="none">
        <ellipse cx="70" cy="104" rx="52" ry="8" fill="var(--line)" />
        <rect x="34" y="20" width="72" height="80" rx="8" fill="var(--bg-sidebar)" stroke="var(--line-2)" strokeWidth="2" />
        <circle cx="50" cy="42" r="6" stroke="var(--accent)" strokeWidth="2" />
        <path d="M47.5 42l2 2 3.5-4" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <rect x="62" y="39" width="32" height="6" rx="3" fill="var(--line-2)" />
        <circle cx="50" cy="62" r="6" stroke="var(--line-2)" strokeWidth="2" />
        <rect x="62" y="59" width="26" height="6" rx="3" fill="var(--line-2)" />
        <circle cx="50" cy="82" r="6" stroke="var(--line-2)" strokeWidth="2" />
        <rect x="62" y="79" width="20" height="6" rx="3" fill="var(--line-2)" />
      </svg>
      <h3>{title}</h3>
      {hint && <div>{hint}</div>}
    </div>
  );
}

function Header({ title, children, sub }: { title: React.ReactNode; children?: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <>
      <div className="view-h">
        <h1>{title}</h1>
        {children}
      </div>
      {sub && <div className="view-sub">{sub}</div>}
    </>
  );
}

function CompletedToggle({ k }: { k: string }) {
  const store = useStore();
  const on = !!store.showCompleted[k];
  return (
    <button className="btn ghost" onClick={() => store.set({ showCompleted: { ...store.showCompleted, [k]: !on } })}>
      <Icon name="checkCircle" size={16} /> {on ? t('hideCompleted') : t('showCompleted')}
    </button>
  );
}

// ---------------------------------------------------------------- inbox

export function InboxView() {
  const all = useStore((s) => s.tasks);
  const showDone = useStore((s) => !!s.showCompleted.inbox);
  const open = roots(openTasks(all).filter((x) => !x.project_id), all);
  const done = all.filter((x) => !x.project_id && x.completed_at && !x.skipped && !x.parent_id);
  return (
    <div className="view">
      <Header title={t('inbox')}>
        <CompletedToggle k="inbox" />
      </Header>
      <TaskList tasks={open} />
      <AddTaskRow defaults={{ project_id: null }} />
      {!open.length && <Empty title={t('inboxEmpty')} hint={t('inboxEmptyHint')} />}
      {showDone && <TaskList tasks={done} nested={false} />}
    </div>
  );
}

// ---------------------------------------------------------------- today

export function TodayView() {
  const all = useStore((s) => s.tasks);
  const updateTask = useStore((s) => s.updateTask);
  const [resched, setResched] = useState<Anchor>(null);
  const today = todayYmd();
  const open = openTasks(all);
  const overdue = roots(open.filter((x) => x.due && x.due.date < today), all).sort(
    (a, b) => a.due!.date.localeCompare(b.due!.date) || a.priority - b.priority || byPos(a, b),
  );
  const todays = roots(open.filter((x) => x.due?.date === today), all).sort(
    (a, b) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || a.priority - b.priority || byPos(a, b),
  );
  const total = overdue.length + todays.length;

  return (
    <div className="view">
      <Header
        title={t('today')}
        sub={
          total > 0 && (
            <>
              <Icon name="checkCircle" size={16} /> {t('tasksCount', { n: total })}
            </>
          )
        }
      />
      {overdue.length > 0 && (
        <div className="section">
          <div className="section-h">
            <span className="title">{t('overdue')}</span>
            <button className="link" onClick={(e) => setResched(anchorOf(e))}>
              {t('reschedule')}
            </button>
          </div>
          {overdue.map((x) => (
            <TaskItem key={x.id} task={x} showProject nested={false} />
          ))}
        </div>
      )}
      <div className="section">
        {overdue.length > 0 && (
          <div className="section-h">
            <span className="title">{dayHeading(today)}</span>
          </div>
        )}
        {todays.map((x) => (
          <TaskItem key={x.id} task={x} showProject nested={false} />
        ))}
        <AddTaskRow defaults={{ due: { date: today } }} />
      </div>
      {total === 0 && <Empty title={t('allClear')} hint={t('allClearHint')} />}
      {resched && (
        <DatePicker
          anchor={resched}
          onClose={() => setResched(null)}
          due={null}
          recurrence={null}
          onChange={(due) => {
            if (!due) return;
            for (const x of overdue) updateTask(x.id, { due: { ...due, ...(x.due?.time && !due.time ? { time: x.due.time } : {}) } });
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- upcoming

export function UpcomingView() {
  const all = useStore((s) => s.tasks);
  const today = todayYmd();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [selected, setSelected] = useState(today);
  const open = openTasks(all);
  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const x of roots(open.filter((x) => x.due), all)) {
      const arr = m.get(x.due!.date) ?? [];
      arr.push(x);
      m.set(x.due!.date, arr);
    }
    return m;
  }, [all]);
  const overdue = roots(open.filter((x) => x.due && x.due.date < today), all);

  // List from the selected week's start (not before today) for five weeks.
  const from = ymd(weekStart) < today ? today : ymd(weekStart);
  const days = Array.from({ length: 35 }, (_, i) => ymd(addDays(parseYmd(from), i)));
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  useEffect(() => {
    document.getElementById('day-' + selected)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selected]);

  const month = cap(weekStart.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }));
  return (
    <div className="view">
      <Header title={t('upcoming')} />
      <div className="week-strip">
        <div className="week-nav">
          <span className="m">{month}</span>
          <button className="icon-btn sm" disabled={ymd(weekStart) <= ymd(startOfWeek(new Date()))} onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              setWeekStart(startOfWeek(new Date()));
              setSelected(today);
            }}
          >
            {t('today')}
          </button>
          <button className="icon-btn sm" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <div className="week-days">
          {week.map((d) => {
            const s = ymd(d);
            return (
              <button key={s} className={(s === selected ? 'sel ' : '') + (s < today ? 'past' : '')} disabled={s < today} onClick={() => setSelected(s)}>
                <span>{weekdayName(d, 'short')}</span>
                <b>{d.getDate()}</b>
                <span className="dot" style={{ visibility: byDate.get(s)?.length ? 'visible' : 'hidden' }} />
              </button>
            );
          })}
        </div>
      </div>
      {overdue.length > 0 && from === today && (
        <div className="section">
          <div className="section-h">
            <span className="title">{t('overdue')}</span>
          </div>
          {overdue.map((x) => (
            <TaskItem key={x.id} task={x} showProject nested={false} />
          ))}
        </div>
      )}
      {days.map((d) => {
        const list = (byDate.get(d) ?? []).sort((a, b) => (a.due!.time ?? '99').localeCompare(b.due!.time ?? '99') || byPos(a, b));
        return (
          <div className="section" key={d} id={'day-' + d} style={{ scrollMarginTop: 120 }}>
            <div className="section-h">
              <span className="title">{dayHeading(d)}</span>
            </div>
            {list.map((x) => (
              <TaskItem key={x.id} task={x} showProject nested={false} />
            ))}
            <AddTaskRow defaults={{ due: { date: d } }} />
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- project

function SectionBlock({ section, tasks, projectId }: { section: Section | null; tasks: Task[]; projectId: string }) {
  const store = useStore();
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<Anchor>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(section?.name ?? '');
  return (
    <div className="section">
      {section && (
        <div className="section-h">
          <button className="collapser" onClick={() => setCollapsed(!collapsed)}>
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
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          ) : (
            <span className="title" onDoubleClick={() => setRenaming(true)}>
              {section.name} <span className="cnt">{tasks.length || ''}</span>
            </span>
          )}
          <span className="acts">
            <button className="icon-btn sm" onClick={(e) => setMenu(anchorOf(e))}>
              <Icon name="dots" size={16} />
            </button>
          </span>
          <Menu
            anchor={menu}
            align="right"
            onClose={() => setMenu(null)}
            items={[
              { label: t('edit'), icon: <Icon name="edit" size={18} />, run: () => setRenaming(true) },
              {
                label: t('delete'),
                danger: true,
                icon: <Icon name="trash" size={18} />,
                run: async () => {
                  if (await confirmAsk(t('deleteTaskQ', { name: section.name }), t('delete'))) store.deleteSection(section.id);
                },
              },
            ]}
          />
        </div>
      )}
      {!collapsed && (
        <>
          <TaskList tasks={tasks} />
          <AddTaskRow defaults={{ project_id: projectId, section_id: section?.id ?? null }} />
        </>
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
  const store = useStore();
  const [viewMenu, setViewMenu] = useState<Anchor>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const project = store.projects.find((p) => p.id === id);
  if (!project) return <div className="view"><Empty title={t('noTasks')} /></div>;
  const layout = store.projectLayout[id] ?? 'list';
  const sections = store.sections.filter((s) => s.project_id === id).sort(byPos);
  const secIds = new Set(sections.map((s) => s.id));
  const open = roots(openTasks(store.tasks).filter((x) => x.project_id === id), store.tasks);
  const inSection = (sid: string | null) => open.filter((x) => (sid ? x.section_id === sid : !x.section_id || !secIds.has(x.section_id)));
  const done = store.tasks.filter((x) => x.project_id === id && x.completed_at && !x.skipped && !x.parent_id);
  const path = projectPath(store.projects, id);
  const subs = store.projects.filter((p) => p.parent_id === id && !p.archived).sort(byPos);

  const header = (
    <Header
      title={project.name}
      sub={
        path.length > 1 && (
          <>
            {path.slice(0, -1).map((p) => (
              <button key={p.id} onClick={() => store.go({ kind: 'project', id: p.id })}>
                {p.name} /
              </button>
            ))}
          </>
        )
      }
    >
      <button className="btn ghost" onClick={(e) => setViewMenu(anchorOf(e))}>
        <Icon name={layout === 'board' ? 'board' : 'list'} size={16} /> {t('view')}
      </button>
      <button className="icon-btn" onClick={() => store.set({ projectDialog: { mode: 'edit', id } })}>
        <Icon name="edit" size={18} />
      </button>
      <Menu
        anchor={viewMenu}
        align="right"
        onClose={() => setViewMenu(null)}
        items={[
          { label: t('list'), icon: <Icon name="list" size={18} />, checked: layout === 'list', run: () => store.set({ projectLayout: { ...store.projectLayout, [id]: 'list' } }) },
          { label: t('board'), icon: <Icon name="board" size={18} />, checked: layout === 'board', run: () => store.set({ projectLayout: { ...store.projectLayout, [id]: 'board' } }) },
          { sep: true },
          {
            label: store.showCompleted[id] ? t('hideCompleted') : t('showCompleted'),
            icon: <Icon name="checkCircle" size={18} />,
            run: () => store.set({ showCompleted: { ...store.showCompleted, [id]: !store.showCompleted[id] } }),
          },
        ]}
      />
    </Header>
  );

  const subList = subs.length > 0 && (
    <div style={{ marginBottom: 16 }}>
      {subs.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
          <span className="cnt" style={{ color: 'var(--text-3)', fontSize: 12 }}>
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
        {subList}
        <div className="board">
          {cols.map((s) => {
            const key = s?.id ?? '__none';
            const list = inSection(s?.id ?? null).sort(byPos);
            if (!s && !list.length && sections.length) return null;
            return (
              <div
                key={key}
                className={'column' + (dragOver === key ? ' drop' : '')}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(key);
                }}
                onDragLeave={() => setDragOver(null)}
                onDrop={(e) => {
                  setDragOver(null);
                  const tid = e.dataTransfer.getData('text/x-task');
                  if (tid) store.updateTask(tid, { section_id: s?.id ?? null });
                }}
              >
                <div className="section-h">
                  <span className="title">
                    {s ? s.name : t('noSection')} <span className="cnt">{list.length || ''}</span>
                  </span>
                </div>
                {list.map((x) => (
                  <div key={x.id} className="card" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-task', x.id)}>
                    <TaskItem task={x} nested={false} />
                  </div>
                ))}
                <AddTaskRow defaults={{ project_id: id, section_id: s?.id ?? null }} />
              </div>
            );
          })}
          <div className="column">
            <SectionAdder projectId={id} board />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="view">
      {header}
      {subList}
      <SectionBlock section={null} tasks={inSection(null)} projectId={id} />
      {!open.length && !sections.length && <Empty title={t('projectEmpty')} hint={t('projectEmptyHint')} />}
      <SectionAdder projectId={id} />
      {sections.map((s) => (
        <div key={s.id}>
          <SectionBlock section={s} tasks={inSection(s.id)} projectId={id} />
          <SectionAdder projectId={id} />
        </div>
      ))}
      {store.showCompleted[id] && done.length > 0 && (
        <div className="section">
          <div className="section-h">
            <span className="title">{t('completed')}</span>
          </div>
          <TaskList tasks={done} nested={false} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- labels

export function LabelView({ id }: { id: string }) {
  const store = useStore();
  const label = store.labels.find((l) => l.id === id);
  const list = openTasks(store.tasks)
    .filter((x) => x.labels?.includes(id))
    .sort(byPos);
  return (
    <div className="view">
      <Header title={label ? label.name : t('labels')}>
        {label && (
          <button className="icon-btn" onClick={() => store.set({ labelDialog: { mode: 'edit', id } })}>
            <Icon name="edit" size={18} />
          </button>
        )}
      </Header>
      {list.map((x) => (
        <TaskItem key={x.id} task={x} showProject nested={false} />
      ))}
      <AddTaskRow defaults={{ labels: [id] }} />
      {!list.length && <Empty title={t('noTasks')} />}
    </div>
  );
}

export function FiltersView() {
  const store = useStore();
  const [menu, setMenu] = useState<{ a: Anchor; id: string } | null>(null);
  const open = openTasks(store.tasks);
  const labels = [...store.labels].sort(byPos);
  return (
    <div className="view">
      <Header title={t('filtersLabels')} />
      <div className="section">
        <div className="section-h" style={{ marginLeft: 0 }}>
          <span className="title">{t('labels')}</span>
          <button className="icon-btn sm" onClick={() => store.set({ labelDialog: { mode: 'new' } })}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        {labels.map((l) => (
          <div key={l.id} className="lrow" onClick={() => store.go({ kind: 'label', id: l.id })}>
            <span style={{ color: l.color, display: 'inline-grid' }}>
              <Icon name="tag" size={18} />
            </span>
            <span className="n">{l.name}</span>
            <span style={{ color: 'var(--text-3)', fontSize: 12 }}>{open.filter((x) => x.labels?.includes(l.id)).length || ''}</span>
            <span className="acts">
              <button
                className="icon-btn sm"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu({ a: anchorOf(e), id: l.id });
                }}
              >
                <Icon name="dots" size={16} />
              </button>
            </span>
          </div>
        ))}
        {!labels.length && <Empty title={t('noTasks')} />}
      </div>
      {menu && (
        <Menu
          anchor={menu.a}
          align="right"
          onClose={() => setMenu(null)}
          items={[
            { label: t('editLabel'), icon: <Icon name="edit" size={18} />, run: () => store.set({ labelDialog: { mode: 'edit', id: menu.id } }) },
            {
              label: t('delete'),
              danger: true,
              icon: <Icon name="trash" size={18} />,
              run: async () => {
                const l = store.labels.find((x) => x.id === menu.id);
                if (l && (await confirmAsk(t('deleteLabelQ', { name: l.name }), t('delete')))) store.deleteLabel(l.id);
              },
            },
          ]}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- completed

export function CompletedView() {
  const all = useStore((s) => s.tasks);
  const done = all.filter((x) => x.completed_at && !x.skipped).sort((a, b) => b.completed_at! - a.completed_at!);
  const groups = new Map<string, Task[]>();
  for (const x of done.slice(0, 500)) {
    const d = ymd(new Date(x.completed_at!));
    groups.set(d, [...(groups.get(d) ?? []), x]);
  }
  return (
    <div className="view">
      <Header title={t('completed')} />
      {[...groups].map(([d, list]) => (
        <div className="section" key={d}>
          <div className="section-h" style={{ marginLeft: 0 }}>
            <span className="title">{dayHeading(d)}</span>
          </div>
          {list.map((x) => (
            <TaskItem key={x.id} task={x} showProject nested={false} />
          ))}
        </div>
      ))}
      {!done.length && <Empty title={t('noTasks')} />}
    </div>
  );
}

// ---------------------------------------------------------------- search

export function SearchView({ q }: { q: string }) {
  const store = useStore();
  const [text, setText] = useState(q);
  const needle = text.trim().toLowerCase();
  const results = needle
    ? store.tasks
        .filter((x) => !x.skipped && (x.title.toLowerCase().includes(needle) || x.description?.toLowerCase().includes(needle)))
        .sort((a, b) => (a.completed_at ? 1 : 0) - (b.completed_at ? 1 : 0) || byPos(a, b))
        .slice(0, 200)
    : [];
  const projects = needle ? store.projects.filter((p) => p.name.toLowerCase().includes(needle)) : [];
  return (
    <div className="view">
      <div className="field" style={{ margin: '12px 0 20px' }}>
        <input
          autoFocus
          placeholder={t('searchPlaceholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            history.replaceState(null, '', '#/search/' + encodeURIComponent(e.target.value));
          }}
          style={{ height: 40, fontSize: 15 }}
        />
      </div>
      {projects.map((p) => (
        <div key={p.id} className="lrow" onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n">{p.name}</span>
        </div>
      ))}
      {results.map((x) => (
        <TaskItem key={x.id} task={x} showProject nested={false} />
      ))}
      {needle && !results.length && !projects.length && <Empty title={t('noResults')} />}
    </div>
  );
}
