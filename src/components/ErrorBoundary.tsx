import { Component, type ReactNode } from 'react';
import { t } from '../lib/i18n';
import { clearCache } from '../store/cache';

/** Instead of a blank window when a screen fails to draw: say so, and offer a way back. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>{t('crashed')}</h1>
        <p>{t('crashedHint')}</p>
        <div className="crash-acts">
          <button className="btn primary" onClick={() => location.reload()}>
            {t('reload')}
          </button>
          {/* When the saved copy itself is what cannot be drawn. The outbox is kept. */}
          <button className="btn secondary" onClick={() => void clearCache().then(() => location.reload())}>
            {t('reloadClean')}
          </button>
        </div>
      </main>
    );
  }
}
