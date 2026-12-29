// The settings window: account, appearance (with the keyboard's switch), notifications, and about (with updates).
import { useEffect, useState } from 'react';
import type { UpdateState } from '../api/transport';
import { version as appVersion } from '../../package.json';
import { serverHost } from '../lib/dates';
import { t, type Key } from '../lib/i18n';
import { androidNotifications } from '../lib/widget';
import { densities, useLayout } from '../store/layout';
import { useSlice, type Theme } from '../store/store';
import { askSignOut, Modal } from './Dialogs';
import { Icon } from './Icon';

// ---------------------------------------------------------------- settings

/** A group of settings: a caps label, then its rows on one bordered card. */
function SettingsGroup({ title, label, note, className, children }: { title?: Key; label?: string; note?: string; className?: string; children: React.ReactNode }) {
  const id = 'settings-' + (title ?? label ?? '').replace(/\s+/g, '-').toLowerCase();
  return (
    <section className={'settings-group' + (className ? ' ' + className : '')} aria-labelledby={id}>
      <h3 className="settings-h" id={id}>
        {title ? t(title) : label}
      </h3>
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

function SettingsRow({ label, hint, hintId, children }: { label: string; hint?: string; hintId?: string; children?: React.ReactNode }) {
  return (
    <div className="settings-row">
      <span className="txt">
        <span className="lbl">{label}</span>
        {hint && (
          <span className="hint" id={hintId}>
            {hint}
          </span>
        )}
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

/** System / Light / Dark as a segmented track; native radios keep arrow-key switching. Simple mode has no themes: the choice shows, but waits. */
function ThemeControl() {
  const store = useSlice('setTheme', 'simple', 'theme');
  return (
    <div className="seg" role="radiogroup" aria-label={t('theme')} aria-describedby={store.simple ? 'theme-hint' : undefined}>
      {THEMES.map((x) => (
        <label key={x.id}>
          <input type="radio" name="settings-theme" value={x.id} checked={store.theme === x.id} disabled={store.simple} onChange={() => store.setTheme(x.id)} />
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
  ],
  [{ id: 'about', icon: 'info' }],
];

export function SettingsHost() {
  const store = useSlice('characterShortcuts', 'set', 'setCharacterShortcuts', 'setSimple', 'settingsOpen', 'simple');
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
                <SettingsRow label={t('theme')} hint={store.simple ? t('simpleModeTheme') : undefined} hintId="theme-hint">
                  <ThemeControl />
                </SettingsRow>
                <CheckRow label={t('simpleMode')} hint={t('simpleModeHint')} hintId="simple-mode-hint" checked={store.simple} onChange={store.setSimple} />
                <LayoutSettings />
              </SettingsGroup>
            <SettingsGroup title="keyboard" className="keys-only">
              <CheckRow
                label={t('characterShortcuts')}
                hint={t('characterShortcutsHint')}
                hintId="character-shortcuts-hint"
                checked={store.characterShortcuts}
                onChange={store.setCharacterShortcuts}
              />
            </SettingsGroup>
            </>,
          )}
          {pane('notifications', <NotificationSettings />)}
          {pane(
            'about',
            <>
              <UpdateSettings />
              {/* On a wide screen the list's foot says the version; on a phone there is no foot. */}
              <SettingsGroup title="about" className={androidNotifications.available() ? undefined : 'phone-only'}>
                <SettingsRow label={t('appVersion')}>
                  <span className="settings-value">{appVersion}</span>
                </SettingsRow>
              </SettingsGroup>
            </>,
          )}
        </div>
      </div>
    </Modal>
  );
}
