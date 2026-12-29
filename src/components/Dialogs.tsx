import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focusables, isTouch, useFocusTrap } from '../lib/a11y';
import { create } from 'zustand';
import { PALETTE, DEFAULT_COLOR } from '../lib/colors';
import { t, tn } from '../lib/i18n';
import { useStore, useSlice } from '../store/store';
import type { Toast } from '../store/store';
import { Icon } from './Icon';
import { Leave, openLayers } from './Leave';
import { projectTree } from './Pickers';
import type { Task } from '../api/types';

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
  // Text longer than the window, with nothing to focus in it: Tab stops at it, so the arrows can scroll it.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = bodyRef.current!;
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight + 1 && !focusables(el).length);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
        <div ref={bodyRef} className="modal-b" {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-labelledby': 'modal-title' } : {})}>
          {children}
        </div>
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
