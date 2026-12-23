import React, { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, CircleCheck, Loader2, MessageCircleReply } from 'lucide-react';
import { Link } from 'react-router-dom';
import { STR } from '../../i18n/member';
import { INPUT } from './shell';
import api from '../../api';

// What is left to do (v15.5, utils/memberTodo.js): a reply, a solution to confirm, an agreement to give.
// At the top of the member space, and only when there is something.
const T = STR.todo;
const ROW = 'flex flex-wrap items-center gap-3 rounded-xl border border-overlay/8 bg-surface-card px-4 py-3';

function Approval({ a, onDone }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = async decision => {
    setBusy(true); setError('');
    try { await api.post(`/member/guilds/${a.guild.id}/approvals/${a.id}/decide`, { decision, comment: comment.trim() }); onDone(); }
    catch (err) { setError(err.response?.data?.error || STR.error2); setBusy(false); }
  };
  return (
    <li className={`${ROW} items-start!`}>
      <BadgeCheck size={16} className="mt-0.5 text-primary-light shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-52 space-y-2">
        <p className="text-sm font-medium text-ink-1 wrap-break-word">{T.asks.replace('{by}', a.by || a.guild.name).replace('{id}', a.ticketId).replace('{name}', a.requester || '—')}</p>
        <p className="text-xs text-ink-3">{a.guild.name}{a.subject ? ` · ${a.subject}` : ''}</p>
        <blockquote className="text-sm text-ink-2 whitespace-pre-wrap wrap-break-word border-l-2 border-primary/40 pl-3">{a.reason}</blockquote>
        <label className="block text-xs text-ink-3">{T.comment}<input value={comment} maxLength={1000} onChange={e => setComment(e.target.value)} className={`${INPUT} mt-1`} /></label>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => answer('approved')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50">{busy && <Loader2 size={13} className="animate-spin" />}{T.approve}</button>
          <button type="button" disabled={busy} onClick={() => answer('rejected')} className="px-4 py-2 rounded-lg border border-overlay/10 text-sm text-ink-2 hover:text-ink-1">{T.refuse}</button>
        </div>
      </div>
    </li>
  );
}

// groups: what /member/tickets gives
export default function Todo({ groups }) {
  const [asked, setAsked] = useState([]);
  const [thanks, setThanks] = useState(false);
  useEffect(() => { api.get('/member/approvals').then(r => setAsked(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const tickets = groups.flatMap(g => g.tickets.filter(t => t.todo).map(t => ({ ...t, guild: g.guild })));
  const n = tickets.length + asked.length;
  if (!n) return thanks ? <p role="status" className="text-sm text-ink-2">{T.thanks}</p> : null;
  return (
    <section aria-labelledby="a-faire" className="rounded-2xl border border-amber-500/30 bg-amber-500/6 p-4 space-y-3">
      <h2 id="a-faire" className="text-sm font-semibold text-ink-1">{T.title} <span className="font-normal text-ink-3">({n})</span></h2>
      {thanks && <p role="status" className="text-sm text-ink-2">{T.thanks}</p>}
      <ul className="space-y-2">
        {asked.map(a => <Approval key={`${a.guild.id}-${a.id}`} a={a} onDone={() => { setAsked(l => l.filter(x => x !== a)); setThanks(true); }} />)}
        {tickets.map(t => {
          const Icon = t.todo === 'confirm' ? CircleCheck : MessageCircleReply;
          return (
            <li key={`${t.guild.id}-${t.id}`}>
              <Link to={`/espace/${t.guild.id}/${t.id}`} className={`${ROW} hover:border-primary/40`}>
                <Icon size={16} className="text-primary-light shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 basis-40"><span className="block text-sm font-medium text-ink-1 wrap-break-word">{`#${t.id} ${t.subject || ''}`}</span>
                  <span className="block text-xs text-ink-3">{t.todo === 'confirm' ? T.confirmHint : T.replyHint}{groups.length > 1 ? ` · ${t.guild.name}` : ''}</span></span>
                <span className="inline-flex items-center gap-1 text-sm text-primary-light font-medium">{T[t.todo]}<ArrowRight size={13} aria-hidden="true" /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
