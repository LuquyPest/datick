import React from 'react';

// A tag as it is shown on the tickets
export default function TagPill({ name, color }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border text-ink-1 max-w-full" style={{ backgroundColor: `${color}20`, borderColor: `${color}40` }}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} aria-hidden="true" /><span translate="no" className="wrap-anywhere">{name}</span>
    </span>
  );
}

const PRESET_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#64748b'];
export function ColorChoice({ value, onChange }) {
  return (
    <div role="group" aria-label="Couleur" className="flex items-center gap-2 flex-wrap">
      {PRESET_COLORS.map(c => <button key={c} type="button" onClick={() => onChange(c)} aria-label={`Couleur ${c}`} aria-pressed={value === c} className={`w-7 h-7 rounded-full border-2 transition-all ${value === c ? 'border-ink-1 scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />)}
      <input type="color" value={value} onChange={e => onChange(e.target.value)} aria-label="Couleur personnalisée" className="w-7 h-7 rounded-full cursor-pointer bg-transparent border-0 p-0" />
    </div>
  );
}
