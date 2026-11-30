import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, cap, parseYmd, startOfWeek, todayYmd, weekdayName, ymd } from '../lib/dates';
import { locale, t } from '../lib/i18n';
import { Icon } from './Icon';
import { Popover, type Anchor } from './Popover';

const pad = (n: number) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- month grid

/** A month of days with previous / next buttons; the picked day is highlighted. */
export function MonthGrid({ selected, onPick }: { selected: string | null | undefined; onPick: (date: string) => void }) {
  const [month, setMonth] = useState(() => {
    const d = selected ? parseYmd(selected) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const today = todayYmd();
  const cells = useMemo(() => {
    const start = startOfWeek(month);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);
  const wd = Array.from({ length: 7 }, (_, i) => weekdayName(addDays(startOfWeek(new Date()), i), 'short').slice(0, 2));
  // Only as many weeks as the month needs, so a short month leaves no empty row.
  const weeks = Math.ceil((cells.findIndex((d) => d.getMonth() === month.getMonth()) + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);

  return (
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
        {cells.slice(0, weeks * 7).map((d) => {
          const s = ymd(d);
          const out = d.getMonth() !== month.getMonth();
          return (
            <button
              key={s}
              className={[s === today && 'today', s === selected && 'sel', s < today && 'past'].filter(Boolean).join(' ')}
              style={out ? { visibility: 'hidden' } : undefined}
              aria-hidden={out || undefined}
              tabIndex={out ? -1 : undefined}
              aria-label={d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              aria-pressed={s === selected}
              onClick={() => onPick(s)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- time wheel

const ROW = 40; // px per wheel row; the CSS uses the same height

/** One scrolling column of a wheel: it snaps to a row, and arrow keys step through it. */
function Wheel({ count, value, onChange, label }: { count: number; value: number; onChange: (i: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const current = useRef(value);
  current.current = value;

  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = value * ROW;
    // Only on mount: afterwards the column's own scroll position is the source of truth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (i: number, smooth = true) => ref.current?.scrollTo({ top: i * ROW, behavior: smooth ? 'smooth' : 'auto' });

  return (
    <div
      ref={ref}
      className="wheel"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={value}
      aria-valuetext={pad(value)}
      onScroll={(e) => {
        const el = e.currentTarget;
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          const i = Math.max(0, Math.min(count - 1, Math.round(el.scrollTop / ROW)));
          if (i !== current.current) onChange(i);
        }, 80);
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 5 : e.key === 'PageUp' ? -5 : 0;
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const i = (value + step + count) % count;
        onChange(i);
        go(i, Math.abs(i - value) <= 5);
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={'wheel-i' + (i === value ? ' on' : '')} aria-hidden="true" onClick={() => go(i)}>
          {pad(i)}
        </div>
      ))}
    </div>
  );
}

/** Hours and minutes as two wheels, in the app's own look on every platform. */
export function TimeWheel({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [h, m] = value.split(':').map(Number);
  return (
    <div className="time-wheel">
      <div className="time-wheel-band" aria-hidden="true" />
      <Wheel count={24} value={h} onChange={(x) => onChange(`${pad(x)}:${pad(m)}`)} label={t('hours')} />
      <span className="time-wheel-sep" aria-hidden="true">
        :
      </span>
      <Wheel count={60} value={m} onChange={(x) => onChange(`${pad(h)}:${pad(x)}`)} label={t('minutes')} />
    </div>
  );
}

/** The next full hour, the starting point when a task has no time yet. */
export function nextHour(): string {
  return `${pad((new Date().getHours() + 1) % 24)}:00`;
}

/** A sheet (a popover on desktop) with the time wheels, Clear and Done. */
export function TimePicker({
  anchor,
  onClose,
  value,
  onChange,
  clearable = true,
}: {
  anchor: Anchor;
  onClose: () => void;
  value: string;
  onChange: (v: string) => void;
  clearable?: boolean;
}) {
  const [v, setV] = useState(value || nextHour());
  return (
    <Popover anchor={anchor} onClose={onClose} className="tp" label={t('time')}>
      <div className="menu-group">{t('time')}</div>
      <TimeWheel value={v} onChange={setV} />
      <div className="tp-foot">
        {clearable && value && (
          <button
            className="btn"
            onClick={() => {
              onChange('');
              onClose();
            }}
          >
            {t('clear')}
          </button>
        )}
        <span className="sp" />
        <button
          className="btn primary"
          onClick={() => {
            onChange(v);
            onClose();
          }}
        >
          {t('done')}
        </button>
      </div>
    </Popover>
  );
}

/** A sheet (a popover on desktop) with just the month grid. */
export function DayPicker({ anchor, onClose, value, onChange }: { anchor: Anchor; onClose: () => void; value: string; onChange: (date: string) => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} className="dp" label={t('date')}>
      <MonthGrid
        selected={value}
        onPick={(d) => {
          onChange(d);
          onClose();
        }}
      />
    </Popover>
  );
}
