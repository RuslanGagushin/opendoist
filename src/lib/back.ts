import { openLayers } from '../components/Leave';
import { navDepth, useStore } from '../store/store';

/**
 * The system Back gesture or button (Android): closes the topmost layer as Escape
 * would (a menu, then a dialog or sheet, then an inline editor, then the sidebar),
 * otherwise goes back through the screens this app opened. Returns false when there
 * is nothing left to go back to, so the caller can leave the app.
 */
export function handleBack(): boolean {
  const escape = (el: Element) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

  const pops = openLayers('.pop');
  if (pops.length) return escape(pops[pops.length - 1]), true;

  const modals = openLayers('.scrim .modal');
  if (modals.length) return escape(modals[modals.length - 1]), true;

  const active = document.activeElement;
  if (active && active.closest('.editor')) return escape(active), true;

  const s = useStore.getState();
  if (s.sidebarOpen && window.innerWidth < 768) {
    s.set({ sidebarOpen: false });
    return true;
  }
  if (navDepth() > 0) {
    history.back();
    return true;
  }
  return false;
}
