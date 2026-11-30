import { useEffect, useMemo, useRef, useState } from 'react';
import type { Due, Project, Section } from '../api/types';
import { addDays, cap, monthDay, nextWeekday, parseYmd, startOfWeek, todayYmd, weekdayName, ymd } from '../lib/dates';
import { locale, t } from '../lib/i18n';
import { byPos, useStore } from '../store/store';
import { Icon } from './Icon';
import { Popover, type Anchor } from './Popover';

// ---------------------------------------------------------------- date

export function DatePicker({
  anchor,
  onClose,
  due,
  recurrence,
  onChange,
}: {
  anchor: Anchor;
  onClose: () => void;
  due: Due | null;
  recurrence: string | null;
  onChange: (due: Due | null, recurrence: string | null) => void;
}) {
  const [month, setMonth] = useState(() => {
    const d = due ? parseYmd(due.date) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [typed, setTyped] = useState('');
  const [typedErr, setTypedErr] = useState(false);
  const client = useStore((s) => s.client);
  const today = todayYmd();

  // The time field is sent once typing settles (and when the picker closes), not on every
  // keystroke: each change would otherwise be a separate change queued for the server.
  const [time, setTime] = useState(due?.time ?? '');
  const sentTime = useRef(due?.time ?? '');
  const timeTimer = useRef(0);
  const latest = useRef({ due, recurrence, onChange, today });
  latest.current = { due, recurrence, onChange, today };
  const commitTime = (v: string) => {
    clearTimeout(timeTimer.current);
    if (v === sentTime.current) return;
    sentTime.current = v;
    const { due: d, recurrence: r, onChange: change, today: td } = latest.current;
    const base = d ?? { date: td };
    change(v ? { date: base.date, time: v } : { date: base.date }, r);
  };
  const commitRef = useRef(commitTime);
  commitRef.current = commitTime;
  const timeNow = useRef(time);
  timeNow.current = time;
  useEffect(() => () => commitRef.current(timeNow.current), []);

  const set = (date: string | null) => {
    clearTimeout(timeTimer.current);
    sentTime.current = time; // the picked day carries the time shown in the field
    onChange(date ? { date, ...(time ? { time } : {}) } : null, date ? recurrence : null);
    onClose();
  };

  const quick = [
    { label: t('today'), icon: 'calendar', tone: 'tone-today', date: today },
    { label: t('tomorrow'), icon: 'sun', tone: 'tone-tomorrow', date: ymd(addDays(new Date(), 1)) },
    { label: t('thisWeekend'), icon: 'sofa', tone: 'tone-week', date: ymd(nextWeekday(6)) },
    { label: t('nextWeek'), icon: 'arrowRight', tone: 'tone-week', date: ymd(nextWeekday(1)) },
  ];

  const cells = useMemo(() => {
    const start = startOfWeek(month);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);
  const wd = Array.from({ length: 7 }, (_, i) => weekdayName(addDays(startOfWeek(new Date()), i), 'short').slice(0, 2));

  const submitTyped = async () => {
    if (!typed.trim()) return;
    try {
      const r = await client().parse(`x ${typed}`);
      if (r.fields.due) {
        sentTime.current = r.fields.due.time ?? '';
        setTime(sentTime.current);
        onChange(r.fields.due, r.fields.recurrence ?? null);
        onClose();
        return;
      }
    } catch {}
    setTypedErr(true); // not understood (or no connection): say so instead of doing nothing
  };

  return (
    <Popover anchor={anchor} onClose={onClose} className="dp">
      <input
        className="typed"
        autoFocus
        placeholder={due ? cap(monthDay(parseYmd(due.date))) + (due.time ? ' ' + due.time : '') : t('date') + '…'}
        value={typed}
        aria-invalid={typedErr || undefined}
        onChange={(e) => {
          setTyped(e.target.value);
          setTypedErr(false);
        }}
        onKeyDown={(e) => e.key === 'Enter' && submitTyped()}
      />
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
      {due && (
        <button className="menu-item" onClick={() => set(null)}>
          <span style={{ color: 'var(--text-3)' }}>
            <Icon name="noDate" size={18} />
          </span>
          <span className="sp">{t('noDate')}</span>
        </button>
      )}
      <div className="menu-sep" />
      <div className="cal">
        <div className="cal-h">
          <span>{cap(month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))}</span>
          <button className="icon-btn sm" aria-label={t('previousMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            <Icon name="chevronLeft" size={16} />
          </button>
          <button className="icon-btn sm" aria-label={t('nextMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
        <div className="grid">
          {wd.map((w) => (
            <div className="wd" key={w}>
              {w}
            </div>
          ))}
          {cells.map((d) => {
            const s = ymd(d);
            const out = d.getMonth() !== month.getMonth();
            return (
              <button
                key={s}
                className={[s === today && 'today', s === due?.date && 'sel', s < today && 'past'].filter(Boolean).join(' ')}
                style={out ? { visibility: 'hidden' } : undefined}
                aria-hidden={out || undefined}
                tabIndex={out ? -1 : undefined}
                aria-label={d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                aria-pressed={s === due?.date}
                onClick={() => set(s)}
              >
                {d.getDate()}
              </button>
            );
          })}
        </div>
      </div>
      <div className="foot">
        <Icon name="alarm" size={16} />
        <input
          type="time"
          aria-label={t('time')}
          value={time}
          onChange={(e) => {
            const v = e.target.value;
            setTime(v);
            clearTimeout(timeTimer.current);
            timeTimer.current = window.setTimeout(() => commitRef.current(v), 700);
          }}
          onBlur={() => commitTime(time)}
          onKeyDown={(e) => e.key === 'Enter' && commitTime(time)}
        />
      </div>
      <div className="foot">
        <Icon name="repeat" size={16} />
        <select
          aria-label={t('repeat')}
          value={recurrence ?? ''}
          onChange={(e) => {
            const r = e.target.value || null;
            onChange(due ?? (r ? { date: today } : null), r);
          }}
        >
          <option value="">{t('noRepeat')}</option>
          <option value="every day">{t('everyDay')}</option>
          <option value="every weekday">{t('everyWeekday')}</option>
          <option value="every week">{t('everyWeek')}</option>
          <option value="every month">{t('everyMonth')}</option>
          <option value="every year">{t('everyYear')}</option>
          {recurrence && !['every day', 'every weekday', 'every week', 'every month', 'every year'].includes(recurrence) && (
            <option value={recurrence}>{recurrence}</option>
          )}
        </select>
      </div>
    </Popover>
  );
}

// ---------------------------------------------------------------- priority

export const PRIO_COLOR: Record<number, string> = { 1: 'var(--p1)', 2: 'var(--p2)', 3: 'var(--p3)', 4: 'var(--p4)' };

export function PriorityFlag({ p, size = 18 }: { p: number; size?: number }) {
  return (
    <span style={{ color: PRIO_COLOR[p], display: 'inline-grid' }}>
      <Icon name="flag" size={size} fill={p < 4 ? 'currentColor' : 'none'} />
    </span>
  );
}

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
    <Popover anchor={anchor} onClose={onClose}>
      {([1, 2, 3, 4] as const).map((p) => (
        <button
          key={p}
          className="menu-item"
          onClick={() => {
            onChange(p);
            onClose();
          }}
        >
          <PriorityFlag p={p} />
          <span className="sp">{t('priorityN', { n: p })}</span>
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

export function LabelPicker({
  anchor,
  onClose,
  value,
  onChange,
}: {
  anchor: Anchor;
  onClose: () => void;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const labels = useStore((s) => s.labels);
  const addLabel = useStore((s) => s.addLabel);
  const [q, setQ] = useState('');
  const list = [...labels].sort(byPos).filter((l) => l.name.toLowerCase().includes(q.toLowerCase()));
  const exact = labels.some((l) => l.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <Popover anchor={anchor} onClose={onClose}>
      <input
        className="menu-search"
        autoFocus
        placeholder={t('labelName')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== 'Enter' || !q.trim()) return;
          const match = labels.find((l) => l.name.toLowerCase() === q.trim().toLowerCase());
          if (match) toggle(match.id); // an existing label: Enter picks it (or unpicks it)
          else {
            const l = await addLabel(q.trim(), '#808080');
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
            const l = await addLabel(q.trim(), '#808080');
            if (l) onChange([...value, l.id]);
            setQ('');
          }}
        >
          <Icon name="plus" size={18} />
          <span className="sp">
            {t('addLabel')} «{q.trim()}»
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
      <span style={{ color: 'var(--p3)', display: 'inline-grid' }}>
        <Icon name="inbox" size={size} />
      </span>
    );
  return (
    <span style={{ color: project.color || '#808080', display: 'inline-grid' }}>
      <Icon name="hash" size={size} />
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
    <Popover anchor={anchor} onClose={onClose}>
      <input className="menu-search" autoFocus placeholder={t('project')} value={q} onChange={(e) => setQ(e.target.value)} />
      {t('inbox').toLowerCase().includes(ql) && (
        <button className="menu-item" onClick={() => pick(null, null)}>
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
            <button className="menu-item" style={{ paddingLeft: 12 + depth * 16 }} onClick={() => pick(p.id, null)}>
              <ProjectGlyph project={p} />
              <span className="sp">{p.name}</span>
              <Check on={projectId === p.id && !sectionId} />
            </button>
            {secs(p.id).map((s) => (
              <button key={s.id} className="menu-item" style={{ paddingLeft: 36 + depth * 16 }} onClick={() => pick(p.id, s.id)}>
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
