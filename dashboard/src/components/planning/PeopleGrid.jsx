import React from 'react';
import { Plus } from 'lucide-react';
import Entry from './Entry';
import { allowDrop, dropped } from './drag';
import { entriesOn, fmt, sameDay } from './model';

// One line per person (v22.3), and one for the slots nobody has. On a phone, one card per person.
const has = (e, id) => { const { item, kind } = e; return kind === 'task' ? String(item.assigneeId) === id : kind === 'deadline' ? (item.userIds || []).includes(id) : String(item.userId) === id; };
export default function PeopleGrid({ days, entries, people, tasks, ctx, small }) {
  const loose = entries.filter(e => (e.kind === 'slot' && !e.item.userId) || (e.kind === 'task' && !e.item.assigneeId) || (e.kind === 'change' && !e.item.userId) || (e.kind === 'deadline' && !(e.item.userIds || []).length)), now = new Date();
  const rows = [...(loose.length || ctx.sharedId ? [{ id: '', name: null, entries: loose }] : []), ...people.map(p => ({ id: String(p.id), name: p.name, entries: entries.filter(e => has(e, String(p.id))) }))];
  const name = r => (r.id ? <span translate="no" className="wrap-anywhere">{r.name || r.id}</span> : <span className="text-amber-400">{ctx.sharedId ? 'À pourvoir' : 'Sans personne'}</span>);
  const of = (r, d) => { const { top, timed } = entriesOn(r.entries, d); return [...top, ...timed]; };
  const hours = r => { const h = r.entries.filter(e => e.kind === 'slot').reduce((n, e) => n + (e.end - e.start) / 36e5, 0); return h > 0 && <span className="block text-[11px] font-normal text-ink-3">{`${String(Math.round(h * 10) / 10).replace('.', ',')} h de créneaux`}</span>; };
  const add = (r, d) => ctx.sharedId && <button type="button" onClick={() => ctx.onNewSlot(d, r.id)} aria-label={r.id ? `Ajouter un créneau pour ${r.name} le ${fmt(d)}` : `Ajouter un créneau à pourvoir le ${fmt(d)}`} className="flex min-h-6 min-w-6 items-center justify-center rounded text-ink-3 hover:bg-overlay/6 hover:text-ink-1"><Plus size={12} aria-hidden="true" /></button>;
  const drop = (e, r, d) => { e.preventDefault(); const x = dropped(e, tasks, entries); if (!x) return; const was = new Date(x.at), at = new Date(d); at.setHours(was.getHours(), was.getMinutes(), 0, 0); if (x.slot) ctx.onMoveSlot(x.slot, at, r.id); else ctx.onMove(x.task, at); };
  if (!rows.length) return <p className="rounded-2xl border border-overlay/6 bg-surface-card p-4 text-sm text-ink-3">Personne ici pour le moment.</p>;
  if (small) return (
    <div className="space-y-2" role="region" aria-label="Par personne">
      {rows.map(r => {
        const busy = days.map(d => [d, of(r, d)]).filter(([, l]) => l.length);
        return (
          <section key={r.id || 'libre'} className="space-y-2 rounded-xl border border-overlay/6 bg-surface-card p-3">
            <h3 className="text-xs font-semibold text-ink-1">{name(r)}{hours(r)}</h3>
            {busy.map(([d, l]) => <div key={d.toISOString()} className="space-y-1"><p className={`text-[11px] ${sameDay(d, now) ? 'text-primary-light' : 'text-ink-3'}`}>{fmt(d, { weekday: 'long', day: 'numeric', month: 'short' })}</p>{l.map(e => <Entry key={e.key} entry={e} ctx={ctx} />)}</div>)}
            {!busy.length && <p className="text-[11px] text-ink-3">Rien de prévu</p>}
          </section>
        );
      })}
    </div>
  );
  return (
    <div className="overflow-x-auto rounded-2xl border border-overlay/6 bg-surface-card" role="region" aria-label="Par personne" tabIndex={0}>
      <table className="w-full min-w-[58rem] table-fixed border-collapse text-left">
        <thead><tr className="border-b border-overlay/6"><th scope="col" className="w-36 px-3 py-2 text-[11px] font-semibold text-ink-3">Personne</th>
          {days.map(d => <th key={d.toISOString()} scope="col" aria-current={sameDay(d, now) ? 'date' : undefined} className={`border-l border-overlay/6 px-2 py-2 text-xs font-semibold ${sameDay(d, now) ? 'bg-primary/5 text-primary-light' : 'text-ink-2'}`}><button type="button" onClick={() => ctx.onDay(d)} className="min-h-6 hover:underline">{fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })}</button></th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id || 'libre'} className="border-b border-overlay/6 last:border-0 align-top">
              <th scope="row" className="px-3 py-2 text-xs font-semibold text-ink-1">{name(r)}{hours(r)}</th>
              {days.map(d => <td key={d.toISOString()} data-cell={`${r.id || 'libre'}:${d.getDate()}`} onDragOver={allowDrop} onDrop={e => drop(e, r, d)} className={`space-y-1 border-l border-overlay/6 p-1 ${sameDay(d, now) ? 'bg-primary/5' : ''}`}>
                {of(r, d).map(e => <Entry key={e.key} entry={e} ctx={{ ...ctx, scope: 'me' }} />)}{add(r, d)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
