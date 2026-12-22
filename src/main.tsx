import '@fontsource-variable/inter';
import './styles.css';
import { openSession } from './lib/session';
import { openCache } from './store/cache';

// The store reads the session and the saved lists as it loads, so they are opened first.
void Promise.all([openCache(), openSession()]).then(() => import('./start'));
