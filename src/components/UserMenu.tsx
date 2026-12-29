// The account's menu, opened from the sidebar's foot and from simple mode's status bar.
import { t } from '../lib/i18n';
import { useSlice } from '../store/store';
import { askSignOut } from './Dialogs';
import { Icon } from './Icon';
import { usePlanDialogs } from './PlanDialogs';
import { Menu, type Anchor } from './Popover';

export function UserMenu({ anchor, onClose }: { anchor: Anchor; onClose: () => void }) {
  const store = useSlice('characterShortcuts', 'refresh', 'set');
  return (
    <Menu
      anchor={anchor}
      onClose={onClose}
      items={[
        { label: t('refresh'), icon: <Icon name="refresh" size={18} />, run: () => void store.refresh() },
        { label: t('away'), icon: <Icon name="suitcase" size={18} />, run: () => usePlanDialogs.setState({ away: true }) },
        { label: t('settings'), icon: <Icon name="settings" size={18} />, run: () => store.set({ settingsOpen: true }) },
        { label: t('shortcuts'), hint: store.characterShortcuts ? '?' : undefined, icon: <Icon name="keyboard" size={18} />, run: () => store.set({ shortcutsOpen: true }) },
        { sep: true },
        { label: t('signOut'), icon: <Icon name="logout" size={18} />, run: () => void askSignOut() },
      ]}
    />
  );
}
