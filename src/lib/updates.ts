// In-app updates for the desktop app. The main process checks the project's
// GitHub releases and downloads the installer; Settings starts the check, the
// download and the restart. Here we only turn the news into a toast, so the user
// hears about a new version without opening Settings.
import { useStore } from '../store/store';
import { t } from './i18n';

export function initUpdates() {
  const native = window.otNative;
  if (!native?.onUpdate) return;

  const told = new Set<string>();
  const tell = (key: string, text: string) => {
    if (told.has(key)) return;
    told.add(key);
    useStore.getState().toast(text, {
      label: t('update'),
      run: () => useStore.getState().set({ settingsOpen: true }),
    });
  };

  // A toast shown while the window sits in the tray would expire unseen.
  let waiting: { key: string; text: string } | null = null;
  const flush = () => {
    if (!waiting || document.hidden || useStore.getState().settingsOpen) return;
    tell(waiting.key, waiting.text);
    waiting = null;
  };
  document.addEventListener('visibilitychange', flush);

  native.onUpdate((s) => {
    // Settings shows the same state in place; a toast behind it would repeat.
    if (!s.version || useStore.getState().settingsOpen) return;
    if (s.status !== 'available' && s.status !== 'ready') return;
    const item = {
      key: s.status + ':' + s.version,
      text: t(s.status === 'available' ? 'updateToast' : 'updateToastReady', { version: s.version }),
    };
    if (document.hidden) waiting = item;
    else tell(item.key, item.text);
  });
}
