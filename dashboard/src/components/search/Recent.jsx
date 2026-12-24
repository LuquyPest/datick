import React from 'react';
import { History, X } from 'lucide-react';

// The last searches of the person (GET /api/search/recent): theirs alone, erased one by one or all at once
export default function Recent({ list, onPick, onForget }) {
  if (!list.length) return <p className="py-10 text-center text-sm text-ink-3">Commence à taper pour chercher</p>;
  return (
    <section aria-labelledby="recentes" data-recent className="rounded-2xl border border-overlay/6 bg-surface-card p-2">
      <div className="flex flex-wrap items-center gap-2 px-2 pt-1.5 pb-1">
        <History size={16} className="text-primary-light" aria-hidden="true" />
        <h2 id="recentes" className="text-sm font-semibold text-ink-1">Tes dernières recherches</h2>
        <button type="button" onClick={() => onForget(null)} className="ml-auto text-xs text-primary-light hover:underline">Tout effacer</button>
      </div>
      <ul>
        {list.map(q => (
          <li key={q} className="flex items-center gap-1">
            <button type="button" data-hit onClick={() => onPick(q)} className="min-w-0 flex-1 rounded-xl px-3 py-2 text-left text-sm text-ink-1 wrap-anywhere hover:bg-overlay/4" translate="no">{q}</button>
            <button type="button" onClick={() => onForget(q)} aria-label={`Oublier « ${q} »`} className="shrink-0 rounded-lg p-2 text-ink-3 hover:bg-overlay/6 hover:text-ink-1"><X size={14} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
