import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, MessagesSquare, PanelRight, UserPlus } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useSSE } from '../hooks/useSSE';
import { useAuth } from '../App';
import SplitList from '../components/TicketPreview';
import { fmtMinutes } from '../components/SlaBadge';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { fmtDate } from '../utils/format';

// « Chats du site » (v23.2, web/routes/liveChats.js): the visitors who talk to the team from the widget,
// who waits first. The ticket opens beside the list; it is where one answers, as everywhere else.
const GROUPS = [
  ['waiting', 'Attendent une réponse', 'Le visiteur est là et vient d\'écrire.'],
  ['talking', 'En cours', 'Le visiteur est là, notre réponse est la dernière.'],
  ['gone', 'Visiteur parti', 'La page est fermée. S\'il ne revient pas, il reçoit la suite par e-mail.'],
  ['ended', 'Terminés', 'Ces 7 derniers jours. La suite se passe dans le ticket, par e-mail.'],
];
const ago = d => fmtMinutes(Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000)));
const CLOSED = {
  off: ['Le chat n\'est pas proposé sur ton site.', 'Le widget garde son formulaire. Un fondateur peut activer le chat.'],
  hours: ['Hors horaires : le chat est fermé.', 'Le site propose de laisser un message ; il arrive dans les tickets.'],
  nobody: ['Personne n\'est « Disponible » : le chat est fermé.', 'Mets-toi « Disponible » en bas du menu pour l\'ouvrir. En attendant, le site propose de laisser un message.'],
};

function Offer({ offer, founder }) {
  const [title, hint] = CLOSED[offer.why] || [];
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3 ${offer.open ? 'border-emerald-500/20 bg-emerald-500/5' : 'border-amber-500/20 bg-amber-500/5'}`}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${offer.open ? 'bg-emerald-400' : 'bg-amber-400'}`} aria-hidden="true" />
      <div className="min-w-52 flex-1">
        <p className="text-sm font-semibold text-ink-1">{offer.open ? 'Le chat est ouvert sur ton site' : title}</p>
        <p className="text-xs text-ink-3">{offer.open ? `${offer.people} personne(s) « Disponible »` : hint}{offer.next && <>{' '}<span>{`Réouverture : ${fmtDate(offer.next)}`}</span></>}</p>
      </div>
      {founder && <Link to="/reglages/widget?etape=chat" className={SECONDARY}>Régler le chat</Link>}
    </div>
  );
}

function Row({ c, on, me, canClaim, onOpen, onTake }) {
  const mine = c.assignees.some(a => a.id === me);
  return (
    <li data-state={c.state} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${on ? 'bg-primary/5' : ''}`}>
      <div className="min-w-[min(15rem,100%)] flex-1 space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2"><Link to={`/tickets/${c.ticketId}`} className="min-w-0 wrap-anywhere text-sm font-semibold text-ink-1 hover:underline" translate="no">{c.name}</Link><span className="text-xs tabular-nums text-ink-3">{`#${c.ticketId}`}</span></p>
        {c.last && <p className="line-clamp-2 wrap-anywhere text-xs text-ink-2">{c.last.from === 'staff' && <><span className="text-ink-3">Équipe :</span>{' '}</>}{c.last.text === null ? 'Message confidentiel' : <span translate="no">{c.last.text}</span>}</p>}
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-3">
          {c.waitingSince && <span className="font-semibold text-sky-300">{`Attend depuis ${ago(c.waitingSince)}`}</span>}
          {c.state === 'gone' && <span>{`Vu il y a ${ago(c.lastSeenAt)}`}</span>}
          {c.state === 'ended' && <time>{fmtDate(c.startedAt)}</time>}
          {c.last?.from === 'staff' && c.read !== null && <span>{c.read ? 'Réponse lue' : 'Réponse pas encore lue'}</span>}
          {c.assignees.length ? <span>{'Suivi par '}<span translate="no">{c.assignees.map(a => a.name).join(', ')}</span></span> : <span>Personne ne l'a pris</span>}
        </p>
      </div>
      {!c.assignees.length && canClaim && c.state !== 'ended' && <button type="button" onClick={() => onTake(c)} aria-label={`Prendre le chat #${c.ticketId}`} className={PRIMARY}><UserPlus size={13} aria-hidden="true" />Prendre</button>}
      <button type="button" onClick={() => onOpen(c.ticketId)} aria-pressed={on} aria-label={`${mine && c.state !== 'ended' ? 'Répondre au chat' : 'Ouvrir le chat'} #${c.ticketId}`} className={SECONDARY}><PanelRight size={13} aria-hidden="true" />{mine && c.state !== 'ended' ? 'Répondre' : 'Ouvrir'}</button>
    </li>
  );
}

export default function Chats() {
  const { user } = useAuth(), founder = user?.role === 'fondateur', canClaim = founder || user?.permissions?.includes('claim_ticket');
  const [data, setData] = useState(null), [openId, setOpenId] = useState(null), [, tick] = useState(0);
  const load = useCallback(() => api.get('/live-chats').then(r => setData(r.data)).catch(err => setData(d => d || { error: err.response?.data?.error || 'Chargement impossible' })), []);
  useEffect(() => { load(); }, [load]);
  // Events tell when something is said; a visitor who leaves says nothing: read again every 30 seconds
  const timer = useRef(null), refresh = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); };
  useSSE({ chat: refresh, note: refresh, ticket: refresh, assigned: refresh, availability: refresh, resync: refresh });
  useEffect(() => {
    const every = setInterval(() => { tick(n => n + 1); if (document.visibilityState === 'visible') load(); }, 30000);
    return () => { clearInterval(every); clearTimeout(timer.current); };
  }, [load]);
  const take = async c => {
    try { await api.post(`/tickets/${c.ticketId}/assignees`, { user_id: user.id }); toast.success(`Chat #${c.ticketId} pris en charge`); setOpenId(c.ticketId); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); load(); }
  };
  const chats = data?.chats || [];
  return (
    <SplitList openId={openId} onClose={() => setOpenId(null)}>
      <div className="max-w-5xl space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink-1"><MessagesSquare size={20} aria-hidden="true" /> Chats du site</h1>
          <p className="text-sm text-ink-3">Les visiteurs qui te parlent depuis le widget de ton site.</p>
        </div>
        {!data ? <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-ink-3" aria-label="Chargement" /></div>
          : data.error ? <div role="alert" className="space-y-3 text-sm text-ink-2"><p>{data.error}</p><button type="button" onClick={() => { setData(null); load(); }} className={SECONDARY}>Réessayer</button></div> : <>
            <Offer offer={data.offer} founder={founder} />
            {!chats.length && <p className="py-12 text-center text-sm text-ink-3">Aucun chat ces 7 derniers jours. Un nouveau visiteur apparaît ici tout de suite.</p>}
            {GROUPS.map(([key, title, hint]) => {
              const list = chats.filter(c => c.state === key).sort((a, b) => (key === 'waiting' ? new Date(a.waitingSince) - new Date(b.waitingSince) : 0));
              return list.length > 0 && (
                <section key={key} data-group={key} aria-labelledby={`chats-${key}`} className="space-y-2">
                  <div><h2 id={`chats-${key}`} className="flex items-center gap-2 text-sm font-semibold text-ink-1"><span>{title}</span><span className="text-xs font-normal tabular-nums text-ink-3">{list.length}</span></h2><p className="text-xs text-ink-3">{hint}</p></div>
                  <ul className="divide-y divide-overlay/5 overflow-hidden rounded-2xl border border-overlay/6 bg-surface-card">
                    {list.map(c => <Row key={c.ticketId} c={c} on={openId === c.ticketId} me={user?.id} canClaim={canClaim} onOpen={id => setOpenId(o => (o === id ? null : id))} onTake={take} />)}
                  </ul>
                </section>
              );
            })}
          </>}
      </div>
    </SplitList>
  );
}
