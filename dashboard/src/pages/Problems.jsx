import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Bug, Check, Circle, Loader2, Plus, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import AssetLinksPanel from '../components/AssetLinksPanel';
import DataList, { eachRow } from '../components/DataList';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../components/RecordPage';
import { HistoryTab } from '../components/services/History';
import NextStep, { openField } from '../components/services/NextStep';
import RecordLinks from '../components/services/RecordLinks';
import TemplatePicker, { KeepAsTemplate, TemplateContent } from '../components/services/TemplatePicker';
import StageTrack from '../components/StageTrack';
import useCreateFrom from '../hooks/useCreateFrom';
import { staffOptions, useStaff } from '../hooks/useStaff';
import { PROBLEM_STATUS } from '../utils/changeLabels';
import { fmtDate } from '../utils/format';

// Problèmes (v5.5, utils/problems.js): the common cause of several tickets.
// v15.1: a list and a page, like the tickets (components/DataList.jsx, components/RecordPage.jsx)
// v19.5: its way (open, known error, resolved, closed), what to do next, and what it is linked to
const TONE = { open: 'text-sky-300 border-sky-500/25 bg-sky-500/8', known_error: 'text-amber-300 border-amber-500/25 bg-amber-500/8', resolved: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/8', closed: 'text-ink-3 border-overlay/10 bg-overlay/4' };
const Status = ({ of }) => <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${TONE[of] || TONE.closed}`}>{PROBLEM_STATUS[of] || of}</span>;
const STATUS_OPTIONS = Object.entries(PROBLEM_STATUS).map(([value, label]) => ({ value, label }));
const STEPS = STATUS_OPTIONS.map(o => ({ id: o.value, label: o.label }));
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const searchTickets = q => api.get('/search', { params: { q } }).then(r => (r.data?.tickets || []).map(t => ({ id: t.id, name: `#${t.id} ${t.subject || ''}`, detail: t.owner_tag })));

function Detail({ id, canEdit, canManage }) {
  const staff = useStaff();
  const [p, setP] = useState(null);
  const [task, setTask] = useState('');
  const [solving, setSolving] = useState(false);
  const [solution, setSolution] = useState('');
  const [all, setAll] = useState(true);
  const [seen, setSeen] = useState(0); // the history and the links are read again after a change
  useEffect(() => { setP(null); api.get(`/problems/${id}`).then(r => setP(r.data)).catch(() => setP(false)); }, [id]);
  if (p === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!p) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Problème introuvable.</p><Link to="/problemes" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const act = async (prom, ok) => { try { const r = await prom; setP(r.data); setSeen(n => n + 1); if (ok) toast.success(ok); return r.data; } catch (err) { return failed(err); } };
  const set = canEdit ? k => v => act(api.patch(`/problems/${id}`, { [k]: v }), 'Enregistré') : () => undefined;
  const done = p.status === 'resolved' || p.status === 'closed';

  const solve = () => { setSolving(true); openField('analyse'); };
  const next = canEdit ? {
    problem_cause: ['Écrire la cause', () => openField('analyse', 'probleme-cause')], problem_known: ['Passer en erreur connue', () => set('status')('known_error')],
    problem_workaround: ['Écrire le contournement', () => openField('analyse', 'probleme-contournement')], problem_fix: ['Préparer un changement', `/changements?nouveau=1&probleme=${id}`],
    problem_change: ['Voir le changement', `/changements/${p.next?.change?.id}`], problem_resolve: ['Écrire la solution', solve], problem_close: ['Fermer', () => set('status')('closed')],
  } : {};

  const analysis = (
    <>
      {solving && (
        <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2">
          <h2 className="text-sm font-semibold text-emerald-300">Résoudre le problème</h2>
          <textarea autoFocus value={solution} onChange={e => setSolution(e.target.value)} rows={3} maxLength={2000} placeholder="La solution, envoyée aussi aux demandeurs" aria-label="Solution du problème" className={INPUT} />
          <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-primary" />Proposer cette solution sur ses tickets ouverts</label>
          <div className="flex gap-1.5">
            <button type="button" disabled={!solution.trim()} className={PRIMARY} onClick={async () => {
              const d = await act(api.post(`/problems/${id}/resolve`, { solution, resolveTickets: all }));
              if (d) { setSolving(false); toast.success(`Problème résolu · ${d.result?.resolved || 0} ticket(s)`); if (d.result?.skipped) toast.error(`Solution non envoyée sur ${d.result.skipped} ticket(s)`, { duration: 7000 }); }
            }}>Résoudre</button>
            <button type="button" onClick={() => setSolving(false)} className={SECONDARY}>Annuler</button>
          </div>
        </section>
      )}
      {p.solution && <TextBlock title="Solution" value={p.solution} />}
      <TextBlock title="Description" value={p.description} onSave={set('description')} placeholder="Ce qui se passe, et pour qui." />
      <TextBlock title="Symptômes" value={p.symptoms} onSave={set('symptoms')} placeholder="À quoi on le reconnaît." />
      <TextBlock id="probleme-cause" title="Cause" value={p.cause} onSave={set('cause')} placeholder="Pas encore trouvée." />
      <TextBlock id="probleme-contournement" title="Contournement" hint="Proposé sur les tickets reliés, en attendant la solution." value={p.workaround} onSave={set('workaround')} placeholder="Aucun pour le moment." />
    </>
  );
  const tickets = (
    <section className={`${CARD} space-y-3`}>
      {canEdit && <div className="max-w-md"><ObjectPicker search={searchTickets} label="Relier un ticket" placeholder="Relier un ticket : numéro, sujet ou personne" onPick={t => t && act(api.post(`/problems/${id}/tickets`, { ticketId: t.id }), 'Ticket relié')} /></div>}
      {p.linked.length === 0 && <p className="text-sm text-ink-3">Aucun ticket relié.</p>}
      <ul className="divide-y divide-overlay/5">
        {p.linked.map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <Link to={`/tickets/${t.id}`} className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
            <span className="text-xs text-ink-3 truncate max-w-32" translate="no">{t.owner_tag}</span>
            <span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? (t.resolved_at ? 'Résolu' : 'Ouvert') : 'Fermé'}</span>
            {canEdit && <button type="button" onClick={() => act(api.delete(`/problems/${id}/tickets/${t.id}`), 'Ticket détaché')} aria-label={`Détacher le ticket #${t.id}`} title="Détacher" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
          </li>
        ))}
      </ul>
    </section>
  );
  const tasks = (
    <section className={`${CARD} space-y-2`}>
      {p.tasks.length === 0 && <p className="text-sm text-ink-3">Aucune tâche.</p>}
      {p.tasks.map(k => (
        <button key={k.id} type="button" disabled={!canEdit} aria-pressed={k.done} onClick={() => act(api.patch(`/problems/${id}/tasks/${k.id}`, { done: !k.done }))} className="flex items-center gap-2 text-sm text-ink-2 text-left py-1">
          {k.done ? <Check size={14} className="text-emerald-300 shrink-0" /> : <Circle size={14} className="shrink-0" />}<span className={k.done ? 'line-through text-ink-3' : ''}>{k.title}</span></button>
      ))}
      {canEdit && (
        <form className="flex gap-1.5 max-w-md" onSubmit={e => { e.preventDefault(); if (task.trim()) act(api.post(`/problems/${id}/tasks`, { title: task })).then(ok => ok && setTask('')); }}>
          <input value={task} onChange={e => setTask(e.target.value)} maxLength={200} placeholder="Nouvelle tâche" aria-label="Nouvelle tâche du problème" className={INPUT} />
          <button type="submit" disabled={!task.trim()} aria-label="Ajouter la tâche" className={PRIMARY}><Plus size={13} /></button>
        </form>
      )}
    </section>
  );
  return (
    <RecordPage list="/problemes" listLabel="Problèmes" icon={Bug} title={p.title} onTitle={canEdit ? set('title') : undefined} badge={<Status of={p.status} />}
      subtitle={`Problème #${p.id} · créé le ${fmtDate(p.createdAt)}`}
      actions={canEdit && !done && <button type="button" onClick={solve} className={PRIMARY}><Check size={13} aria-hidden="true" />Résoudre</button>}
      banner={<><StageTrack steps={STEPS} current={p.status} done={p.status === 'closed'} />{!solving && <NextStep next={p.next} actions={next} />}</>}
      tabs={[
        { id: 'analyse', label: 'Analyse', content: analysis },
        { id: 'tickets', label: 'Tickets', count: p.linked.length, content: tickets },
        { id: 'taches', label: 'Tâches', count: p.tasks.filter(k => !k.done).length, content: tasks },
        { id: 'activite', label: 'Activité', content: <HistoryTab type="problem" id={id} seen={seen} /> },
      ]}
      side={<>
        <Property label="Statut" value={p.status} options={STATUS_OPTIONS} onChange={canEdit ? set('status') : undefined} />
        <Property label="Responsable" value={p.assigneeId} options={staffOptions(staff, 'Personne')} onChange={canEdit ? v => set('assigneeId')(v || null) : undefined} />
        <Property label="Tickets ouverts">{`${p.openTickets} sur ${p.tickets}`}</Property>
        {p.resolvedAt && <Property label="Résolu le">{fmtDate(p.resolvedAt)}</Property>}
        <AssetLinksPanel type="problem" targetId={p.id} panelCard="pt-3 border-t border-overlay/6" canEdit={canEdit} />
        <RecordLinks type="problem" id={p.id} seen={seen} create={canEdit && !done ? [['Préparer un changement', `/changements?nouveau=1&probleme=${id}`]] : []} />
        {canManage && <KeepAsTemplate kind="problem" id={id} name={p.title} />}
      </>} />
  );
}

function NewProblem({ from, onCreated }) {
  const [f, setF] = useState({ title: '', description: '' });
  const [start, setStart] = useState({});
  const [busy, setBusy] = useState(false);
  const pick = v => { setStart(v); setF(x => ({ title: v.title || x.title, description: v.description || '' })); };
  const create = async e => {
    e.preventDefault(); setBusy(true);
    try { onCreated((await api.post('/problems', { ...start, ...f, ...from.body })).data.id); } catch (err) { failed(err); setBusy(false); }
  };
  return (
    <form onSubmit={create} className={`${CARD} space-y-3 max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouveau problème</h2>
      {from.note && <p className="text-xs text-ink-2"><span>{from.note}</span>{from.body.incidentId && <> <span>Ses tickets le seront aussi.</span></>}</p>}
      <TemplatePicker kind="problem" onPick={pick} />
      <input autoFocus value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} maxLength={200} placeholder="La panne en quelques mots" aria-label="Titre du nouveau problème" className={INPUT} />
      <textarea value={f.description} onChange={e => setF(x => ({ ...x, description: e.target.value }))} rows={4} maxLength={5000} placeholder="Description (facultatif)" aria-label="Description du nouveau problème" className={INPUT} />
      <TemplateContent values={start} hide={['description']} />
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !f.title.trim()} className={PRIMARY}>Créer le problème</button><button type="button" onClick={from.stop} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

function List({ canEdit }) {
  const navigate = useNavigate();
  const staff = useStaff();
  const [rows, setRows] = useState(null);
  const from = useCreateFrom();
  const load = () => api.get('/problems').then(r => setRows(r.data.problems || [])).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const columns = useMemo(() => [
    { id: 'title', label: 'Problème', text: p => p.title },
    { id: 'status', label: 'Statut', text: p => PROBLEM_STATUS[p.status], sort: p => Object.keys(PROBLEM_STATUS).indexOf(p.status), render: p => <Status of={p.status} /> },
    { id: 'tickets', label: 'Tickets ouverts', text: p => `${p.openTickets} / ${p.tickets}`, sort: p => p.openTickets },
    { id: 'assignee', label: 'Responsable', text: p => p.assigneeName || '' },
    { id: 'created', label: 'Créé le', text: p => fmtDate(p.createdAt), sort: p => new Date(p.createdAt).getTime() },
    { id: 'resolved', label: 'Résolu le', text: p => (p.resolvedAt ? fmtDate(p.resolvedAt) : ''), sort: p => (p.resolvedAt ? new Date(p.resolvedAt).getTime() : null), off: true },
    { id: 'number', label: 'Numéro', text: p => `#${p.id}`, sort: p => p.id, off: true },
  ], []);
  const filters = useMemo(() => [
    { id: 'statut', label: 'Statut', options: [{ value: 'actifs', label: 'À traiter' }, ...STATUS_OPTIONS], match: (p, v) => (v === 'actifs' ? ['open', 'known_error'].includes(p.status) : p.status === v) },
    { id: 'responsable', label: 'Responsable', options: [{ value: 'aucun', label: 'Personne' }, ...staff.map(s => ({ value: s.user_id, label: s.username }))], match: (p, v) => (v === 'aucun' ? !p.assigneeId : p.assigneeId === v) },
  ], [staff]);
  const each = field => async (list, v) => {
    await eachRow(list, p => api.patch(`/problems/${p.id}`, { [field]: v === 'aucun' ? null : v }));
    await load();
  };
  const actions = canEdit ? [
    { id: 'status', label: 'Changer le statut', options: STATUS_OPTIONS.filter(o => o.value !== 'resolved'), run: each('status') },
    { id: 'assignee', label: 'Confier à', options: filters[1].options, run: each('assigneeId') },
  ] : [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-1">Problèmes</h1>
        {canEdit && !from.adding && <button type="button" onClick={from.start} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau problème</button>}
      </div>
      {canEdit && from.adding && <NewProblem from={from} onCreated={id => navigate(`/problemes/${id}`)} />}
      <DataList id="problems" label="Problèmes" rows={rows} columns={columns} filters={filters} actions={actions} href={p => `/problemes/${p.id}`} searchLabel="Chercher un problème" defaultSort="status:asc"
        empty="Aucun problème. Quand plusieurs tickets ont la même cause, crée un problème et relie-les : tu les résoudras ensemble." />
    </div>
  );
}

export default function Problems() {
  const { id } = useParams();
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(null);
  useEffect(() => { api.get('/problems/settings').then(r => setEnabled(r.data.enabled)).catch(() => setEnabled(false)); }, []);
  if (enabled === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!enabled) return (
    <div className="p-6 space-y-3 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Problèmes</h1>
      <p className="text-sm text-ink-3">Un problème est la cause commune de plusieurs tickets : symptômes, cause, contournement proposé aux demandeurs, tâches, et résolution de tous ses tickets d'un coup.</p>
      {user?.role === 'fondateur' ? <button type="button" onClick={() => api.put('/problems/settings', { enabled: true }).then(() => setEnabled(true)).catch(failed)} className={PRIMARY}>Activer les problèmes</button>
        : <p className="text-xs text-ink-3">Un fondateur peut les activer.</p>}
    </div>
  );
  const can = x => user?.role === 'fondateur' || !!user?.permissions?.includes(x), canEdit = can('reply_ticket');
  return id ? <Detail key={id} id={id} canEdit={canEdit} canManage={can('manage_settings')} /> : <List canEdit={canEdit} />;
}
