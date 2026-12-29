import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { ProjectGlyph } from '../components/Pickers';
import { TaskList } from '../components/TaskList';
import { t, tn } from '../lib/i18n';
import { search } from '../lib/search';
import { useSlice } from '../store/store';
import { Empty, Header } from './shared';

export function SearchView({ q }: { q: string }) {
  const store = useSlice('go', 'labels', 'projects', 'tasks');
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]); // another address of this screen: Back, or a link
  const needle = text.trim().toLowerCase();
  const { tasks: results, projects, labels } = useMemo(() => search(needle, store), [needle, store.tasks, store.projects, store.labels]);
  // said to a screen reader as the query changes: on screen the lists show it themselves
  const found = !needle
    ? ''
    : [results.length && tn('tasksCount', results.length), projects.length && tn('projectsCount', projects.length), labels.length && tn('labelsCount', labels.length)].filter(Boolean).join(', ') || t('noResults', { q: text.trim() });
  return (
    <div className="view">
      <Header title={t('search')} />
      <label className="search-field">
        <Icon name="search" size={18} />
        <input
          autoFocus={window.innerWidth >= 768}
          type="search"
          aria-label={t('search')}
          placeholder={t('searchPlaceholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            history.replaceState(history.state, '', '#/search/' + encodeURIComponent(e.target.value));
          }}
        />
      </label>
      <div className="sr-only" role="status">
        {found}
      </div>
      {projects.map((p) => (
        <button key={p.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'project', id: p.id })}>
          <ProjectGlyph project={p} />
          <span className="n" style={{ textAlign: 'left' }}>
            {p.name}
          </span>
        </button>
      ))}
      {labels.map((l) => (
        <button key={l.id} className="lrow" style={{ width: '100%' }} onClick={() => store.go({ kind: 'label', id: l.id })}>
          <span style={{ color: l.color, display: 'inline-grid' }}>
            <Icon name="tag" size={18} />
          </span>
          <span className="n" style={{ textAlign: 'left' }}>
            {l.name}
          </span>
        </button>
      ))}
      {results.length > 0 && (
        // a new query starts at its first page
        <TaskList key={needle} tasks={results} pageLabel={t('searchResults')} showProject nested={false} />
      )}
      {!needle && <p className="search-hint">{t('searchHint')}</p>}
      {needle && !results.length && !projects.length && !labels.length && <Empty title={t('noResults', { q: text.trim() })} hint={t('noResultsHint')} />}
    </div>
  );
}
