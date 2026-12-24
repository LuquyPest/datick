import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Phone } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import Waiting from '../components/Waiting';
import { useSSE } from '../hooks/useSSE';
import { fmtDate } from '../utils/format';
import CallRecord from './calls/CallRecord';
import { CallIcon, DIRECTION, Dial, STATUS, Who, length } from './calls/shared';

// Journal of the phone calls (v13, utils/telephony.js). v21.3: a list like the others, and a page for each call
const COLUMNS = [
  { id: 'person', label: 'Personne', text: c => c.name || c.phone || 'Numéro masqué', render: c => <span className="inline-flex items-center gap-2"><CallIcon call={c} /><Who call={c} /></span> },
  { id: 'status', label: 'État', text: c => STATUS[c.status] },
  { id: 'phone', label: 'Numéro', sort: false, text: c => c.phone || '', render: c => c.phone && <Dial phone={c.phone} /> },
  { id: 'direction', label: 'Sens', sort: false, off: true, text: c => DIRECTION[c.direction] },
  { id: 'agent', label: 'Membre de l\'équipe', text: c => c.agent || '', render: c => c.agent && <span translate="no" className="wrap-anywhere">{c.agent}</span> },
  { id: 'seconds', label: 'Durée', text: c => length(c.seconds), render: c => length(c.seconds) && <span className="tabular-nums">{length(c.seconds)}</span> },
  { id: 'date', label: 'Date', text: c => fmtDate(c.startedAt), render: c => <time className="tabular-nums whitespace-nowrap">{fmtDate(c.startedAt)}</time> },
  { id: 'ticket', label: 'Ticket', sort: false, text: c => (c.ticketId ? `#${c.ticketId}` : ''), render: c => c.ticketId && <Link to={`/tickets/${c.ticketId}`} className="text-primary-light hover:underline tabular-nums">{`#${c.ticketId}`}</Link> },
];
const load = ({ q, filters, sort, limit, offset }) => api.get('/calls', { params: { q: q || undefined, ...filters, sort: sort || undefined, limit, offset } }).then(r => ({ rows: r.data.calls, total: r.data.total }));
const WORDS = { todo: ['Appels manqués sans ticket', 'Rappelle la personne, ou ouvre un ticket depuis la fiche de l\'appel.', '/appels?filter=todo', 'Voir ces appels'] };

function Journal({ can }) {
  const [tick, setTick] = useState(0), [todo, setTodo] = useState(null), [agents, setAgents] = useState([]);
  useSSE({ call: useCallback(() => setTick(n => n + 1), []) });
  useEffect(() => { let on = true; api.get('/calls', { params: { filter: 'todo', limit: 1 } }).then(r => on && setTodo(r.data)).catch(() => null); return () => { on = false; }; }, [tick]);
  useEffect(() => { api.get('/calls/agents').then(r => setAgents(Array.isArray(r.data) ? r.data : [])).catch(() => null); }, []);
  const filters = useMemo(() => [
    { id: 'filter', label: 'À rappeler', options: [{ value: 'missed', label: 'Manqués et messages' }, { value: 'todo', label: 'Manqués sans ticket' }] },
    { id: 'direction', label: 'Sens', options: Object.entries(DIRECTION).map(([value, label]) => ({ value, label })) },
    { id: 'agent', label: 'Membre de l\'équipe', options: agents.map(a => ({ value: a.id, label: a.name || a.id })) },
    { id: 'days', label: 'Période', options: [{ value: '1', label: 'Dernières 24 heures' }, { value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' }, { value: '90', label: '90 derniers jours' }] },
  ], [agents]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><Phone size={20} className="text-primary-light" aria-hidden="true" /> Appels</h1>
        <p className="text-sm text-ink-3 mt-1">Les appels de l'année. Un clic sur un numéro le compose avec le téléphone ou le logiciel d'appel de ton ordinateur.</p>
      </div>
      {todo && <Waiting items={todo.total ? [{ id: 'todo', level: 'warn', n: todo.total, at: todo.calls?.[0]?.startedAt }] : []} words={WORDS} calm="Aucun appel manqué n'attend un ticket." />}
      <DataList id="calls" label="Appels" columns={COLUMNS} filters={filters} remote={{ load, key: String(tick) }} href={c => `/appels/${c.id}`} csv={can('manage_settings')} searchLabel="Nom ou numéro"
        empty={<p>Aucun appel pour l'instant. Le prochain s'écrit ici.</p>} />
    </div>
  );
}

export default function Calls() {
  const { user } = useAuth(), { id } = useParams();
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  return id ? <CallRecord key={id} id={id} can={can} /> : <Journal can={can} />;
}
