import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, Loader2, Megaphone, Plus, Settings2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import { INPUT } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { Pill } from '../components/StageTrack';
import AnnouncePreview from '../components/services/AnnouncePreview';
import TemplatePicker from '../components/services/TemplatePicker';
import StatusPageSettings from '../components/StatusPageSettings';
import TouchedStates, { statesBody } from '../components/status/TouchedStates';
import { INCIDENT_ROLES, INCIDENT_STATE, TONES } from '../utils/changeLabels';
import useCreateFrom from '../hooks/useCreateFrom';
import { staffOptions, useStaff } from '../hooks/useStaff';
import { blanksOf } from '../utils/serviceTemplates';
import { fmtDate, fmtSpan } from '../utils/format';
import IncidentRecord from './incidents/IncidentRecord';
import ScopeFields, { useScopeOptions } from './incidents/IncidentScope';

// Incidents (utils/incidents.js): known issues, whose message goes to every new ticket concerned.
// v15.4: those in progress first, a page for each, the status page apart (?vue=page-de-statut)
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const EMPTY = { title: '', message: '', subjects: [], notifyOnResolve: true, public: false, organizationIds: [], serviceIds: [], componentIds: [], states: {}, leadId: '' };

function NewIncident({ onCreated, onCancel }) {
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(null); // v19.5: the message, read as members will receive it
  const scope = useScopeOptions(), staff = useStaff();
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const [holes, setHoles] = useState([]); // the blanks of the start chosen
  const pick = v => { setHoles(blanksOf(v.title, v.message)); setF(x => ({ ...EMPTY, leadId: x.leadId, ...v })); };
  // v23.3: a published incident proposes « Dégradé » for what it touches; each can be changed or left as it is
  const touched = f.public ? scope.components.filter(c => f.componentIds.includes(c.id)) : [], states = Object.fromEntries(touched.map(c => [c.id, f.states[c.id] ?? 'degraded']));
  const { states: _, ...sent } = f, body = { ...sent, ...(touched.length ? { componentStates: statesBody(states) } : {}), subjects: f.subjects.length ? f.subjects : null }, blanks = holes.filter(b => f.title.includes(b) || f.message.includes(b));
  const run = async call => { setBusy(true); try { return (await call()).data; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return null; } finally { setBusy(false); } };
  const show = async e => { e.preventDefault(); const r = await run(() => api.post('/incidents/preview', body)); if (r) setSeen(r); };
  const create = async () => {
    const r = await run(() => api.post('/incidents', body));
    if (r) { toast.success('Incident ouvert : il sera annoncé à chaque nouveau ticket concerné'); onCreated(r.id); }
  };
  // Hidden, not removed, while it is read: what was written, and the start chosen, stay as they are
  return (
    <>
    {seen && <div className="max-w-4xl"><AnnouncePreview p={seen}>
      <button type="button" autoFocus onClick={create} disabled={busy} className={PRIMARY}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Megaphone size={13} aria-hidden="true" />}Ouvrir l'incident</button>
      <button type="button" onClick={() => setSeen(null)} disabled={busy} className={SECONDARY}>Modifier le texte</button>
    </AnnouncePreview></div>}
    <form hidden={!!seen} onSubmit={show} className={`${CARD} space-y-3 max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvel incident</h2>
      <TemplatePicker kind="incident" onPick={pick} />
      <label className="block text-xs font-medium text-ink-2">Titre<input autoFocus value={f.title} onChange={e => set('title', e.target.value)} maxLength={120} placeholder="Paiements par carte indisponibles" className={`${INPUT} mt-1 font-normal`} /></label>
      <label className="block text-xs font-medium text-ink-2">Message aux membres<textarea value={f.message} onChange={e => set('message', e.target.value)} maxLength={1500} rows={3} placeholder="Ce qui ne marche pas, et ce qu'ils peuvent faire en attendant" className={`${INPUT} mt-1 font-normal`} /></label>
      {blanks.length > 0 && <p role="status" className="text-xs text-amber-300"><span>À compléter avant d'ouvrir :</span> <span translate="no">{blanks.join(' · ')}</span></p>}
      <label className="block text-xs font-medium text-ink-2 max-w-xs">Pilote<select value={f.leadId} onChange={e => set('leadId', e.target.value)} className={`${INPUT} mt-1 font-normal`}>{staffOptions(staff, 'Non attribué').map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <details className="text-xs">
        <summary className="cursor-pointer text-ink-2 hover:text-ink-1">Limiter à des sujets, des organisations ou des services</summary>
        <div className="mt-3"><ScopeFields options={scope} value={f} onChange={setF} /></div>
      </details>
      <div className="space-y-1.5 text-xs text-ink-2">
        <label className="flex items-start gap-2 py-1"><input type="checkbox" checked={f.notifyOnResolve} onChange={e => set('notifyOnResolve', e.target.checked)} className="accent-primary shrink-0 mt-0.5" /><span>Prévenir les membres touchés quand l'incident est résolu</span></label>
        <label className="flex items-start gap-2 py-1"><input type="checkbox" checked={f.public} onChange={e => set('public', e.target.checked)} className="accent-primary shrink-0 mt-0.5" /><span>Publier sur la page de statut (titre et message seulement ; ses abonnés sont prévenus)</span></label>
      </div>
      <TouchedStates list={touched} value={states} onChange={v => set('states', v)} />
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !f.title.trim() || !f.message.trim() || blanks.length > 0} className={PRIMARY}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} aria-hidden="true" />}Voir l'aperçu</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
    </>
  );
}

function OpenCard({ inc, canManage }) {
  const lead = inc.roles?.lead;
  return (
    <article className="rounded-2xl border border-amber-500/30 bg-surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <h3 className="min-w-48 flex-1 text-base font-semibold"><Link to={`/incidents/${inc.id}`} className="text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{inc.title}</Link></h3>
        <Pill tone={TONES[inc.state] || TONES.investigating}>{INCIDENT_STATE[inc.state] || INCIDENT_STATE.investigating}</Pill>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
        <span>{`Ouvert depuis ${fmtSpan(Date.now() - new Date(inc.created_at))}`}</span>
        <span className="font-semibold text-amber-300">{`${inc.members} membre(s) touché(s)`}</span>
        <span>{`${inc.openTickets || 0} ticket(s) ouverts`}</span>
        <span>{INCIDENT_ROLES.lead} : {lead ? <span className="text-ink-1" translate="no">{lead.name}</span> : <span>Non attribué</span>}</span>
      </p>
      <div className="rounded-xl bg-overlay/4 px-3 py-2 text-sm">
        {inc.lastUpdate ? <><p className="text-xs text-ink-3">{`Dernière mise à jour · ${fmtDate(inc.lastUpdate.at)}`}</p><p className="mt-0.5 text-ink-1 whitespace-pre-wrap line-clamp-3" translate="no">{inc.lastUpdate.message}</p></>
          : <><p className="text-xs text-ink-3">Pas encore de mise à jour. Message aux membres :</p><p className="mt-0.5 text-ink-1 whitespace-pre-wrap line-clamp-3" translate="no">{inc.message}</p></>}
      </div>
      <Link to={`/incidents/${inc.id}`} className={canManage ? PRIMARY : SECONDARY}>{canManage ? 'Suivre et diffuser une mise à jour' : 'Voir le suivi'}</Link>
    </article>
  );
}

function Board({ canManage }) {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const from = useCreateFrom();
  useEffect(() => { api.get('/incidents').then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList([])); }, []);
  const open = list?.filter(i => !i.resolved_at) || [];
  const past = useMemo(() => list?.filter(i => i.resolved_at) || null, [list]);
  const columns = useMemo(() => {
    const span = i => new Date(i.resolved_at) - new Date(i.created_at);
    return [
      { id: 'title', label: 'Incident', text: i => i.title },
      { id: 'resolved', label: 'Résolu le', text: i => fmtDate(i.resolved_at), sort: i => new Date(i.resolved_at).getTime() },
      { id: 'duration', label: 'Durée', text: i => fmtSpan(span(i)), sort: span },
      { id: 'members', label: 'Membres touchés', text: i => String(i.members), sort: i => i.members },
      { id: 'tickets', label: 'Tickets', text: i => String(i.tickets), sort: i => i.tickets },
      { id: 'review', label: 'Revue', text: i => (i.reviewed ? 'Publiée' : 'À écrire'), render: i => <Pill tone={i.reviewed ? TONES.resolved : TONES.draft}>{i.reviewed ? 'Publiée' : 'À écrire'}</Pill> },
      { id: 'by', label: 'Résolu par', text: i => i.resolved_by_tag || '', off: true },
      { id: 'opened', label: 'Ouvert le', text: i => fmtDate(i.created_at), sort: i => new Date(i.created_at).getTime(), off: true },
    ];
  }, []);
  const filters = useMemo(() => [{ id: 'revue', label: 'Revue', options: [{ value: 'non', label: 'À écrire' }, { value: 'oui', label: 'Publiée' }], match: (i, v) => !!i.reviewed === (v === 'oui') }], []);
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold text-ink-1 mr-auto">Incidents</h1>
        <Link to="/incidents?vue=page-de-statut" className={SECONDARY}><Settings2 size={13} aria-hidden="true" />Page de statut</Link>
        {canManage && !from.adding && <button type="button" onClick={from.start} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel incident</button>}
      </div>
      {canManage && from.adding && <NewIncident onCreated={id => navigate(`/incidents/${id}`)} onCancel={from.stop} />}
      <section className="space-y-2" aria-label="Incidents en cours">
        <h2 className="text-sm font-semibold text-ink-1">En cours</h2>
        {!list && <Loader2 size={16} className="animate-spin text-ink-4" />}
        {list && !open.length && <p className={`${CARD} text-sm text-ink-3`}>Aucun incident en cours.</p>}
        <div className="grid gap-3 xl:grid-cols-2">{open.map(inc => <OpenCard key={inc.id} inc={inc} canManage={canManage} />)}</div>
      </section>
      {past && (
        <section className="space-y-2" aria-label="Incidents résolus">
          <h2 className="text-sm font-semibold text-ink-1">Résolus</h2>
          <DataList id="incidents" label="Incidents résolus" rows={past} columns={columns} filters={filters} href={i => `/incidents/${i.id}`} searchLabel="Chercher un incident résolu" defaultSort="resolved:desc" empty="Aucun incident résolu." />
        </section>
      )}
    </div>
  );
}

export default function Incidents() {
  const { id } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const canManage = user?.role === 'fondateur' || !!user?.permissions?.includes('manage_settings');
  // ?incident=ID: the address of the follow-up before v15.4
  const old = Number(params.get('incident'));
  if (!id && old) return <Navigate to={`/incidents/${old}`} replace />;
  if (id) return <IncidentRecord key={id} id={id} canManage={canManage} />;
  if (params.get('vue') === 'page-de-statut') return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl">
      <Link to="/incidents" className="inline-flex items-center gap-1.5 text-xs text-ink-3 hover:text-ink-1"><ArrowLeft size={12} aria-hidden="true" />Incidents</Link>
      <h1 className="text-xl font-bold text-ink-1">Page de statut</h1>
      <StatusPageSettings canManage={canManage} />
    </div>
  );
  return <Board canManage={canManage} />;
}
