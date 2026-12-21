import React, { useRef } from 'react';

// v12 (ROADMAP 3.6): a vertical bar between two panels, dragged with the mouse or a finger, or moved
// with the arrow keys (Home / End: smallest / largest; double click or Enter: back to the default).
// value / min / max in the panel's unit (px or %); toValue(dx, startValue) turns the move into a value.
// onChange during the move, onCommit at the end (saved to the account by the caller).
export default function Splitter({ label, value, min, max, step = 16, defaultValue, toValue, onChange, onCommit, className = '' }) {
  const start = useRef(null);
  const clamp = v => Math.round(Math.min(max, Math.max(min, v)));
  const set = (v, commit) => { const c = clamp(v); onChange(c); if (commit) onCommit(c); };

  const down = e => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    start.current = { x: e.clientX, value };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  const move = e => { if (start.current) set(toValue(e.clientX - start.current.x, start.current.value), false); };
  const up = e => {
    if (!start.current) return;
    const v = clamp(toValue(e.clientX - start.current.x, start.current.value));
    start.current = null;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    onCommit(v);
  };
  const key = e => {
    const dir = toValue(1, 0) > 0 ? 1 : -1; // which way « right » grows the panel
    if (e.key === 'ArrowLeft') set(value - dir * step, true);
    else if (e.key === 'ArrowRight') set(value + dir * step, true);
    else if (e.key === 'Home') set(min, true);
    else if (e.key === 'End') set(max, true);
    else if (e.key === 'Enter' && defaultValue !== undefined) set(defaultValue, true);
    else return;
    e.preventDefault();
  };

  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
      title={label}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
      onDoubleClick={() => defaultValue !== undefined && set(defaultValue, true)}
      className={`group relative w-1.5 shrink-0 cursor-col-resize touch-none select-none focus:outline-hidden ${className}`}>
      <span aria-hidden="true" className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-overlay/8 group-hover:w-0.5 group-hover:bg-primary/60 group-focus-visible:w-0.5 group-focus-visible:bg-primary transition-all" />
    </div>
  );
}
