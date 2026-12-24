import React from 'react';

export const CARD = 'min-w-0 rounded-2xl border border-overlay/6 bg-surface-card shadow-card';
export const LINE = 'flex items-start gap-3 px-3 py-2 rounded-xl hover:bg-overlay/4';

// One choice among a few, in a block
export function Choice({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5 bg-surface rounded-xl p-0.5 border border-overlay/6">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium ${value === v ? 'bg-surface-elevated text-ink-1 shadow-xs' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>
      ))}
    </div>
  );
}
