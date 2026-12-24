import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { translateText } from '../../i18n';
import DataList from '../../components/DataList';
import { Exchange, KindName } from '../../components/Connections';
import { KINDS, REASONS, RESULTS, WHAT, withStep } from '../../utils/integrations';

// Réglages → Autres outils → Échanges (v20.3, utils/exchanges.js): what passed between Datick and the other
// tools. Never the text of a message, an address nor a key.
const name = r => r.name || translateText(KINDS[r.connector]?.name || r.connector);
const why = r => (r.reason ? REASONS[r.reason] || REASONS.other : null);
const COLUMNS = [
  { id: 'connector', label: 'Branchement', sort: false, text: name, render: r => <KindName kind={r.connector} name={r.name} /> },
  { id: 'at', label: 'Quand', sort: false, text: r => fmtDate(r.at), render: r => <time>{fmtDate(r.at)}</time> },
  { id: 'direction', label: 'Sens', sort: false, text: r => translateText(r.direction === 'in' ? 'Reçu' : 'Envoyé'), render: r => <span className="inline-flex items-center gap-1 whitespace-nowrap">{r.direction === 'in' ? <ArrowDownLeft size={13} aria-hidden="true" /> : <ArrowUpRight size={13} aria-hidden="true" />}<span>{r.direction === 'in' ? 'Reçu' : 'Envoyé'}</span></span> },
  { id: 'what', label: 'Échange', sort: false, text: r => [translateText(WHAT[r.what] || r.what), why(r) && translateText(why(r)[0])].filter(Boolean).join(' : '), render: r => <><Exchange r={r} />{why(r) && <span className="block text-ink-3">{why(r)[1]}</span>}</> },
  { id: 'ticket', label: 'Ticket', sort: false, text: r => (r.ticketId ? `#${r.ticketId}` : ''), render: r => (r.ticketId ? <Link to={`/tickets/${r.ticketId}`} className="text-primary-light hover:underline">{`#${r.ticketId}`}</Link> : <span className="text-ink-3">—</span>) },
  { id: 'result', label: 'Résultat', sort: false, text: r => translateText(RESULTS[r.result]?.[0] || ''), render: r => <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${RESULTS[r.result]?.[1]}`}>{RESULTS[r.result]?.[0]}</span> },
];
const REMOTE = { key: 'echanges', load: ({ q, filters, limit, offset }) => api.get('/integrations/exchanges', { params: { q, connector: filters.connector, direction: filters.direction, result: filters.result, days: filters.days, limit, offset } }).then(r => r.data) };

export default function Exchanges() {
  const [items, setItems] = useState([]);
  useEffect(() => { api.get('/integrations').then(r => setItems(r.data.integrations || [])).catch(() => null); }, []);
  // A line opens the connection, at the step that repairs it when the exchange failed
  const href = r => { const x = items.find(i => i.id === (r.refId ? `${r.connector}:${r.refId}` : r.connector)); return x ? withStep(x.href, why(r)?.[2]) : null; };
  const filters = [
    { id: 'connector', label: 'Branchement', options: items.filter(x => KINDS[x.kind]).map(x => ({ value: x.id, label: x.name || KINDS[x.kind].name })) },
    { id: 'direction', label: 'Sens', options: [{ value: 'in', label: 'Reçu' }, { value: 'out', label: 'Envoyé' }] },
    { id: 'result', label: 'Résultat', options: Object.entries(RESULTS).map(([value, [label]]) => ({ value, label })) },
    { id: 'days', label: 'Période', options: [{ value: '1', label: 'Dernières 24 heures' }, { value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }] },
  ];
  return (
    <div className="space-y-4">
      <DataList id="exchanges" label="Échanges avec les autres outils" columns={COLUMNS} filters={filters} remote={REMOTE} href={href} searchLabel="N° de ticket"
        empty={<p>Rien pour l'instant. Le prochain message, appel ou événement échangé avec un autre outil s'écrit ici.</p>} />
      <p className="text-xs text-ink-3">Gardé 30 jours. Ni le texte des messages, ni les adresses, ni les clés n'y sont écrits.</p>
    </div>
  );
}
