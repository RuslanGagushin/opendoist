import { DEFAULT_COLOR } from '../lib/colors';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Due, QuickAddResult } from '../api/types';
import { dueLabel, dueTone, todayYmd } from '../lib/dates';
import { named, t } from '../lib/i18n';
import { dueWords, hasWord, markedChips, maskWords, openName, parseQuickAdd, timeWithoutDay, unmaskTitle } from '../lib/quickadd';
import { byPos, currentId, useSlice, type NewTask } from '../store/store';
import { Icon } from './Icon';
import { DatePicker, LabelPicker, PriorityFlag, PriorityPicker, ProjectGlyph, ProjectPicker } from './Pickers';
import { anchorOf, type Anchor } from './Popover';
import { newReminderLabel, ReminderPicker, type NewReminder } from './Reminders';

type Field = 'due' | 'priority' | 'labels' | 'project' | 'reminders';

export function TaskEditor({
  initial,
  mode,
  onSubmit,
  onCancel,
  autoFocus = true,
  keepOpen = false,
}: {
  initial: Partial<NewTask>;
  mode: 'new' | 'edit';
  onSubmit: (f: NewTask) => void | Promise<void>;
  onCancel: () => void;
  autoFocus?: boolean;
  keepOpen?: boolean;
}) {
  const store = useSlice('addLabel', 'client', 'labels', 'offline', 'projects', 'sections');
  const [title, setTitle] = useState(initial.title ?? '');
  const [desc, setDesc] = useState(initial.description ?? '');
  const [due, setDue] = useState<Due | null>(initial.due ?? null);
  const [recurrence, setRecurrence] = useState<string | null>(initial.recurrence ?? null);
  const [priority, setPriority] = useState<1 | 2 | 3 | 4>(initial.priority ?? 4);
  const [labels, setLabels] = useState<string[]>(initial.labels ?? []);
  const [projectId, setProjectId] = useState<string | null>(initial.project_id ?? null);
  const [sectionId, setSectionId] = useState<string | null>(initial.section_id ?? null);
  // A draft can stay open longer than the temporary ID mappings used by Undo.
  useEffect(() => {
    setProjectId((id) => id && currentId(id));
    setSectionId((id) => id && currentId(id));
    setLabels((ids) => ids.some((id) => currentId(id) !== id) ? ids.map(currentId) : ids);
  }, [store.projects, store.sections, store.labels]);
  const [reminders, setReminders] = useState<NewReminder[]>([]);
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [parsed, setParsed] = useState<{ line: string; r: QuickAddResult } | null>(null);
  const [pop, setPop] = useState<{ kind: Field; a: Anchor } | null>(null);
  const [busy, setBusy] = useState(false);
  // On a wide screen a new task opens as its name, date and project; the rest comes with the first letter, and stays.
  const [bare, setBare] = useState(mode === 'new' && !initial.title && !initial.description);
  // Words that looked like a date, a project… but are part of the name: the user said so.
  const [kept, setKept] = useState<string[]>([]);
  // The date the entry opened with was cleared; one typed later still counts.
  const [cleared, setCleared] = useState(false);
  const [caret, setCaret] = useState(0);
  const [closedAt, setClosedAt] = useState(-1); // the "#" or "@" whose suggestions Escape closed
  const [chosen, setChosen] = useState<number | null>(null); // the suggestion the arrows moved to
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);

  // Natural-language parsing, like the app's quick add. The device parses every keystroke so the
  // line means the same thing offline; the server's parser refines it when it can be reached.
  const ctx = { projects: store.projects, sections: store.sections, labels: store.labels };
  const line = useMemo(() => maskWords(title, kept), [title, kept]);
  const lineRef = useRef(line);
  lineRef.current = line;
  const local = useMemo(
    () => (mode === 'new' && title.trim() ? parseQuickAdd(line, ctx) : null),
    [line, mode, store.projects, store.sections, store.labels],
  );
  useEffect(() => {
    if (mode !== 'new' || !title.trim() || store.offline) {
      setParsed(null);
      return;
    }
    const h = setTimeout(async () => {
      try {
        const r = await store.client().parse(line);
        setParsed((cur) => (lineRef.current === line ? { line, r } : cur));
      } catch {} // the local result stays in place
    }, 350);
    return () => clearTimeout(h);
  }, [line, mode, store.offline]);

  const result = (parsed?.line === line ? parsed.r : null) ?? local;
  const pf = result?.fields ?? {};
  const sectionFrom = (f: QuickAddResult['fields']) =>
    touched.has('project') || !f.project_id ? sectionId : typeof f.section_id === 'string' ? f.section_id : null;
  // An open quick entry follows the selected day until the user picks or clears a date.
  const resolveDue = (r: QuickAddResult | null): Due | null => {
    if (touched.has('due')) return due;
    const base = cleared ? null : mode === 'new' ? initial.due ?? null : due;
    const typed = r?.fields.due;
    if (!r || !typed) return base;
    // A time alone goes on the selected day. On today the parser's day stays: the server says tomorrow for a time already past.
    return base && base.date !== todayYmd() && timeWithoutDay(line, r) ? { date: base.date, time: typed.time } : typed;
  };
  const eff = {
    due: resolveDue(result),
    recurrence: touched.has('due') ? recurrence : (pf.recurrence ?? recurrence),
    priority: touched.has('priority') ? priority : (pf.priority ?? priority),
    projectId: touched.has('project') ? projectId : (pf.project_id ?? projectId),
    sectionId: sectionFrom(pf),
  };
  const touch = (f: Field) => setTouched((s) => new Set(s).add(f));
  // After a menu closes, typing and Enter go back to the task name.
  const closePop = () => {
    setPop(null);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const project = store.projects.find((p) => p.id === eff.projectId);
  const section = store.sections.find((s) => s.id === eff.sectionId);
  const chips = result ? markedChips(result, local) : [];

  /** A marked word becomes a plain word of the name. */
  const keep = (c: { start: number; end: number }) => setKept((ws) => [...ws, title.slice(c.start, c.end)]);

  /** The × of the date: words that gave it go back to being words, all of them. */
  const clearDue = () => {
    setDue(null);
    setRecurrence(null);
    setCleared(true);
    if (mode === 'edit') return;
    setTouched((s) => new Set([...s].filter((f) => f !== 'due')));
    const words = [...kept, ...dueWords(title, chips)];
    // With "friday" a word again, another date in the line may be read instead: that one was not meant either.
    for (let i = 0; i < 5; i++) {
      const more = dueWords(title, parseQuickAdd(maskWords(title, words), ctx).chips);
      if (!more.length) break;
      words.push(...more);
    }
    setKept(words);
  };

  // ---- "#" and "@": names to pick while typing one
  const open = mode === 'new' ? openName(title, caret) : null;
  type Suggestion = { key: string; name: string; id?: string; color?: string };
  let suggestions: Suggestion[] = [];
  if (open && open.start !== closedAt) {
    const q = open.text.toLowerCase();
    const from: { id: string; name: string; color?: string | null; deleted_at: number | null; archived?: boolean; position: number }[] = open.sign === '#' ? store.projects : store.labels;
    suggestions = from
      .filter((x) => !x.deleted_at && !x.archived && (/\s/.test(q) ? x.name.toLowerCase().startsWith(q) : x.name.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || byPos(a, b))
      .slice(0, 5)
      .map((x) => ({ key: x.id, id: x.id, name: x.name, color: x.color ?? undefined }));
    const exact = suggestions.some((x) => x.name.toLowerCase() === q);
    if (exact && suggestions.length === 1) suggestions = [];
    else if (open.sign === '@' && q && !exact) suggestions.push({ key: 'new', name: open.text });
  }
  const typedWhole = !!open && suggestions.some((x) => x.id && x.name.toLowerCase() === open.text.trim().toLowerCase());
  // Enter takes the first match of a name begun; a name typed whole, or a new one, adds the task.
  const begun = !!open?.text && !typedWhole && !!suggestions[0]?.id && suggestions[0].name.toLowerCase().startsWith(open.text.toLowerCase());
  const active = Math.min(chosen ?? (begun ? 0 : -1), suggestions.length - 1);
  const pick = (x: Suggestion) => {
    if (!open) return;
    // A label is one word in the line: one with a space in its name goes to the labels picked by hand.
    const apart = open.sign === '@' && x.id && /\s/.test(x.name);
    const word = apart ? '' : open.sign + x.name + ' ';
    if (apart) setLabels((ids) => (ids.includes(x.id!) ? ids : [...ids, x.id!]));
    const at = open.start + word.length;
    setTitle(title.slice(0, open.start) + word + title.slice(caret).replace(/^\s+/, ''));
    setChosen(null);
    setCaret(at);
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(at, at);
    }, 0);
  };
  const lost =
    mode === 'new' && !suggestions.length
      ? [...line.matchAll(/(?:^|\s)#([^\s#]*\p{L}[^\s#]*)/gu)].find((m) => {
          const s = m.index! + m[0].indexOf('#');
          return chips.every((c) => s < c.start || s >= c.end);
        })?.[1]
      : undefined;

  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      let r = parsed?.line === line ? parsed.r : null;
      if (mode === 'new' && !r) {
        // Ask the server only briefly: a slow or missing connection must not hold the task back.
        const ask = store.offline
          ? Promise.reject()
          : Promise.race([store.client().parse(line), new Promise<never>((_, no) => setTimeout(no, 1500))]);
        r = await ask.catch(() => parseQuickAdd(line, ctx));
      }
      let name = title.trim();
      if (mode === 'new' && r) {
        let own = unmaskTitle(r.title, title, line);
        if (own === null) {
          r = parseQuickAdd(line, ctx); // the device's parser keeps every word
          own = unmaskTitle(r.title, title, line);
        }
        name = own || name;
      }
      const f = r?.fields ?? {};
      const labelIds = [...labels];
      // @labels typed in the line are added to the ones picked by hand; unknown ones are created.
      for (const l of f.labels ?? []) {
        let id = l.id;
        if (!id) id = (store.labels.find((x) => x.name.toLowerCase() === l.name.toLowerCase()) ?? (await store.addLabel(l.name, DEFAULT_COLOR)))?.id;
        if (id && !labelIds.includes(id)) labelIds.push(id);
      }
      const out: NewTask = {
        title: name,
        description: desc,
        due: resolveDue(r),
        recurrence: touched.has('due') ? recurrence : (f.recurrence ?? recurrence),
        priority: touched.has('priority') ? priority : (f.priority ?? priority),
        labels: labelIds,
        project_id: touched.has('project') ? projectId : (f.project_id ?? projectId),
        section_id: sectionFrom(f),
        parent_id: initial.parent_id ?? null,
        reminders,
      };
      if (f.deadline) out.deadline = f.deadline;
      await onSubmit(out);
      if (keepOpen) {
        setTitle('');
        setDesc('');
        setParsed(null);
        setTouched(new Set());
        setKept([]);
        setCleared(false);
        setReminders([]);
        setLabels(initial.labels ?? []);
        setDue(initial.due ?? null);
        setRecurrence(initial.recurrence ?? null);
        setPriority(initial.priority ?? 4);
        inputRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (suggestions.length && !(e.nativeEvent as KeyboardEvent).isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const n = suggestions.length;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        return setChosen(active < 0 ? (step > 0 ? 0 : n - 1) : (active + step + n) % n);
      }
      if (active >= 0 && !e.shiftKey && (e.key === 'Enter' || e.key === 'Tab')) {
        e.preventDefault();
        return pick(suggestions[active]);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return setClosedAt(open!.start);
      }
    }
    // Backspace right after a marked word first makes it a plain word; the next one deletes, as always.
    if (e.key === 'Backspace' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      const { selectionStart: at, selectionEnd: to } = e.currentTarget as HTMLInputElement;
      const hit = at !== null && at === to && chips.find((c) => c.end === at);
      if (hit) {
        e.preventDefault();
        return keep(hit);
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as KeyboardEvent).isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
    }
  };

  // highlighted overlay
  const overlay: React.ReactNode[] = [];
  let at = 0;
  for (const c of [...chips].sort((a, b) => a.start - b.start)) {
    if (c.start < at) continue;
    overlay.push(title.slice(at, c.start));
    overlay.push(<mark key={c.start}>{title.slice(c.start, c.end)}</mark>);
    at = c.end;
  }
  overlay.push(title.slice(at) + ' ');

  const tone = dueTone(eff.due);
  const labelNames = [...new Set([...labels, ...((pf.labels ?? []).map((l) => l.id ?? l.name) as string[])])]
    .map((id) => {
      const known = store.labels.find((l) => l.id === id || l.name.toLowerCase() === id.toLowerCase());
      return known ? known.name : id && t('newLabelNamed', { name: id });
    })
    .filter(Boolean);

  return (
    <div className={'editor' + (bare ? ' bare' : '')} onClick={(e) => e.stopPropagation()}>
      <div className="fields">
        <div className="hl-wrap">
          <div className="hl" ref={hlRef} aria-hidden="true">
            {overlay}
          </div>
          <input
            ref={inputRef}
            autoFocus={autoFocus}
            aria-label={t('taskName')}
            placeholder={mode === 'new' ? t('taskName') : ''}
            value={title}
            role={mode === 'new' ? 'combobox' : undefined}
            aria-autocomplete={mode === 'new' ? 'list' : undefined}
            aria-expanded={mode === 'new' ? suggestions.length > 0 : undefined}
            aria-controls={suggestions.length ? listId : undefined}
            aria-activedescendant={active >= 0 ? listId + active : undefined}
            autoComplete="off"
            onChange={(e) => {
              const v = e.target.value;
              setTitle(v);
              setKept((ws) => (ws.every((w) => hasWord(v, w)) ? ws : ws.filter((w) => hasWord(v, w))));
              setCaret(e.target.selectionStart ?? v.length);
              setChosen(null);
              if (!v) setClosedAt(-1);
              setBare(false);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            // A click on a marked word makes it a plain word of the name again.
            onClick={(e) => {
              const { selectionStart: at, selectionEnd: to } = e.currentTarget;
              const hit = at !== null && at === to && chips.find((c) => c.start < at && at < c.end);
              if (hit) keep(hit);
            }}
            onScroll={(e) => hlRef.current && (hlRef.current.scrollLeft = e.currentTarget.scrollLeft)}
            onKeyDown={onKey}
          />
        </div>
        {suggestions.length > 0 && (
          <div className="suggest" id={listId} role="listbox" aria-label={t(open!.sign === '#' ? 'project' : 'labels')}>
            {suggestions.map((x, i) => (
              <button
                key={x.key}
                id={listId + i}
                className={'chip' + (i === active ? ' active' : '')}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()} // the caret stays in the name
                onClick={() => pick(x)}
              >
                {open!.sign === '#' ? <ProjectGlyph project={store.projects.find((p) => p.id === x.id)} size={16} /> : <Icon name={x.id ? 'tag' : 'plus'} size={16} />}
                {x.id ? x.name : t('newLabelQ', { name: x.name })}
              </button>
            ))}
          </div>
        )}
        <div className="suggest-note" role="status">
          {lost && t('noProjectNamed', { name: lost })}
        </div>
        <textarea
          className="desc-input"
          rows={1}
          aria-label={t('description')}
          placeholder={t('description')}
          value={desc}
          onChange={(e) => {
            setDesc(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = e.target.scrollHeight + 'px';
          }}
          onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onCancel())}
        />
        <div className="chips">
          <span className="chip-group">
            <button aria-haspopup="dialog" aria-label={eff.due ? named('date', dueLabel(eff.due)) : undefined} className={'chip ' + (tone ? 'tone-' + tone : '') + (eff.due ? ' has-x' : '')} onClick={(e) => setPop({ kind: 'due', a: anchorOf(e) })}>
              <Icon name="calendar" size={16} />
              {eff.due ? dueLabel(eff.due) : t('date')}
              {eff.recurrence && <Icon name="repeat" size={14} />}
            </button>
            {eff.due && (
              <button
                className="chip-x"
                aria-label={t('clearDate')}
                title={t('clearDate')}
                onClick={(e) => {
                  e.stopPropagation();
                  clearDue();
                }}
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </span>
          <button aria-haspopup="dialog" aria-label={eff.priority < 4 ? named('priority', 'P' + eff.priority) : undefined} className={'chip' + (eff.priority < 4 ? '' : ' unset')} onClick={(e) => setPop({ kind: 'priority', a: anchorOf(e) })}>
            <PriorityFlag p={eff.priority} size={16} />
            {eff.priority < 4 ? 'P' + eff.priority : t('priority')}
          </button>
          <button aria-haspopup="dialog" aria-label={labelNames.length ? named('labels', labelNames.join(', ')) : undefined} className={'chip' + (labelNames.length ? '' : ' unset')} onClick={(e) => setPop({ kind: 'labels', a: anchorOf(e) })}>
            <Icon name="tag" size={16} />
            {labelNames.length ? labelNames.join(', ') : t('labels')}
          </button>
          {mode === 'new' && (
            <span className="chip-group">
              <button aria-haspopup="dialog" aria-label={reminders.length ? named('reminders', reminders.map(newReminderLabel).join(', ')) : undefined} className={'chip' + (reminders.length ? ' has-x' : ' unset')} onClick={(e) => setPop({ kind: 'reminders', a: anchorOf(e) })}>
                <Icon name="alarm" size={16} />
                {reminders.length ? reminders.map(newReminderLabel).join(', ') : t('reminders')}
              </button>
              {reminders.length > 0 && (
                <button
                  className="chip-x"
                  aria-label={t('clearReminders')}
                  title={t('clearReminders')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setReminders([]);
                  }}
                >
                  <Icon name="close" size={14} />
                </button>
              )}
            </span>
          )}
        </div>
      </div>
      <div className="foot">
        <button aria-haspopup="dialog" aria-label={named('project', (project ? project.name : t('inbox')) + (section ? ' / ' + section.name : ''))} className="proj-pick" onClick={(e) => setPop({ kind: 'project', a: anchorOf(e) })}>
          <ProjectGlyph project={project} size={16} />
          <span>
            {project ? project.name : t('inbox')}
            {section ? ' / ' + section.name : ''}
          </span>
          <Icon name="chevronDown" size={14} />
        </button>
        <span className="sp" />
        <button className="btn secondary" onClick={onCancel}>
          {t('cancel')}
        </button>
        <button className="btn primary" disabled={!title.trim() || busy} onClick={submit}>
          {mode === 'new' ? t('addTask') : t('save')}
        </button>
        <button className="send-btn" aria-label={mode === 'new' ? t('addTask') : t('save')} disabled={!title.trim() || busy} onClick={submit}>
          <Icon name="arrowUp" size={20} />
        </button>
      </div>

      {pop?.kind === 'due' && (
        <DatePicker
          anchor={pop.a}
          onClose={closePop}
          due={eff.due}
          recurrence={eff.recurrence}
          onChange={(d, r) => {
            if (!d && !r) return clearDue();
            touch('due');
            setDue(d);
            setRecurrence(r);
          }}
        />
      )}
      {pop?.kind === 'priority' && (
        <PriorityPicker
          anchor={pop.a}
          onClose={closePop}
          value={eff.priority}
          onChange={(p) => {
            touch('priority');
            setPriority(p);
          }}
        />
      )}
      {pop?.kind === 'labels' && (
        <LabelPicker
          anchor={pop.a}
          onClose={closePop}
          value={labels}
          onChange={(ids) => {
            touch('labels');
            setLabels(ids);
          }}
        />
      )}
      {pop?.kind === 'reminders' && (
        <ReminderPicker
          anchor={pop.a}
          onClose={closePop}
          hasDue={!!eff.due}
          onPick={(r) => setReminders((rs) => [...rs, r])}
        />
      )}
      {pop?.kind === 'project' && (
        <ProjectPicker
          anchor={pop.a}
          onClose={closePop}
          projectId={eff.projectId}
          sectionId={eff.sectionId}
          onChange={(p, s) => {
            touch('project');
            setProjectId(p);
            setSectionId(s);
          }}
        />
      )}
    </div>
  );
}
