import { useState } from 'react';
import type { Reminder, Task } from '../api/types';
import { t } from '../lib/i18n';
import { fireAt, fmtWhen, offsetLabel, RELATIVE_CHOICES, reminderLabel } from '../lib/reminders';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { anchorOf, Popover, type Anchor } from './Popover';

export type NewReminder = Pick<Reminder, 'kind' | 'offset_minutes' | 'fire_at'>;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function localInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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
  const [when, setWhen] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return localInput(d.getTime());
  });
  const pick = (r: NewReminder) => {
    onPick(r);
    onClose();
  };
  const exact = new Date(when).getTime();
  return (
    <Popover anchor={anchor} onClose={onClose}>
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
      <div style={{ display: 'flex', gap: 6, padding: '4px 12px 8px' }}>
        <input
          type="datetime-local"
          className="menu-search"
          style={{ margin: 0, flex: 1 }}
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
        <button
          className="btn primary"
          disabled={!Number.isFinite(exact) || exact <= Date.now()}
          onClick={() => pick({ kind: 'absolute', offset_minutes: null, fire_at: exact })}
        >
          {t('add')}
        </button>
      </div>
    </Popover>
  );
}

/** The reminders of a task in its detail panel: each with a remove button, and "+ Add". */
export function TaskReminders({ task }: { task: Task }) {
  const store = useStore();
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
      <button className="v" onClick={(e) => setAnchor(anchorOf(e))}>
        <Icon name="plus" size={16} />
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
