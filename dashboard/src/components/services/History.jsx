import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { CAB_DECISION, CHANGE_STATUS, INCIDENT_ROLES, INCIDENT_STATE, MEETING_STATUS, RELEASE_STATUS } from '../../utils/changeLabels';
import { fmtDay, fmtTime } from '../../utils/format';
import { KINDS, pathOf } from '../../utils/serviceKinds';
import { SECONDARY } from '../RecordPage';

// v19.5 (utils/serviceLinks.js history): who did what, day by day, in the words of the pages
const FIELDS = {
  title: 'Titre', description: 'Description', symptoms: 'Symptômes', cause: 'Cause', workaround: 'Contournement', solution: 'Solution', status: 'Statut', assigneeId: 'Responsable', assignee_id: 'Responsable', teamId: 'Équipe', team_id: 'Équipe',
  reason: 'Raison', impact: 'Impact', risk: 'Niveau de risque', risks: 'Risques', riskAnswers: 'Niveau de risque', risk_answers: 'Niveau de risque', deployPlan: 'Plan de déploiement', deploy_plan: 'Plan de déploiement', rollbackPlan: 'Plan de retour arrière', rollback_plan: 'Plan de retour arrière',
  startsAt: 'Créneau', starts_at: 'Créneau', endsAt: 'Créneau', ends_at: 'Créneau', blackoutReason: 'Exception', blackout_reason: 'Exception', review: 'Bilan', notes: 'Compte rendu', approvers: 'Personnes qui valident',
};
const RELATION = { problem: 'Problème à l\'origine', cause: 'Changement qui l\'a causé', fix: 'Changement qui le corrige' };
const TITLE = {
  problem_create: 'Problème créé', problem_update: 'Problème modifié', problem_resolve: 'Problème résolu',
  change_create: 'Changement créé', change_update: 'Changement modifié', change_status: 'Statut du changement', change_link: 'Changement relié',
  release_create: 'Mise en production créée', release_update: 'Mise en production modifiée', release_status: 'Étape de mise en production', release_change_add: 'Changement ajouté',
  cab_meeting: 'Réunion du comité des changements', cab_decision: 'Décision du comité',
  incident_opened: 'Incident ouvert', incident_state: 'État de l\'incident', incident_update: 'Mise à jour diffusée', incident_edited: 'Incident modifié', incident_role: 'Rôle attribué', incident_resolved: 'Incident résolu', incident_record_linked: 'Fiche reliée', incident_record_unlinked: 'Lien retiré',
};
const titleOf = e => (e.action === 'change_approval' ? (e.detail.decision === 'refused' ? 'Validation refusée' : 'Validation donnée') : TITLE[e.action] || e.action);

function Detail({ e }) {
  const d = e.detail || {}, words = { incident: INCIDENT_STATE, change: CHANGE_STATUS, release: RELEASE_STATUS, meeting: MEETING_STATUS }[e.type] || {};
  const fields = [...new Set((d.fields || []).map(f => FIELDS[f]).filter(Boolean))];
  return (
    <>
      {d.to && words[d.to] && !['incident_opened', 'incident_resolved'].includes(e.action) && <p className="text-xs text-ink-2">{d.from && words[d.from] && <><span>{words[d.from]}</span> <span aria-hidden="true">→</span><span className="sr-only"> puis </span> </>}<span className="font-medium text-ink-1">{words[d.to]}</span></p>}
      {e.action === 'cab_decision' && <p className="text-xs text-ink-2">{CAB_DECISION[d.decision]}</p>}
      {fields.length > 0 && <p className="text-xs text-ink-3">{fields.map((f, i) => <React.Fragment key={f}>{i > 0 && ', '}<span>{f}</span></React.Fragment>)}</p>}
      {d.role && <p className="text-xs text-ink-2"><span>{INCIDENT_ROLES[d.role]}</span> : {d.name ? <span translate="no">{d.name}</span> : <span>Non attribué</span>}</p>}
      {d.linked && <p className="text-xs text-ink-2"><span>{RELATION[d.linked.relation]}</span> : <Link to={pathOf(d.linked)} className="inline-block py-1 text-primary-light hover:underline" translate="no">{d.text || `#${d.linked.id}`}</Link></p>}
      {(d.text || d.note) && !d.linked && <p className="text-xs text-ink-2 whitespace-pre-wrap wrap-anywhere line-clamp-4" translate="no">{d.text || d.note}</p>}
    </>
  );
}

// own: the record whose page this is — its own lines do not repeat its name
export function HistoryList({ events, own }) {
  const days = [];
  for (const e of events) { const day = new Date(e.at).toDateString(); if (days.at(-1)?.day !== day) days.push({ day, at: e.at, list: [] }); days.at(-1).list.push(e); }
  return (
    <div className="space-y-4">
      {days.map(d => (
        <section key={d.day} aria-label={fmtDay(d.at, { dateStyle: 'full' })} className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-3 first-letter:uppercase"><time>{fmtDay(d.at, { dateStyle: 'full' })}</time></h3>
          <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
            {d.list.map(e => {
              const K = KINDS[e.type], mine = own && own.type === e.type && own.id === e.objectId;
              return (
                <li key={e.id} className="flex gap-3 px-4 py-2.5">
                  <K.icon size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm"><span className="font-medium text-ink-1">{titleOf(e)}</span>
                      {!mine && <Link to={pathOf({ type: e.type, id: e.objectId })} className="inline-block py-1 -my-1 text-xs text-primary-light hover:underline wrap-anywhere" translate="no">{e.title}</Link>}</p>
                    <Detail e={e} />
                  </div>
                  <p className="shrink-0 text-right text-xs text-ink-3"><time className="block tabular-nums">{fmtTime(e.at)}</time><span className="block max-w-28 truncate" translate="no">{e.actor}</span></p>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

const STEP = 60;
function useHistory(params, seen = 0) {
  const [limit, setLimit] = useState(STEP), [data, setData] = useState(null);
  const key = JSON.stringify(params);
  useEffect(() => { setLimit(STEP); }, [key]);
  useEffect(() => { let on = true; api.get('/services/history', { params: { ...JSON.parse(key), limit } }).then(r => on && setData(Array.isArray(r.data?.events) ? r.data : { events: [] })).catch(() => on && setData(false)); return () => { on = false; }; }, [key, limit, seen]);
  return [data, () => setLimit(n => n + STEP)];
}
function Body({ data, more, own }) {
  if (data === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!data || !data.events.length) return <p className="text-sm text-ink-3">{data ? 'Rien pour le moment.' : 'Indisponible.'}</p>;
  return <><HistoryList events={data.events} own={own} />{data.more && <button type="button" onClick={more} className={SECONDARY}>Voir plus</button>}</>;
}

// The tab « Activité » of a record: its own history, or with that of the records linked to it
export function HistoryTab({ type, id, seen }) {
  const [linked, setLinked] = useState(false);
  const [data, more] = useHistory({ of: type, id, ...(linked ? { linked: 1 } : {}) }, seen);
  return (
    <>
      <div role="group" aria-label="Historique affiché" className="inline-flex rounded-lg border border-overlay/8 p-0.5">
        {[[false, 'Cette fiche'], [true, 'Avec les fiches reliées']].map(([v, l]) => <button key={l} type="button" aria-pressed={linked === v} onClick={() => setLinked(v)} className={`px-2.5 py-1.5 rounded-md text-xs ${linked === v ? 'bg-primary/15 text-ink-1 font-medium' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>)}
      </div>
      <Body data={data} more={more} own={{ type, id: Number(id) }} />
    </>
  );
}
export function SpaceHistory({ type }) {
  const [data, more] = useHistory(type ? { type } : {});
  return <Body data={data} more={more} />;
}
