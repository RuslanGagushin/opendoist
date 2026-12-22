import '@fontsource-variable/inter';
import './styles.css';
import { openSession } from './lib/session';
import { openCache } from './store/cache';

// The store reads the session and the saved lists as it loads, so they are opened first.
async function start() {
  // Under Tauri the bridge to the desktop is put together here; Electron's preload has done it already.
  if ('__TAURI_INTERNALS__' in window) await (await import('./lib/tauri')).installTauri();
  await Promise.all([openCache(), openSession()]);
  await import('./start');
}
void start();
