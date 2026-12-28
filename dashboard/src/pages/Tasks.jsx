import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Ban, Check, Hourglass, RotateCcw, UserPlus } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';
import { useStaff } from '../hooks/useStaff';
import { fmtDate } from '../utils/format';
import DataList, { eachRow } from '../components/DataList';
import ViewTabs from '../components/ViewTabs';
import { FIELD } from '../components/sla/shared';

// Support → Tâches (v23.4, /api/tasks): the tasks of every open ticket this person may see. The view and the
// filters are in the address; each task is changed through its ticket, with the version shown
const VIEWS = [['', 'Les miennes', 'mine'], ['equipe', 'Mon équipe', 'team'], ['en-retard', 'En retard', 'late'], ['bloquees', 'Bloquées', 'blocked'], ['sans-personne', 'Sans personne', 'nobody'], ['toutes', 'Toutes', 'all']];
const EMPTY = { mine: 'Aucune tâche à ton nom. Celles qu\'on te confie sur un ticket arrivent ici.', team: 'Aucune tâche pour ton équipe.', late: 'Aucune tâche en retard.', blocked: 'Aucune tâche n\'attend la fin d\'une autre.', nobody: 'Chaque tâche a quelqu\'un.', all: 'Aucune tâche sur les tickets ouverts. Elles s\'ajoutent dans un ticket, onglet « Travail ».' };
const STATES = { todo: 'À faire', done: 'Terminée', na: 'Sans objet' };
const SMALL = 'inline-flex min-h-7 items-center gap-1 rounded-lg border border-overlay/8 px-2 py-1 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/20 disabled:opacity-50';
const EDIT = 'min-h-6 rounded-md text-left wrap-anywhere underline decoration-dotted decoration-overlay/40 underline-offset-2 hover:text-primary-light';
const local = d => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
// A day chosen here: the hour the task had, else the end of that day
const onDay = (day, was) => { if (!day) return null; const h = was && new Date(was), [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h ? h.getHours() : 23, h ? h.getMinutes() : 59).toISOString(); };

// A value read as text; a click opens its choice in the list itself
function Quick({ label, shown, children }) {
  const [open, setOpen] = useState(false);
  return open ? children(() => setOpen(false)) : <button type="button" title={label} onClick={() => setOpen(true)} className={EDIT}><span className="sr-only"><span>{label}</span> : </span>{shown}</button>;
}

export default function Tasks() {
  const { user } = useAuth(), staff = useStaff(), [params] = useSearchParams();
  const [teams, setTeams] = useState([]), [counts, setCounts] = useState(null), [hasTeam, setHasTeam] = useState(true), [tick, setTick] = useState(0), [busy, setBusy] = useState(null);
  const canWrite = user?.role === 'fondateur' || !!user?.permissions?.includes('reply_ticket'), me = String(user?.id || '');
  const [vue, label, view] = VIEWS.find(([v]) => v === (params.get('vue') || '')) || VIEWS[0], soon = useRef(null);
  useEffect(() => { api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); return () => clearTimeout(soon.current); }, []);
  const again = () => { clearTimeout(soon.current); soon.current = setTimeout(() => setTick(n => n + 1), 400); };
  useSSE({ ticket: d => { if (d.tasks) again(); } });
  const change = (t, body) => api.patch(`/tickets/${t.ticketId}/tasks/${t.id}`, { ...body, version: t.version });
  const one = async (t, body, said) => {
    setBusy(t.id);
    try { await change(t, body); toast.success(said); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(null); setTick(n => n + 1);
  };
  const give = (t, id) => one(t, { assigneeId: id || null }, id ? 'Tâche confiée' : 'Tâche sans personne');
  const dated = (t, day) => ({ dueAt: onDay(day, t.dueAt), ...(t.afterDays === null ? {} : { afterDays: null }) });
  const columns = useMemo(() => [
    { id: 'title', label: 'Intitulé', text: t => t.title, render: t => <><span translate="no">{t.title}</span>{t.blocked && <span className="mt-0.5 flex items-start gap-1 text-xs font-normal text-amber-400"><Hourglass size={12} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="wrap-anywhere">{`Attend la fin de « ${t.afterTitle} »`}</span></span>}</> },
    { id: 'ticket', label: 'Ticket', text: t => `#${t.ticketId} ${t.subject}`, render: t => <Link to={`/tickets/${t.ticketId}`} translate="no" className="wrap-anywhere hover:text-primary-light">{`#${t.ticketId} ${t.subject}`}</Link> },
    { id: 'person', label: 'Personne', text: t => t.assigneeName || '', render: t => {
      const name = t.assigneeName ? <span translate="no">{t.assigneeName}</span> : t.assigneeId ? <span translate="no">{t.assigneeId}</span> : <span className="text-ink-3">Sans personne</span>;
      if (!canWrite || t.state !== 'todo') return name;
      return <Quick key={`${t.id}-${t.assigneeId}`} label={`Confier « ${t.title} »`} shown={name}>{close => <select autoFocus defaultValue={t.assigneeId || ''} aria-label={`Personne de « ${t.title} »`} onBlur={close} onKeyDown={e => { if (e.key === 'Escape') close(); }} onChange={e => { close(); give(t, e.target.value); }} className={`${FIELD} max-w-40`}><option value="">Sans personne</option>{staff.map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}</select>}</Quick>;
    } },
    { id: 'team', label: 'Équipe', text: t => t.teamName || '', render: t => t.teamName && <span translate="no">{t.teamName}</span> },
    { id: 'due', label: 'Échéance', text: t => (t.dueAt ? local(t.dueAt) : ''), render: t => {
      const shown = t.dueAt ? <span className={t.late ? 'font-medium text-red-400' : undefined}>{t.late && <span className="sr-only">En retard :{' '}</span>}<span className="tabular-nums">{fmtDate(t.dueAt)}</span></span>
        : t.blocked && t.afterDays !== null ? <span className="text-ink-3">{t.afterDays === 0 ? 'le jour où l\'autre finit' : `${t.afterDays} jour(s) après l'autre`}</span> : <span className="text-ink-3">Sans échéance</span>;
      if (!canWrite || t.state !== 'todo') return shown;
      return <Quick key={`${t.id}-${t.dueAt}`} label={`Changer l'échéance de « ${t.title} »`} shown={shown}>{close => <form className="inline-flex flex-wrap items-center justify-end gap-1 sm:justify-start" onKeyDown={e => { if (e.key === 'Escape') close(); }} onSubmit={e => { e.preventDefault(); const day = e.target.elements.jour.value; close(); one(t, dated(t, day), day ? 'Échéance changée' : 'Échéance retirée'); }}>
        <input autoFocus type="date" name="jour" defaultValue={t.dueAt ? local(t.dueAt) : ''} aria-label={`Échéance de « ${t.title} »`} className={FIELD} /><button type="submit" className={SMALL}>OK</button><button type="button" onClick={close} className={SMALL}>Annuler</button></form>}</Quick>;
    } },
    { id: 'state', label: 'État', sort: false, text: t => (t.blocked ? 'Bloquée' : STATES[t.state]), render: t => (t.state !== 'todo'
      ? <span className="inline-flex flex-wrap items-center gap-1.5"><span>{STATES[t.state]}</span>{canWrite && <button type="button" disabled={busy === t.id} onClick={() => one(t, { state: 'todo' }, 'Tâche rouverte')} aria-label={`Rouvrir « ${t.title} »`} className={SMALL}><RotateCcw size={12} aria-hidden="true" />Rouvrir</button>}</span>
      : !canWrite ? (t.blocked ? 'Bloquée' : STATES.todo)
        : <span className="inline-flex flex-wrap justify-end gap-1.5 sm:justify-start">
          {t.blocked ? <button type="button" disabled={busy === t.id} onClick={() => one(t, { state: 'na' }, 'Tâche sans objet')} aria-label={`« ${t.title} » sans objet`} className={SMALL}><Ban size={12} aria-hidden="true" />Sans objet</button>
            : <button type="button" disabled={busy === t.id} onClick={() => one(t, { state: 'done' }, 'Tâche terminée')} aria-label={`Terminer « ${t.title} »`} className={SMALL}><Check size={12} aria-hidden="true" />Terminer</button>}
          {String(t.assigneeId || '') !== me && <button type="button" disabled={busy === t.id} onClick={() => give(t, me)} aria-label={`Prendre « ${t.title} »`} className={SMALL}><UserPlus size={12} aria-hidden="true" />Prendre</button>}
        </span>) },
  ], [staff, canWrite, busy, me]); // eslint-disable-line react-hooks/exhaustive-deps
  const filters = useMemo(() => [
    ...(view === 'mine' || view === 'nobody' ? [] : [{ id: 'personne', label: 'Personne', options: [{ value: 'none', label: 'Sans personne' }, ...staff.map(s => ({ value: String(s.user_id), label: s.username }))] }]),
    ...(teams.length ? [{ id: 'equipe', label: 'Équipe', options: [{ value: 'none', label: 'Aucune' }, ...teams.map(t => ({ value: String(t.id), label: t.name }))] }] : []),
    { id: 'echeance', label: 'Échéance', options: [{ value: 'today', label: 'Aujourd\'hui ou avant' }, { value: 'week', label: 'Dans les 7 jours' }, { value: 'none', label: 'Sans échéance' }] },
    ...(view === 'all' ? [{ id: 'etat', label: 'État', options: Object.entries(STATES).map(([value, l]) => ({ value, label: l })) }] : []),
  ], [view, staff, teams]);
  const remote = {
    key: `${view} ${tick}`,
    load: async ({ q, filters: f, sort, limit, offset }) => {
      const [by, dir] = sort.split(':'), { data } = await api.get('/tasks', { params: { view, q: q || undefined, person: f.personne, team: f.equipe, due: f.echeance, state: f.etat, sort: by, dir, limit, offset } });
      if (!Array.isArray(data?.tasks)) throw new Error('tasks');
      setCounts(data.counts || {}); setHasTeam(data.hasTeam !== false);
      return { rows: data.tasks, total: data.total };
    },
  };
  // On a selection: each task is changed alone, with its version; what is refused is said
  const actions = !canWrite ? [] : [
    { id: 'terminer', label: 'Terminer', run: rows => eachRow(rows, t => change(t, { state: 'done' })) },
    { id: 'confier', label: 'Confier à', options: [{ value: me, label: 'Moi' }, ...staff.filter(s => String(s.user_id) !== me).map(s => ({ value: String(s.user_id), label: s.username }))], run: (rows, id) => eachRow(rows, t => change(t, { assigneeId: id })) },
    { id: 'reporter', label: 'Changer l\'échéance', render: go => <form onSubmit={e => { e.preventDefault(); go(e.target.elements.jour.value); }} className="space-y-2"><input type="date" name="jour" required aria-label="Nouvelle échéance" className={`${FIELD} w-full`} /><button type="submit" className={SMALL}>Changer l'échéance</button></form>, run: (rows, day) => eachRow(rows, t => change(t, dated(t, day))) },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div><h1 className="text-xl font-bold text-ink-1">Tâches</h1><p className="text-sm text-ink-3">Ce qui reste à faire sur les tickets ouverts que tu peux voir.</p></div>
      <ViewTabs label="Vues des tâches" path="/taches" current={vue} views={VIEWS.map(([v, l, k]) => [v, l, counts ? counts[k] ?? 0 : null])} />
      <DataList key={view} id="tasks" label={label} columns={columns} filters={filters} actions={actions} remote={remote} href={t => `/tickets/${t.ticketId}?onglet=travail`} defaultSort="due:asc" searchLabel="Rechercher une tâche ou un ticket"
        empty={view === 'team' && !hasTeam ? 'Tu n\'es dans aucune équipe.' : EMPTY[view]} />
    </div>
  );
}
