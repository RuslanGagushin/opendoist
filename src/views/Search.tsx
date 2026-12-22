import { useState } from 'react';
import { Icon } from '../components/Icon';
import { ProjectGlyph } from '../components/Pickers';
import { TaskItem } from '../components/TaskItem';
import { TaskGroup } from '../components/TaskList';
import { t } from '../lib/i18n';
import { byPos, useSlice } from '../store/store';
import { Empty, Header } from './shared';

export function SearchView({ q }: { q: string }) {
  const store = useSlice('go', 'projects', 'tasks');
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
      <Header title={t('search')} />
      <label className="search-field">
        <Icon name="search" size={18} />
        <input
          autoFocus={window.innerWidth >= 768}
          type="search"
          placeholder={t('searchPlaceholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            history.replaceState(null, '', '#/search/' + encodeURIComponent(e.target.value));
          }}
        />
      </label>
      {projects.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
        </button>
      ))}
      {results.length > 0 && (
        <TaskGroup>
          {results.map((x) => (
            <TaskItem key={x.id} task={x} showProject nested={false} />
          ))}
        </TaskGroup>
      )}
      {!needle && <p className="search-hint">{t('searchHint')}</p>}
      {needle && !results.length && !projects.length && <Empty title={t('noResults')} />}
    </div>
  );
}
