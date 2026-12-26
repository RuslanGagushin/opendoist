import { DEFAULT_COLOR } from '../lib/colors';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Due, QuickAddResult } from '../api/types';
import { dueLabel, dueTone, todayYmd } from '../lib/dates';
import { t } from '../lib/i18n';
import { markedChips, parseQuickAdd, timeWithoutDay } from '../lib/quickadd';
import { currentId, useSlice, type NewTask } from '../store/store';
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
  const inputRef = useRef<HTMLInputElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);

  // Natural-language parsing, like the app's quick add. The device parses every keystroke so the
  // line means the same thing offline; the server's parser refines it when it can be reached.
  const ctx = { projects: store.projects, sections: store.sections, labels: store.labels };
  const local = useMemo(
    () => (mode === 'new' && title.trim() ? parseQuickAdd(title, ctx) : null),
    [title, mode, store.projects, store.sections, store.labels],
  );
  useEffect(() => {
    if (mode !== 'new' || !title.trim() || store.offline) {
      setParsed(null);
      return;
    }
    const line = title;
    const h = setTimeout(async () => {
      try {
        const r = await store.client().parse(line);
        setParsed((cur) => (inputRef.current?.value === line ? { line, r } : cur));
      } catch {} // the local result stays in place
    }, 350);
    return () => clearTimeout(h);
  }, [title, mode, store.offline]);

  const result = (parsed?.line === title ? parsed.r : null) ?? local;
  const pf = result?.fields ?? {};
  const sectionFrom = (f: QuickAddResult['fields']) =>
    touched.has('project') || !f.project_id ? sectionId : typeof f.section_id === 'string' ? f.section_id : null;
  // An open quick entry follows the selected day until the user picks or clears a date.
  const resolveDue = (r: QuickAddResult | null): Due | null => {
    if (touched.has('due')) return due;
    const base = mode === 'new' ? initial.due ?? null : due;
    const typed = r?.fields.due;
    if (!r || !typed) return base;
    // A time alone goes on the selected day. On today the parser's day stays: the server says tomorrow for a time already past.
    return base && base.date !== todayYmd() && timeWithoutDay(title, r) ? { date: base.date, time: typed.time } : typed;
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

  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      let r = parsed?.line === title ? parsed.r : null;
      if (mode === 'new' && !r) {
        // Ask the server only briefly: a slow or missing connection must not hold the task back.
        const ask = store.offline
          ? Promise.reject()
          : Promise.race([store.client().parse(title), new Promise<never>((_, no) => setTimeout(no, 1500))]);
        r = await ask.catch(() => parseQuickAdd(title, ctx));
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
        title: (mode === 'new' && r?.title) || title.trim(),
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
    .map((id) => store.labels.find((l) => l.id === id)?.name ?? id)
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
            onChange={(e) => {
              setTitle(e.target.value);
              setBare(false);
            }}
            onScroll={(e) => hlRef.current && (hlRef.current.scrollLeft = e.currentTarget.scrollLeft)}
            onKeyDown={onKey}
          />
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
            <button className={'chip ' + (tone ? 'tone-' + tone : '') + (eff.due ? ' has-x' : '')} onClick={(e) => setPop({ kind: 'due', a: anchorOf(e) })}>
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
                  touch('due');
                  setDue(null);
                  setRecurrence(null);
                }}
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </span>
          <button className={'chip' + (eff.priority < 4 ? '' : ' unset')} onClick={(e) => setPop({ kind: 'priority', a: anchorOf(e) })}>
            <PriorityFlag p={eff.priority} size={16} />
            {eff.priority < 4 ? 'P' + eff.priority : t('priority')}
          </button>
          <button className={'chip' + (labelNames.length ? '' : ' unset')} onClick={(e) => setPop({ kind: 'labels', a: anchorOf(e) })}>
            <Icon name="tag" size={16} />
            {labelNames.length ? labelNames.join(', ') : t('labels')}
          </button>
          {mode === 'new' && (
            <span className="chip-group">
              <button className={'chip' + (reminders.length ? ' has-x' : ' unset')} onClick={(e) => setPop({ kind: 'reminders', a: anchorOf(e) })}>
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
        <button className="proj-pick" onClick={(e) => setPop({ kind: 'project', a: anchorOf(e) })}>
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
