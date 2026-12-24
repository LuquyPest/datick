import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Mail, Plus } from 'lucide-react';
import api from '../api';
import DataList from '../components/DataList';
import { PRIMARY } from '../components/RecordPage';
import Waiting from '../components/Waiting';
import { fmtDate } from '../utils/format';
import MessageEditor from './newsletter/MessageEditor';
import MessageRecord from './newsletter/MessageRecord';
import { STATUS, State, titleOf } from './newsletter/shared';

// The messages to the whole team (utils/newsletters.js). v21.3: a list, a page to write one, a page for each
const COLUMNS = [
  { id: 'subject', label: 'Message', text: titleOf, render: m => <><span translate="no">{titleOf(m)}</span><span translate="no" className="block text-xs font-normal text-ink-3 line-clamp-1">{m.message}</span></> },
  { id: 'status', label: 'État', text: m => STATUS[m.status]?.[0] || m.status, render: m => <State m={m} /> },
  { id: 'sent', label: 'Envoyés', sort: false, text: m => (m.total ? `${m.sent} sur ${m.total}` : ''), render: m => m.total > 0 && <span className="tabular-nums whitespace-nowrap">{`${m.sent} sur ${m.total}`}</span> },
  { id: 'failed', label: 'Échecs', sort: false, text: m => (m.failed ? String(m.failed) : ''), render: m => m.failed > 0 && <span className="tabular-nums text-red-400">{m.failed}</span> },
  { id: 'by', label: 'Écrit par', text: m => m.by, render: m => <span translate="no" className="wrap-anywhere">{m.by}</span> },
  { id: 'date', label: 'Date', text: m => fmtDate(m.startedAt || m.sendAt || m.createdAt), render: m => <time className="tabular-nums whitespace-nowrap">{fmtDate(m.startedAt || m.sendAt || m.createdAt)}</time> },
];
const FILTERS = [{ id: 'status', label: 'État', options: [...Object.entries(STATUS).map(([value, [label]]) => ({ value, label })), { value: 'failed', label: 'Avec des échecs' }] }];
const load = ({ q, filters, sort, limit, offset }) => api.get('/newsletter', { params: { q: q || undefined, ...filters, sort: sort || undefined, limit, offset } }).then(r => ({ rows: r.data.rows || [], total: r.data.total || 0 }));

function Messages() {
  const [waiting, setWaiting] = useState(null);
  useEffect(() => {
    const some = (status, limit) => api.get('/newsletter', { params: { status, limit } }).then(r => r.data);
    Promise.all([some('failed', 20), some('scheduled', 1)]).then(([failed, planned]) => {
      const again = (failed.rows || []).filter(m => m.status === 'done' && m.retryable > 0);
      setWaiting([again.length && { id: 'failed', level: 'warn', n: again.length }, planned.total && { id: 'planned', level: 'info', n: planned.total }].filter(Boolean));
    }).catch(() => null);
  }, []);
  const words = {
    failed: ['Messages non reçus par tout le monde', 'Ouvre le message pour voir qui l\'a manqué et pourquoi, puis reprends les seuls échecs.', '/newsletter?status=failed', 'Voir les échecs'],
    planned: ['Messages programmés', 'Tu peux encore les modifier ou les annuler.', '/newsletter?status=scheduled', 'Voir les messages'],
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-60">
          <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><Mail size={20} className="text-primary-light" aria-hidden="true" /> Newsletter staff</h1>
          <p className="text-sm text-ink-3 mt-1">Un message privé Discord à toute l'équipe, maintenant ou plus tard.</p>
        </div>
        <Link to="/newsletter/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Écrire un message</Link>
      </div>
      {waiting?.length > 0 && <Waiting items={waiting} words={words} />}
      <DataList id="newsletters" label="Messages à l'équipe" columns={COLUMNS} filters={FILTERS} remote={{ load, key: 'all' }} href={m => `/newsletter/${m.id}`} searchLabel="Sujet, texte ou auteur"
        empty={<p>Aucun message envoyé depuis la mise à jour. Les prochains restent ici, avec qui les a reçus.</p>} />
    </div>
  );
}

export default function Newsletter() {
  const { id } = useParams(), { pathname, search } = useLocation();
  if (id === 'nouveau') return <MessageEditor key={search} id="nouveau" />;
  if (id) return pathname.endsWith('/modifier') ? <MessageEditor key={id} id={id} /> : <MessageRecord key={id} id={id} />;
  return <Messages />;
}
