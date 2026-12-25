import { densities, useLayout } from '../store/layout';
import { useEffect, useRef, useState } from 'react';
import { isTouch, useFocusTrap } from '../lib/a11y';
import { create } from 'zustand';
import { version as appVersion } from '../../package.json';
import { PALETTE, DEFAULT_COLOR } from '../lib/colors';
import { t, tn } from '../lib/i18n';
import type { Key } from '../lib/i18n';
import { useStore, useSlice } from '../store/store';
import type { Theme, Toast } from '../store/store';
import { serverHost } from '../lib/dates';
import { Icon } from './Icon';
import { Leave, openLayers } from './Leave';
import { projectTree } from './Pickers';
import { androidNotifications } from '../lib/widget';
import type { Task } from '../api/types';
import type { UpdateState } from '../api/transport';

// ---------------------------------------------------------------- confirm

type Ask = { text: string; ok: string; danger: boolean; resolve: (v: boolean) => void };
const useConfirm = create<{ q: Ask | null }>(() => ({ q: null }));

/** A yes/no question. Destructive by default: the confirm button is red and Enter means Cancel. */
export function confirmAsk(text: string, ok: string, danger = true): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ q: { text, ok, danger, resolve } }));
}

export async function clearTaskDate(task: Task) {
  if (!task.due && !task.recurrence) return;
  if (task.recurrence && !(await confirmAsk(t('clearRepeatingDate', { title: task.title }), t('clearDate')))) return;
  const s = useStore.getState();
  await s.updateTask(task.id, { due: null, recurrence: null });
  s.toast(t('dateCleared', { title: task.title }), {
    label: t('undo'),
    run: () => useStore.getState().updateTask(task.id, { due: task.due, recurrence: task.recurrence }),
  });
}

/** Log out and revoke this device's token, after a warning when changes made here have not reached the server yet. */
export async function askSignOut() {
  const s = useStore.getState();
  if (s.pending > 0 && !(await confirmAsk(tn('signOutPendingQ', s.pending), t('signOut')))) return;
  try {
    await s.client().revokeOwnToken();
  } catch {
    if (!(await confirmAsk(t('signOutTokenQ'), t('signOut')))) return;
  }
  // The wait may have outlived the session: a revoked token signs the app out by itself.
  useStore.getState().set({ settingsOpen: false });
  if (useStore.getState().token !== s.token) return;
  useStore.getState().signOut();
}

export function ConfirmHost() {
  const q = useConfirm((s) => s.q);
  if (!q) return null;
  return <ConfirmDialog q={q} />;
}

function ConfirmDialog({ q }: { q: Ask }) {
  const ref = useRef<HTMLDivElement>(null);
  const trap = useFocusTrap(ref);
  const done = (v: boolean) => {
    useConfirm.setState({ q: null });
    q.resolve(v);
  };
  return (
    <div className="scrim center" onMouseDown={() => done(false)}>
      <div
        ref={ref}
        className="modal alert"
        role="alertdialog"
        aria-modal="true"
        aria-describedby="confirm-text"
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          trap(e);
          if (e.key === 'Escape') done(false);
        }}
      >
        <div className="modal-b" id="confirm-text">
          {q.text}
        </div>
        <div className="modal-f">
          <button className="btn secondary" autoFocus={q.danger} onClick={() => done(false)}>
            {t('cancel')}
          </button>
          <button className={'btn ' + (q.danger ? 'danger' : 'primary')} autoFocus={!q.danger} onClick={() => done(true)}>
            {q.ok}
          </button>
        </div>
        <Leave of={ref} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shared

/** The palette as one radio group: Tab stops at the chosen colour, the arrows move the choice. */
export function ColorField({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const chosen = PALETTE.findIndex((c) => c.hex === value.toLowerCase());
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll('button')];
    const next = (all.indexOf(e.target as HTMLButtonElement) + step + all.length) % all.length;
    onChange(PALETTE[next].hex);
    all[next].focus();
  };
  return (
    <div className="field">
      <span>{t('color')}</span>
      <div className="swatches" role="radiogroup" aria-label={t('color')} onKeyDown={onKey}>
        {PALETTE.map((c, i) => (
          <button
            key={c.hex}
            title={c.name}
            role="radio"
            aria-label={c.name}
            aria-checked={i === chosen}
            tabIndex={i === Math.max(0, chosen) ? 0 : -1} // a colour from elsewhere: Tab stops at the first
            className={i === chosen ? 'sel' : ''}
            style={{ background: c.hex }}
            onClick={() => onChange(c.hex)}
          />
        ))}
      </div>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  className = '',
  sheet = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  sheet?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const trap = useFocusTrap(ref);
  // One listener for the dialog's life, reading the latest onClose: re-adding it on every
  // render could drop it in the middle of a key event, and Escape would do nothing.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !openLayers('.pop').length) closeRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div className={'scrim center' + (sheet ? ' sheet' : '')} onMouseDown={onClose}>
      <div
        ref={ref}
        className={'modal dialog' + (className ? ' ' + className : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={trap}
      >
        {sheet && <div className="sheet-handle" aria-hidden="true" />}
        <div className="modal-h">
          <span className="t" id="modal-title">
            {title}
          </span>
          <button className="icon-btn sm" aria-label={t('close')} onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
        <Leave of={ref} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- project

export function ProjectDialogHost() {
  const dlg = useStore((s) => s.projectDialog);
  const store = useSlice('addProject', 'go', 'projects', 'set', 'updateProject');
  const editing = dlg?.mode === 'edit' ? store.projects.find((p) => p.id === dlg.id) : undefined;
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [parent, setParent] = useState<string>('');

  useEffect(() => {
    if (!dlg) return;
    setName(editing?.name ?? '');
    setColor(editing?.color ?? DEFAULT_COLOR);
    setParent((dlg.mode === 'edit' ? editing?.parent_id : dlg.parentId) ?? '');
  }, [dlg]);

  if (!dlg) return null;
  const close = () => store.set({ projectDialog: null });
  const submit = async () => {
    if (!name.trim()) return;
    close();
    if (editing) {
      await store.updateProject(editing.id, { name: name.trim(), color, parent_id: parent || null });
    } else {
      const p = await store.addProject({ name: name.trim(), color, parent_id: parent || null });
      if (p) store.go({ kind: 'project', id: p.id });
    }
  };
  const options = projectTree(store.projects).filter(({ p }) => {
    if (!editing) return true;
    // a project cannot move under itself or its descendants
    let cur: typeof p | undefined = p;
    while (cur) {
      if (cur.id === editing.id) return false;
      cur = store.projects.find((x) => x.id === cur!.parent_id);
    }
    return true;
  });

  return (
    <Modal
      title={editing ? t('editProject') : t('addProject')}
      onClose={close}
      footer={
        <>
          <button className="btn secondary" onClick={close}>
            {t('cancel')}
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={submit}>
            {editing ? t('save') : t('add')}
          </button>
        </>
      }
    >
      <label className="field">
        <span>{t('name')}</span>
        <input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <ColorField value={color} onChange={setColor} />
      <label className="field">
        <span>{t('parentProject')}</span>
        <select value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">{t('noParent')}</option>
          {options.map(({ p, depth }) => (
            <option key={p.id} value={p.id}>
              {'  '.repeat(depth) + p.name}
            </option>
          ))}
        </select>
      </label>
    </Modal>
  );
}

// ---------------------------------------------------------------- label

export function LabelDialogHost() {
  const dlg = useStore((s) => s.labelDialog);
  const store = useSlice('addLabel', 'labels', 'set', 'updateLabel');
  const editing = dlg?.mode === 'edit' ? store.labels.find((l) => l.id === dlg.id) : undefined;
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);
  useEffect(() => {
    if (!dlg) return;
    setName(editing?.name ?? '');
    setColor(editing?.color ?? DEFAULT_COLOR);
  }, [dlg]);
  if (!dlg) return null;
  const close = () => store.set({ labelDialog: null });
  const submit = async () => {
    if (!name.trim()) return;
    close();
    if (editing) await store.updateLabel(editing.id, { name: name.trim(), color });
    else await store.addLabel(name.trim(), color);
  };
  return (
    <Modal
      title={editing ? t('editLabel') : t('addLabel')}
      onClose={close}
      footer={
        <>
          <button className="btn secondary" onClick={close}>
            {t('cancel')}
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={submit}>
            {editing ? t('save') : t('add')}
          </button>
        </>
      }
    >
      <label className="field">
        <span>{t('labelName')}</span>
        <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <ColorField value={color} onChange={setColor} />
    </Modal>
  );
}

// ---------------------------------------------------------------- settings

/** A group of settings: a caps label, then its rows on one bordered card. */
function SettingsGroup({ title, label, note, children }: { title?: Key; label?: string; note?: string; children: React.ReactNode }) {
  const id = 'settings-' + (title ?? label ?? '').replace(/\s+/g, '-').toLowerCase();
  return (
    <section className="settings-group" aria-labelledby={id}>
      <h3 className="settings-h" id={id}>
        {title ? t(title) : label}
      </h3>
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

function SettingsRow({ label, hint, children }: { label: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="settings-row">
      <span className="txt">
        <span className="lbl">{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </span>
      {children && <span className="ctl">{children}</span>}
    </div>
  );
}

/** A checkbox row: the whole 44px row takes the tap, the box follows the DESIGN.md spec. */
function CheckRow({ label, hint, hintId, checked, onChange }: { label: string; hint?: string; hintId?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="settings-row">
      <span className="txt">
        <span className="lbl">{label}</span>
        {hint && (
          <span className="hint" id={hintId}>
            {hint}
          </span>
        )}
      </span>
      <input
        className="settings-check"
        type="checkbox"
        checked={checked}
        aria-describedby={hintId}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

const THEMES: { id: Theme; label: Key; icon: string }[] = [
  { id: 'system', label: 'themeSystem', icon: 'monitor' },
  { id: 'light', label: 'themeLight', icon: 'sun' },
  { id: 'dark', label: 'themeDark', icon: 'moon' },
];

/** System / Light / Dark as a segmented track; native radios keep arrow-key switching. */
function ThemeControl() {
  const store = useSlice('setTheme', 'theme');
  return (
    <div className="seg" role="radiogroup" aria-label={t('theme')}>
      {THEMES.map((x) => (
        <label key={x.id}>
          <input type="radio" name="settings-theme" value={x.id} checked={store.theme === x.id} onChange={() => store.setTheme(x.id)} />
          <span>
            <Icon name={x.icon} size={15} />
            {t(x.label)}
          </span>
        </label>
      ))}
    </div>
  );
}

function AccountSettings() {
  const store = useSlice('server', 'serverVersion', 'user');
  const name = store.user?.name || store.user?.email || '';
  return (
    <SettingsGroup title="account">
      <div className="settings-row settings-account">
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="n">
          <b>{name}</b>
          {store.user?.name && store.user.email && <small>{store.user.email}</small>}
        </span>
      </div>
      <SettingsRow label={t('server')}>
        <span className="settings-value wrap" title={store.server ?? undefined}>
          {serverHost(store.server ?? '')}
        </span>
      </SettingsRow>
      {store.serverVersion && (
        <SettingsRow label={t('version')}>
          <span className="settings-value">{store.serverVersion}</span>
        </SettingsRow>
      )}
      <div className="settings-row">
        <button className="btn secondary settings-signout" onClick={() => void askSignOut()}>
          <Icon name="logout" size={16} /> {t('signOut')}
        </button>
      </div>
    </SettingsGroup>
  );
}

function AutomaticReminderSetting() {
  const minutes = useLayout((s) => s.autoReminder);
  return (
    <SettingsRow label={t('autoReminder')} hint={t('autoReminderHint')}>
      <select className="layout-choice" aria-label={t('autoReminder')} value={minutes}
        onChange={(e) => useLayout.setState({ autoReminder: Number(e.target.value) })}>
        <option value={-1}>{t('autoReminderOff')}</option>
        <option value={0}>{t('reminderAtTime')}</option>
        {[5, 10, 15, 30, 60].map((n) => (
          <option key={n} value={n}>{t('reminderBefore', { t: t('minutesN', { n }) })}</option>
        ))}
      </select>
    </SettingsRow>
  );
}

/** Notification options: tray and login on the desktop, permissions on Android. */
function NotificationSettings() {
  const native = window.otNative;
  const onAndroid = androidNotifications.available();
  const [desk, setDesk] = useState<Awaited<ReturnType<NonNullable<NonNullable<typeof native>['getSettings']>>> | null>(null);
  const [error, setError] = useState('');
  const [android, setAndroid] = useState<{ notifications: string; exactAlarms: boolean } | null>(null);
  const reload = () => {
    native?.getSettings?.().then(setDesk, (e) => setError(t('settingsLoadError', { msg: (e as Error).message })));
    if (onAndroid) androidNotifications.status().then(setAndroid).catch(() => {});
  };
  useEffect(() => {
    reload();
    const again = () => !document.hidden && reload(); // back from the system's settings
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('focus', again);
    };
  }, []);

  if (native?.getSettings) {
    const failed = (
      <p className="settings-error" role="alert" hidden={!error}>
        {error}
      </p>
    );
    if (!desk)
      return (
        <SettingsGroup title="notifications">
          <AutomaticReminderSetting />
          {failed}
        </SettingsGroup>
      );
    // Shown as it is afterwards: what the system refused stays as it was, with the reason.
    const attempt = async (run?: Promise<unknown>) => {
      setError('');
      try {
        await run;
      } catch (e) {
        setError(t('settingsSaveError', { msg: (e as Error).message }));
      }
      reload();
    };
    const change = (patch: { background?: boolean; openAtLogin?: boolean }) => attempt(native.setSettings?.(patch));
    return (
      <SettingsGroup title="notifications">
        {desk.notifications !== 'granted' && (
          <SettingsRow label={t('notifications')} hint={t(desk.notifications === 'denied' ? 'notificationsOffHint' : 'notificationsAskHint')}>
            <button className="btn secondary" onClick={() => void attempt(native.allowNotifications?.())}>
              <Icon name="bell" size={16} /> {t(desk.notifications === 'denied' ? 'openSystemSettings' : 'allowNotifications')}
            </button>
          </SettingsRow>
        )}
        <AutomaticReminderSetting />
        <CheckRow
          label={t('backgroundRun')}
          hint={t('backgroundRunHint')}
          hintId="background-run-hint"
          checked={desk.background}
          onChange={(v) => void change({ background: v })}
        />
        <CheckRow label={t('launchAtLogin')} checked={desk.openAtLogin} onChange={(v) => void change({ openAtLogin: v })} />
        {failed}
      </SettingsGroup>
    );
  }
  if (onAndroid) {
    if (!android) return <SettingsGroup title="notifications"><AutomaticReminderSetting /></SettingsGroup>;
    return (
      <SettingsGroup title="notifications">
        <AutomaticReminderSetting />
        {android.notifications !== 'granted' && (
          <SettingsRow label={t('notifications')}>
            <button className="btn secondary" onClick={() => androidNotifications.request().then(reload)}>
              <Icon name="bell" size={16} /> {t('allowNotifications')}
            </button>
          </SettingsRow>
        )}
        {!android.exactAlarms && (
          <SettingsRow label={t('exactAlarms')} hint={t('exactAlarmsHint')}>
            <button className="btn secondary" onClick={() => androidNotifications.openExactAlarmSettings()}>
              <Icon name="alarm" size={16} /> {t('openAlarmSettings')}
            </button>
          </SettingsRow>
        )}
        {android.notifications === 'granted' && android.exactAlarms && (
          <SettingsRow label={t('notifications')}>
            <span className="settings-status ok">
              <Icon name="check" size={16} /> {t('exactAlarms')}
            </span>
          </SettingsRow>
        )}
      </SettingsGroup>
    );
  }
  return (
    <SettingsGroup title="notifications">
      <SettingsRow label={t('notifications')} hint={t('notificationsWebHint')} />
    </SettingsGroup>
  );
}

/** In-app updates from the project's GitHub releases. */
function UpdateSettings() {
  const native = window.otNative;
  const [state, setState] = useState<UpdateState | null>(null);
  const supported = !!native?.getUpdateState;

  useEffect(() => {
    if (!native?.getUpdateState) return;
    let live = true;
    void native.getUpdateState().then((s) => live && setState(s)).catch(() => {});
    const off = native.onUpdate?.((s) => setState(s));
    return () => {
      live = false;
      off?.();
    };
  }, []);

  if (!supported) {
    if (androidNotifications.available()) return null;
    return (
      <SettingsGroup title="updates">
        <SettingsRow label={t('updates')} hint={t('updateWebHint')} />
      </SettingsGroup>
    );
  }
  if (!state) return null;
  const { status } = state;
  const check = () => void native?.checkForUpdates?.().then(setState);

  let text: string | null = null;
  if (status === 'checking') text = t('updateChecking');
  if (status === 'available' && state.version) text = t('updateAvailable', { version: state.version });
  if (status === 'downloading') text = t('updateDownloading', { percent: state.percent });
  if (status === 'ready' && state.version) text = t('updateReady', { version: state.version });
  if (status === 'current') text = t('updateCurrent');
  if (status === 'error') text = state.error ? t('updateError', { msg: state.error }) : t('updateErrorPlain');
  if (status === 'unsupported') text = t('updateInstalledOnly');

  return (
    <SettingsGroup title="updates">
      <SettingsRow label={text ?? t('updates')} hint={status === 'idle' ? t('updateIdle') : undefined}>
        {(status === 'idle' || status === 'current' || status === 'error') && (
          <button className="btn secondary" onClick={check}>
            <Icon name="refresh" size={16} /> {t('checkForUpdates')}
          </button>
        )}
        {status === 'available' && (
          <button className="btn secondary" onClick={() => void native?.downloadUpdate?.()}>
            <Icon name="download" size={16} /> {t('updateDownload')}
          </button>
        )}
        {status === 'ready' && (
          <button className="btn primary" onClick={() => void native?.installUpdate?.()}>
            <Icon name="refresh" size={16} /> {t(native?.platform === 'android' ? 'updateInstallAndroid' : 'updateInstall')}
          </button>
        )}
      </SettingsRow>
    </SettingsGroup>
  );
}

function LayoutSettings() {
  const { density } = useLayout();
  return (
    <SettingsRow label="Task spacing" hint="How much room each task row takes in a list.">
        <select
          className="layout-choice"
          aria-label="Task spacing"
          value={density}
          onChange={(e) => useLayout.setState({ density: e.target.value as typeof density })}
        >
          {densities.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
    </SettingsRow>
  );
}

/** The settings' sections, in the left list's groups. */
const SETTINGS_TABS: { id: Key; icon: string }[][] = [
  [{ id: 'account', icon: 'user' }],
  [
    { id: 'appearance', icon: 'sun' },
    { id: 'notifications', icon: 'bell' },
    { id: 'keyboard', icon: 'keyboard' },
  ],
  [
    { id: 'updates', icon: 'download' },
    { id: 'about', icon: 'info' },
  ],
];

export function SettingsHost() {
  const store = useSlice('characterShortcuts', 'set', 'setCharacterShortcuts', 'settingsOpen');
  const [tab, setTab] = useState<Key>('account');
  if (!store.settingsOpen) return null;
  const close = () => store.set({ settingsOpen: false });
  // One section shows at a time, picked in the list: on the left on a wide screen, a row of chips on a phone.
  const pane = (id: Key, children: React.ReactNode) => (
    <div className={'settings-pane' + (tab === id ? ' on' : '')} key={id} role="tabpanel" aria-labelledby={'settings-tab-' + id}>
      <div className="settings-pane-h">
        <h2>{t(id)}</h2>
        <button className="icon-btn sm" aria-label={t('close')} onClick={close}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="settings-groups">{children}</div>
    </div>
  );
  return (
    <Modal title={t('settings')} onClose={close} className="settings-modal" sheet>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={t('settings')}>
          <h2 className="settings-nav-title">{t('settings')}</h2>
          {SETTINGS_TABS.map((g, i) => (
            <div className="settings-nav-group" key={i}>
              {g.map((x) => (
                <button
                  key={x.id}
                  id={'settings-tab-' + x.id}
                  className={'settings-nav-item' + (tab === x.id ? ' on' : '')}
                  aria-current={tab === x.id ? 'page' : undefined}
                  onClick={() => setTab(x.id)}
                >
                  <Icon name={x.icon} size={16} />
                  <span>{t(x.id)}</span>
                </button>
              ))}
            </div>
          ))}
          <span className="settings-nav-foot">OpenDoist {appVersion}</span>
        </nav>
        <div className="settings">
          {pane('account', <AccountSettings />)}
          {pane(
            'appearance',
            <>
              <SettingsGroup title="appearance">
                <SettingsRow label={t('theme')}>
                  <ThemeControl />
                </SettingsRow>
                <LayoutSettings />
              </SettingsGroup>
            </>,
          )}
          {pane('notifications', <NotificationSettings />)}
          {pane(
            'keyboard',
            <SettingsGroup title="keyboard">
              <CheckRow
                label={t('characterShortcuts')}
                hint={t('characterShortcutsHint')}
                hintId="character-shortcuts-hint"
                checked={store.characterShortcuts}
                onChange={store.setCharacterShortcuts}
              />
            </SettingsGroup>,
          )}
          {pane('updates', <UpdateSettings />)}
          {pane(
            'about',
            <SettingsGroup title="about">
              <SettingsRow label={t('appVersion')}>
                <span className="settings-value">{appVersion}</span>
              </SettingsRow>
            </SettingsGroup>,
          )}
        </div>
      </div>
    </Modal>
  );
}

const TOAST_MS = 6000;

/** A message goes by itself after a while, but never from under the pointer or the keyboard. */
function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useStore((s) => s.dismissToast);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const before = useRef<HTMLElement | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const held = hovered || focused || toast.stays;
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => dismiss(toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [held, toast.id, dismiss]);
  const close = () => {
    dismiss(toast.id);
    // The button just used goes with the message: the keyboard returns to where it came from.
    if (!isTouch() && before.current?.isConnected) before.current.focus({ preventScroll: true });
  };
  return (
    <div
      ref={ref}
      className="toast"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (e.relatedTarget) before.current = e.relatedTarget as HTMLElement;
        setFocused(true);
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
    >
      <span>{toast.text}</span>
      {toast.action && (
        <button
          className="a"
          onClick={() => {
            close();
            toast.action!.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button className="icon-btn" aria-label={t('dismiss')} onClick={close}>
        <Icon name="close" size={14} />
      </button>
      <Leave of={ref} />
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((x) => (
        <ToastItem key={x.id} toast={x} />
      ))}
    </div>
  );
}
