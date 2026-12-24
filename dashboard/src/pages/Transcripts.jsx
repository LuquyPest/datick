import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import { fmtDate } from '../utils/format';

// The conversations kept when a ticket closes. v21.3: a list like the others, its filters in the address
const load = ({ q, filters, sort, limit, offset }) => api.get('/transcripts', { params: { q: q || undefined, ...filters, sort: sort || undefined, limit, offset } }).then(r => ({ rows: r.data.snapshots, total: Number(r.data.total) }));
const TOOL = 'tap inline-flex items-center gap-1 text-primary-light hover:underline whitespace-nowrap';
export default function Transcripts() {
  const { user } = useAuth(), [authors, setAuthors] = useState([]);
  const tickets = user?.role === 'fondateur' || !!user?.permissions?.includes('view_tickets');
  useEffect(() => { api.get('/transcripts/authors').then(r => setAuthors(Array.isArray(r.data) ? r.data : [])).catch(() => null); }, []);
  const filters = useMemo(() => [
    { id: 'by', label: 'Généré par', options: authors.map(a => ({ value: a, label: a })) },
    { id: 'days', label: 'Période', options: [{ value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }, { value: '90', label: '90 derniers jours' }, { value: '365', label: 'Un an' }] },
    { id: 'ticketId', label: 'Ticket', text: v => `#${v}`, render: ({ value, onChange, close }) => <TicketBox value={value} onChange={onChange} close={close} /> },
  ], [authors]);
  const columns = useMemo(() => [
    { id: 'subject', label: 'Sujet', text: s => s.subject || `Ticket #${s.ticket_id}`, render: s => <a href={`/api/transcripts/${s.id}/html`} target="_blank" rel="noreferrer" className="hover:text-primary-light hover:underline"><span className="sr-only">Lire le transcript : </span><span translate="no">{s.subject || `#${s.ticket_id}`}</span></a> },
    { id: 'ticket', label: 'Ticket', text: s => `#${s.ticket_id}`, render: s => (tickets ? <Link to={`/tickets/${s.ticket_id}`} className="text-primary-light hover:underline tabular-nums">{`#${s.ticket_id}`}</Link> : <span className="tabular-nums">{`#${s.ticket_id}`}</span>) },
    { id: 'owner', label: 'Utilisateur', text: s => s.owner_tag || '', render: s => <span translate="no" className="wrap-anywhere">{s.owner_tag}</span> },
    { id: 'messages', label: 'Messages', text: s => s.message_count, render: s => <span className="tabular-nums">{s.message_count}</span> },
    { id: 'by', label: 'Généré par', text: s => s.created_by_tag || '', render: s => <span translate="no" className="wrap-anywhere">{s.created_by_tag}</span> },
    { id: 'date', label: 'Date', text: s => fmtDate(s.created_at), render: s => <time className="tabular-nums whitespace-nowrap">{fmtDate(s.created_at)}</time> },
    { id: 'files', label: 'Ouvrir', sort: false, text: () => '', render: s => (
      <span className="inline-flex flex-wrap gap-3 justify-end">
        <a href={`/api/transcripts/${s.id}/html`} target="_blank" rel="noreferrer" aria-label={`Lire le transcript du ticket #${s.ticket_id}`} className={TOOL}><FileText size={13} aria-hidden="true" />Lire</a>
        <a href={`/api/transcripts/${s.id}/txt`} aria-label={`Texte du transcript du ticket #${s.ticket_id}`} className={TOOL}><Download size={13} aria-hidden="true" />Texte</a>
      </span>
    ) },
  ], [tickets]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><FileText size={20} className="text-primary-light" aria-hidden="true" /> Transcripts</h1>
        <p className="text-sm text-ink-3 mt-1">Les conversations gardées à la fermeture des tickets.</p>
      </div>
      <DataList id="transcripts" label="Transcripts" columns={columns} filters={filters} remote={{ load, key: 'all' }} searchLabel="Utilisateur, sujet ou n° de ticket"
        empty={<p>Aucun transcript pour l'instant. Il s'en crée un à la fermeture d'un ticket.</p>} />
    </div>
  );
}

function TicketBox({ value, onChange, close }) {
  const [id, setId] = useState(value);
  return (
    <form className="p-2 flex gap-2" onSubmit={e => { e.preventDefault(); onChange(id.replace(/\D/g, '')); close(); }}>
      <input autoFocus value={id} onChange={e => setId(e.target.value)} inputMode="numeric" aria-label="Numéro du ticket" placeholder="123" className="w-24 bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
      <button type="submit" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white">Filtrer</button>
    </form>
  );
}
