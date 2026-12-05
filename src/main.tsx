import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyFontScale, initWidget } from './lib/widget';
import { initDesktopNotifications } from './lib/notify';
import { initUpdates } from './lib/updates';
import '@fontsource-variable/inter';
import './styles.css';

initWidget();
initDesktopNotifications();
initUpdates();

// The text size comes first, so the first frame is already at the size the user chose.
void applyFontScale().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
