import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlarmClock, BellRing, CheckCheck, Hourglass, Inbox, ListChecks, MessageCircleWarning, ShieldCheck } from 'lucide-react';
import api from '../api';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { useSSE } from '../hooks/useSSE';
import { fmtDate, fmtTime } from '../utils/format';
import { SkeletonCard } from './Skeleton';
import TicketReason from './TicketReason';
import PlayButton from './PlayButton';

// v15.2: « À faire maintenant », first thing on the home page (utils/todoNow.js): what waits for me, by
// kind, each line leading to it. A kind with nothing is not shown.
const SHORT = 5;
const GROUPS = {
  late: { icon: AlarmClock, tone: 'text-red-400 bg-red-500/10', label: 'Mes tickets en retard ou bientôt', scope: 'mine' },
  waiting: { icon: MessageCircleWarning, tone: 'text-sky-300 bg-sky-500/10', label: 'Ils attendent ma réponse', scope: 'mine' },
  unassigned: { icon: Inbox, tone: 'text-amber-300 bg-amber-500/10', label: 'Non attribués', scope: 'unassigned' },
  approvals: { icon: ShieldCheck, tone: 'text-violet-300 bg-violet-500/10', label: 'On me demande mon accord' },
  tasks: { icon: ListChecks, tone: 'text-primary-light bg-primary/10', label: 'Mes tâches en retard', to: '/planning' },
  reminders: { icon: BellRing, tone: 'text-primary-light bg-primary/10', label: 'Mes rappels' },
  quiet: { icon: Hourglass, tone: 'text-ink-2 bg-overlay/6', label: 'Sans nouveau message depuis 4 h' }, // v21, for a support member
};
const APPROVALS = { ticket: 'Ticket', change: 'Changement', cab: 'Comité des changements', article: 'Article à valider' };
const LINE = 'flex items-start gap-3 px-3 py-2 rounded-xl hover:bg-overlay/4';

function Line({ kind, i }) {
  if (kind === 'approvals') return (
    <Link to={i.path} className={LINE}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 truncate" translate="no">{i.title}</span>
        <span className="flex flex-wrap gap-x-1.5 text-[11px] text-ink-3"><span>{APPROVALS[i.kind]}</span>{i.by && <span>{`demandé par ${i.by}`}</span>}{i.count && <span>{`${i.count} avis à donner`}</span>}{i.at && <time>{fmtDate(i.at, { dateStyle: 'medium' })}</time>}</span>
      </span>
    </Link>
  );
  if (kind === 'tasks' || kind === 'reminders') return (
    <Link to={`/tickets/${i.ticketId}${kind === 'tasks' ? '?onglet=travail' : ''}`} className={LINE}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 truncate" translate="no">{i.title || i.subject || `#${i.ticketId}`}</span>
        <span className="flex flex-wrap gap-x-1.5 text-[11px] text-ink-3"><span className="tabular-nums">{`#${i.ticketId}`}</span>{i.title && i.subject && <span className="truncate max-w-56" translate="no">{i.subject}</span>}</span>
      </span>
      <time className={`shrink-0 pt-0.5 text-[11px] font-medium tabular-nums ${i.late ? 'text-red-400' : 'text-ink-3'}`}>{i.late ? fmtDate(i.dueAt, { dateStyle: 'short', timeStyle: 'short' }) : fmtTime(i.dueAt)}</time>
    </Link>
  );
  return (
    <Link to={`/tickets/${i.id}`} className={LINE}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 truncate">{i.subject ? <span translate="no">{i.subject}</span> : 'Sans sujet'}</span>
        <span className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-ink-3"><span className="tabular-nums">{`#${i.id}`}</span><span translate="no">{i.owner}</span>{i.reasons.map(r => <TicketReason key={r.type} r={r} />)}</span>
      </span>
      {i.since && <time className="shrink-0 pt-0.5 text-[11px] text-ink-3 tabular-nums">{fmtDate(i.since, { dateStyle: 'short', timeStyle: 'short' })}</time>}
    </Link>
  );
}

function Group({ g }) {
  const [all, setAll] = useState(false);
  const { icon: Icon, tone, label, scope, to } = GROUPS[g.key];
  const title = g.key === 'unassigned' && g.teams ? 'Non attribués de mes équipes' : label;
  const where = scope === 'unassigned' && g.teams ? 'team' : scope;
  return (
    <section aria-labelledby={`a-faire-${g.key}`} data-todo={g.key} className="min-w-0 rounded-2xl border border-overlay/6 bg-surface-card shadow-card p-2">
      <div className="flex flex-wrap items-center gap-2 px-2 pt-1.5 pb-1">
        <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${tone}`} aria-hidden="true"><Icon size={14} /></span>
        <h3 id={`a-faire-${g.key}`} className="text-sm font-semibold text-ink-1"><span>{title}</span> <span className="ml-1 text-ink-3 font-medium tabular-nums">{g.total}</span></h3>
        {g.ids?.length > 1 && <span className="ml-auto"><PlayButton compact load={async () => g.ids} label={title} back={{ path: '/' }} /></span>}
      </div>
      <ul>{g.items.slice(0, all ? undefined : SHORT).map(i => <li key={i.id}><Line kind={g.key} i={i} /></li>)}</ul>
      {(g.total > SHORT || to) && (
        <div className="flex flex-wrap gap-x-4 px-3 pt-1 pb-1.5 text-xs">
          {g.items.length > SHORT && <button type="button" aria-expanded={all} onClick={() => setAll(a => !a)} className="text-primary-light hover:underline">{all ? 'Réduire' : `Afficher ${g.items.length - SHORT} de plus`}</button>}
          {scope && g.total > SHORT && <Link to="/queue" state={{ scope: where }} className="text-primary-light hover:underline">Voir dans Ma file</Link>}
          {to && <Link to={to} className="text-primary-light hover:underline">Ouvrir le planning</Link>}
        </div>
      )}
    </section>
  );
}

export default function TodoNow() {
  const [groups, setGroups] = useState(null);
  const load = useCallback(() => { api.get('/dashboard/todo').then(r => setGroups(Array.isArray(r.data?.groups) ? r.data.groups : [])).catch(() => setGroups(g => g || false)); }, []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);
  const timer = useRef(null);
  const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 1500); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useSSE({ ticket: soon, note: soon, new_ticket: soon, assigned: soon, approval: soon });
  if (groups === false) return null;
  const shown = (groups || []).filter(g => g.total > 0 && GROUPS[g.key]);
  return (
    <section aria-labelledby="a-faire" className="space-y-3">
      <h2 id="a-faire" className="text-base font-semibold text-ink-1">À faire maintenant</h2>
      {!groups ? <div className="grid grid-cols-1 xl:grid-cols-2 gap-3"><SkeletonCard /><SkeletonCard /></div>
        : shown.length === 0 ? <p className="flex items-center gap-2 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-4 text-sm text-ink-2"><CheckCheck size={16} className="text-emerald-400 shrink-0" aria-hidden="true" /><span>Rien ne t'attend pour l'instant.</span></p>
          : <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">{shown.map(g => <Group key={g.key} g={g} />)}</div>}
    </section>
  );
}
