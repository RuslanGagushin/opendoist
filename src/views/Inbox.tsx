import { useMemo } from 'react';
import { Icon } from '../components/Icon';
import { QuickEntry, TaskList } from '../components/TaskList';
import { usePlanDialogs } from '../components/PlanDialogs';
import { t } from '../lib/i18n';
import { sortTasks } from '../lib/sort';
import { openTasks, roots, useStore } from '../store/store';
import { Empty, Header, ViewMenu, SortNote, byCompleted, DoneGroup } from './shared';

export function InboxView() {
  const all = useStore((s) => s.tasks);
  const showDone = useStore((s) => !!s.showCompleted.inbox);
  const pref = useStore((s) => s.sortOf('inbox'));
  const open = useMemo(() => sortTasks(roots(openTasks(all).filter((x) => !x.project_id), all), pref), [all, pref]);
  const done = useMemo(() => all.filter((x) => !x.project_id && x.completed_at && !x.skipped && !x.parent_id).sort(byCompleted), [all]);
  return (
    <div className="view">
      <Header title={t('inbox')} sub={pref.by !== 'manual' && <SortNote sortKey="inbox" />}>
        <ViewMenu sortKey="inbox" extra={[{ label: t('addSeveral'), icon: <Icon name="list" size={18} />, run: () => usePlanDialogs.setState({ several: { project_id: null, section_id: null } }) }]} />
      </Header>
      <QuickEntry defaults={{ project_id: null }} />
      <TaskList sort={`${pref.by}:${pref.dir}`} tasks={open} pageLabel={t('inbox')} reorder={pref.by === 'manual' ? { project_id: null, section_id: null } : undefined}
      />
      {!open.length && <Empty title={t('inboxEmpty')} hint={t('inboxEmptyHint')} />}
      <DoneGroup tasks={done} openKey="inbox" open={showDone} />
    </div>
  );
}
