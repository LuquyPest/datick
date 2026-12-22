import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Voicemail } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';
import { fmtDate } from '../utils/format';
import { CallTicket } from '../components/CallPopup';

// Journal of the phone calls (v13, utils/telephony.js)
const PAGE = 50;
const STATUS = { ringing: 'Sonne', answered: 'En communication', ended: 'Terminé', missed: 'Manqué', voicemail: 'Message vocal' };
const FILTERS = [['', 'Tous'], ['missed', 'Manqués et messages'], ['todo', 'Manqués sans ticket']];
const length = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function Icon({ call }) {
  const I = call.status === 'voicemail' ? Voicemail : call.status === 'missed' ? PhoneMissed : call.direction === 'out' ? PhoneOutgoing : PhoneIncoming;
  return <I size={15} aria-hidden="true" className={`shrink-0 ${call.status === 'missed' || call.status === 'voicemail' ? 'text-amber-400' : 'text-ink-3'}`} />;
}

export default function Calls() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null); // the call whose ticket is being written
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  const load = useCallback(() => api.get('/calls', { params: { filter: filter || undefined, q: q.trim() || undefined, page } }).then(r => setData(r.data)).catch(() => setData({ total: 0, calls: [] })), [filter, q, page]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useSSE({ call: () => load() });
  const show = async c => { if (open?.id === c.id) return setOpen(null); try { setOpen((await api.get(`/calls/${c.id}`)).data); } catch { setOpen(null); } };
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><Phone size={20} className="text-primary-light" aria-hidden="true" /> Appels</h1>
        <p className="text-sm text-ink-3 mt-1">Les appels de l'année. Un clic sur un numéro le compose avec le téléphone ou le logiciel d'appel de ton ordinateur.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Nom ou numéro…" aria-label="Rechercher un appel" className="flex-1 min-w-48 bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" />
        <select value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }} aria-label="Filtrer les appels" className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary">{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {!data ? <Loader2 size={16} className="animate-spin text-ink-4" /> : data.calls.length === 0 ? <p className="text-sm text-ink-4">Aucun appel.</p> : (
        <ul className="space-y-1.5">
          {data.calls.map(c => (
            <li key={c.id} className="rounded-xl border border-overlay/6 bg-surface-card px-3 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Icon call={c} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm text-ink-1 wrap-break-word">{c.name ? (c.member ? <Link to={`/profils/${encodeURIComponent(c.member)}`} translate="no" className="hover:underline">{c.name}</Link> : <span translate="no">{c.name}</span>) : !c.phone && 'Numéro masqué'} {c.phone && <a href={`tel:${c.phone}`} translate="no" className={c.name ? 'text-xs text-ink-3 hover:underline' : 'hover:underline'}>{c.phone}</a>}</p>
                  <p className="text-[11px] text-ink-4"><span>{STATUS[c.status]}</span>{' · '}<span translate="no">{[fmtDate(c.startedAt), c.seconds !== null && length(c.seconds), c.agent].filter(Boolean).join(' · ')}</span></p>
                </div>
                {c.ticketId ? <Link to={`/tickets/${c.ticketId}`} translate="no" className="text-xs text-primary-light hover:underline">{`#${c.ticketId}`}</Link>
                  : (can('create_ticket') || can('reply_ticket')) && <button type="button" onClick={() => show(c)} aria-expanded={open?.id === c.id} className="px-2.5 py-1 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1">Ticket…</button>}
              </div>
              {open?.id === c.id && <CallTicket call={open} can={can} onDone={id => navigate(`/tickets/${id}`)} />}
            </li>
          ))}
        </ul>
      )}
      {data?.total > PAGE && (
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <button type="button" disabled={page === 1} onClick={() => setPage(p => p - 1)} className="px-2 py-1 rounded-lg border border-overlay/8 disabled:opacity-50">Précédent</button>
          <span>{`${page} / ${Math.ceil(data.total / PAGE)}`}</span>
          <button type="button" disabled={page * PAGE >= data.total} onClick={() => setPage(p => p + 1)} className="px-2 py-1 rounded-lg border border-overlay/8 disabled:opacity-50">Suivant</button>
        </div>
      )}
    </div>
  );
}
