import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Phone, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';

// A ticket for a call: opened with a subject and what was said, or an open one of the person
export function CallTicket({ call, can, onDone }) {
  const [subject, setSubject] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async body => {
    setBusy(true);
    try { onDone((await api.post(`/calls/${call.id}/ticket`, body)).data.ticketId); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
  return (
    <div className="space-y-2">
      {call.tickets?.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-ink-3">Ses tickets ouverts</p>
          <ul className="space-y-1">
            {call.tickets.map(t => (
              <li key={t.id} className="flex items-center gap-2 text-xs">
                <Link to={`/tickets/${t.id}`} translate="no" className="flex-1 min-w-0 truncate text-ink-1 hover:underline">{`#${t.id} ${t.subject || ''}`}</Link>
                {can('reply_ticket') && t.id !== call.ticketId && <button type="button" disabled={busy} onClick={() => send({ ticketId: t.id })} aria-label={`Relier l'appel au ticket #${t.id}`} className="tap shrink-0 text-primary-light hover:underline">Relier</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {can('create_ticket') && (
        <form onSubmit={e => { e.preventDefault(); send({ subject, note }); }} className="space-y-1.5">
          <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={100} placeholder="Sujet de l'appel" aria-label="Sujet de l'appel" className={INPUT} />
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="Ce que la personne demande" aria-label="Ce que la personne demande" className={INPUT} />
          <button type="submit" disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Ouvrir un ticket</button>
        </form>
      )}
    </div>
  );
}

// The card of a call in progress (v13, utils/telephony.js). The live event only gives a number: the
// card is asked for, and refused to who does not see the tickets.
export default function CallPopup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [calls, setCalls] = useState([]);
  const [closed] = useState(() => new Set());
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  const on = !!user?.telephony && can('view_tickets');
  const drop = id => setCalls(l => l.filter(c => c.id !== id));
  useSSE({
    call: async e => {
      if (!on || closed.has(e.id) || e.direction !== 'in') return;
      const mine = !e.agentId || e.agentId === user.id;
      // Ringing, or answered by me: shown. Answered elsewhere, missed: gone. Ended: stays with who has it, to write the ticket
      if (!mine || (e.status === 'answered' && !e.agentId) || e.status === 'missed' || e.status === 'voicemail') return drop(e.id);
      if (e.status === 'ended') return setCalls(l => l.map(c => (c.id === e.id ? { ...c, status: 'ended' } : c)));
      try {
        const { data } = await api.get(`/calls/${e.id}`, { silent: true });
        // An event replayed after a cut may be long over
        if (!['ringing', 'answered'].includes(data.status) || Date.now() - new Date(data.startedAt).getTime() > 3600e3) return drop(e.id);
        setCalls(l => [...l.filter(c => c.id !== e.id), data].slice(-3));
      } catch { /* not for this person */ }
    },
  });
  // Nobody said the call was over: a ringing card does not stay
  useEffect(() => {
    if (!calls.some(c => c.status === 'ringing')) return undefined;
    const t = setInterval(() => setCalls(l => l.filter(c => c.status !== 'ringing' || Date.now() - new Date(c.startedAt).getTime() < 120e3)), 10000);
    return () => clearInterval(t);
  }, [calls]);
  if (!on || pathname === '/appels') return null;
  const close = id => { closed.add(id); drop(id); };
  return (
    <div role="region" aria-label="Appels en cours" aria-live="polite" className="fixed bottom-4 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto space-y-2">
      {calls.map(c => (
        <section key={c.id} className="rounded-2xl border border-emerald-500/40 bg-surface-elevated shadow-card p-3 space-y-2">
          <div className="flex items-start gap-2">
            <Phone size={16} className={`mt-0.5 shrink-0 text-emerald-400 ${c.status === 'ringing' ? 'animate-pulse' : ''}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-ink-3">{c.status === 'ringing' ? 'Appel entrant' : c.status === 'answered' ? 'En communication' : 'Appel terminé'}</p>
              <p className="text-sm font-semibold text-ink-1 wrap-break-word">{c.name || c.phone ? <span translate="no">{c.name || c.phone}</span> : 'Numéro masqué'}</p>
              {c.name && c.phone && <p className="text-xs text-ink-3" translate="no">{c.phone}</p>}
              {c.member && <Link to={`/profils/${encodeURIComponent(c.member)}`} className="text-xs text-primary-light hover:underline">Voir sa fiche</Link>}
            </div>
            <button type="button" onClick={() => close(c.id)} aria-label="Fermer la fiche d'appel" className="tap text-ink-4 hover:text-ink-1"><X size={14} /></button>
          </div>
          <CallTicket call={c} can={can} onDone={id => { close(c.id); navigate(`/tickets/${id}`); }} />
        </section>
      ))}
    </div>
  );
}
