import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export type Anchor = DOMRect | null;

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
}: {
  anchor: Anchor;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  align?: 'left' | 'right';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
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
        onMouseDown={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />
      <div
        ref={ref}
        className={'pop ' + (className ?? '')}
        style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {children}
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
  return (
    <Popover anchor={anchor} onClose={onClose} align={align}>
      {items.map((it, i) =>
        it.sep ? (
          <div key={i} className="menu-sep" />
        ) : it.header ? (
          <div key={i} className="menu-group">
            {it.label}
          </div>
        ) : (
          <button
            key={i}
            className="menu-item"
            style={it.danger ? { color: 'var(--p1)' } : undefined}
            onClick={() => {
              onClose();
              it.run?.();
            }}
          >
            {it.icon}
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
