import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AlertTriangle, Check, Circle, GitPullRequestArrow, Loader2, Plus, X } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import AssetLinksPanel, { ChangeImpact } from '../../components/AssetLinksPanel';
import ObjectPicker, { INPUT } from '../../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../../components/RecordPage';
import { HistoryTab } from '../../components/services/History';
import NextStep, { openField } from '../../components/services/NextStep';
import RecordLinks from '../../components/services/RecordLinks';
import { KeepAsTemplate } from '../../components/services/TemplatePicker';
import SignaturesPanel from '../../components/SignaturesPanel';
import StageTrack, { Pill } from '../../components/StageTrack';
import WindowField, { useBlockedPeriod, windowText } from '../../components/WindowField';
import { staffOptions, useStaff } from '../../hooks/useStaff';
import { CAB_DECISION, CHANGE_STATUS, RELEASE_STATUS, RISK, TONES, options } from '../../utils/changeLabels';
import { fmtDate } from '../../utils/format';
import RiskForm from './RiskForm';

// v15.4: the page of a change — its way through the approvals, its preparation, who approves it
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const NEXT = { draft: ['pending', 'cancelled'], pending: ['draft', 'cancelled'], approved: ['in_progress', 'cancelled'], refused: ['draft', 'cancelled'], in_progress: ['done', 'failed'], done: [], failed: ['draft'], cancelled: ['draft'] };
const NEXT_LABEL = { pending: 'Demander la validation', draft: 'Repasser en brouillon', cancelled: 'Annuler le changement', in_progress: 'Démarrer', done: 'Terminer', failed: 'Déclarer en échec' };
const FORWARD = ['pending', 'in_progress', 'done'];
const STEPS = [{ id: 'draft', label: 'Brouillon' }, { id: 'pending', label: 'Validation' }, { id: 'approved', label: 'Validé' }, { id: 'in_progress', label: 'En cours' }, { id: 'done', label: 'Terminé' }];
const AT = { refused: 'pending', failed: 'in_progress' };
const FROZEN = 'Figé depuis la validation.';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Tickets (those the person sees) and problems, by number, subject or person
const searchBoth = async q => {
  const [t, p] = await Promise.all([api.get('/search', { params: { q } }).catch(() => null), api.get('/problems').catch(() => null)]);
  const word = plain(q).replace(/^#/, '');
  return [
    ...(p?.data?.problems || []).filter(x => String(x.id) === word || plain(x.title).includes(word)).slice(0, 5).map(x => ({ id: `p${x.id}`, kind: 'problem', target: x.id, name: x.title, detail: 'Problème' })),
    ...(t?.data?.tickets || []).map(x => ({ id: `t${x.id}`, kind: 'ticket', target: x.id, name: `#${x.id} ${x.subject || ''}`, detail: x.owner_tag })),
  ];
};

function MyApproval({ onDecide }) {
  const [refusing, setRefusing] = useState(false);
  const [why, setWhy] = useState('');
  return (
    <section aria-label="Ma validation" className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-ink-1 mr-auto">Ta validation est demandée.</p>
        {!refusing && <><button type="button" onClick={() => onDecide('approved')} className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800">Valider</button>
          <button type="button" onClick={() => setRefusing(true)} className={SECONDARY}>Refuser</button></>}
      </div>
      {refusing && (
        <div className="space-y-2">
          <textarea autoFocus value={why} onChange={e => setWhy(e.target.value)} rows={2} maxLength={1000} aria-label="Motif du refus" placeholder="Pourquoi ? L'équipe le lira." className={INPUT} />
          <div className="flex gap-1.5"><button type="button" onClick={() => onDecide('refused', why)} className="px-3 py-2 rounded-lg text-xs font-semibold bg-red-700 text-white hover:bg-red-800">Confirmer le refus</button><button type="button" onClick={() => setRefusing(false)} className={SECONDARY}>Annuler</button></div>
        </div>
      )}
    </section>
  );
}

export default function ChangeRecord({ id, canEdit, canManage }) {
  const { user } = useAuth();
  const staff = useStaff();
  const [c, setC] = useState(null);
  const [task, setTask] = useState('');
  const [seen, setSeen] = useState(0); // the activity is read again after a change
  const period = useBlockedPeriod(failed);
  useEffect(() => { setC(null); api.get(`/changes/${id}`).then(r => setC(r.data)).catch(() => setC(false)); }, [id]);
  if (c === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!c) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Changement introuvable.</p><Link to="/changements" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;

  const url = `/changes/${id}`;
  const took = (r, ok) => { if (!r) return false; setC(r.data); setSeen(n => n + 1); if (ok) toast.success(ok); return r.data; };
  const act = async (call, ok) => { try { return took(await call, ok); } catch (err) { return failed(err); } };
  const set = k => v => act(api.patch(url, { [k]: v }), 'Enregistré');
  const edit = canEdit ? set : () => undefined;
  const frozen = ['approved', 'in_progress', 'done'].includes(c.status), choosing = canEdit && ['draft', 'refused'].includes(c.status);
  const plan = k => (frozen ? undefined : edit(k));
  const move = async s => took(await period.run(x => api.post(`${url}/status`, { status: s, ...x })), CHANGE_STATUS[s]);
  const mine = c.status === 'pending' && c.approvals.some(a => String(a.approverId) === String(user?.id) && a.decision === 'pending');
  const approved = c.approvals.filter(a => a.decision === 'approved').length;
  const conflicts = c.conflicts || [], blackouts = c.blackouts || [];

  // v19.5: the button of the next action is under the steps; the others stay at the top
  const to = canEdit && { change_ask: 'pending', change_start: 'in_progress', change_finish: 'done' }[c.next?.code];
  const FIELD = { deployPlan: ['preparation', 'changement-deploiement'], rollbackPlan: ['preparation', 'changement-retour'], risk: ['preparation', 'changement-risque'], window: [null, 'changement-creneau'], approver: ['validations', 'changement-validation'] };
  const next = canEdit ? {
    ...(to ? { [c.next.code]: [NEXT_LABEL[to], () => move(to)] } : {}),
    change_prepare: ['Compléter', () => openField(...FIELD[c.next.missing[0]])], change_window: ['Changer le créneau', () => openField(null, 'changement-creneau')],
    change_tasks: ['Voir les tâches', () => openField('taches')], change_revise: c.status === 'refused' ? ['Voir le motif', () => openField('validations')] : undefined,
    change_release: ['Voir la mise en production', `/mises-en-production/${c.next?.release?.id}`], change_problem: ['Voir le problème', `/problemes/${c.next?.problem?.id}`],
  } : {};

  const banner = (
    <>
      <StageTrack steps={STEPS} current={AT[c.status] || c.status} done={c.status === 'done'} stopped={['refused', 'failed', 'cancelled'].includes(c.status) ? CHANGE_STATUS[c.status] : null} />
      {!mine && <NextStep next={c.next} actions={next} />}
      {period.box}
      {mine && <MyApproval onDecide={(decision, comment) => act(api.post(`${url}/decide`, { decision, comment }), decision === 'approved' ? 'Validé' : 'Refusé')} />}
      {blackouts.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 text-xs text-ink-1 space-y-0.5">
          {blackouts.map(b => <p key={b.id}>{`Créneau dans une période bloquée : ${b.title}`}</p>)}
          {c.blackoutReason ? <p><span className="font-semibold">Exception :</span> <span translate="no">{c.blackoutReason}</span></p> : <p>Aucune exception expliquée : ce changement ne pourra pas être validé ni démarré.</p>}
        </div>
      )}
      {conflicts.length > 0 && (
        <section aria-label="Conflits de créneau" className="rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 text-xs text-ink-1 space-y-1">
          <h2 className="font-semibold flex items-center gap-1.5"><AlertTriangle size={13} aria-hidden="true" className="text-amber-300" />D'autres changements sont prévus en même temps</h2>
          <ul className="space-y-0.5">{conflicts.map(x => <li key={x.id}><Link to={`/changements/${x.id}`} className="underline hover:text-primary-light" translate="no">{x.title}</Link> <span className="text-ink-3">· <span>{CHANGE_STATUS[x.status]}</span> · {windowText(x.startsAt, x.endsAt)}{x.assigneeName && <> · <span translate="no">{x.assigneeName}</span></>}</span></li>)}</ul>
        </section>
      )}
    </>
  );
  const preparation = (
    <>
      <TextBlock title="Raison" value={c.reason} onSave={edit('reason')} placeholder="Pourquoi ce changement est nécessaire." />
      <TextBlock title="Description" value={c.description} onSave={edit('description')} placeholder="Ce qui change." />
      <TextBlock title="Impact" value={c.impact} onSave={edit('impact')} placeholder="Les services et les personnes touchés." />
      <ChangeImpact changeId={c.id} />
      <div id="changement-risque"><RiskForm change={c} onSave={frozen || !canEdit ? undefined : a => act(api.patch(url, { riskAnswers: a }), 'Niveau de risque proposé')} /></div>
      <TextBlock title="Risques" hint={frozen ? FROZEN : undefined} value={c.risks} onSave={plan('risks')} placeholder="Ce qui peut mal se passer." />
      <TextBlock id="changement-deploiement" title="Plan de déploiement" hint={frozen ? FROZEN : undefined} value={c.deployPlan} onSave={plan('deployPlan')} placeholder="Les étapes, dans l'ordre." />
      <TextBlock id="changement-retour" title="Plan de retour arrière" hint={frozen ? FROZEN : undefined} value={c.rollbackPlan} onSave={plan('rollbackPlan')} placeholder="Comment revenir à l'état d'avant." />
    </>
  );
  const approvals = (
    <>
      <section className={`${CARD} space-y-3`}>
        <h2 className="text-sm font-semibold text-ink-1">Personnes qui valident</h2>
        {c.approvals.length === 0 && <p className="text-sm text-ink-3">Personne pour le moment. Il en faut au moins une pour demander la validation.</p>}
        <ul className="divide-y divide-overlay/5">
          {c.approvals.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="text-ink-1" translate="no">{a.approverName}</span>
              <Pill tone={TONES[a.decision]}>{{ approved: 'Validé', refused: 'Refusé', pending: 'En attente' }[a.decision]}</Pill>
              {a.decidedAt && <time className="text-xs text-ink-3">{fmtDate(a.decidedAt)}</time>}
              {choosing && <button type="button" onClick={() => act(api.delete(`${url}/approvers/${a.id}`))} aria-label={`Retirer ${a.approverName}`} title="Retirer" className="tap ml-auto text-ink-4 hover:text-red-400"><X size={13} /></button>}
              {a.comment && <p className="basis-full text-xs text-ink-2 whitespace-pre-wrap" translate="no">{a.comment}</p>}
            </li>
          ))}
        </ul>
        {choosing && (
          <select value="" onChange={e => e.target.value && act(api.post(`${url}/approvers`, { userId: e.target.value }), 'Validation ajoutée')} id="changement-validation" aria-label="Ajouter une validation" className={`${INPUT} max-w-xs`}>
            <option value="">Ajouter une validation…</option>{staff.filter(s => !c.approvals.some(a => String(a.approverId) === String(s.user_id))).map(s => <option key={s.user_id} value={s.user_id}>{s.username}</option>)}
          </select>
        )}
      </section>
      {c.cab?.length > 0 && (
        <section className={`${CARD} space-y-2`}>
          <h2 className="text-sm font-semibold text-ink-1">Comité des changements</h2>
          {c.cab.map(d => (
            <div key={d.meetingId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Link to={`/comite/${d.meetingId}`} className="text-ink-1 hover:text-primary-light" translate="no">{d.title}</Link>
              <span className="text-xs text-ink-3">{fmtDate(d.startsAt)}</span>
              <Pill tone={TONES[d.decision] || TONES.planned}>{d.decision ? CAB_DECISION[d.decision] : 'À l\'ordre du jour'}</Pill>
              <span className="text-xs text-ink-3">{`${d.votes.for} pour, ${d.votes.against} contre, ${d.votes.reserve} réserve`}</span>
              {d.note && <p className="basis-full text-xs text-ink-2" translate="no">{d.note}</p>}
            </div>
          ))}
        </section>
      )}
      <SignaturesPanel type="change" id={Number(id)} />
    </>
  );
  const tasks = (
    <section className={`${CARD} space-y-2`}>
      {c.tasks.length === 0 && <p className="text-sm text-ink-3">Aucune tâche.</p>}
      {c.tasks.map(k => (
        <button key={k.id} type="button" disabled={!canEdit} aria-pressed={k.done} onClick={() => act(api.patch(`${url}/tasks/${k.id}`, { done: !k.done }))} className="flex items-center gap-2 text-sm text-ink-2 text-left py-1">
          {k.done ? <Check size={14} className="text-emerald-300 shrink-0" /> : <Circle size={14} className="shrink-0" />}<span className={k.done ? 'line-through text-ink-3' : ''} translate="no">{k.title}</span></button>
      ))}
      {canEdit && (
        <form className="flex gap-1.5 max-w-md" onSubmit={e => { e.preventDefault(); if (task.trim()) act(api.post(`${url}/tasks`, { title: task })).then(ok => ok && setTask('')); }}>
          <input value={task} onChange={e => setTask(e.target.value)} maxLength={200} placeholder="Nouvelle tâche" aria-label="Nouvelle tâche du changement" className={INPUT} />
          <button type="submit" disabled={!task.trim()} aria-label="Ajouter la tâche" className={PRIMARY}><Plus size={13} /></button>
        </form>
      )}
    </section>
  );
  const unlink = (kind, target, name) => canEdit && <button type="button" onClick={() => act(api.delete(`${url}/links/${kind}/${target}`), 'Lien retiré')} aria-label={`Détacher « ${name} »`} title="Détacher" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>;
  const links = (
    <section className={`${CARD} space-y-3`}>
      {canEdit && <div className="max-w-md"><ObjectPicker search={searchBoth} label="Relier un ticket ou un problème" placeholder="Relier un ticket ou un problème : numéro, sujet, personne" onPick={x => x && act(api.post(`${url}/links`, { kind: x.kind, targetId: x.target }), x.kind === 'ticket' ? 'Ticket relié' : 'Problème relié')} /></div>}
      {c.tickets.length + c.problems.length === 0 && <p className="text-sm text-ink-3">Aucun ticket ni problème relié.</p>}
      <ul className="divide-y divide-overlay/5">
        {c.problems.map(p => <li key={`p${p.id}`} className="flex items-center gap-3 py-2 text-sm"><Link to={`/problemes/${p.id}`} className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light" translate="no">{p.title}</Link><span className="text-xs text-ink-3">Problème</span>{unlink('problem', p.id, p.title)}</li>)}
        {c.tickets.map(t => <li key={`t${t.id}`} className="flex items-center gap-3 py-2 text-sm"><Link to={`/tickets/${t.id}`} className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light" translate="no">{`#${t.id} ${t.subject || ''}`}</Link><span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>{unlink('ticket', t.id, `#${t.id}`)}</li>)}
      </ul>
    </section>
  );
  return (
    <RecordPage list="/changements" listLabel="Changements" icon={GitPullRequestArrow} title={c.title} onTitle={edit('title')} badge={<Pill tone={TONES[c.status]}>{CHANGE_STATUS[c.status]}</Pill>}
      subtitle={`Changement #${c.id} · créé le ${fmtDate(c.createdAt)}`}
      actions={canEdit && NEXT[c.status].filter(s => s !== to).map(s => <button key={s} type="button" onClick={() => move(s)} className={FORWARD.includes(s) ? PRIMARY : SECONDARY}>{NEXT_LABEL[s]}</button>)}
      banner={banner}
      tabs={[
        { id: 'preparation', label: 'Préparation', content: preparation },
        { id: 'validations', label: 'Validations', count: c.approvals.length, content: approvals },
        { id: 'taches', label: 'Tâches', count: c.tasks.filter(k => !k.done).length, content: tasks },
        { id: 'liens', label: 'Tickets et problèmes', count: c.tickets.length + c.problems.length, content: links },
        { id: 'activite', label: 'Activité', content: <HistoryTab type="change" id={id} seen={seen} /> },
      ]}
      side={<>
        <div id="changement-creneau"><WindowField startsAt={c.startsAt} endsAt={c.endsAt} onSave={canEdit ? async v => took(await period.run(x => api.patch(url, { ...v, ...x })), 'Enregistré') : undefined} /></div>
        <Property label="Niveau de risque" value={c.risk} options={options(RISK)} onChange={plan('risk')} />
        <Property label="Responsable" value={c.assigneeId} options={staffOptions(staff, 'Non attribué')} onChange={canEdit ? v => set('assigneeId')(v || null) : undefined} />
        <Property label="Validations">{`${approved} sur ${c.approvals.length}`}</Property>
        {c.release && <Property label="Mise en production"><Link to={`/mises-en-production/${c.release.id}`} className="text-primary-light hover:underline" translate="no">{c.release.title}</Link> <span className="text-ink-3">· <span>{RELEASE_STATUS[c.release.status]}</span></span></Property>}
        <AssetLinksPanel type="change" targetId={c.id} panelCard="pt-3 border-t border-overlay/6" canEdit={canEdit} />
        <RecordLinks type="change" id={c.id} seen={seen} create={['draft', 'pending', 'approved'].includes(c.status) ? [...(canEdit && !c.release ? [['Créer une mise en production', `/mises-en-production?nouveau=1&changement=${id}`]] : []), ...(canManage ? [['Annoncer une maintenance', `/incidents?vue=page-de-statut&changement=${id}`]] : [])] : []} />
        {canManage && <KeepAsTemplate kind="change" id={id} name={c.title} />}
      </>} />
  );
}
