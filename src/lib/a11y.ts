import { useLayoutEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A touch screen as the main input: an on-screen keyboard pops up for every focused field. */
export function isTouch(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** What Tab visits in a layer, in order: of a radio group only the chosen one, and nothing the arrows reach instead. */
export function focusables(root: HTMLElement): HTMLElement[] {
  const chosen = new Set([...root.querySelectorAll<HTMLInputElement>('input[type=radio]:checked')].map((r) => r.name));
  const inOrder = (el: HTMLElement) =>
    el.tabIndex >= 0 && (!el.matches('input[type=radio]:not(:checked)') || !chosen.has((el as HTMLInputElement).name));
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => inOrder(el) && (el.offsetParent !== null || el === document.activeElement));
}

const CLICKABLE = 'button, a[href], input[type=checkbox], input[type=radio]';

/**
 * WebKit (the macOS app) does not focus a button that is clicked, as the other engines do. What
 * the click opens would then not know where to give focus back, and the keyboard would start
 * from the top of the list again. Ahead of the app's own handlers, which read the focus.
 */
export function focusClickedControls() {
  window.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>(CLICKABLE) : null;
      if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    },
    { capture: true },
  );
}

/** Inline editors replace their trigger; restore focus when it is rendered again. */
export function useInlineEditorTrigger(open: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) ref.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return ref;
}

/**
 * Focus handling for a dialog or popover while it is open: focus moves into it
 * (unless a field inside already took it with autoFocus), Tab cycles inside it,
 * and on close focus goes back to whatever had it before (usually the trigger).
 *
 * Pass the returned handler to the container's onKeyDown. It stops Tab from
 * bubbling, so a popover opened from inside a dialog keeps its own trap.
 */
export function useFocusTrap(ref: RefObject<HTMLElement>, active = true, initial?: () => HTMLElement | null | undefined) {
  // Read during render, before any autoFocus inside the layer moves focus.
  const opener = useRef<HTMLElement | null>(null);
  if (!active) opener.current = null;
  else if (!opener.current) opener.current = document.activeElement as HTMLElement | null;
  useLayoutEffect(() => {
    if (!active) return;
    const before = opener.current;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      let target = initial?.() ?? focusables(root)[0] ?? root;
      // On a touch screen, focusing a field would raise the keyboard over the layer just
      // opened, and a focused item shows a focus ring nobody asked for: hold focus on the
      // layer itself and let the keyboard go down.
      if (isTouch()) {
        (document.activeElement as HTMLElement | null)?.blur?.();
        target = root;
      }
      target.focus({ preventScroll: true });
    }
    return () => {
      // Only give focus back when it is still inside the closing layer (or lost).
      const now = document.activeElement;
      if (before && before.isConnected && (!now || now === document.body || root?.contains(now))) before.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current) return;
    e.stopPropagation();
    const list = focusables(ref.current);
    if (!list.length) return e.preventDefault();
    const first = list[0];
    const last = list[list.length - 1];
    const cur = document.activeElement;
    // A touch screen parks focus on the layer itself (root), which is not in the list:
    // treat that as the edge so the first Tab enters the layer and Shift+Tab wraps.
    const atRoot = cur === ref.current;
    if (e.shiftKey && (atRoot || cur === first || !ref.current.contains(cur))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (atRoot || cur === last || !ref.current.contains(cur))) {
      e.preventDefault();
      first.focus();
    } else {
      // WebKit on macOS passes over buttons unless the system says otherwise, so Tab may leave
      // the layer for the page behind it. Then it goes to the next control here instead.
      const root = ref.current;
      const back = e.shiftKey;
      setTimeout(() => {
        const now = document.activeElement;
        if (!root.isConnected || now?.closest('.pop, .modal')) return;
        const side = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
        const rest = focusables(root).filter((el) => cur && cur.compareDocumentPosition(el) & side);
        (rest.at(back ? -1 : 0) ?? (back ? last : first)).focus();
      });
    }
  };
}
