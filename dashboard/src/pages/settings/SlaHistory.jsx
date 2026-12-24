import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { translateText } from '../../i18n';
import DataList, { eachRow } from '../../components/DataList';
import { PRIMARY } from '../../components/RecordPage';
import { fmtMinutes } from '../../components/SlaBadge';
import { FIELD, OBJECTIVE, PILL } from '../../components/sla/shared';

// Réglages → SLA et horaires → Historique (v19.0, utils/slaBoard.js): every limit missed and every
// escalation, the most recent first; a miss can be justified, as from its ticket
const DONE = { notify: 'Équipe prévenue', priority: 'Priorité montée', channelPost: 'Alerte publiée', team: 'Équipe changée', follower: 'Observateur ajouté' };
const what = r => (r.kind === 'escalation' ? 'Escalade' : 'Dépassement');
const how = r => (r.kind === 'escalation' ? [`à ${r.percent} % du délai`, ...(r.result === 'failed' ? ['Échec'] : r.done.length ? r.done.map(d => DONE[d] || d) : ['Rien à changer sur ce ticket'])]
  : r.lateMinutes === null || r.lateMinutes === undefined ? ['Retard inconnu'] : [r.running ? `${fmtMinutes(r.lateMinutes)} de retard, en cours` : `${fmtMinutes(r.lateMinutes)} de retard`]);
const COLUMNS = [
  { id: 'what', label: 'Quoi', sort: false, text: r => `${translateText(what(r))} · ${translateText(OBJECTIVE[r.objective])}`, render: r => <><span>{OBJECTIVE[r.objective]}</span>{' '}<span className={`${PILL} ${r.kind === 'escalation' ? 'bg-amber-500/10 text-amber-400' : 'bg-red-500/10 text-red-400'}`}>{what(r)}</span></> },
  { id: 'at', label: 'Quand', sort: false, text: r => fmtDate(r.at), render: r => <time>{fmtDate(r.at)}</time> },
  { id: 'ticket', label: 'Ticket', sort: false, text: r => `#${r.ticketId} ${r.subject || ''}`.trim(), render: r => <><Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">{`#${r.ticketId}`}</Link>{r.subject && <>{' '}<span translate="no" className="wrap-anywhere">{r.subject}</span></>}</> },
  { id: 'policy', label: 'Objectif ou équipe', sort: false, text: r => (r.objective === 'ola' ? r.team : r.policy) || '', render: r => { const n = r.objective === 'ola' ? r.team : r.policy; return n && <span translate="no" className="wrap-anywhere">{n}</span>; } },
  { id: 'how', label: 'Détail', sort: false, text: r => how(r).map(translateText).join(' · '), render: r => how(r).map((t, i) => <React.Fragment key={i}>{i > 0 && ' · '}<span>{t}</span></React.Fragment>) },
  { id: 'why', label: 'Justification', sort: false, text: r => [r.justification, r.justifiedBy].filter(Boolean).join(' · '), render: r => r.justified && <><span className={`${PILL} bg-overlay/6 text-ink-2`}>Justifié</span>{r.justification && <>{' '}<span translate="no" className="wrap-anywhere">{r.justification}</span></>}</> },
];
const REMOTE = { key: 'slahistory', load: ({ q, filters, limit, offset }) => api.get('/sla/history', { params: { q, ...filters, limit, offset } }).then(r => r.data) };

function Reason({ go, close }) {
  const [text, setText] = useState('');
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (text.trim().length >= 3) go(text.trim()); }}>
      <label className="block space-y-1"><span className="block text-xs text-ink-3">Motif du dépassement</span><textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={500} className={`${FIELD} w-full`} /></label>
      <p className="text-xs text-ink-3">Un dépassement justifié ne compte pas contre l'équipe.</p>
      <div className="flex gap-1.5"><button type="submit" disabled={text.trim().length < 3} className={PRIMARY}>Justifier</button><button type="button" onClick={close} className="px-3 py-2 text-xs text-ink-3 hover:text-ink-1">Annuler</button></div>
    </form>
  );
}
const url = r => `/tickets/${r.ticketId}/sla/events/${r.eventId}/justification`;
const misses = (rows, keep) => { const list = rows.filter(r => r.kind === 'breach' && keep(r)); if (!list.length) toast.error('Aucun dépassement concerné dans la sélection'); return list; };
const ACTIONS = [
  { id: 'justify', label: 'Justifier', render: (go, close) => <Reason go={go} close={close} />, run: async (rows, reason) => { const l = misses(rows, () => true); if (l.length) await eachRow(l, r => api.put(url(r), { reason })); } },
  { id: 'withdraw', label: 'Retirer la justification', run: async rows => { const l = misses(rows, r => r.justified); if (l.length) await eachRow(l, r => api.delete(url(r))); } },
];

export default function SlaHistory() {
  const [names, setNames] = useState([]);
  useEffect(() => {
    Promise.all([api.get('/sla-policies').then(r => r.data.policies || []).catch(() => []), api.get('/teams').then(r => (Array.isArray(r.data) ? r.data : [])).catch(() => [])])
      .then(([p, t]) => setNames([...p.map(x => ({ value: String(x.id), label: x.name })), ...t.filter(x => x.olaMinutes).map(x => ({ value: `equipe-${x.id}`, label: `${translateText('Équipe')} ${x.name}` }))]));
  }, []);
  const filters = [
    { id: 'kind', label: 'Quoi', options: [{ value: 'breach', label: 'Dépassement' }, { value: 'escalation', label: 'Escalade' }] },
    { id: 'objective', label: 'Délai', options: ['tto', 'nrt', 'ttr', 'ola'].map(value => ({ value, label: OBJECTIVE[value] })) },
    { id: 'policy', label: 'Objectif ou équipe', options: names },
    { id: 'state', label: 'Justification', options: [{ value: 'open', label: 'À justifier' }, { value: 'justified', label: 'Justifié' }] },
    { id: 'days', label: 'Période', options: [{ value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }, { value: '90', label: '90 derniers jours' }] },
  ];
  return (
    <div className="space-y-4">
      <DataList id="slahistory" label="Historique des dépassements et des escalades" columns={COLUMNS} filters={filters} actions={ACTIONS} remote={REMOTE} href={() => null} searchLabel="Sujet, n° de ticket, objectif"
        empty={<p>Aucun dépassement et aucune escalade pour l'instant.</p>} />
      <p className="text-xs text-ink-3">Le délai d'un statut n'y figure pas. Un ticket effacé emporte son historique.</p>
    </div>
  );
}
