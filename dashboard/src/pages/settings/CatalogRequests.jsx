import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import DataList from '../../components/DataList';
import { translateText } from '../../i18n';
import { fmtDate } from '../../utils/format';

// Réglages → Catalogue et formulaires → Demandes reçues (v19.2, utils/catalogAdmin.js)
const STATES = { untaken: ['À prendre', 'bg-amber-500/10 text-amber-400'], asked: ['Attend un accord', 'bg-sky-500/10 text-sky-400'], taken: ['En charge', 'bg-emerald-500/10 text-emerald-400'], resolved: ['Résolu', 'bg-emerald-500/10 text-emerald-400'], closed: ['Fermé', 'bg-overlay/6 text-ink-3'] };
const COLUMNS = [
  { id: 'ticket', label: 'Demande', sort: false, text: r => `#${r.id} ${r.subject || ''}`.trim(), render: r => <><span className="tabular-nums">{`#${r.id}`}</span>{r.subject && <>{' '}<span translate="no">{r.subject}</span></>}</> },
  { id: 'service', label: 'Service', sort: false, text: r => r.service?.name || '', render: r => (r.service ? <Link to={`/reglages/catalogue/${r.service.id}`} translate="no" className="text-primary-light hover:underline">{`${r.service.icon ? `${r.service.icon} ` : ''}${r.service.name}`}</Link> : <span className="text-ink-3">Service supprimé</span>) },
  { id: 'requester', label: 'Demandeur', sort: false, text: r => r.requester || '', render: r => <span translate="no">{r.requester || '—'}</span> },
  { id: 'people', label: 'En charge', sort: false, text: r => r.people || '', render: r => <span translate="no">{r.people || '—'}</span> },
  { id: 'at', label: 'Reçue', sort: false, text: r => fmtDate(r.createdAt), render: r => <time>{fmtDate(r.createdAt)}</time> },
  { id: 'closed', label: 'Fermée', off: true, sort: false, text: r => (r.closedAt ? fmtDate(r.closedAt) : ''), render: r => (r.closedAt ? <time>{fmtDate(r.closedAt)}</time> : '—') },
  { id: 'state', label: 'État', sort: false, text: r => translateText(STATES[r.state]?.[0] || ''), render: r => <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${STATES[r.state]?.[1]}`}>{STATES[r.state]?.[0]}</span> },
];
const REMOTE = { key: 'demandes', load: ({ q, filters, limit, offset }) => api.get('/catalog/requests', { params: { q, service: filters.service, state: filters.state, days: filters.days, limit, offset } }).then(r => r.data) };

export default function CatalogRequests() {
  const [services, setServices] = useState([]);
  useEffect(() => { api.get('/catalog').then(r => setServices(r.data.services || [])).catch(() => null); }, []);
  const filters = [
    { id: 'service', label: 'Service', options: services.map(s => ({ value: String(s.id), label: s.name })) },
    { id: 'state', label: 'État', options: [['open', 'En cours'], ['untaken', 'À prendre'], ['asked', 'Attend un accord'], ['closed', 'Fermé']].map(([value, label]) => ({ value, label })) },
    { id: 'days', label: 'Période', options: [{ value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }, { value: '90', label: '90 derniers jours' }] },
  ];
  return (
    <div className="space-y-4">
      <DataList id="catalogrequests" label="Demandes reçues" columns={COLUMNS} filters={filters} remote={REMOTE} href={r => `/tickets/${r.id}`} searchLabel="Demandeur, sujet ou n° de ticket" empty={<p>Aucune demande reçue par le catalogue pour l'instant.</p>} />
      <p className="text-xs text-ink-3">Une ligne par demande : les autres tickets qu'elle a ouverts se lisent sur sa fiche. Les tickets récurrents n'y sont pas.</p>
    </div>
  );
}
