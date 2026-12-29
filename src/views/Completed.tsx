import type { Task } from '../api/types';
import { TaskItem } from '../components/TaskItem';
import { TaskGroup } from '../components/TaskList';
import { dayHeading, ymd } from '../lib/dates';
import { t } from '../lib/i18n';
import { useStore } from '../store/store';
import { DayTitle, Empty, Header } from './shared';

export function CompletedView() {
  const all = useStore((s) => s.tasks);
  const done = all.filter((x) => x.completed_at && !x.skipped).sort((a, b) => b.completed_at! - a.completed_at!);
  const simple = useStore((s) => s.simple);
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
            <h2 className="title"><DayTitle date={d} />{simple && <span className="cnt">{list.length}</span>}</h2>
          </div>
          <TaskGroup label={dayHeading(d)}>
            {list.map((x) => (
              <TaskItem key={x.id} task={x} showProject nested={false} doneLog />
            ))}
          </TaskGroup>
        </div>
      ))}
      {!done.length && <Empty title={t('noTasks')} />}
    </div>
  );
}
