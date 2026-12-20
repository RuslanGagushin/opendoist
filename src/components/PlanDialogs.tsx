import { useState } from 'react';
import { create } from 'zustand';
import { addDays, dayDiff, dueLabel, parseYmd, todayYmd, ymd } from '../lib/dates';
import { t, tn } from '../lib/i18n';
import { awayTasks, useStore } from '../store/store';
import { Modal } from './Dialogs';

/** Which planning dialog is open: "Add several tasks" (with the list it adds to) or "Away". */
export const usePlanDialogs = create<{ several: { project_id: string | null; section_id: string | null } | null; away: boolean }>(() => ({
  several: null,
  away: false,
}));

export function PlanDialogsHost() {
  const { several, away } = usePlanDialogs();
  return (
    <>
      {several && <SeveralDialog where={several} onClose={() => usePlanDialogs.setState({ several: null })} />}
      {away && <AwayDialog onClose={() => usePlanDialogs.setState({ away: false })} />}
    </>
  );
}

const MAX_SEVERAL = 100;

/** The titles: "Chapter 1"…, or the number put where the # stands. */
function titleAt(name: string, n: number) {
  return name.includes('#') ? name.replace('#', String(n)) : `${name.trim()} ${n}`;
}

/** `count` days from `from` to `to`, spread evenly; weekdays only on request. Empty when there are none. */
export function spreadDays(from: string, to: string, count: number, weekdaysOnly: boolean): string[] {
  const span = dayDiff(to, from);
  if (span < 0 || !Number.isInteger(count) || count < 1) return [];
  const pool: string[] = [];
  for (let i = 0; i <= span; i++) {
    const d = addDays(parseYmd(from), i);
    if (!weekdaysOnly || (d.getDay() !== 0 && d.getDay() !== 6)) pool.push(ymd(d));
  }
  if (!pool.length) return [];
  if (count === 1) return [pool[pool.length - 1]];
  return Array.from({ length: count }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (count - 1))]);
}

function SeveralDialog({ where, onClose }: { where: { project_id: string | null; section_id: string | null }; onClose: () => void }) {
  const addTask = useStore((s) => s.addTask);
  const toast = useStore((s) => s.toast);
  const [name, setName] = useState('');
  const [count, setCount] = useState(5);
  const [first, setFirst] = useState(1);
  const [dated, setDated] = useState(false);
  const [from, setFrom] = useState(todayYmd);
  const [to, setTo] = useState(() => ymd(addDays(new Date(), 6)));
  const [weekdays, setWeekdays] = useState(false);
  const n = Math.max(1, Math.min(MAX_SEVERAL, Math.trunc(count) || 1));
  const days = dated ? spreadDays(from, to, n, weekdays) : [];
  const ok = count === n && !!name.trim() && (!dated || days.length > 0);
  const preview = name.trim()
    ? dated && days.length
      ? `${titleAt(name, first)}, ${dueLabel({ date: days[0] })} … ${titleAt(name, first + n - 1)}, ${dueLabel({ date: days[days.length - 1] })}`
      : `${titleAt(name, first)} … ${titleAt(name, first + n - 1)}`
    : '';
  const submit = async () => {
    if (!ok) return;
    onClose();
    const base = Date.now();
    for (let i = 0; i < n; i++)
      await addTask({
        title: titleAt(name, first + i),
        project_id: where.project_id,
        section_id: where.section_id,
        position: base + i,
        ...(dated ? { due: { date: days[i] } } : {}),
      });
    toast(t('severalAdded', { n }));
  };
  return (
    <Modal
      title={t('severalTitle')}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {t('cancel')}
          </button>
          <button className="btn primary" disabled={!ok} onClick={submit}>
            {t('severalAdd', { n })}
          </button>
        </>
      }
    >
      <label className="field">
        <span>{t('severalName')}</span>
        <input autoFocus value={name} placeholder={t('severalNamePh')} maxLength={200} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <p className="hint">{t('severalNameHint')}</p>
      <div className="field-row">
        <label className="field">
          <span>{t('severalCount')}</span>
          <input type="number" min={1} max={MAX_SEVERAL} step={1} aria-invalid={count !== n} value={count} onChange={(e) => setCount(+e.target.value)} />
        </label>
        <label className="field">
          <span>{t('severalFirst')}</span>
          <input type="number" value={first} onChange={(e) => setFirst(Math.trunc(+e.target.value) || 0)} />
        </label>
      </div>
      <label className="check-line">
        <input type="checkbox" className="settings-check" checked={dated} onChange={(e) => setDated(e.target.checked)} />
        <span>{t('severalDates')}</span>
      </label>
      {dated && (
        <>
          <p className="hint">{t('severalDatesHint')}</p>
          <div className="field-row">
            <label className="field">
              <span>{t('severalFrom')}</span>
              <input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </label>
            <label className="field">
              <span>{t('severalTo')}</span>
              <input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </label>
          </div>
          <label className="check-line">
            <input type="checkbox" className="settings-check" checked={weekdays} onChange={(e) => setWeekdays(e.target.checked)} />
            <span>{t('severalWeekdays')}</span>
          </label>
          {!days.length && (
            <p className="hint err-hint" role="alert">
              {t('severalNoDays')}
            </p>
          )}
        </>
      )}
      {preview && <p className="several-preview">{preview}</p>}
    </Modal>
  );
}

/** Away: open tasks due in the days away move on by the length of the absence. */
function AwayDialog({ onClose }: { onClose: () => void }) {
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const [from, setFrom] = useState(todayYmd);
  const [until, setUntil] = useState(() => ymd(addDays(new Date(), 6)));
  const span = dayDiff(until, from) + 1;
  const hit = awayTasks(tasks, projects, from, until);
  const submit = () => {
    if (!hit.length) return;
    onClose();
    const s = useStore.getState();
    const before = hit.map((x) => ({ id: x.id, patch: { due: x.due } }));
    s.updateTasks(hit.map((x) => ({ id: x.id, patch: { due: { ...x.due!, date: ymd(addDays(parseYmd(x.due!.date), span)) } } })));
    s.toast(tn('awayMoved', hit.length), { label: t('undo'), run: () => useStore.getState().updateTasks(before) });
  };
  return (
    <Modal
      title={t('awayTitle')}
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            {t('cancel')}
          </button>
          <button className="btn primary" disabled={!hit.length} onClick={submit}>
            {t('awayGo', { n: hit.length })}
          </button>
        </>
      }
    >
      <p className="hint">{t('awayHint')}</p>
      <div className="field-row">
        <label className="field">
          <span>{t('awayFrom')}</span>
          <input type="date" autoFocus value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('awayUntil')}</span>
          <input type="date" value={until} onChange={(e) => e.target.value && setUntil(e.target.value)} />
        </label>
      </div>
      {span <= 0 ? (
        <p className="hint err-hint" role="alert">
          {t('awayBadRange')}
        </p>
      ) : (
        !hit.length && <p className="hint">{t('awayNone')}</p>
      )}
    </Modal>
  );
}
