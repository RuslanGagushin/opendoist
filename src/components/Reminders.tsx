import { useState } from 'react';
import type { Reminder, Task } from '../api/types';
import { addDays, cap, monthDay, parseYmd, weekdayName, ymd } from '../lib/dates';
import { t } from '../lib/i18n';
import { fireAt, fmtWhen, offsetLabel, RELATIVE_CHOICES, reminderLabel } from '../lib/reminders';
import { useSlice } from '../store/store';
import { Icon } from './Icon';
import { anchorOf, Popover, type Anchor } from './Popover';
import { DayPicker, TimePicker } from './TimePicker';

export type NewReminder = Pick<Reminder, 'kind' | 'offset_minutes' | 'fire_at'>;

/** Choices for a new reminder: relative to the task's time, or an exact moment. */
export function ReminderPicker({
  anchor,
  onClose,
  hasDue,
  onPick,
}: {
  anchor: Anchor;
  onClose: () => void;
  hasDue: boolean;
  onPick: (r: NewReminder) => void;
}) {
  // An exact reminder starts at tomorrow 09:00; the day and the time each open their own sheet.
  const [date, setDate] = useState(() => ymd(addDays(new Date(), 1)));
  const [time, setTime] = useState('09:00');
  const [sub, setSub] = useState<{ kind: 'date' | 'time'; a: Anchor } | null>(null);
  const pick = (r: NewReminder) => {
    onPick(r);
    onClose();
  };
  const exact = (() => {
    const d = parseYmd(date);
    const [h, m] = time.split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  })();
  return (
    <Popover anchor={anchor} onClose={onClose} label={t('addReminder')}>
      <div className="menu-group">{t('addReminder')}</div>
      {hasDue ? (
        RELATIVE_CHOICES.map((m) => (
          <button key={m} className="menu-item" onClick={() => pick({ kind: 'relative', offset_minutes: m, fire_at: null })}>
            <Icon name="alarm" size={18} />
            <span className="sp">{offsetLabel(m)}</span>
          </button>
        ))
      ) : (
        <div className="hint" style={{ padding: '4px 12px 8px', maxWidth: 240 }}>
          {t('reminderNeedsDate')}
        </div>
      )}
      <div className="menu-sep" />
      <div className="menu-group">{t('reminderExact')}</div>
      <button className="menu-item" aria-haspopup="dialog" onClick={(e) => setSub({ kind: 'date', a: anchorOf(e) })}>
        <Icon name="calendar" size={18} />
        <span className="sp">{t('date')}</span>
        <span className="field-val">{cap(weekdayName(parseYmd(date), 'short')) + ', ' + monthDay(parseYmd(date))}</span>
      </button>
      <button className="menu-item" aria-haspopup="dialog" onClick={(e) => setSub({ kind: 'time', a: anchorOf(e) })}>
        <Icon name="alarm" size={18} />
        <span className="sp">{t('time')}</span>
        <span className="field-val">{time}</span>
      </button>
      <div className="pop-actions">
        {exact <= Date.now() && <span className="hint">{t('reminderInPast')}</span>}
        <span className="sp" />
        <button className="btn primary" disabled={exact <= Date.now()} onClick={() => pick({ kind: 'absolute', offset_minutes: null, fire_at: exact })}>
          {t('add')}
        </button>
      </div>
      {sub?.kind === 'date' && <DayPicker anchor={sub.a} onClose={() => setSub(null)} value={date} onChange={setDate} />}
      {sub?.kind === 'time' && <TimePicker anchor={sub.a} onClose={() => setSub(null)} value={time} onChange={setTime} clearable={false} />}
    </Popover>
  );
}

/** The reminders of a task in its detail panel: each with a remove button, and "+ Add". */
export function TaskReminders({ task }: { task: Task }) {
  const store = useSlice('addReminder', 'deleteReminder', 'reminders');
  const [anchor, setAnchor] = useState<Anchor>(null);
  const list = store.reminders.filter((r) => r.task_id === task.id && !r.deleted_at);
  return (
    <>
      {list.map((r) => {
        const when = fireAt(r, task);
        return (
          <div key={r.id} className="v reminder-row" title={when ? fmtWhen(when) : undefined}>
            <Icon name="alarm" size={16} />
            <span className="e">{reminderLabel(r)}</span>
            <button className="icon-btn sm" aria-label={t('delete')} onClick={() => store.deleteReminder(r.id)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        );
      })}
      <button aria-haspopup="dialog" className="v adder empty" onClick={(e) => setAnchor(anchorOf(e))}>
        <Icon name="alarm" size={16} />
        <span className="e">{t('addReminder')}</span>
      </button>
      {anchor && (
        <ReminderPicker anchor={anchor} onClose={() => setAnchor(null)} hasDue={!!task.due} onPick={(r) => store.addReminder(task.id, r)} />
      )}
    </>
  );
}

export function newReminderLabel(r: NewReminder): string {
  return r.kind === 'absolute' && r.fire_at ? fmtWhen(r.fire_at) : offsetLabel(r.offset_minutes ?? 0);
}
