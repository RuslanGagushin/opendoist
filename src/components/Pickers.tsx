import { DEFAULT_COLOR } from '../lib/colors';
import { useState } from 'react';
import type { Due, Project, QuickAddResult, Section } from '../api/types';
import { isTouch } from '../lib/a11y';
import { addDays, cap, monthDay, nextWeekday, parseYmd, todayYmd, weekdayName, ymd } from '../lib/dates';
import { t } from '../lib/i18n';
import { parseQuickAdd, timeWithoutDay } from '../lib/quickadd';
import { byPos, useStore } from '../store/store';
import { Icon } from './Icon';
import { anchorOf, Menu, Popover, type Anchor } from './Popover';
import { MonthGrid, TimePicker } from './TimePicker';

// ---------------------------------------------------------------- date

/** Which parts of a change the user chose; the rest of `due` and `recurrence` only carries what the picker had. */
export type DatePick = { day?: boolean; time?: boolean; repeat?: boolean };

export function DatePicker({
  anchor,
  onClose,
  due,
  recurrence,
  onChange,
  dateOnly = false,
  clearable = false,
}: {
  anchor: Anchor;
  onClose: () => void;
  due: Due | null;
  recurrence: string | null;
  onChange: (due: Due | null, recurrence: string | null, picked: DatePick) => void;
  /** Offer "No date" although no single date is shown (several tasks at once). */
  clearable?: boolean;
  /** A plain day (a deadline): no time and no repeat. */
  dateOnly?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const [typedErr, setTypedErr] = useState(false);
  const [time, setTime] = useState(due?.time ?? '');
  const [sub, setSub] = useState<{ kind: 'time' | 'repeat'; a: Anchor } | null>(null);
  const client = useStore((s) => s.client);
  const today = todayYmd();

  const set = (date: string | null) => {
    onChange(date ? { date, ...(time ? { time } : {}) } : null, date ? recurrence : null, { day: true, time: !!time });
    onClose();
  };
  // A time without a day lands on today; the picker stays open so a day can follow.
  const pickTime = (v: string) => {
    setTime(v);
    const date = (due ?? { date: today }).date;
    onChange(v ? { date, time: v } : { date }, recurrence, { time: true });
  };
  const pickRepeat = (r: string | null) => onChange(due ?? (r ? { date: today } : null), r, { repeat: true });

  const quick = [
    { label: t('today'), icon: 'calendar', tone: 'tone-today', date: today },
    {
      label: t('tomorrow'),
      icon: 'sun',
      tone: 'tone-tomorrow',
      date: ymd(addDays(new Date(), 1)),
    },
    {
      label: t('thisWeekend'),
      icon: 'sofa',
      tone: 'tone-week',
      date: ymd(nextWeekday(6)),
    },
    {
      label: t('nextWeek'),
      icon: 'arrowRight',
      tone: 'tone-week',
      date: ymd(nextWeekday(1)),
    },
  ];
  const repeats: [string | null, string][] = [
    [null, t('noRepeat')],
    ['every day', t('everyDay')],
    ['every weekday', t('everyWeekday')],
    ['every week', t('everyWeek')],
    ['every month', t('everyMonth')],
    ['every year', t('everyYear')],
  ];
  if (recurrence && !repeats.some(([r]) => r === recurrence)) repeats.push([recurrence, recurrence]);
  const repeatLabel = repeats.find(([r]) => r === recurrence)?.[1] ?? t('noRepeat');

  // A typed date keeps the current repeat unless it names one of its own.
  const takeTyped = (r: QuickAddResult) => {
    const typedDue = r.fields.due!;
    const repeat = r.fields.recurrence;
    // A line that is only a time, or only a repeat, has not chosen a day.
    const local = parseQuickAdd(`x ${typed}`, { projects: [], sections: [], labels: [] });
    const plain = local.title === 'x' && local.chips.every((c) => c.kind === 'time' || (c.kind === 'recurrence' && !/(mon|tues|wednes|thurs|fri|satur|sun)day$/.test(local.fields.recurrence ?? '')));
    const noDay = plain || (r.title === 'x' && timeWithoutDay(`x ${typed}`, r));
    // It keeps the day the task has.
    const next = noDay && due ? { ...due, ...typedDue, date: due.date } : typedDue;
    setTime(next.time ?? '');
    onChange(next, repeat ?? recurrence, { day: !noDay, time: !!typedDue.time, repeat: !!repeat });
    onClose();
  };
  const submitTyped = async () => {
    if (!typed.trim()) return;
    try {
      const r = await client().parse(`x ${typed}`);
      if (r.fields.due) return takeTyped(r);
    } catch {
      // No connection: the device's own parser knows the common forms.
      const r = parseQuickAdd(`x ${typed}`, { projects: [], sections: [], labels: [] });
      if (r.fields.due) return takeTyped(r);
    }
    setTypedErr(true); // not understood: say so instead of doing nothing
  };

  return (
    <Popover anchor={anchor} onClose={onClose} className="dp" label={t('date')}>
      <input
        className="typed"
        aria-label={t('typeDate')}
        // On a phone the keyboard would cover most of the sheet: type only after a tap.
        autoFocus={!isTouch()}
        placeholder={t('typeDate')}
        value={typed}
        aria-invalid={typedErr || undefined}
        enterKeyHint="done"
        onChange={(e) => {
          setTyped(e.target.value);
          setTypedErr(false);
        }}
        onKeyDown={(e) => e.key === 'Enter' && submitTyped()}
      />
      {due && (
        <div className="hint dp-now">
          {t('dateNow', { date: cap(monthDay(parseYmd(due.date))) + (due.time ? ' ' + due.time : '') })}
        </div>
      )}
      {typedErr && (
        <div className="hint err-hint" role="alert">
          {t('dateNotUnderstood')}
        </div>
      )}
      {quick.map((q) => (
        <button key={q.label} className="menu-item" onClick={() => set(q.date)}>
          <span className={q.tone}>
            <Icon name={q.icon} size={18} />
          </span>
          <span className="sp">{q.label}</span>
          <span className="hint">{cap(weekdayName(parseYmd(q.date), 'short'))}</span>
        </button>
      ))}
      {(due || clearable) && (
        <button className="menu-item" onClick={() => set(null)}>
          <span style={{ color: 'var(--text-3)' }}>
            <Icon name="noDate" size={18} />
          </span>
          <span className="sp">{t('noDate')}</span>
        </button>
      )}
      <div className="menu-sep" />
      <MonthGrid selected={due?.date} onPick={set} />
      {/* Time and repeat stay in view at the sheet's bottom while the calendar scrolls. */}
      {!dateOnly && <div className="dp-foot">
        <button className="menu-item" aria-haspopup="dialog" onClick={(e) => setSub({ kind: 'time', a: anchorOf(e) })}>
          <Icon name="alarm" size={18} />
          <span className="sp">{t('time')}</span>
          <span className={time ? 'field-val' : 'hint'}>{time || t('addTime')}</span>
        </button>
        <button className="menu-item" aria-haspopup="menu" onClick={(e) => setSub({ kind: 'repeat', a: anchorOf(e) })}>
          <Icon name="repeat" size={18} />
          <span className="sp">{t('repeat')}</span>
          <span className={recurrence ? 'field-val' : 'hint'}>{repeatLabel}</span>
        </button>
      </div>}
      {sub?.kind === 'time' && <TimePicker anchor={sub.a} onClose={() => setSub(null)} value={time} onChange={pickTime} />}
      {sub?.kind === 'repeat' && (
        <Menu
          anchor={sub.a}
          onClose={() => setSub(null)}
          items={repeats.map(([r, label]) => ({
            label,
            checked: r === recurrence,
            run: () => pickRepeat(r),
          }))}
        />
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------- priority

export const PRIO_COLOR: Record<number, string> = {
  1: 'var(--p1)',
  2: 'var(--p2)',
  3: 'var(--p3)',
  4: 'var(--p4)',
};

export function PriorityFlag({ p, size = 18 }: { p: number; size?: number }) {
  return (
    <span style={{ color: PRIO_COLOR[p], display: 'inline-grid' }}>
      <Icon name="flag" size={size} fill={p < 4 ? 'currentColor' : 'none'} />
    </span>
  );
}

export const priorityName = (p: number) => (p < 4 ? t('priorityN', { n: p }) : t('noPriority'));

export function PriorityPicker({
  anchor,
  onClose,
  value,
  onChange,
}: {
  anchor: Anchor;
  onClose: () => void;
  value: number;
  onChange: (p: 1 | 2 | 3 | 4) => void;
}) {
  return (
    <Popover anchor={anchor} onClose={onClose} label={t('priority')}>
      {([1, 2, 3, 4] as const).map((p) => (
        <button
          key={p}
          className="menu-item"
          aria-pressed={value === p}
          onClick={() => {
            onChange(p);
            onClose();
          }}
        >
          <PriorityFlag p={p} />
          <span className="sp">{priorityName(p)}</span>
          {value === p && (
            <span className="ok">
              <Icon name="check" size={16} />
            </span>
          )}
        </button>
      ))}
    </Popover>
  );
}

// ---------------------------------------------------------------- labels

export function LabelPicker({ anchor, onClose, value, onChange }: { anchor: Anchor; onClose: () => void; value: string[]; onChange: (ids: string[]) => void }) {
  const labels = useStore((s) => s.labels);
  const addLabel = useStore((s) => s.addLabel);
  const [q, setQ] = useState('');
  const list = [...labels].sort(byPos).filter((l) => l.name.toLowerCase().includes(q.toLowerCase()));
  const exact = labels.some((l) => l.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <Popover anchor={anchor} onClose={onClose} label={t('labels')}>
      <input
        className="menu-search"
        autoFocus
        aria-label={t('labelName')}
        placeholder={t('labelName')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== 'Enter' || !q.trim()) return;
          const match = labels.find((l) => l.name.toLowerCase() === q.trim().toLowerCase());
          if (match)
            toggle(match.id); // an existing label: Enter picks it (or unpicks it)
          else {
            const l = await addLabel(q.trim(), DEFAULT_COLOR);
            if (l) onChange([...value, l.id]);
          }
          setQ('');
        }}
      />
      {list.map((l) => (
        <button key={l.id} className="menu-item" aria-pressed={value.includes(l.id)} onClick={() => toggle(l.id)}>
          <span style={{ color: l.color }}>
            <Icon name="tag" size={18} />
          </span>
          <span className="sp">{l.name}</span>
          <span className={'pick-box' + (value.includes(l.id) ? ' on' : '')} aria-hidden="true">
            <Icon name="check" size={12} />
          </span>
        </button>
      ))}
      {q.trim() && !exact && (
        <button
          className="menu-item"
          onClick={async () => {
            const l = await addLabel(q.trim(), DEFAULT_COLOR);
            if (l) onChange([...value, l.id]);
            setQ('');
          }}
        >
          <Icon name="plus" size={18} />
          <span className="sp">
            {t('newLabelQ', { name: q.trim() })}
          </span>
        </button>
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------- project

export function ProjectGlyph({ project, size = 18 }: { project: Project | null | undefined; size?: number }) {
  if (!project)
    return (
      <span style={{ color: 'var(--text-2)', display: 'inline-grid' }}>
        <Icon name="inbox" size={size} />
      </span>
    );
  // A project is its colour: a dot, or simple mode's "#" (simple-views.css), which takes `color`.
  const d = Math.max(6, Math.round(size * 0.45));
  return (
    <span className="proj-glyph" style={{ width: size, height: size, display: 'inline-grid', placeItems: 'center', flex: 'none', color: project.color || DEFAULT_COLOR }}>
      <span style={{ width: d, height: d, borderRadius: '50%', background: project.color || DEFAULT_COLOR }} />
    </span>
  );
}

/** Ordered project tree, depth-first. */
export function projectTree(projects: Project[]): { p: Project; depth: number }[] {
  const live = projects.filter((p) => !p.archived);
  const ids = new Set(live.map((p) => p.id));
  const out: { p: Project; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const p of live.filter((x) => (parent ? x.parent_id === parent : !x.parent_id || !ids.has(x.parent_id))).sort(byPos)) {
      out.push({ p, depth });
      walk(p.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function ProjectPicker({
  anchor,
  onClose,
  projectId,
  sectionId,
  onChange,
}: {
  anchor: Anchor;
  onClose: () => void;
  projectId: string | null;
  sectionId: string | null;
  onChange: (projectId: string | null, sectionId: string | null) => void;
}) {
  const projects = useStore((s) => s.projects);
  const sections = useStore((s) => s.sections);
  const [q, setQ] = useState('');
  const ql = q.toLowerCase();
  const pick = (p: string | null, s: string | null) => {
    onChange(p, s);
    onClose();
  };
  const secs = (pid: string): Section[] => sections.filter((s) => s.project_id === pid).sort(byPos);
  const Check = ({ on }: { on: boolean }) =>
    on ? (
      <span className="ok">
        <Icon name="check" size={16} />
      </span>
    ) : null;

  return (
    <Popover anchor={anchor} onClose={onClose} label={t('project')}>
      <input className="menu-search" autoFocus aria-label={t('project')} placeholder={t('project')} value={q} onChange={(e) => setQ(e.target.value)} />
      {t('inbox').toLowerCase().includes(ql) && (
        <button className="menu-item" aria-pressed={projectId === null} onClick={() => pick(null, null)}>
          <ProjectGlyph project={null} />
          <span className="sp">{t('inbox')}</span>
          <Check on={projectId === null} />
        </button>
      )}
      <div className="menu-group">{t('myProjects')}</div>
      {projectTree(projects)
        .filter(({ p }) => p.name.toLowerCase().includes(ql) || secs(p.id).some((s) => s.name.toLowerCase().includes(ql)))
        .map(({ p, depth }) => (
          <div key={p.id}>
            <button className="menu-item" aria-pressed={projectId === p.id && !sectionId} style={{ paddingLeft: 12 + depth * 16 }} onClick={() => pick(p.id, null)}>
              <ProjectGlyph project={p} />
              <span className="sp">{p.name}</span>
              <Check on={projectId === p.id && !sectionId} />
            </button>
            {secs(p.id).map((s) => (
              <button key={s.id} className="menu-item" aria-pressed={sectionId === s.id} style={{ paddingLeft: 36 + depth * 16 }} onClick={() => pick(p.id, s.id)}>
                <span style={{ color: 'var(--text-3)', display: 'inline-grid' }}>
                  <Icon name="board" size={16} />
                </span>
                <span className="sp">{s.name}</span>
                <Check on={sectionId === s.id} />
              </button>
            ))}
          </div>
        ))}
    </Popover>
  );
}
