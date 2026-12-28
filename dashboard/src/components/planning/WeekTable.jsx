import React from 'react';
import { uiLocale } from '../../i18n';
import { dayName } from './ready';

// A typical week read day by day (v22.3)
export default function WeekTable({ slots, names = {}, onOpen, open = null }) {
  return (
    <ul className="divide-y divide-overlay/6 rounded-xl border border-overlay/6">
      {[0, 1, 2, 3, 4, 5, 6].map(d => {
        const lines = slots.map((s, i) => [s, i]).filter(([s]) => s.day === d);
        return (
          <li key={d} className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-2 text-xs">
            <span className="w-20 shrink-0 py-1 font-medium text-ink-2 first-letter:uppercase">{dayName(d, uiLocale())}</span>
            <span className="flex min-w-0 flex-1 basis-40 flex-wrap gap-1">
              {lines.map(([s, i]) => {
                const text = <><span className="tabular-nums">{`${s.start} – ${s.end}`}</span> <span translate="no">{s.title}</span> · {s.userId ? <span translate="no">{names[s.userId] || s.userId}</span> : <span>à pourvoir</span>}</>;
                const box = 'min-w-0 wrap-anywhere rounded-md border px-2 py-1 text-left text-[11px]';
                return onOpen ? <button key={i} type="button" onClick={() => onOpen(i)} aria-expanded={open === i} className={`${box} ${open === i ? 'border-primary bg-primary/10 text-ink-1' : 'border-violet-500/30 bg-violet-500/10 text-violet-300 hover:border-primary'}`}>{text}</button>
                  : <span key={i} className={`${box} border-violet-500/30 bg-violet-500/10 text-violet-300`}>{text}</span>;
              })}
              {!lines.length && <span className="py-1 text-ink-3">—</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
