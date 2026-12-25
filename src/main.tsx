import '@fontsource-variable/inter';
import './styles.css';
import { openCache } from './store/cache';

// The store reads the session and the saved lists as it loads, so they are opened first.
async function start() {
  // The installed app; a browser has no window.otNative.
  if ('__TAURI_INTERNALS__' in window) await (await import('./lib/tauri')).installTauri();
  await openCache();
  await import('./start');
}
void start();
