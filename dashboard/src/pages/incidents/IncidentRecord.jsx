import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, ClipboardCheck, Eye, Link2, Loader2, Megaphone, Pencil, Send, Unlink, UserRound, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import IncidentReview from '../../components/IncidentReview';
import ObjectPicker, { INPUT } from '../../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../../components/RecordPage';
import AnnouncePreview from '../../components/services/AnnouncePreview';
import { HistoryTab } from '../../components/services/History';
import NextStep, { openField } from '../../components/services/NextStep';
import TouchedStates, { proposed, statesBody } from '../../components/status/TouchedStates';
import RecordLinks from '../../components/services/RecordLinks';
import { KeepAsTemplate } from '../../components/services/TemplatePicker';
import StageTrack, { Pill } from '../../components/StageTrack';
import { staffOptions, useStaff } from '../../hooks/useStaff';
import { INCIDENT_ROLES, INCIDENT_STATE, TONES, options } from '../../utils/changeLabels';
import { fmtDate, fmtSpan } from '../../utils/format';
import ScopeFields, { useScopeOptions } from './IncidentScope';

// v15.4: the page of an incident — an update given at once, one timeline for everything, named roles
// v19.5: what to do next, the message read before it leaves, the problem and the changes it is linked to
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const OPEN_STATES = ['investigating', 'identified', 'monitoring'];
const STEPS = options(INCIDENT_STATE).map(o => ({ id: o.value, label: o.label }));
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const searchTickets = q => api.get('/search', { params: { q } }).then(r => (r.data?.tickets || []).map(t => ({ id: t.id, name: `#${t.id} ${t.subject || ''}`, detail: t.owner_tag })));

const ICONS = { opened: Megaphone, update: Send, state: ArrowRight, edited: Pencil, linked: Link2, unlinked: Unlink, resolved: CheckCircle2, role: UserRound, action: ClipboardCheck, action_done: Check, record_linked: Link2, record_unlinked: Unlink };
const RELATION = { problem: 'Problème à l\'origine', cause: 'Changement qui l\'a causé', fix: 'Changement qui le corrige' };
const ICON_TONE = { opened: TONES.investigating, update: TONES.in_progress, resolved: TONES.resolved, action_done: TONES.resolved, state: TONES.identified };
function What({ u }) {
  const p = u.propagated || {};
  switch (u.kind) {
    case 'opened': return 'Incident ouvert';
    case 'state': return <><span>État :</span> <span>{INCIDENT_STATE[u.state] || u.state}</span></>;
    case 'edited': return 'Incident modifié';
    case 'linked': return u.ticketId ? <Link to={`/tickets/${u.ticketId}`} className="hover:text-primary-light">{`Ticket #${u.ticketId} lié`}</Link> : `${u.message} ticket(s) ouverts concernés liés`;
    case 'unlinked': return `Ticket #${u.ticketId} retiré`;
    case 'resolved': return `Incident résolu · ${p.members || 0} membre(s) prévenu(s)`;
    case 'role': return <><span>{INCIDENT_ROLES[p.role] || p.role}</span> : {p.name ? <span translate="no">{p.name}</span> : <span>Non attribué</span>}</>;
    case 'record_linked': return <><span>{RELATION[p.relation]}</span> : <Link to={`${p.type === 'problem' ? '/problemes' : '/changements'}/${p.id}`} className="hover:text-primary-light" translate="no">{u.message}</Link></>;
    case 'record_unlinked': return <><span>Lien retiré</span> : <span translate="no">{u.message || `#${p.id}`}</span></>;
    case 'action': return <span>Action décidée</span>;
    case 'action_done': return <span>Action faite</span>;
    default: return `Mise à jour · ${p.tickets || 0} ticket(s), ${p.members || 0} demandeur(s)${u.public ? `, page de statut (${p.subscribers || 0} abonné(s))` : ''}`;
  }
}
function Timeline({ updates }) {
  const [short, setShort] = useState(false);
  // « L'essentiel »: without the tickets linked one by one nor the settings changed
  const list = short ? updates.filter(u => !['linked', 'unlinked', 'edited'].includes(u.kind)) : updates;
  return (
    <section aria-label="Chronologie" className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-ink-1 mr-auto">Chronologie</h2>
        <button type="button" aria-pressed={short} onClick={() => setShort(s => !s)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${short ? 'border-primary/40 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>L'essentiel seulement</button></div>
      <ol>
        {list.map((u, i) => {
          const Icon = ICONS[u.kind] || Send, told = u.message && !['linked', 'edited', 'record_linked', 'record_unlinked'].includes(u.kind);
          return (
            <li key={u.id} className="relative flex gap-3 pb-4 last:pb-0 text-sm">
              {i < list.length - 1 && <span aria-hidden="true" className="absolute left-3 top-6 bottom-0 w-px bg-overlay/10" />}
              <span aria-hidden="true" className={`w-6 h-6 rounded-full border inline-flex items-center justify-center shrink-0 ${ICON_TONE[u.kind] || TONES.draft}`}><Icon size={12} /></span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className="font-medium text-ink-1"><What u={u} /></span>{u.kind === 'update' && u.state && <Pill tone={TONES[u.state]}>{INCIDENT_STATE[u.state]}</Pill>}</p>
                {told && <p className={`whitespace-pre-wrap wrap-anywhere text-ink-2 ${u.kind === 'update' ? 'rounded-xl bg-overlay/4 px-3 py-2' : ''}`} translate="no">{u.message}</p>}
                <p className="text-xs text-ink-3"><time>{fmtDate(u.createdAt)}</time>{(u.authorTag || (u.kind.startsWith('action') && u.propagated?.name)) && <> · <span translate="no">{u.authorTag || u.propagated.name}</span></>}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// v19.5: the text is read as people will receive it before it leaves; it is asked again once changed
function usePreview(url) {
  const [seen, setSeen] = useState(null);
  const [busy, setBusy] = useState(false);
  const show = async body => { setBusy(true); try { setSeen((await api.post(url, body)).data); } catch (err) { failed(err); } finally { setBusy(false); } };
  const send = async call => { setBusy(true); try { return await call(); } finally { setBusy(false); } };
  return { seen, busy, show, send, close: () => setSeen(null) };
}

// Everywhere it can go; what is ticked can be taken off
function Composer({ d, onPost }) {
  const [f, setF] = useState({ message: '', state: d.state, toTickets: true, toStatusPage: !!d.public, states: proposed(d.componentStates || []) });
  const p = usePreview(`/incidents/${d.id}/preview`);
  const onPage = f.toStatusPage && !!d.public, { states, ...rest } = f;
  const body = { ...rest, toStatusPage: onPage, ...(onPage && d.componentStates?.length ? { componentStates: statesBody(states) } : {}) };
  const show = () => { if (f.message.trim() && !p.busy) p.show({ kind: 'update', ...body }); };
  const post = () => p.send(async () => { if (await onPost(body)) { p.close(); setF(x => ({ ...x, message: '' })); } });
  if (p.seen) return (
    <AnnouncePreview p={p.seen}>
      <button type="button" autoFocus onClick={post} disabled={p.busy} className={PRIMARY}>{p.busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} aria-hidden="true" />}Diffuser</button>
      <button type="button" onClick={p.close} disabled={p.busy} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier le texte</button>
    </AnnouncePreview>
  );
  return (
    <section aria-label="Diffuser une mise à jour" className={`${CARD} border-primary/25! space-y-3`}>
      <h2 className="text-sm font-semibold text-ink-1">Diffuser une mise à jour</h2>
      <textarea id="incident-mise-a-jour" value={f.message} onChange={e => setF(x => ({ ...x, message: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); show(); } }} maxLength={1500} rows={3} aria-label="Texte de la mise à jour"
        placeholder="Ce qui a changé, ce que les demandeurs peuvent faire en attendant" className={`${INPUT} text-sm!`} />
      <fieldset className="flex flex-wrap items-center gap-1.5">
        <legend className="sr-only">État de l'incident</legend>
        {OPEN_STATES.map(s => (
          <label key={s} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${f.state === s ? TONES[s] : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>
            <input type="radio" name="etat-incident" checked={f.state === s} onChange={() => setF(x => ({ ...x, state: s }))} className="accent-primary" />{INCIDENT_STATE[s]}
          </label>
        ))}
      </fieldset>
      {onPage && <TouchedStates list={d.componentStates || []} value={states} onChange={v => setF(x => ({ ...x, states: v }))} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1 text-xs text-ink-2 mr-auto">
          <label className="flex items-start gap-1.5 py-1"><input type="checkbox" checked={f.toTickets} onChange={e => setF(x => ({ ...x, toTickets: e.target.checked }))} className="accent-primary shrink-0 mt-0.5" /><span>{`Répondre sur les ${d.openTickets} ticket(s) ouverts liés (les demandeurs sont prévenus)`}</span></label>
          {d.public ? <label className="flex items-start gap-1.5 py-1"><input type="checkbox" checked={f.toStatusPage} onChange={e => setF(x => ({ ...x, toStatusPage: e.target.checked }))} className="accent-primary shrink-0 mt-0.5" /><span>Publier sur la page de statut (ses abonnés sont prévenus)</span></label>
            : <p className="text-ink-3">Non publié sur la page de statut</p>}
        </div>
        <button type="button" onClick={show} disabled={p.busy || !f.message.trim()} title="Ctrl + Entrée" className={PRIMARY}>{p.busy ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} aria-hidden="true" />}Voir l'aperçu</button>
      </div>
    </section>
  );
}

function Resolve({ d, onResolve, onCancel }) {
  const [message, setMessage] = useState('');
  const touched = d.public ? d.componentStates || [] : [], [states, setStates] = useState(() => proposed(touched, true));
  const p = usePreview(`/incidents/${d.id}/preview`), body = { message, ...(touched.length ? { componentStates: statesBody(states) } : {}) };
  if (p.seen) return (
    <AnnouncePreview p={p.seen}>
      <button type="button" autoFocus disabled={p.busy} onClick={() => p.send(() => onResolve(body))} className={PRIMARY}><Check size={13} aria-hidden="true" />Marquer comme résolu</button>
      <button type="button" onClick={p.close} disabled={p.busy} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier le texte</button>
    </AnnouncePreview>
  );
  return (
    <section aria-label="Résoudre l'incident" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2">
      <h2 className="text-sm font-semibold text-emerald-300">Résoudre l'incident</h2>
      <p className="text-xs text-ink-2">{d.notify_on_resolve ? `Les ${d.members} membre(s) touché(s) seront prévenus.` : 'Les membres ne seront pas prévenus'}</p>
      <textarea autoFocus value={message} onChange={e => setMessage(e.target.value)} rows={2} maxLength={1500} aria-label="Message de résolution" placeholder="Message de résolution (optionnel)" className={INPUT} />
      <TouchedStates end list={touched} value={states} onChange={setStates} />
      <div className="flex gap-1.5"><button type="button" disabled={p.busy} onClick={() => p.show({ kind: 'resolve', ...body })} className={PRIMARY}><Eye size={13} aria-hidden="true" />Voir l'aperçu</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </section>
  );
}

function Announce({ d, edit, patch }) {
  const [scope, setScope] = useState(null);
  const opts = useScopeOptions(!!scope);
  const names = d.scope || {};
  const touched = d.componentStates || [], [states, setStates] = useState(null), given = states || proposed(touched);
  const lines = [['Sujets', d.subjects], ['Organisations', names.organizations], ['Services', names.services], ['Composants', names.components]].filter(([, l]) => l?.length);
  return (
    <>
      <TextBlock title="Message aux membres" hint="Envoyé à chaque nouveau ticket concerné, tant que l'incident est ouvert." max={1500} required value={d.message} onSave={edit ? v => patch({ message: v }) : undefined} />
      <section className={`${CARD} space-y-3`}>
        <div className="flex items-center gap-2"><h2 className="text-sm font-semibold text-ink-1 mr-auto">Ce qui est touché</h2>
          {edit && !scope && <button type="button" onClick={() => setScope({ subjects: d.subjects || [], organizationIds: d.organization_ids || [], serviceIds: d.service_ids || [], componentIds: d.component_ids || [] })} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier</button>}</div>
        {scope ? (
          <>
            <ScopeFields options={opts} value={scope} onChange={setScope} />
            <div className="flex gap-1.5"><button type="button" onClick={async () => { if (await patch({ ...scope, subjects: scope.subjects.length ? scope.subjects : null })) setScope(null); }} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setScope(null)} className={SECONDARY}>Annuler</button></div>
          </>
        ) : lines.length ? <dl className="space-y-1 text-sm">{lines.map(([l, v]) => <div key={l} className="flex gap-3"><dt className="w-28 shrink-0 text-ink-3">{l}</dt><dd className="min-w-0 text-ink-1" translate="no">{v.join(', ')}</dd></div>)}</dl>
          : <p className="text-sm text-ink-3">Tous les tickets.</p>}
      </section>
      {edit && d.public && !scope && touched.length > 0 && <section className={`${CARD} space-y-3`}>
        <TouchedStates list={touched} value={given} onChange={setStates} />
        {states && <div className="flex gap-1.5"><button type="button" onClick={async () => { if (await patch({ componentStates: Object.fromEntries(touched.filter(c => states[c.id] || c.hold).map(c => [c.id, states[c.id] || 'operational'])) })) setStates(null); }} className={PRIMARY}>Enregistrer les états</button><button type="button" onClick={() => setStates(null)} className={SECONDARY}>Annuler</button></div>}
      </section>}
      <section className={`${CARD} space-y-2 text-sm text-ink-2`}>
        <label className="flex items-start gap-2 py-1"><input type="checkbox" checked={!!d.notify_on_resolve} disabled={!edit} onChange={e => patch({ notifyOnResolve: e.target.checked })} className="accent-primary shrink-0 mt-1" /><span>Prévenir les membres touchés quand l'incident est résolu</span></label>
        <label className="flex items-start gap-2 py-1"><input type="checkbox" checked={!!d.public} disabled={!edit} onChange={e => patch({ public: e.target.checked })} className="accent-primary shrink-0 mt-1" /><span>Publier sur la page de statut (titre et message seulement ; ses abonnés sont prévenus)</span></label>
      </section>
    </>
  );
}

export default function IncidentRecord({ id, canManage }) {
  const staff = useStaff();
  const [d, setD] = useState(null);
  const [resolving, setResolving] = useState(false);
  const [seen, setSeen] = useState(0); // the history and the links are read again after a change
  const load = () => api.get(`/incidents/${id}`).then(r => { setD(r.data); setSeen(n => n + 1); }).catch(() => setD(false));
  useEffect(() => { setD(null); load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (d === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!d) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Incident introuvable.</p><Link to="/incidents" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const url = `/incidents/${id}`, open = !d.resolved_at, edit = open && canManage, state = open ? d.state : 'resolved';
  const run = async (call, ok) => { try { const r = await call; toast.success(typeof ok === 'function' ? ok(r.data) : ok); await load(); return true; } catch (err) { return failed(err); } };
  const patch = body => run(api.patch(url, body), 'Enregistré');
  const resolve = async body => { const ok = await run(api.post(`${url}/resolve`, body), r => `Incident résolu${r.notified ? ` · ${r.notified} membre(s) prévenu(s)` : ''}`); if (ok) setResolving(false); return ok; };
  const roles = d.roles || {};
  const write = () => openField('suivi', 'incident-mise-a-jour');
  const next = canManage ? {
    incident_silent: ['Écrire une mise à jour', write], incident_lead: ['Choisir', () => openField(null, 'incident-pilote')], incident_identify: ['Écrire une mise à jour', write], incident_monitor: ['Écrire une mise à jour', write],
    incident_resolve: ['Vérifié, résoudre', () => setResolving(true)], incident_review: ['Ouvrir la revue', () => openField('revue')], incident_actions: ['Voir les actions', () => openField('revue')],
  } : {};
  const LINKS = [['Créer un problème', `/problemes?nouveau=1&incident=${id}`], ['Préparer un changement', `/changements?nouveau=1&incident=${id}`]];
  const follow = (
    <>
      {edit && <Composer key={d.state} d={d} onPost={body => run(api.post(`${url}/updates`, body), r => `Mise à jour diffusée · ${r.tickets} ticket(s), ${r.members} demandeur(s)`)} />}
      <Timeline updates={d.updates || []} />
    </>
  );
  const tickets = (
    <section aria-label="Tickets liés" className={`${CARD} space-y-3`}>
      {edit && (
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex-1 min-w-56 max-w-md"><ObjectPicker search={searchTickets} label="Lier un ticket" placeholder="Lier un ticket : numéro, sujet ou personne" onPick={t => t && run(api.post(`${url}/tickets`, { ticketId: t.id }), 'Ticket lié')} /></div>
          <button type="button" onClick={() => run(api.post(`${url}/link-matching`), r => `${r.linked} ticket(s) lié(s)`)} title="Les tickets ouverts des sujets, organisations et services de l'incident" className={SECONDARY}><Link2 size={12} aria-hidden="true" />Lier les tickets ouverts concernés</button>
        </div>
      )}
      {d.linked.length === 0 && <p className="text-sm text-ink-3">Aucun ticket lié.</p>}
      <ul className="divide-y divide-overlay/5">
        {d.linked.map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <Link to={`/tickets/${t.id}`} className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light" translate="no">{`#${t.id} ${t.subject || ''}`}</Link>
            {t.source === 'manual' && <span className="hidden sm:inline text-xs text-ink-3">lié à la main</span>}
            <span className="text-xs text-ink-3 truncate max-w-32" translate="no">{t.owner_tag}</span>
            <span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
            {edit && <button type="button" onClick={() => run(api.delete(`${url}/tickets/${t.id}`), 'Ticket retiré')} aria-label={`Retirer le ticket #${t.id} de l'incident`} title="Retirer" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
          </li>
        ))}
      </ul>
      {d.hidden > 0 && <p className="text-xs text-ink-3">{`${d.hidden} autre(s) ticket(s) que tu ne vois pas`}</p>}
    </section>
  );
  return (
    <RecordPage list="/incidents" listLabel="Incidents" icon={Megaphone} title={d.title} onTitle={edit ? v => patch({ title: v }) : undefined} maxTitle={120} badge={<Pill tone={TONES[state]}>{INCIDENT_STATE[state]}</Pill>}
      subtitle={open ? `Ouvert depuis ${fmtSpan(Date.now() - new Date(d.created_at))}` : `Résolu en ${fmtSpan(new Date(d.resolved_at) - new Date(d.created_at))}`}
      actions={edit && !resolving && <button type="button" onClick={() => setResolving(true)} className={PRIMARY}><Check size={13} aria-hidden="true" />Résoudre</button>}
      banner={<><StageTrack steps={STEPS} current={state} done={!open} />{!resolving && <NextStep next={d.next} actions={next} />}{resolving && <Resolve d={d} onResolve={resolve} onCancel={() => setResolving(false)} />}</>}
      tabs={[
        ...(open ? [] : [{ id: 'revue', label: 'Revue', content: <div className={CARD}><IncidentReview inc={d} canManage={canManage} onChange={load} /></div> }]),
        { id: 'suivi', label: 'Mises à jour', content: follow },
        { id: 'tickets', label: 'Tickets touchés', count: d.tickets, content: tickets },
        { id: 'annonce', label: 'Annonce', content: <Announce d={d} edit={edit} patch={patch} /> },
        { id: 'activite', label: 'Activité', content: <HistoryTab type="incident" id={id} seen={seen} /> },
      ]}
      side={<>
        <Property label="État" value={state} options={options(INCIDENT_STATE).filter(o => open === (o.value !== 'resolved'))} onChange={edit ? v => patch({ state: v }) : undefined} />
        <div role="group" aria-label="Rôles" className="space-y-3 py-3 border-y border-overlay/6">
          {Object.entries(INCIDENT_ROLES).map(([k, l]) => (edit
            ? <Property key={k} id={k === 'lead' ? 'incident-pilote' : undefined} label={l} value={roles[k]?.userId} options={staffOptions(staff, 'Non attribué')} onChange={v => run(api.put(`${url}/roles/${k}`, { userId: v || null }), 'Enregistré')} />
            : <Property key={k} label={l}>{roles[k] ? <span translate="no">{roles[k].name}</span> : '—'}</Property>))}
        </div>
        <Property label="Membres touchés">{String(d.members)}</Property>
        <Property label="Tickets ouverts">{`${d.openTickets} sur ${d.tickets}`}</Property>
        <Property label="Ouvert par"><span translate="no">{d.created_by_tag}</span></Property>
        <Property label="Ouvert le">{fmtDate(d.created_at)}</Property>
        {!open && <Property label="Résolu le">{fmtDate(d.resolved_at)}</Property>}
        <Property label="Page de statut">{d.public ? 'Publié' : 'Non publié'}</Property>
        <RecordLinks type="incident" id={d.id} seen={seen} canLink={canManage} create={canManage ? LINKS : []} onChange={load} />
        {canManage && <KeepAsTemplate kind="incident" id={id} name={d.title} />}
      </>} />
  );
}
