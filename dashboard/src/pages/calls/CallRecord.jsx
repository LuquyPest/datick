import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Phone } from 'lucide-react';
import api from '../../api';
import { CallTicket } from '../../components/CallPopup';
import RecordPage, { PRIMARY, Property } from '../../components/RecordPage';
import { useSSE } from '../../hooks/useSSE';
import { translateText } from '../../i18n';
import { fmtDate } from '../../utils/format';
import { CallIcon, DIRECTION, Dial, STATUS, length } from './shared';

// One call (v21.3): who, when, its ticket, and the other calls of the same number
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3';
export default function CallRecord({ id, can }) {
  const navigate = useNavigate();
  const [c, setCall] = useState(null), [failed, setFailed] = useState('');
  const load = useCallback(() => api.get(`/calls/${id}`).then(r => { setCall(r.data); setFailed(''); }).catch(err => setFailed(err.response?.data?.error || 'Erreur')), [id]);
  useEffect(() => { setCall(null); load(); }, [load]);
  useSSE({ call: e => { if (String(e.id) === String(id)) load(); } });
  if (failed) return <div className="p-6 space-y-3"><p role="alert" className="text-sm text-ink-2">{failed}</p><Link to="/appels" className="text-sm text-primary-light hover:underline">Retour aux appels</Link></div>;
  if (!c) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const others = c.others || { total: 0, calls: [] }, wait = c.answeredAt ? Math.round((new Date(c.answeredAt) - new Date(c.startedAt)) / 1000) : null;
  const name = c.name || c.phone || translateText('Numéro masqué');
  return (
    <RecordPage list="/appels" listLabel="Appels" icon={Phone} title={name}
      badge={<span className="inline-flex items-center gap-1.5 text-xs text-ink-2"><CallIcon call={c} size={13} /><span>{STATUS[c.status]}</span></span>}
      subtitle={<time>{fmtDate(c.startedAt)}</time>}
      actions={c.phone && <a href={`tel:${c.phone}`} className={PRIMARY}><Phone size={13} aria-hidden="true" />Appeler</a>}
      tabs={[{ id: 'appel', label: 'Appel', content: <>
        <section aria-labelledby="appel-ticket" className={CARD}>
          <h2 id="appel-ticket" className="text-sm font-semibold text-ink-1">Ticket</h2>
          {c.ticket ? <Link to={`/tickets/${c.ticket.id}`} translate="no" className="block text-sm text-primary-light hover:underline wrap-anywhere">{`#${c.ticket.id} ${c.ticket.subject || ''}`}</Link>
            : can('create_ticket') || (can('reply_ticket') && c.tickets?.length > 0) ? <CallTicket call={c} can={can} onDone={t => navigate(`/tickets/${t}`)} />
              : <p className="text-sm text-ink-3">Aucun ticket pour cet appel.</p>}
        </section>
        <section aria-labelledby="appel-autres" className={CARD}>
          <h2 id="appel-autres" className="text-sm font-semibold text-ink-1">Autres appels du même numéro{others.total > 0 && <span className="ml-1.5 font-normal text-ink-3 tabular-nums">{others.total}</span>}</h2>
          {!others.calls.length ? <p className="text-sm text-ink-3">{c.phone ? 'C\'est le seul appel de ce numéro cette année.' : 'Le numéro est masqué : ses autres appels ne peuvent pas être retrouvés.'}</p> : (
            <ul className="divide-y divide-overlay/5">
              {others.calls.map(o => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs text-ink-2">
                  <CallIcon call={o} size={13} />
                  <Link to={`/appels/${o.id}`} className="text-primary-light hover:underline tabular-nums">{fmtDate(o.startedAt)}</Link>
                  <span>{STATUS[o.status]}</span>
                  {o.seconds !== null && <span className="tabular-nums">{length(o.seconds)}</span>}
                  {o.agent && <span translate="no" className="text-ink-3 wrap-anywhere">{o.agent}</span>}
                  {o.ticketId && <Link to={`/tickets/${o.ticketId}`} className="ml-auto text-primary-light hover:underline">{`#${o.ticketId}`}</Link>}
                </li>
              ))}
            </ul>
          )}
          {others.total > others.calls.length && <Link to={`/appels?q=${encodeURIComponent(c.phone)}`} className="inline-block text-xs text-primary-light hover:underline">Voir tous ses appels</Link>}
        </section>
      </> }]}
      side={<>
        <Property label="Personne">{c.member ? <Link to={`/profils/${encodeURIComponent(c.member)}`} translate="no" className="text-primary-light hover:underline">{c.name}</Link> : c.name ? <span translate="no">{c.name}</span> : 'Inconnue'}</Property>
        <Property label="Numéro">{c.phone ? <Dial phone={c.phone} /> : 'Masqué'}</Property>
        <Property label="Sens">{DIRECTION[c.direction]}</Property>
        {c.callee && <Property label={c.direction === 'out' ? 'Appelé depuis' : 'Numéro appelé'}><span translate="no">{c.callee}</span></Property>}
        <Property label="Membre de l'équipe">{c.agent ? <span translate="no">{c.agent}</span> : '—'}</Property>
        {wait !== null && wait >= 0 && <Property label="Décroché après">{`${wait} s`}</Property>}
        <Property label="Durée">{length(c.seconds) || '—'}</Property>
        {c.endedAt && <Property label="Fin">{fmtDate(c.endedAt)}</Property>}
      </>} />
  );
}
