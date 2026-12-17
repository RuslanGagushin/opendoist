import { useRef } from 'react';
import { t } from '../lib/i18n';
import { useLayout } from '../store/layout';

export function PanelGrip({ side }: { side: 'left' | 'right' }) {
  const left = side === 'left';
  const key = left ? 'sidebarWidth' : 'panelWidth';
  const width = useLayout(s => s[key]);
  const min = left ? 204 : 300;
  const max = left ? 344 : 520;
  const reset = left ? 248 : 320;
  const sign = left ? 1 : -1;
  const start = useRef(0);
  const label = t(left ? 'resizeSidebar' : 'resizePanel');
  const resize = (value: number) => {
    const next = Math.round(Math.max(min, Math.min(max, value)));
    if (next !== width) useLayout.setState({ [key]: next });
  };
  return (
    <div className={'panel-grip ' + side} role="separator" aria-orientation="vertical"
      aria-label={label} title={label} tabIndex={0}
      aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
      onDoubleClick={() => resize(reset)}
      onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Enter') resize(reset);
        else if (e.key === 'Home') resize(min);
        else if (e.key === 'End') resize(max);
        else resize(width + sign * (e.key === 'ArrowRight' ? 16 : -16));
      }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = width - sign * e.clientX;
      }}
      onPointerMove={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(start.current + sign * e.clientX);
      }}
    />
  );
}
