// The bulk-action bar for several picked tasks, and the "?" sheet of keyboard shortcuts.
import { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { t, type Key } from '../lib/i18n';
import { redateTasks } from '../lib/taskDrag';
import { useStore } from '../store/store';
import { confirmAsk, Modal } from './Dialogs';
import { Icon } from './Icon';
import { DatePicker, PriorityPicker, ProjectPicker } from './Pickers';
import { askDelete } from './TaskParts';

/** Shown while tasks are selected (Shift-click, X, Shift+↑/↓): one action for all of them. */
export function BulkBar() {
  const selected = useStore((s) => s.selected);
  const pop = useStore((s) => s.bulkPop);
  const set = useStore((s) => s.set);
  const live = useStore(useShallow((s) => s.tasks.filter((x) => selected.has(x.id) && !x.completed_at).map((x) => x.id)));
  const dated = useStore((s) => s.tasks.some((x) => selected.has(x.id) && !x.completed_at && (x.due || x.recurrence)));
  const dateRef = useRef<HTMLButtonElement>(null);
  const prioRef = useRef<HTMLButtonElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  if (!live.length) return null;

  const s = useStore.getState();
  const close = () => set({ bulkPop: null });
  const each = (patch: Parameters<typeof s.updateTask>[1]) => {
    s.updateTasks(live.map((id) => ({ id, patch })));
    // The selection stays, so a date and a priority can both be set; Esc or ✕ ends it.
    set({ bulkPop: null });
  };
  const rect = (r: React.RefObject<HTMLElement>) => r.current?.getBoundingClientRect() ?? null;

  return (
    <div className="bulkbar" role="toolbar" aria-label={t('nSelected', { n: live.length })}>
      <span className="n" role="status">
        {t('nSelected', { n: live.length })}
      </span>
      <button className="btn ghost" onClick={() => void s.completeTasks(live)}>
        <Icon name="checkCircle" size={16} /> {t('complete')}
      </button>
      <button ref={dateRef} className="btn ghost" aria-haspopup="dialog" onClick={() => set({ bulkPop: 'date' })}>
        <Icon name="calendar" size={16} /> {t('date')}
      </button>
      <button ref={prioRef} className="btn ghost" aria-haspopup="menu" onClick={() => set({ bulkPop: 'priority' })}>
        <Icon name="flag" size={16} /> {t('priority')}
      </button>
      <button ref={moveRef} className="btn ghost" aria-haspopup="menu" onClick={() => set({ bulkPop: 'move' })}>
        <Icon name="arrowRight" size={16} /> {t('moveTo')}
      </button>
      <button className="btn ghost del" onClick={() => void askDelete(live)}>
        <Icon name="trash" size={16} /> {t('delete')}
      </button>
      <button className="icon-btn sm" aria-label={t('clearSelection')} title={t('clearSelection') + ' (Esc)'} onClick={() => set({ selected: new Set() })}>
        <Icon name="close" size={18} />
      </button>

      {pop === 'date' && (
        <DatePicker
          anchor={rect(dateRef)}
          onClose={close}
          due={null}
          recurrence={null}
          clearable={dated}
          onChange={(due, recurrence, picked) => {
            close();
            void redateTasks(live, due, recurrence, picked, (title, n) => confirmAsk(live.length === 1 ? t('clearRepeatingDate', { title }) : t('clearRepeatingDates', { n }), t('clearDate')));
          }}
        />
      )}
      {pop === 'priority' && <PriorityPicker anchor={rect(prioRef)} onClose={close} value={4} onChange={(p) => each({ priority: p })} />}
      {pop === 'move' && (
        <ProjectPicker
          anchor={rect(moveRef)}
          onClose={close}
          projectId={null}
          sectionId={null}
          onChange={(project_id, section_id) => each({ project_id, section_id, parent_id: null })}
        />
      )}
    </div>
  );
}

const SHEET: { group: Key; rows: [string[], Key, boolean?][] }[] = [
  {
    group: 'scGroupGeneral',
    rows: [
      [['Q'], 'scAdd', true],
      [['/'], 'scSearch', true],
      [['M'], 'scSidebar', true],
      [['?'], 'scHelp', true],
      [['Ctrl/⌘', 'B'], 'scSidebar'],
    ],
  },
  {
    group: 'scGroupNav',
    rows: [
      [['G', 'I'], 'scGoInbox', true],
      [['G', 'T'], 'scGoToday', true],
      [['G', 'U'], 'scGoUpcoming', true],
      [['G', 'V'], 'scGoLabels', true],
      [['G', 'C'], 'scGoCalendar', true],
      [['G', 'D'], 'scGoCompleted', true],
    ],
  },
  {
    group: 'scGroupTask',
    rows: [
      [['↑', '↓'], 'scMove'],
      [['Enter'], 'scOpen'],
      [['Space'], 'scComplete'],
      [['E'], 'scEdit'],
      [['T'], 'scDate'],
      [['1 – 4'], 'scPriority'],
      [['.'], 'scMenu'],
      [['Del'], 'scDelete'],
    ],
  },
  {
    group: 'scGroupSelect',
    rows: [
      [['X'], 'scSelect'],
      [['Shift', '↑ ↓'], 'scExtend'],
      [['Shift', 'Click'], 'scShiftClick'],
      [['Esc'], 'scClear'],
    ],
  },
  {
    group: 'scGroupDrag',
    rows: [
      [['Drag'], 'scDragMove'],
      [['Alt'], 'scDragCopy'],
      [['Esc'], 'scDragCancel'],
    ],
  },
];

export function ShortcutsHost() {
  const open = useStore((s) => s.shortcutsOpen);
  const characterShortcuts = useStore((s) => s.characterShortcuts);
  const set = useStore((s) => s.set);
  if (!open) return null;
  const close = () => set({ shortcutsOpen: false });
  return (
    <Modal
      title={t('shortcuts')}
      onClose={close}
      footer={
        <button className="btn primary" onClick={close}>
          {t('ok')}
        </button>
      }
    >
      <div className="shortcuts">
        {SHEET.map(({ group, rows }) => {
          const available = rows.filter(([, , globalCharacter]) => characterShortcuts || !globalCharacter);
          if (!available.length) return null;
          return (
            <section key={group}>
              <h3>{t(group)}</h3>
              <dl>
                {available.map(([keys, label]) => (
                  <div key={keys.join(' ')}>
                    <dt>{t(label)}</dt>
                    <dd>
                      {keys.map((k, i) => (
                        <kbd key={i}>{k}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
