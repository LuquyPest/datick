import React from 'react';
import { Check, X } from 'lucide-react';

// v15.4: where a record is on its way (change, release, incident).
//   steps    [{ id, label }] in order · current: the id of the step it is at
//   done     every step is behind · stopped: how it ended instead (« Refusé », « Annulé »…)
export function Pill({ tone, children }) {
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${tone}`}>{children}</span>;
}
export default function StageTrack({ steps, current, done = false, stopped = null }) {
  const at = steps.findIndex(s => s.id === current);
  return (
    <ol aria-label="Étapes" className="rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
      {steps.map((s, i) => {
        const past = done || i < at, here = !done && i === at;
        return (
          <li key={s.id} aria-current={here ? 'step' : undefined} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className={`hidden sm:block w-6 h-px ${past || here ? 'bg-emerald-500/50' : 'bg-overlay/15'}`} />}
            <span aria-hidden="true" className={`w-5 h-5 rounded-full border inline-flex items-center justify-center text-[11px] tabular-nums shrink-0 ${past ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : here ? 'border-primary bg-primary text-white font-semibold' : 'border-overlay/15 text-ink-3'}`}>{past ? <Check size={11} /> : i + 1}</span>
            <span className={here ? 'font-semibold text-ink-1' : 'text-ink-3'}>{s.label}{past && <span className="sr-only"> (fait)</span>}</span>
          </li>
        );
      })}
      {stopped && <li className="flex items-center gap-1.5 font-semibold text-red-300"><X size={13} aria-hidden="true" />{stopped}</li>}
    </ol>
  );
}
