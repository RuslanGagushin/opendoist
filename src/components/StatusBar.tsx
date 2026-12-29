// Simple mode's line at the window's foot: the account, the sync, and the keys that work here.
import { useState } from 'react';
import { serverHost } from '../lib/dates';
import { t, type Key } from '../lib/i18n';
import { usePhone } from '../lib/usePhone';
import { useSlice, type View } from '../store/store';
import { anchorOf, type Anchor } from './Popover';
import { UserMenu } from './UserMenu';

type Hint = [keys: string, label: Key];

/** Only keys that do something in the view: a list's rows, the month's days, or neither. */
function hintsFor(kind: View['kind']): Hint[] {
  const help: Hint = ['?', 'keyKeys'];
  switch (kind) {
    case 'calendar':
      return [['←/→', 'keyDay'], ['Enter', 'keyOpenDay'], help];
    case 'completed':
      return [['J/K', 'keyMove'], ['Space', 'keyReopen'], help];
    case 'filters':
    case 'browse':
      return [['/', 'keySearch'], ['Q', 'keyAdd'], help];
    default:
      return [['J/K', 'keyMove'], ['Space', 'keyDone'], ['E', 'keyEdit'], ['1–4', 'keyPriority'], help];
  }
}

/** On a wide screen in simple mode; elsewhere the sidebar's foot says the same. */
export function StatusBar() {
  const { characterShortcuts, offline, pending, server, simple, user, view } = useSlice('characterShortcuts', 'offline', 'pending', 'server', 'simple', 'user', 'view');
  const phone = usePhone();
  const [menu, setMenu] = useState<Anchor>(null);
  if (!simple || phone) return null;
  const host = serverHost(server);
  const state = [offline && t('simpleOffline'), pending > 0 && t('simplePending', { n: pending })].filter(Boolean).join(' · ');
  return (
    <footer className="statusbar" aria-label={t('statusBar')}>
      <button className="who" aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
        {user?.name || user?.email || t('account')}
      </button>
      <span className="sync">
        <span className={state ? 'waiting' : undefined}>{state || t('simpleSynced')}</span>
        {host && ' · ' + host}
      </span>
      {characterShortcuts && (
        <span className="hints">
          {hintsFor(view.kind).map(([keys, label]) => (
            <span key={label}>
              <b>{keys}</b> {t(label)}
            </span>
          ))}
        </span>
      )}
      <UserMenu anchor={menu} onClose={() => setMenu(null)} />
    </footer>
  );
}
