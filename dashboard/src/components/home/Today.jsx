import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlarmClock, BellRing, CalendarClock, CalendarDays, Gavel, GitPullRequestArrow, ListChecks, Palmtree, Send } from 'lucide-react';
import api from '../../api';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { fmtDate, fmtTime } from '../../utils/format';
import { CARD, LINE } from './shared';

// v21 (utils/myDay.js): what the day still holds for me, by the hour. What is already late is above, in
// « À faire maintenant ».
const KINDS = {
  task: [ListChecks, 'Tâche'], reminder: [BellRing, 'Rappel'], deadline: [AlarmClock, 'Échéance d\'un ticket'], message: [Send, 'Message programmé'],
  change: [GitPullRequestArrow, 'Changement'], meeting: [Gavel, 'Comité des changements'], slot: [CalendarClock, 'Créneau'],
};
const endOfToday = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return d; };
const isToday = at => { const d = new Date(at), n = new Date(); return d.toDateString() === n.toDateString(); };
// A change or a slot already under way says when it ends; one that ends another day, which day
const hour = i => {
  if (new Date(i.at) > new Date()) return isToday(i.at) ? fmtTime(i.at) : fmtDate(i.at, { dateStyle: 'short', timeStyle: 'short' });
  return i.endsAt ? `jusqu'à ${isToday(i.endsAt) ? fmtTime(i.endsAt) : fmtDate(i.endsAt, { dateStyle: 'short', timeStyle: 'short' })}` : 'en cours';
};

function Item({ i }) {
  const [Icon, label] = KINDS[i.kind] || KINDS.task;
  return (
    <Link to={i.path} className={LINE}>
      <Icon size={15} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 wrap-anywhere">{i.title || i.subject ? <span translate="no">{i.title || i.subject}</span> : 'Sans sujet'}</span>
        <span className="flex flex-wrap gap-x-1.5 text-[11px] text-ink-3"><span>{label}</span>{i.ticketId && <span className="tabular-nums">{`#${i.ticketId}`}</span>}{(i.detail || (i.title && i.subject)) && <span className="min-w-0 wrap-anywhere" translate="no">{i.detail || i.subject}</span>}</span>
      </span>
      <time className="shrink-0 max-w-28 text-right pt-0.5 text-[11px] font-medium text-ink-2 tabular-nums">{hour(i)}</time>
    </Link>
  );
}

export default function Today() {
  const [d, setD] = useState(null);
  const load = useCallback(() => { api.get('/dashboard/today', { params: { until: endOfToday().toISOString() } }).then(r => setD(Array.isArray(r.data?.items) ? r.data : { items: [], next: null, away: [] })).catch(() => setD(x => x || false)); }, []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);
  return (
    <section aria-labelledby="aujourdhui" data-home="today" className={`${CARD} p-2`}>
      <div className="flex flex-wrap items-center gap-2 px-2 pt-1.5 pb-1">
        <CalendarDays size={16} className="text-primary-light" aria-hidden="true" />
        <h2 id="aujourdhui" className="text-sm font-semibold text-ink-1">Prévu aujourd'hui</h2>
        <Link to="/planning" className="ml-auto text-xs text-primary-light hover:underline">Ouvrir le planning</Link>
      </div>
      {d === null ? <div className="mx-2 my-3 h-10 rounded-xl shimmer bg-surface-hover" /> : d === false ? <p className="px-3 py-3 text-sm text-ink-3">Indisponible pour l'instant.</p> : (
        <>
          {d.items.length > 0 ? <ul>{d.items.map(i => <li key={i.key}><Item i={i} /></li>)}</ul> : <p className="px-3 py-2 text-sm text-ink-2">Plus rien de prévu aujourd'hui.</p>}
          {!d.items.length && d.next && <div className="pb-1"><p className="px-3 pt-1 text-[11px] font-medium text-ink-3">Ensuite</p><Item i={d.next} /></div>}
          {d.away.length > 0 && <p className="flex items-start gap-2 mx-3 my-2 pt-2 border-t border-overlay/6 text-xs text-ink-2"><Palmtree size={13} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" /><span className="min-w-0 wrap-anywhere"><span>Absents dans tes équipes :</span> <span translate="no">{d.away.map(a => a.username).join(', ')}</span></span></p>}
        </>
      )}
    </section>
  );
}
