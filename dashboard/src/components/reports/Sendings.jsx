import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { translateText } from '../../i18n';
import DataList from '../DataList';
import { PILL } from '../sla/shared';
import { KIND, MODE, REASON, RESULT } from './shared';

// Analytiques → Historique des envois (v19.1, utils/reportSendings.js): what left, to whom, and why not
const Name = ({ r }) => (r.known ? <Link to={`/analytics/programmes/${r.refId}`} translate="no" className="text-primary-light underline wrap-anywhere">{r.name}</Link> : r.kind === 'scheduled' || r.kind === 'org' ? <span translate="no" className="wrap-anywhere">{r.name || '—'}</span> : <span>{KIND[r.kind]}</span>);
const nameOf = r => (['scheduled', 'org'].includes(r.kind) ? r.name || '' : translateText(KIND[r.kind]));
const toOf = r => r.recipients.map(x => x.to || translateText('Salon Discord')).join(', ');
const COLUMNS = [
  { id: 'name', label: 'Rapport', sort: false, text: nameOf, render: r => <Name r={r} /> },
  { id: 'at', label: 'Quand', sort: false, text: r => fmtDate(r.at), render: r => <time>{fmtDate(r.at)}</time> },
  { id: 'result', label: 'Résultat', sort: false, text: r => [RESULT[r.result][0], r.reason && (REASON[r.reason] || REASON.other)].filter(Boolean).map(translateText).join(' · '), render: r => <><span className={`${PILL} ${RESULT[r.result][1]}`}>{RESULT[r.result][0]}</span>{r.reason && <span className="block text-ink-3">{REASON[r.reason] || REASON.other}</span>}</> },
  { id: 'to', label: 'Destinataires', sort: false, text: toOf, render: r => r.recipients.map((x, i) => <React.Fragment key={i}>{i > 0 && ', '}{x.to ? <span translate="no" className={`wrap-anywhere ${x.ok ? '' : 'text-red-400'}`}>{x.to}</span> : <span>Salon Discord</span>}</React.Fragment>) },
  { id: 'mode', label: 'Envoi', sort: false, text: r => translateText(MODE[r.mode]), render: r => <span>{MODE[r.mode]}</span> },
  { id: 'kind', label: 'Nature', off: true, sort: false, text: r => translateText(KIND[r.kind]), render: r => <span>{KIND[r.kind]}</span> },
  { id: 'total', label: 'Tickets', off: true, sort: false, text: r => (r.total === null ? '' : String(r.total)), render: r => r.total ?? '—' },
];
const REMOTE = { key: 'reportsendings', load: ({ q, filters, limit, offset }) => api.get('/analytics/sendings', { params: { q, ...filters, limit, offset } }).then(r => r.data) };
const options = words => Object.entries(words).map(([value, l]) => ({ value, label: Array.isArray(l) ? l[0] : l }));

export default function Sendings({ founder }) {
  const [names, setNames] = useState([]);
  useEffect(() => { api.get('/analytics/scheduled').then(r => setNames((r.data?.reports || []).map(x => ({ value: String(x.id), label: x.name })))).catch(() => null); }, []);
  const filters = [
    { id: 'result', label: 'Résultat', options: options(RESULT) },
    { id: 'report', label: 'Rapport', options: names },
    ...(founder ? [{ id: 'kind', label: 'Nature', options: options(KIND) }] : []),
    { id: 'mode', label: 'Envoi', options: options(MODE) },
    { id: 'days', label: 'Période', options: [{ value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }, { value: '90', label: '90 derniers jours' }] },
  ];
  return (
    <div className="space-y-4">
      <DataList id="reportsendings" label="Historique des envois" columns={COLUMNS} filters={filters} remote={REMOTE} href={() => null} searchLabel="Rapport ou destinataire"
        empty={<p>Aucun rapport n'est encore parti.</p>} />
      <p className="text-xs text-ink-3">Gardé un an. Le fichier envoyé n'est pas conservé.</p>
    </div>
  );
}
