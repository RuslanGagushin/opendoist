import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '../lib/motion';

/** The layers that are really open: one on its way out is only a picture of itself. */
export const openLayers = (sel: string) => [...document.querySelectorAll(sel)].filter((el) => !el.closest('.leaving'));

/** Fields and scrolled parts don't take their state along when they are copied. */
function copyState(from: HTMLElement, to: HTMLElement) {
  const a = [from, ...from.querySelectorAll<HTMLElement>('*')];
  const b = [to, ...to.querySelectorAll<HTMLElement>('*')];
  a.forEach((el, i) => {
    const copy = b[i];
    if ('value' in el && el.matches('input, textarea, select')) (copy as HTMLInputElement).value = (el as HTMLInputElement).value;
    copy.removeAttribute('id');
    copy.removeAttribute('name'); // a copied radio button would take the choice from the real one
  });
  return () => a.forEach((el, i) => {
    if (el.scrollTop || el.scrollLeft) b[i].scrollTo(el.scrollLeft, el.scrollTop);
  });
}

/**
 * Put inside a dialog, sheet, menu or toast: when the layer closes, a picture of it fades or slides
 * away. The layer itself is gone at once, so focus, Escape, Back and clicks never wait for it.
 */
export function Leave({ of }: { of: RefObject<HTMLElement> }) {
  const seen = useRef<HTMLElement | null>(null);
  const under = useRef<HTMLElement | null>(null); // a popover's own backdrop
  useEffect(() => {
    // React empties refs, and takes the backdrop off the page, before the clean-up below.
    seen.current = of.current;
    under.current = of.current?.matches('.pop') ? (of.current.previousElementSibling as HTMLElement | null) : null;
  });
  useLayoutEffect(
    () => () => {
      const panel = seen.current;
      if (!panel?.isConnected || !panel.animate || document.hidden) return;
      const toast = panel.matches('.toast');
      const scrim = panel.closest<HTMLElement>('.scrim');
      const layer = under.current;
      if (!toast && !scrim && !layer) return; // docked beside the list

      const root = scrim ?? panel;
      const copy = root.cloneNode(true) as HTMLElement;
      const restoreScroll = copyState(root, copy);
      const rect = panel.getBoundingClientRect();
      const { opacity, transform } = getComputedStyle(panel);
      const backOpacity = scrim ? getComputedStyle(scrim).opacity : '1';
      const ghost = document.createElement('div');
      ghost.className = 'leaving';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.setAttribute('inert', '');
      ghost.dataset.density = document.querySelector<HTMLElement>('.app')?.dataset.density ?? '';
      const backCopy = scrim ? copy : (layer?.cloneNode() as HTMLElement | undefined);
      if (backCopy && backCopy !== copy) ghost.append(backCopy);
      ghost.append(copy);
      if (toast) Object.assign(copy.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', zIndex: '80' });

      queueMicrotask(() => {
        if (panel.isConnected) return; // still open: only this mark was taken away
        document.body.append(ghost);
        restoreScroll();
        const panelCopy = scrim ? copy.querySelector<HTMLElement>('.modal')! : copy;
        const still = reducedMotion();
        const sheet = !toast && innerWidth < 768 && rect.bottom >= innerHeight - 1;
        const duration = still ? 120 : sheet ? 160 : layer ? 120 : 140;
        const timing = { duration, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' } as const;
        const end = still
          ? { opacity: 0, transform }
          : sheet
            ? { opacity, transform: 'translateY(100%)' }
            : { opacity: 0, transform: layer ? 'scale(0.98)' : 'translateY(4px) scale(0.985)' };
        const backgroundColor = backCopy && getComputedStyle(backCopy).backgroundColor;
        backCopy?.animate([{ backgroundColor, opacity: backOpacity }, { backgroundColor: 'transparent', opacity: backOpacity }], timing);
        panelCopy.animate([{ opacity, transform }, end], timing);
        setTimeout(() => ghost.remove(), duration);
      });
    },
    [],
  );
  return null;
}
