import React, { useMemo } from 'react';
import api from '../../api';
import DataList, { eachRow } from '../../components/DataList';
import { INPUT } from '../../components/ObjectPicker';
import { Rating, SatisfactionHeader, StateOf, STATES } from '../../components/satisfaction';
import { fmtDate, fmtDay } from '../../utils/format';
import { useLists } from './useLists';

// Every rating received (utils/satisfaction.js), or only the low ones and what is done about them
const DAYS = [['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours'], ['365', '12 mois']];
const dates = v => (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.split('_') : null);
const shown = v => { const d = dates(v); return d ? d.map(x => fmtDay(`${x}T12:00:00`)).join(' → ') : DAYS.find(([k]) => k === v)?.[1] || v; };
function Period({ value, onChange, close }) {
  const [from, to] = dates(value) || ['', ''], today = new Date().toISOString().slice(0, 10);
  const pick = (a, b) => { if (a && b && a <= b) onChange(`${a}_${b}`); };
  return (
    <div className="p-2 space-y-2 w-56">
      {DAYS.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => { onChange(v); close(); }} className={`block w-full text-left px-2 py-1.5 rounded-lg text-xs ${value === v ? 'bg-primary/15 text-primary-light' : 'text-ink-2 hover:bg-overlay/6'}`}>{l}</button>)}
      <label className="block text-xs text-ink-3 space-y-1"><span>Du</span><input type="date" defaultValue={from} max={to || today} onChange={e => pick(e.target.value, to || today)} className={INPUT} /></label>
      <label className="block text-xs text-ink-3 space-y-1"><span>Au</span><input type="date" defaultValue={to} min={from} onChange={e => pick(from, e.target.value)} className={INPUT} /></label>
    </div>
  );
}

export default function Responses({ rights, low = false }) {
  const { staff, orgs, teams } = useLists();
  const people = staff.map(s => ({ value: String(s.user_id), label: s.username }));
  const load = ({ q, filters, sort, limit, offset }) => {
    const { periode, ...rest } = filters, d = dates(periode);
    return api.get('/surveys/responses', { params: { q, ...rest, ...(d ? { from: d[0], to: d[1] } : periode ? { days: periode } : {}), sort, limit, offset, ...(low ? { basses: 1 } : {}) } }).then(r => r.data);
  };
  const columns = useMemo(() => {
    const c = {
      ticket: { id: 'ticket', label: 'Ticket', text: r => `#${r.ticketId} ${r.subject || ''}`, render: r => <span className="text-ink-1 font-medium wrap-anywhere" translate="no">{`#${r.ticketId} ${r.subject || ''}`}</span> },
      rating: { id: 'rating', label: 'Note', text: r => String(r.rating), render: r => <Rating value={r.rating} /> },
      comment: { id: 'comment', label: 'Commentaire', sort: false, text: r => r.comment || '', render: r => (r.comment ? <span translate="no" className="line-clamp-2 max-w-80 wrap-anywhere">{r.comment}</span> : <span className="text-ink-4">—</span>) },
      owner: { id: 'owner', label: 'Demandeur', text: r => r.owner || '', render: r => <span translate="no" className="wrap-anywhere">{r.owner}</span> },
      date: { id: 'date', label: 'Reçue le', text: r => fmtDate(r.at) },
      state: { id: 'state', label: 'État', text: r => (r.low || r.rev ? STATES[r.state][0] : ''), render: r => (r.low || r.rev ? <StateOf state={r.state} /> : <span className="text-ink-4">—</span>) },
      assignee: { id: 'assignee', label: 'Confiée à', text: r => r.assignee || '', render: r => (r.assignee ? <span translate="no">{r.assignee}</span> : <span className="text-ink-4">—</span>) },
      note: { id: 'note', label: 'Note de suivi', sort: false, off: true, text: r => r.note || '', render: r => <span translate="no" className="line-clamp-2 max-w-80 wrap-anywhere">{r.note || '—'}</span> },
      staff: { id: 'staff', label: 'Pris en charge par', off: low, text: r => r.staff || '', render: r => <span translate="no">{r.staff || '—'}</span> },
      organization: { id: 'organization', label: 'Organisation', off: true, text: r => r.organization || '', render: r => <span translate="no">{r.organization || '—'}</span> },
      team: { id: 'team', label: 'Équipe', off: true, text: r => r.team || '', render: r => <span translate="no">{r.team || '—'}</span> },
    };
    return (low ? ['ticket', 'rating', 'state', 'assignee', 'comment', 'owner', 'date', 'note', 'staff', 'organization', 'team'] : ['ticket', 'rating', 'comment', 'owner', 'staff', 'date', 'state', 'assignee', 'note', 'organization', 'team']).map(k => c[k]);
  }, [low]);
  const filters = [
    ...(low ? [{ id: 'etat', label: 'État', options: [{ value: 'attente', label: 'En attente' }, ...Object.entries(STATES).map(([value, [label]]) => ({ value, label }))] },
      { id: 'suivi', label: 'Confiée à', options: [{ value: 'moi', label: 'Moi' }, { value: 'personne', label: 'Personne' }, ...people] }] : []),
    { id: 'note', label: 'Note', options: [...(low ? [] : [{ value: 'basse', label: 'Notes basses' }]), ...[5, 4, 3, 2, 1].map(n => ({ value: String(n), label: `${n} / 5` }))] },
    { id: 'commentaire', label: 'Commentaire', options: [{ value: 'avec', label: 'Avec' }, { value: 'sans', label: 'Sans' }] },
    { id: 'periode', label: 'Période', text: shown, render: p => <Period {...p} /> },
    { id: 'equipier', label: 'Pris en charge par', options: people },
    ...(orgs.length ? [{ id: 'organisation', label: 'Organisation', options: orgs.map(o => ({ value: String(o.id), label: o.name })) }] : []),
    ...(teams.length ? [{ id: 'equipe', label: 'Équipe', options: teams.map(t => ({ value: String(t.id), label: t.name })) }] : []),
  ];
  // Each row goes with the version shown: a change made meanwhile is refused, never written over
  const change = body => rows => eachRow(rows, r => api.patch(`/surveys/responses/${r.id}/followup`, { ...body, expected: r.rev }));
  const actions = low && rights.handles ? [
    { id: 'traitee', label: 'Marquer comme traitée', run: change({ done: true }) },
    { id: 'confier', label: 'Confier à', options: people, run: (rows, who) => change({ assigneeId: who })(rows) },
  ] : [];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <SatisfactionHeader here={low ? '/satisfaction/a-traiter' : '/satisfaction/reponses'} reads />
      <p className="max-w-3xl text-sm text-ink-3">{low ? 'Les notes basses des tickets que tu vois : confie-les, recontacte le client, écris ce qui a été fait, puis marque-les comme traitées.' : 'Les notes et les commentaires des tickets que tu vois, reçus sur Discord ou par la page de l\'enquête.'}</p>
      <DataList id={low ? 'lowratings' : 'ratings'} label={low ? 'Notes basses' : 'Réponses à l\'enquête'} columns={columns} filters={filters} actions={actions} href={r => `/satisfaction/reponses/${r.id}`} csv={rights.exports}
        defaultSort={low ? 'date:asc' : 'date:desc'} searchLabel="Demandeur, sujet, commentaire ou numéro" remote={{ load, key: low ? 'low' : 'all' }} empty={low ? 'Aucune note basse. Elles arrivent ici d\'elles-mêmes.' : 'Aucune réponse pour le moment. Elles arrivent quand des tickets sont fermés.'} />
    </div>
  );
}
