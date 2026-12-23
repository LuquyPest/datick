import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { translateText } from '../../i18n';
import DataList from '../../components/DataList';
import { ACTIONS } from '../../components/rules/shared';
import { FIELDS } from '../../components/rules/RuleForm';
import { KINDS } from './Automations';

// Réglages → Automatisations → Journal (v18.3, utils/automationJournal.js): each time one acted, what it
// did, and why a rule was ignored
const RESULTS = { done: ['Fait', 'bg-emerald-500/10 text-emerald-400'], failed: ['Échec', 'bg-red-500/10 text-red-400'], waiting: ['En cours', 'bg-sky-500/10 text-sky-400'], stopped: ['Arrêté', 'bg-amber-500/10 text-amber-400'], skipped: ['Ignoré', 'bg-overlay/6 text-ink-3'] };
const DONE = { ...Object.fromEntries(ACTIONS), channelPost: 'Message dans un salon', close: 'Ticket fermé', open: 'Ticket ouvert', send: 'Rapport envoyé', warn: 'Demandeur averti', escalation: 'Escalade' };
const OBJECTIVE = { tto: 'Prise en charge', ttr: 'Résolution', nrt: 'Prochaine réponse', ola: 'Délai interne' };
const WHY = { max: 'Nombre maximal de passages atteint sur ce ticket', guard: 'Arrêtée par la protection contre les boucles', running: 'Déjà en cours sur ce ticket', nothing: 'Rien à changer sur ce ticket', previous: 'Le ticket précédent est encore ouvert' };
const LOGGED = ['rule', 'subjects', 'sla', 'ola', 'resolved', 'silence', 'reminder', 'recurring', 'monitoring', 'report'];
const title = r => r.name || KINDS[r.kind]?.title || KINDS[r.kind]?.label || r.kind;

// What is said of a passage: texts one after the other
function said(r) {
  const d = r.detail, out = [];
  if (d.objective) out.push(OBJECTIVE[d.objective], `à ${d.percent} % du délai`);
  if (d.branch === 'else' && r.result !== 'skipped') out.push('Sinon');
  out.push(...(d.done || []).map(t => DONE[t] || t));
  if (r.result === 'skipped') out.push(...(d.why === 'conditions' ? ['Conditions non remplies :', ...(d.unmet || []).map(f => FIELDS.find(x => x[0] === f)?.[1] || f)] : [WHY[d.why] || WHY.nothing]));
  if (r.result === 'waiting') out.push('Attend la suite');
  if (r.result === 'stopped') out.push(d.reason || 'Arrêté');
  return out;
}
const failures = r => (r.detail.failed || []).map(f => [`${translateText('Non fait :')} ${translateText(DONE[f.action] || f.action)}`, f.reason, f.step]);
// Two texts are parted by a dot, except after a colon
const Texts = ({ list }) => list.map((t, i) => <React.Fragment key={i}>{i > 0 && (/:$/.test(list[i - 1]) ? ' ' : ' · ')}<span>{t}</span></React.Fragment>);

function What({ r }) {
  return (
    <>
      <Texts list={said(r)} />
      {failures(r).map(([text, reason, step], i) => (
        <span key={i} className="block text-ink-2"><span translate="no">{text}</span>{reason && <>{' · '}<span>{reason}</span></>}{r.href && step && <>{' '}<Link to={`${r.href}?etape=${encodeURIComponent(step)}`} className="text-primary-light underline">Corriger l'étape</Link></>}</span>
      ))}
    </>
  );
}

const COLUMNS = [
  { id: 'automation', label: 'Automatisation', sort: false, text: title, render: r => <span translate={r.name ? 'no' : undefined}>{title(r)}</span> },
  { id: 'at', label: 'Quand', sort: false, text: r => fmtDate(r.at), render: r => <time>{fmtDate(r.at)}</time> },
  { id: 'ticket', label: 'Ticket', sort: false, text: r => (r.ticketId ? `#${r.ticketId} ${r.subject || ''}`.trim() : ''), render: r => (r.ticketId ? <><Link to={`/tickets/${r.ticketId}`} className="text-primary-light hover:underline">{`#${r.ticketId}`}</Link>{r.subject && <>{' '}<span translate="no">{r.subject}</span></>}</> : <span className="text-ink-3">—</span>) },
  { id: 'what', label: 'Ce qui s\'est passé', sort: false, text: r => [...said(r).map(translateText), ...failures(r).map(f => f.slice(0, 2).filter(Boolean).join(' : '))].join(' · '), render: r => <What r={r} /> },
  { id: 'result', label: 'Résultat', sort: false, text: r => translateText(RESULTS[r.result]?.[0] || ''), render: r => <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${RESULTS[r.result]?.[1]}`}>{RESULTS[r.result]?.[0]}</span> },
];
const REMOTE = { key: 'journal', load: ({ q, filters, limit, offset }) => api.get('/automations/runs', { params: { q, automation: filters.automation, result: filters.result, days: filters.days, limit, offset } }).then(r => r.data) };

export default function AutomationJournal() {
  const [items, setItems] = useState([]);
  useEffect(() => { api.get('/automations').then(r => setItems(r.data.automations || [])).catch(() => null); }, []);
  const filters = [
    { id: 'automation', label: 'Automatisation', options: items.filter(x => LOGGED.includes(x.kind)).map(x => ({ value: x.id, label: title(x) })) },
    { id: 'result', label: 'Résultat', options: Object.entries(RESULTS).map(([value, [label]]) => ({ value, label })) },
    { id: 'days', label: 'Période', options: [{ value: '1', label: 'Dernières 24 heures' }, { value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }] },
  ];
  return (
    <div className="space-y-4">
      <DataList id="automationruns" label="Journal des automatisations" columns={COLUMNS} filters={filters} remote={REMOTE} href={r => r.href} searchLabel="Automatisation, sujet ou n° de ticket"
        empty={<p>Rien pour l'instant. Le journal commence à la version 18.3 : le prochain passage d'une automatisation s'écrit ici.</p>} />
      <p className="text-xs text-ink-3">Gardé 30 jours, et 7 jours pour ce qui a été ignoré. L'enquête et la conservation des tickets n'y figurent pas.</p>
    </div>
  );
}
