import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../lib/a11y';
import { Icon } from './Icon';
import { Leave } from './Leave';

export type Anchor = DOMRect | null;

// Popovers opened from inside a popover (a time sheet from the date sheet) stack above it.
let openLayers = 0;

export function anchorOf(e: { currentTarget: Element }): DOMRect {
  return e.currentTarget.getBoundingClientRect();
}

/** A floating panel placed under (or above, when there is no room) its anchor. */
export function Popover({
  anchor,
  onClose,
  children,
  className,
  align = 'left',
  role = 'dialog',
  label,
}: {
  anchor: Anchor;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  align?: 'left' | 'right';
  role?: 'dialog' | 'menu';
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const trap = useFocusTrap(ref, !!anchor, () => ref.current?.querySelector<HTMLElement>('[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]'));
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [z, setZ] = useState(60);
  useLayoutEffect(() => {
    if (!anchor) return;
    setZ(60 + 2 * openLayers++);
    return () => {
      openLayers--;
    };
  }, [!!anchor]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    // Its laid-out size: getBoundingClientRect would measure it scaled down by the opening animation.
    const r = { width: ref.current.offsetWidth, height: ref.current.offsetHeight };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = align === 'right' ? anchor.right - r.width : anchor.left;
    left = Math.max(8, Math.min(left, vw - r.width - 8));
    let top = anchor.bottom + 4;
    if (top + r.height > vh - 8) top = Math.max(8, anchor.top - r.height - 4);
    setPos({ left, top });
  }, [anchor, align]);

  if (!anchor) return null;
  return createPortal(
    <>
      <div
        className="pop-layer"
        style={{ zIndex: z }}
        onMouseDown={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />
      <div
        ref={ref}
        className={'pop ' + (className ?? '')}
        role={role}
        aria-label={label}
        aria-modal={role === 'dialog' ? true : undefined}
        tabIndex={-1}
        style={pos ? { left: pos.left, top: pos.top, zIndex: z + 1 } : { left: -9999, top: 0, zIndex: z + 1 }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
            return;
          }
          trap(e);
          // Arrow keys, Home and End move between menu items.
          const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') ?? [])];
          if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
          if ((e.target as HTMLElement).matches('input, textarea')) return;
          e.preventDefault();
          e.stopPropagation();
          const i = items.indexOf(document.activeElement as HTMLElement);
          const n = items.length;
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n;
          items[next].focus();
        }}
      >
        {children}
        <Leave of={ref} />
      </div>
    </>,
    document.body,
  );
}

export interface MenuEntry {
  label?: string;
  icon?: ReactNode;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  sep?: boolean;
  header?: boolean; // a small group title, not clickable
  run?: () => void;
}

export function Menu({ anchor, onClose, items, align }: { anchor: Anchor; onClose: () => void; items: MenuEntry[]; align?: 'left' | 'right' }) {
  // When some entries have an icon, the others keep its place, so every label starts in one line.
  const iconSlot = items.some((it) => it.icon);
  return (
    <Popover anchor={anchor} onClose={onClose} align={align} role="menu">
      {items.map((it, i) =>
        it.sep ? (
          <div key={i} className="menu-sep" role="separator" />
        ) : it.header ? (
          <div key={i} className="menu-group" role="presentation">
            {it.label}
          </div>
        ) : (
          <button
            key={i}
            className="menu-item"
            role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={it.checked === undefined ? undefined : it.checked}
            tabIndex={-1}
            style={it.danger ? { color: 'var(--due-fg)' } : undefined}
            onClick={() => {
              onClose();
              it.run?.();
            }}
          >
            {it.icon ?? (iconSlot && <span className="menu-icon-slot" aria-hidden="true" />)}
            <span className="sp">{it.label}</span>
            {it.hint && <span className="hint">{it.hint}</span>}
            {it.checked && (
              <span className="ok">
                <Icon name="check" size={16} />
              </span>
            )}
          </button>
        ),
      )}
    </Popover>
  );
}
