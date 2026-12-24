import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarDays, List as ListIcon, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import DataList, { eachRow } from '../components/DataList';
import { INPUT } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import TemplatePicker, { TemplateContent } from '../components/services/TemplatePicker';
import { Pill } from '../components/StageTrack';
import { useBlockedPeriod, windowBody, WindowInputs, windowText } from '../components/WindowField';
import useCreateFrom from '../hooks/useCreateFrom';
import { useStaff } from '../hooks/useStaff';
import { CHANGE_STATUS, RISK, TONES, options } from '../utils/changeLabels';
import { fmtDate } from '../utils/format';
import ChangeCalendar from './changes/ChangeCalendar';
import ChangeRecord from './changes/ChangeRecord';

// Changements (v5.5, utils/changes.js): planned changes, their plans, risks, approvals and window.
// v15.4: a list or a calendar, and a page for each
const ACTIVE = ['pending', 'approved', 'in_progress', 'draft', 'refused'];
// What waits for someone first
const ORDER = ['pending', 'in_progress', 'approved', 'draft', 'refused', 'failed', 'done', 'cancelled'];
const RISKS = Object.keys(RISK);
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

function NewChange({ from, onCreated }) {
  const [f, setF] = useState({ title: '', reason: '', startsAt: '', endsAt: '' });
  const [start, setStart] = useState({});
  const [busy, setBusy] = useState(false);
  const pick = v => { setStart(v); setF(x => ({ ...x, title: v.title || x.title, reason: v.reason || '' })); };
  const period = useBlockedPeriod(failed);
  const create = async e => {
    e.preventDefault(); setBusy(true);
    const r = await period.run(x => api.post('/changes', { ...start, title: f.title, reason: f.reason, ...from.body, ...windowBody(f), ...x }));
    if (r) onCreated(r.data.id); else setBusy(false);
  };
  return (
    <div className="max-w-3xl space-y-3">
      <form onSubmit={create} className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
        <h2 className="text-sm font-semibold text-ink-1">Nouveau changement</h2>
        {from.note && <p className="text-xs text-ink-2">{from.note}</p>}
        <TemplatePicker kind="change" onPick={pick} />
        <input autoFocus value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} maxLength={200} placeholder="Ce qui va changer, en quelques mots" aria-label="Titre du nouveau changement" className={INPUT} />
        <textarea value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} rows={2} maxLength={5000} placeholder="La raison (facultatif)" aria-label="Raison du nouveau changement" className={INPUT} />
        <div className="grid gap-2 sm:grid-cols-2"><WindowInputs value={f} onChange={setF} /></div>
        <TemplateContent values={start} />
        <div className="flex gap-1.5"><button type="submit" disabled={busy || !f.title.trim()} className={PRIMARY}>Créer le changement</button><button type="button" onClick={from.stop} className={SECONDARY}>Annuler</button></div>
      </form>
      {period.box}
    </div>
  );
}

function ChangeList({ canEdit }) {
  const staff = useStaff();
  const [rows, setRows] = useState(null);
  const load = () => api.get('/changes').then(r => setRows(r.data.changes || [])).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const columns = useMemo(() => [
    { id: 'title', label: 'Changement', text: c => c.title },
    { id: 'status', label: 'Statut', text: c => CHANGE_STATUS[c.status], sort: c => ORDER.indexOf(c.status), render: c => <Pill tone={TONES[c.status]}>{CHANGE_STATUS[c.status]}</Pill> },
    { id: 'risk', label: 'Risque', text: c => RISK[c.risk], sort: c => RISKS.indexOf(c.risk), render: c => <Pill tone={TONES[c.risk]}>{RISK[c.risk]}</Pill> },
    { id: 'window', label: 'Créneau', text: c => windowText(c.startsAt, c.endsAt), sort: c => (c.startsAt ? new Date(c.startsAt).getTime() : null),
      render: c => c.startsAt && <>{windowText(c.startsAt, c.endsAt)}{c.conflicts?.length > 0 && <span className="ml-1.5 inline-flex items-center gap-1 font-semibold text-amber-300 whitespace-nowrap"><AlertTriangle size={11} aria-hidden="true" />Conflit</span>}</> },
    { id: 'assignee', label: 'Responsable', text: c => c.assigneeName || '' },
    { id: 'approvals', label: 'Validations', text: c => (c.approvals?.total ? `${c.approvals.approved} / ${c.approvals.total}` : ''), sort: c => (c.approvals?.total ? c.approvals.approved / c.approvals.total : null) },
    { id: 'created', label: 'Créé le', text: c => fmtDate(c.createdAt), sort: c => new Date(c.createdAt).getTime(), off: true },
    { id: 'number', label: 'Numéro', text: c => `#${c.id}`, sort: c => c.id, off: true },
  ], []);
  const filters = useMemo(() => [
    { id: 'statut', label: 'Statut', options: [{ value: 'actifs', label: 'À suivre' }, ...options(CHANGE_STATUS)], match: (c, v) => (v === 'actifs' ? ACTIVE.includes(c.status) : c.status === v) },
    { id: 'risque', label: 'Risque', options: options(RISK), match: (c, v) => c.risk === v },
    { id: 'responsable', label: 'Responsable', options: [{ value: 'aucun', label: 'Non attribué' }, ...staff.map(s => ({ value: s.user_id, label: s.username }))], match: (c, v) => (v === 'aucun' ? !c.assigneeId : c.assigneeId === v) },
    { id: 'creneau', label: 'Créneau', options: [{ value: 'venir', label: 'À venir' }, { value: 'conflit', label: 'En conflit' }, { value: 'aucun', label: 'Sans créneau' }],
      match: (c, v) => (v === 'aucun' ? !c.startsAt : v === 'conflit' ? c.conflicts?.length > 0 : !!c.startsAt && new Date(c.startsAt) > new Date()) },
    { id: 'validation', label: 'Validation', options: [{ value: 'moi', label: 'J\'ai à valider' }], match: c => !!c.awaitsMe },
  ], [staff]);
  const each = field => async (list, v) => { await eachRow(list, c => api.patch(`/changes/${c.id}`, { [field]: v === 'aucun' ? null : v })); await load(); };
  const actions = canEdit ? [
    { id: 'assignee', label: 'Confier à', options: filters[2].options, run: each('assigneeId') },
    { id: 'risk', label: 'Changer le risque', options: options(RISK), run: each('risk') },
  ] : [];
  const mine = (rows || []).filter(c => c.awaitsMe);
  return (
    <>
      {mine.length > 0 && (
        <section aria-label="À valider" className="rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm space-y-1">
          <h2 className="font-semibold text-ink-1">{`${mine.length} changement(s) attendent ta validation`}</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">{mine.slice(0, 6).map(c => <li key={c.id}><Link to={`/changements/${c.id}`} className="text-primary-light underline" translate="no">{c.title}</Link></li>)}</ul>
        </section>
      )}
      <DataList id="changes" label="Changements" rows={rows} columns={columns} filters={filters} actions={actions} href={c => `/changements/${c.id}`} searchLabel="Chercher un changement" defaultSort="status:asc"
        empty="Aucun changement. Une mise à jour ou une migration se prépare ici : son plan, son retour arrière, son créneau et les personnes qui la valident." />
    </>
  );
}

function Board({ canEdit, canBlock }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const from = useCreateFrom();
  const calendar = params.get('vue') === 'calendrier';
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold text-ink-1 mr-auto">Changements</h1>
        <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-overlay/8 p-0.5">
          {[[false, 'Liste', ListIcon], [true, 'Calendrier', CalendarDays]].map(([v, l, Icon]) => <button key={l} type="button" aria-pressed={calendar === v} onClick={() => setParams(v ? { vue: 'calendrier' } : {})} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs ${calendar === v ? 'bg-primary/15 text-ink-1 font-medium' : 'text-ink-3 hover:text-ink-1'}`}><Icon size={12} aria-hidden="true" />{l}</button>)}
        </div>
        {canEdit && !from.adding && <button type="button" onClick={from.start} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau changement</button>}
      </div>
      {canEdit && from.adding && <NewChange from={from} onCreated={id => navigate(`/changements/${id}`)} />}
      {calendar ? <ChangeCalendar canBlock={canBlock} /> : <ChangeList canEdit={canEdit} />}
    </div>
  );
}

export default function Changes() {
  const { id } = useParams();
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(null);
  useEffect(() => { api.get('/changes/settings').then(r => setEnabled(r.data.enabled)).catch(() => setEnabled(false)); }, []);
  if (enabled === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!enabled) return (
    <div className="p-6 space-y-3 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Changements</h1>
      <p className="text-sm text-ink-3">Un changement est une modification planifiée (mise à jour, migration) : plan de déploiement et de retour arrière, risques, validations par le staff, créneau dans le planning, tâches, tickets et problèmes qu'il traite. Coupé tant que l'espace ne l'active pas.</p>
      {user?.role === 'fondateur' ? <button type="button" onClick={() => api.put('/changes/settings', { enabled: true }).then(() => setEnabled(true)).catch(failed)} className={PRIMARY}>Activer les changements</button>
        : <p className="text-xs text-ink-3">Un fondateur peut les activer.</p>}
    </div>
  );
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  return id ? <ChangeRecord key={id} id={id} canEdit={can('reply_ticket')} canManage={can('manage_settings')} /> : <Board canEdit={can('reply_ticket')} canBlock={can('manage_settings')} />;
}
