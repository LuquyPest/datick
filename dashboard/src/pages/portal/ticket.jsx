import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Download, FileText, Loader2, MessageCircleReply, Paperclip, Send, Star, X } from 'lucide-react';
import { GuildBanner, accent, fmt } from './shell';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MEMBER_LANG, STR, memberLocale } from '../../i18n/member';
import { markSeen } from './seen';
import MessageContent from '../../components/MessageContent';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import ServiceFacts from '../../components/catalog/ServiceFacts';
import Recorder from '../../components/Recorder';
import toast from 'react-hot-toast';
import api from '../../api';

// One ticket, as the requester reads and answers it (pages/MemberPortal.jsx)

// Files picked before sending (v5.0): a button, the chosen names, each removable
export function FilePicker({ files, setFiles, rules }) {
  if (!rules?.enabled) return null;
  const max = rules.maxFiles || 5;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 cursor-pointer">
        <Paperclip size={12} aria-hidden="true" /> {STR.attach}
        <input type="file" multiple className="sr-only" onChange={e => { setFiles(f => [...f, ...Array.from(e.target.files || [])].slice(0, max)); e.target.value = ''; }} />
      </label>
      {files.map((f, i) => (
        <span key={`${f.name}${i}`} className="inline-flex items-center gap-1 text-[11px] text-ink-2 bg-overlay/5 rounded-md px-2 py-1">
          {f.name}
          <button type="button" aria-label={`${STR.attach} : ${f.name} ✕`} onClick={() => setFiles(x => x.filter((_, j) => j !== i))} className="text-ink-4 hover:text-red-400"><X size={11} /></button>
        </span>
      ))}
      {files.length < max && <Recorder labels={STR.recorder} onFile={f => { if (f.size > rules.maxMb * 1048576) { toast.error(STR.recorder.tooBig.replace('{mb}', rules.maxMb)); return; } setFiles(x => [...x, f].slice(0, max)); }} onError={msg => toast.error(msg)} />}
      <span className="text-[11px] text-ink-4">{STR.fileHint.replace('{max}', max).replace('{mb}', rules.maxMb)}</span>
    </div>
  );
}

export const sendFiles = (guildId, ticketId, content, files) => {
  const fd = new FormData();
  fd.append('content', content);
  for (const f of files) fd.append('files', f);
  return api.post(`/member/tickets/${guildId}/${ticketId}/messages`, fd);
};

// The solution proposed by the staff (v5.1): « it is solved » closes, « not yet » says what is wrong
export function ResolutionBanner({ guildId, ticketId, solution, onDone }) {
  const [refusing, setRefusing] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async accept => {
    setBusy(true); setError('');
    try { await api.post(`/member/tickets/${guildId}/${ticketId}/resolution`, accept ? { accept: true } : { accept: false, comment: comment.trim() }); await onDone(); }
    catch (err) { setError(err.response?.data?.error || STR.error2); }
    setBusy(false);
  };
  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3" role="region" aria-label={STR.solTitle}>
      <p className="text-sm font-semibold text-emerald-300">✅ {STR.solTitle}</p>
      {solution && <p className="text-sm text-ink-1 whitespace-pre-wrap"><MessageContent text={solution} /></p>}
      <p className="text-xs text-ink-3">{STR.resolvedHint}</p>
      {refusing && (
        <textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} maxLength={1000} aria-label={STR.resolvedRefusePh} placeholder={STR.resolvedRefusePh}
          className="w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50" />
      )}
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {!refusing ? (
          <>
            <button onClick={() => send(true)} disabled={busy} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50">{STR.solAccept}</button>
            <button onClick={() => setRefusing(true)} disabled={busy} className="px-4 py-2 rounded-lg border border-overlay/10 text-sm text-ink-2 hover:text-ink-1">{STR.resolvedRefuse}</button>
          </>
        ) : (
          <button onClick={() => send(false)} disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50">{STR.resolvedSend}</button>
        )}
      </div>
    </div>
  );
}

// Where a request stands (v15.5), in the words of the requester: from the kind of the status only
// (utils/memberPortal.js), never the name the space gives it
export function stepsOf(t) {
  if (t.merged_into) return null;
  const closed = t.status === 'closed', resolved = !!t.resolved_at, waiting = !closed && !resolved && t.stage === 'waiting';
  const taken = closed || resolved || waiting || t.assigned || t.stage === 'in_progress';
  const wait = t.todo === null ? 'hold' : 'waiting';
  const steps = ['received', 'taken', ...(waiting ? [wait] : []), closed && !resolved ? 'closed' : 'resolved'];
  const now = closed || resolved ? steps.length - 1 : waiting ? 2 : taken ? 1 : 0;
  // Told only while there is something to add; « confirm it » is for who may
  const hint = closed || (resolved && t.todo === null) ? null : steps[now];
  const at = { received: t.created_at, resolved: t.resolved_at, closed: t.closed_at };
  return { steps, now, over: closed, hint, at };
}
// onReply: takes to the box where the awaited answer is written (v20.1)
export function Progress({ ticket, onReply }) {
  const p = stepsOf(ticket);
  if (!p) return null;
  return (
    <section aria-label={STR.track.title} className="space-y-2">
      <ol className="flex flex-col sm:flex-row gap-2">
        {p.steps.map((k, i) => {
          const done = i < p.now || p.over, now = i === p.now;
          return (
            <li key={k} aria-current={now ? 'step' : undefined} className={`flex flex-1 items-center gap-2 rounded-lg border-l-4 sm:border-l-0 sm:border-t-4 bg-overlay/3 px-3 py-2 text-xs ${now ? 'border-primary font-semibold text-ink-1' : done ? 'border-emerald-600 text-ink-2' : 'border-overlay/15 text-ink-3'}`}>
              {done ? <Check size={13} className="text-emerald-400 shrink-0" aria-hidden="true" /> : <span className={`w-2 h-2 rounded-full shrink-0 ${now ? 'bg-primary' : 'border border-ink-4'}`} aria-hidden="true" />}
              <span className="min-w-0">{STR.track[k]}{done && !now && <span className="sr-only"> ({STR.track.done})</span>}
                {p.at[k] && done && !now && <span className="block text-[11px] font-normal text-ink-3">{STR.news.stepOn.replace('{date}', new Date(p.at[k]).toLocaleDateString(memberLocale, { day: 'numeric', month: 'short' }))}</span>}</span>
            </li>
          );
        })}
      </ol>
      {p.hint && <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-ink-2">{STR.track.hint[p.hint]}</p>{p.steps[p.now] === 'resolved' && !p.over && p.at.resolved && <span className="text-xs text-ink-3">{fmt(p.at.resolved)}</span>}
        {onReply && ticket.todo === 'reply' && <button type="button" onClick={onReply} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-sm font-semibold"><MessageCircleReply size={14} aria-hidden="true" />{STR.news.replyNow}</button>}</div>}
    </section>
  );
}

// followed: opened by the link of a form, without signing in (v14.9, pages/FollowTicket.jsx)
export function TicketView({ guildId, ticketId, me, followed = false }) {
  const navigate = useNavigate();
  const arrived = useLocation().state; // v14: said once, on arriving from the form
  const filesFailed = arrived?.filesFailed === true, extra = Array.isArray(arrived?.extra) ? arrived.extra : [];
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const load = () => api.get(`/member/tickets/${guildId}/${ticketId}`).then(r => { setData(r.data); if (document.visibilityState === 'visible') markSeen(guildId, ticketId, r.data.messages || []); }).catch(() => setError(true));
  const box = useRef(null);
  useEffect(() => {
    load();
    // New staff answers show up without reloading
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => clearInterval(timer);
  }, [guildId, ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reply, setReply] = useState('');
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');
  usePortalHead(data?.guild, data?.ticket ? `#${data.ticket.id}` : STR.title);
  const send = async () => {
    setSending(true); setReplyError('');
    try {
      if (files.length) await sendFiles(guildId, ticketId, reply.trim(), files);
      else await api.post(`/member/tickets/${guildId}/${ticketId}/messages`, { content: reply.trim() });
      setReply(''); setFiles([]);
      await load();
    } catch (err) { setReplyError(err.response?.data?.error || STR.error2); }
    setSending(false);
  };
  if (error) return <p className="text-sm text-ink-3 py-10 text-center">{followed ? STR.follow.invalid : STR.notFound} <Link to="/espace/tickets" className="underline">{STR.back}</Link></p>;
  if (!data) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  const { guild, ticket: t, messages } = data;
  const readOnly = data.access === 'org'; // a ticket of their organisation (v5.3): read only
  return (
    <div className="space-y-5">
      {followed ? <p className="text-xs text-ink-3">{STR.follow.hint}</p> : <button onClick={() => navigate('/espace/tickets')} className="inline-flex items-center gap-1.5 text-xs text-ink-3 hover:text-ink-1">
        <ArrowLeft size={13} /> {STR.back}
      </button>}
      {extra.length > 0 && (
        <div role="status" className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-1.5">
          <p className="text-sm text-ink-1">{STR.publicForm.alsoOpened}</p>
          <ul className="space-y-1">{extra.map(x => <li key={x.id}><Link to={`/espace/${guildId}/${x.id}`} className="text-sm text-primary-light underline">{`#${x.id} — ${x.subject}`}</Link></li>)}</ul>
        </div>
      )}
      {filesFailed && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 text-sm text-ink-1">{STR.filesFailed}</p>}
      <GuildBanner guild={guild} />
      <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-ink-1 mt-2"><span className="font-mono text-ink-4 mr-1.5">#{t.id}</span>{t.subject || '—'}</h1>
            {t.confidential && <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-400">🔒 {STR.confidentialBadge}</p>}
            <p className="text-[11px] text-ink-4 mt-1">{STR.opened} {fmt(t.created_at)}{t.closed_at ? ` · ${STR.closed} ${fmt(t.closed_at)}` : ''}{readOnly && t.requester ? ` · ${STR.orgBy.replace('{name}', t.requester)}` : ''}</p>
          </div>
          <StatusBadge ticket={t} />
        </div>
        <Progress ticket={t} onReply={readOnly ? undefined : () => { box.current?.scrollIntoView({ block: 'center' }); box.current?.focus(); }} />
        {t.status === 'open' && !t.resolved_at && t.service && (t.service.asked ? <p role="note" className="text-sm text-ink-2">{STR.service.waiting}</p> : <ServiceFacts service={t.service} />)}
        <div className="flex flex-wrap items-center gap-3">
          {t.rating && (
            <span className="inline-flex items-center gap-1 text-xs text-ink-2" aria-label={`${STR.rating} : ${t.rating}/5`}>
              {STR.rating} {[1, 2, 3, 4, 5].map(i => <Star key={i} size={12} className={i <= t.rating ? 'text-amber-400 fill-amber-400' : 'text-ink-4'} />)}
            </span>
          )}
          {!readOnly && <a href={`/api/member/tickets/${guildId}/${ticketId}/transcript?lang=${MEMBER_LANG}`}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/15">
            <Download size={12} /> {STR.transcript}
          </a>}
        </div>
        {readOnly && <p className="text-xs text-ink-3" role="note">{STR.orgReadOnly}</p>}
      </div>

      {data.tasks?.length > 0 && (
        <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-1.5" aria-label={STR.tasks}>
          <h2 className="text-sm font-semibold text-ink-1">{STR.tasks}</h2>
          <ul className="space-y-1">
            {data.tasks.map((k, i) => (
              <li key={i} className="text-sm flex items-center gap-2">
                <span aria-hidden="true">{k.state === 'done' ? '✅' : k.state === 'na' ? '➖' : '⬜'}</span>
                <span className={k.state === 'todo' ? 'text-ink-1' : 'text-ink-3 line-through'}>{k.title}</span>
                {k.dueAt && k.state === 'todo' && <span className="text-[11px] text-ink-4">{fmt(k.dueAt)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!readOnly && t.status === 'open' && t.resolved_at && <ResolutionBanner guildId={guildId} ticketId={ticketId} solution={t.resolution} onDone={load} />}
      {data.files?.length > 0 && (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-3">
          <p className="text-xs font-semibold text-ink-2 mb-2">{STR.files}</p>
          <ul className="flex flex-wrap gap-2">
            {data.files.map(f => (
              <li key={f.id}><a href={`/api/member/tickets/${guildId}/${ticketId}/files/${f.id}`} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">
                <FileText size={12} aria-hidden="true" /> {f.filename}
              </a></li>
            ))}
          </ul>
        </div>
      )}
      <ol className="space-y-3" aria-label="Messages">
        {!messages.length && <li className="text-center text-xs text-ink-4 py-6">{STR.noMessages}</li>}
        {messages.map(m => m.kind === 'event' ? (
          <li key={m.id} className="flex items-center gap-3">
            <span className="h-px flex-1 bg-overlay/8" />
            <span className="text-[11px] text-ink-3 text-center">{m.content} · {fmt(m.created_at)}</span>
            <span className="h-px flex-1 bg-overlay/8" />
          </li>
        ) : (
          <li key={m.id} className={`flex ${m.kind === 'staff' ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.kind === 'staff' ? 'bg-surface-card border border-overlay/8 text-ink-1' : 'bg-primary text-white'}`}>
              <p className={`text-[11px] font-semibold ${m.kind === 'staff' ? 'text-primary-light' : 'text-white'}`}>
                {m.kind === 'me' ? STR.you : m.author || STR.member}
              </p>
              <p className="text-sm whitespace-pre-wrap wrap-break-word mt-0.5">
                {m.deleted ? <em className="opacity-80">{STR.deleted}</em> : <MessageContent text={m.content} light={m.kind !== 'staff'} />}
              </p>
              <p className={`text-[10px] mt-1 ${m.kind === 'staff' ? 'text-ink-4' : 'text-white'}`}>{fmt(m.created_at)}{m.edited && !m.deleted ? ` · ${STR.edited}` : ''}</p>
            </div>
          </li>
        ))}
      </ol>
      {readOnly ? null : t.status === 'open' && !t.merged_into ? (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-3 space-y-2">
          <textarea ref={box} value={reply} onChange={e => setReply(e.target.value)} rows={3} maxLength={2000} aria-label={STR.replyPh} placeholder={STR.replyPh}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && (reply.trim() || files.length)) send(); }}
            className="w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50 resize-y" />
          <FilePicker files={files} setFiles={setFiles} rules={data.upload} />
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] text-ink-4">{me?.email ? STR.replyWeb : STR.reply}</p>
            {replyError && <p className="text-xs text-red-400" role="alert">{replyError}</p>}
            <button onClick={send} disabled={(!reply.trim() && !files.length) || sending} style={accent(guild)}
              className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50">
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {STR.send}
            </button>
          </div>
        </div>
      ) : <p className="text-xs text-ink-4 text-center">{STR.closedTicket}</p>}
      <PortalLegal guild={guild} className="pt-2 border-t border-overlay/6" />
    </div>
  );
}

export function statusOf(t) {
  if (t.merged_into) return { label: STR.status.merged, cls: 'bg-overlay/6 text-ink-2 border-overlay/10' };
  if (t.status === 'closed') return { label: STR.status.closed, cls: 'bg-overlay/6 text-ink-2 border-overlay/10' };
  // todo === null: the support waits for something else than this person
  if (t.resolved_at) return { label: t.todo === null ? STR.list.resolved : STR.resolvedStatus, cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' };
  if (t.stage === 'waiting') return { label: t.todo === null ? STR.list.hold : STR.status.waiting, cls: 'bg-amber-500/10 text-amber-400 border-amber-500/25' };
  if (t.stage === 'in_progress') return { label: STR.status.in_progress, cls: 'bg-sky-500/10 text-sky-400 border-sky-500/25' };
  if (t.assigned) return { label: STR.status.assigned, cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' };
  return { label: STR.status.received, cls: 'bg-primary/10 text-primary-light border-primary/25' };
}

export function StatusBadge({ ticket }) {
  const s = statusOf(ticket);
  return <span className={`max-w-full px-2 py-0.5 rounded-md border text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
}
