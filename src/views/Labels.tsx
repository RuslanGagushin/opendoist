import { useState } from 'react';
import { confirmAsk } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { anchorOf, Menu, type Anchor } from '../components/Popover';
import { TaskItem } from '../components/TaskItem';
import { QuickEntry, TaskGroup } from '../components/TaskList';
import { t } from '../lib/i18n';
import { sortTasks } from '../lib/sort';
import { byPos, liveTasks, useSlice } from '../store/store';
import { Empty, Header, ViewMenu, SortNote } from './shared';

export function LabelView({ id }: { id: string }) {
  const store = useSlice('labels', 'projects', 'set', 'sortOf', 'sortPrefs', 'tasks');
  const label = store.labels.find((l) => l.id === id);
  const pref = store.sortOf('label:' + id);
  const list = sortTasks(
    liveTasks(store.tasks, store.projects).filter((x) => x.labels?.includes(id)),
    pref,
  );
  return (
    <div className="view">
      <Header title={label ? label.name : t('labels')} kind={t('label')} sub={pref.by !== 'manual' && <SortNote sortKey={'label:' + id} />}>
        <ViewMenu sortKey={'label:' + id} />
        {label && (
          <button className="icon-btn" aria-label={t('editLabel')} onClick={() => store.set({ labelDialog: { mode: 'edit', id } })}>
            <Icon name="edit" size={18} />
          </button>
        )}
      </Header>
      <QuickEntry defaults={{ labels: [id] }} />
      <TaskGroup label={label?.name}>
        {list.map((x) => (
          <TaskItem key={x.id} task={x} showProject nested={false} />
        ))}
      </TaskGroup>
      {!list.length && <Empty title={t('noTasks')} />}
    </div>
  );
}

export function FiltersView() {
  const store = useSlice('deleteLabel', 'go', 'labels', 'projects', 'set', 'tasks');
  const [menu, setMenu] = useState<{ a: Anchor; id: string } | null>(null);
  const open = liveTasks(store.tasks, store.projects);
  const labels = [...store.labels].sort(byPos);
  return (
    <div className="view">
      <Header title={t('filtersLabels')} />
      <div className="section">
        <div className="section-h" style={{ marginLeft: 0 }}>
          <h2 className="title">{t('labels')}</h2>
          <button className="icon-btn sm" aria-label={t('addLabel')} onClick={() => store.set({ labelDialog: { mode: 'new' } })}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        {labels.map((l) => (
          <div key={l.id} className="lrow" onClick={() => store.go({ kind: 'label', id: l.id })}>
            <span style={{ color: l.color, display: 'inline-grid' }}>
              <Icon name="tag" size={18} />
            </span>
            <button className="n">{l.name}</button>
            <span style={{ color: 'var(--text-3)', fontSize: 'var(--fs-xs)' }}>{open.filter((x) => x.labels?.includes(l.id)).length || ''}</span>
            <span className="acts">
              <button
                className="icon-btn sm"
                aria-label={t('labelActions')}
                aria-haspopup="menu"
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
      </div>
      {!labels.length && <Empty title={t('noLabels')} hint={t('noLabelsHint')} />}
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
