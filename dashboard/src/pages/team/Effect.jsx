import React from 'react';
import { ArrowRight } from 'lucide-react';
import { permLabel } from '../../utils/permissions';

// v20.2: what a change of rights does, said before it is made (utils/teamCare.js on the server)
export function Signs({ sign, title, items, own = false }) {
  if (!items.length) return null;
  const plus = sign === '+';
  return (
    <div>
      <p className="text-xs text-ink-3">{title}</p>
      <ul className="space-y-0.5">{items.map(x => <li key={x} className={`text-sm ${plus ? 'text-emerald-400' : 'text-red-400'}`}><span aria-hidden="true">{`${plus ? '+' : '−'} `}</span><span translate={own ? 'no' : undefined}>{x}</span></li>)}</ul>
    </div>
  );
}

// One person: { gains, losses, ticketsMore, ticketsLess, openBefore?, openAfter? }
export function PersonEffect({ d }) {
  const same = !d.gains.length && !d.losses.length && !d.ticketsMore && !d.ticketsLess;
  if (same) return <p className="text-sm text-ink-2">Rien ne change : ses autres grades donnent déjà les mêmes droits.</p>;
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2"><Signs sign="+" title="Pourra aussi" items={d.gains.map(permLabel)} /><Signs sign="-" title="Ne pourra plus" items={d.losses.map(permLabel)} /></div>
      {d.openBefore !== undefined && <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-2"><span>Tickets ouverts vus</span><strong className="tabular-nums text-ink-1">{d.openBefore}</strong><ArrowRight size={13} className="text-ink-4" aria-hidden="true" /><span className="sr-only">puis</span><strong className={`tabular-nums ${d.openAfter < d.openBefore ? 'text-red-400' : 'text-ink-1'}`}>{d.openAfter}</strong></p>}
    </div>
  );
}

// A group of « Accès par tag »: who sees more tickets, who sees fewer
export function PeopleEffect({ list }) {
  if (!list.length) return <p role="status" className="text-sm text-ink-2">Personne ne voit plus ni moins de tickets ouverts.</p>;
  return (
    <ul role="status" className="space-y-2">{list.map(p => (
      <li key={p.userId} className="rounded-xl border border-overlay/8 p-3 space-y-0.5 text-sm">
        <p className="font-medium text-ink-1" translate="no">{p.username}</p>
        {p.ticketsMore > 0 && <p className="text-emerald-400">{`Verra ${p.ticketsMore} ticket(s) ouvert(s) de plus`}</p>}
        {p.ticketsLess > 0 && <p className="text-red-400">{`Ne verra plus ${p.ticketsLess} ticket(s) ouvert(s)`}</p>}
      </li>))}</ul>
  );
}
