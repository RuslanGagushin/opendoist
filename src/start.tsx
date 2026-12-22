import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initWidget } from './lib/widget';
import { initDesktopNotifications } from './lib/notify';
import { initUpdates } from './lib/updates';

initWidget();
initDesktopNotifications();
initUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
