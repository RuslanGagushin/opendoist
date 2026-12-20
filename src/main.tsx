import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initWidget } from './lib/widget';
import { initDesktopNotifications } from './lib/notify';
import { initUpdates } from './lib/updates';
import '@fontsource-variable/inter';
import './styles.css';

initWidget();
initDesktopNotifications();
initUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
