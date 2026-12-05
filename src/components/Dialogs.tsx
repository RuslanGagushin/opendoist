import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../lib/a11y';
import { create } from 'zustand';
import { version as appVersion } from '../../package.json';
import { PALETTE, DEFAULT_COLOR } from '../lib/colors';
import { t, tn } from '../lib/i18n';
import { useStore, useSlice } from '../store/store';
import { Icon } from './Icon';
import { projectTree } from './Pickers';
import { androidNotifications } from '../lib/widget';
import type { UpdateState } from '../api/transport';

// ---------------------------------------------------------------- confirm

type Ask = { text: string; ok: string; danger: boolean; resolve: (v: boolean) => void };
const useConfirm = create<{ q: Ask | null }>(() => ({ q: null }));

/** A yes/no question. Destructive by default: the confirm button is red and Enter means Cancel. */
export function confirmAsk(text: string, ok: string, danger = true): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ q: { text, ok, danger, resolve } }));
}

/** Log out, after a warning when changes made here have not reached the server yet. */
export async function askSignOut() {
  const s = useStore.getState();
  if (s.pending > 0 && !(await confirmAsk(tn('signOutPendingQ', s.pending), t('signOut')))) return;
  useStore.getState().set({ settingsOpen: false });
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
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-describedby="confirm-text"
        style={{ maxWidth: 420 }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          trap(e);
          if (e.key === 'Escape') done(false);
        }}
      >
        <div className="modal-b" id="confirm-text" style={{ fontSize: '0.9375rem' }}>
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
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shared

function ColorField({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="field">
      <span>{t('color')}</span>
      <div className="swatches" role="radiogroup" aria-label={t('color')}>
        {PALETTE.map((c) => (
          <button
            key={c.hex}
            title={c.name}
            role="radio"
            aria-label={c.name}
            aria-checked={value.toLowerCase() === c.hex}
            className={value.toLowerCase() === c.hex ? 'sel' : ''}
            style={{ background: c.hex }}
            onClick={() => onChange(c.hex)}
          />
        ))}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const trap = useFocusTrap(ref);
  // One listener for the dialog's life, reading the latest onClose: re-adding it on every
  // render could drop it in the middle of a key event, and Escape would do nothing.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.pop')) closeRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div className="scrim center" onMouseDown={onClose}>
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        style={{ maxWidth: 460 }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={trap}
      >
        <div className="modal-h">
          <span className="t" id="modal-title">
            {title}
          </span>
          <button className="icon-btn sm" aria-label={t('close')} onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="modal-b">{children}</div>
        <div className="modal-f">{footer}</div>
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

/** Notification options: tray and login on the desktop, permissions on Android. */
function NotificationSettings() {
  const native = window.otNative;
  const [desk, setDesk] = useState<{ background: boolean; openAtLogin: boolean } | null>(null);
  const [android, setAndroid] = useState<{ notifications: string; exactAlarms: boolean } | null>(null);
  const reload = () => {
    native?.getSettings?.().then((s) => setDesk({ background: s.background, openAtLogin: s.openAtLogin }));
    if (androidNotifications.available()) androidNotifications.status().then(setAndroid).catch(() => {});
  };
  useEffect(() => {
    reload();
    const again = () => !document.hidden && reload(); // back from Android's settings page
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);

  if (desk && native?.setSettings) {
    const change = async (patch: Partial<typeof desk>) => {
      await native.setSettings!(patch);
      setDesk({ ...desk, ...patch });
    };
    return (
      <div className="field">
        <span>{t('notifications')}</span>
        <label className="check-row">
          <input type="checkbox" checked={desk.background} onChange={(e) => change({ background: e.target.checked })} />
          {t('backgroundRun')}
        </label>
        <div className="hint" style={{ margin: '0 0 8px 24px' }}>
          {t('backgroundRunHint')}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={desk.openAtLogin} onChange={(e) => change({ openAtLogin: e.target.checked })} />
          {t('launchAtLogin')}
        </label>
      </div>
    );
  }
  if (android) {
    return (
      <div className="field">
        <span>{t('notifications')}</span>
        {android.notifications !== 'granted' && (
          <button className="btn secondary" style={{ marginBottom: 8 }} onClick={() => androidNotifications.request().then(reload)}>
            <Icon name="bell" size={16} /> {t('allowNotifications')}
          </button>
        )}
        {!android.exactAlarms && (
          <>
            <div className="hint" style={{ marginBottom: 6 }}>
              {t('exactAlarmsHint')}
            </div>
            <button className="btn secondary" onClick={() => androidNotifications.openExactAlarmSettings()}>
              <Icon name="alarm" size={16} /> {t('openAlarmSettings')}
            </button>
          </>
        )}
        {android.notifications === 'granted' && android.exactAlarms && <div className="hint">{t('exactAlarms')}: ✓</div>}
      </div>
    );
  }
  return null;
}

/** In-app updates from the project's GitHub releases (desktop). */
function UpdateSettings() {
  const native = window.otNative;
  const [state, setState] = useState<UpdateState | null>(null);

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

  if (!state) return null;
  const { status } = state;
  const check = () => void native?.checkForUpdates?.().then(setState);

  let text: string | null = null;
  if (status === 'checking') text = t('updateChecking');
  if (status === 'available' && state.version) text = t('updateAvailable', { version: state.version });
  if (status === 'downloading') text = t('updateDownloading', { percent: state.percent });
  if (status === 'ready' && state.version) text = t('updateReady', { version: state.version });
  if (status === 'current') text = t('updateCurrent');
  if (status === 'error') text = t('updateError', { msg: state.error || '—' });

  return (
    <div className="field">
      <span>{t('updates')}</span>
      {text && <div style={{ marginBottom: 8 }}>{text}</div>}
      {status === 'unsupported' && <div className="hint">{t('updateInstalledOnly')}</div>}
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
          <Icon name="refresh" size={16} /> {t('updateInstall')}
        </button>
      )}
    </div>
  );
}

export function SettingsHost() {
  const store = useSlice('characterShortcuts', 'server', 'serverVersion', 'set', 'setCharacterShortcuts', 'setTheme', 'settingsOpen', 'theme', 'user');
  if (!store.settingsOpen) return null;
  const close = () => store.set({ settingsOpen: false });
  return (
    <Modal
      title={t('settings')}
      onClose={close}
      footer={
        <button className="btn primary" onClick={close}>
          {t('ok')}
        </button>
      }
    >
      <div className="field">
        <span>{t('account')}</span>
        <div>{store.user?.name || store.user?.email}</div>
        <div className="hint">{store.user?.email}</div>
      </div>
      <div className="field">
        <span>{t('server')}</span>
        <div style={{ overflowWrap: 'anywhere' }}>{store.server}</div>
        {store.serverVersion && (
          <div className="hint">
            {t('version')}: {store.serverVersion}
          </div>
        )}
      </div>
      <div className="field">
        <span>{t('appVersion')}</span>
        <div>{appVersion}</div>
      </div>
      <label className="field">
        <span>{t('theme')}</span>
        <select value={store.theme} onChange={(e) => store.setTheme(e.target.value as 'system')}>
          <option value="system">{t('themeSystem')}</option>
          <option value="light">{t('themeLight')}</option>
          <option value="dark">{t('themeDark')}</option>
        </select>
      </label>
      <div className="field">
        <label className="check-row">
          <input
            type="checkbox"
            checked={store.characterShortcuts}
            aria-describedby="character-shortcuts-hint"
            onChange={(e) => store.setCharacterShortcuts(e.target.checked)}
          />
          {t('characterShortcuts')}
        </label>
        <div className="hint" id="character-shortcuts-hint">{t('characterShortcutsHint')}</div>
      </div>
      <NotificationSettings />
      <UpdateSettings />
      <button className="btn secondary" onClick={() => void askSignOut()}>
        <Icon name="logout" size={16} /> {t('signOut')}
      </button>
    </Modal>
  );
}

// ---------------------------------------------------------------- toasts

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((x) => (
        <div className="toast" key={x.id}>
          <span>{x.text}</span>
          {x.action && (
            <button
              className="a"
              onClick={() => {
                dismiss(x.id);
                x.action!.run();
              }}
            >
              {x.action.label}
            </button>
          )}
          <button className="icon-btn" aria-label={t('dismiss')} onClick={() => dismiss(x.id)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
