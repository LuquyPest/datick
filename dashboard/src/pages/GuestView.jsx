import React, { useState } from 'react';
import { ArrowLeft, Lock, LogOut } from 'lucide-react';
import ClientPage, { Explain, Gone, OTHER, Trouble, Waiting, useClient, useLink, useSend } from '../components/ClientPage';
import MessageContent from '../components/MessageContent';
import { pageDate, t } from '../i18n/clientPages';

const SOURCE = { user: 'guUser', reply: 'guReply', scheduled: 'guScheduled', web: 'guWeb', discord: 'guDiscord' };
const State = ({ status }) => <span className={`shrink-0 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${status === 'open' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-overlay/6 text-ink-2 border-overlay/10'}`}>{t(status === 'open' ? 'guStateOpen' : 'guStateClosed')}</span>;

// Read-only page of a temporary guest access (/invite#<token>)
export default function GuestView() {
  const { api, sample, token: given, heading } = useClient();
  // Kept here to try again after a cut; it leaves the address bar at once (history, screen sharing)
  const [token] = useState(() => (sample ? given : window.location.hash.slice(1)));
  const link = useLink(async () => {
    if (token) {
      if (!sample) window.history.replaceState(null, '', '/invite');
      await api.post('/guest/session', { token });
    }
    const me = (await api.get('/guest/me')).data;
    return { me, tickets: (await api.get('/guest/tickets')).data };
  }, [token]);
  const { send, busy, trouble } = useSend();
  const [open, setOpen] = useState(null);
  const [end, setEnd] = useState(null); // 'left' or why the access stopped
  if (end === 'left') return <Gone title={t('guLeft')} text={t('guLeftText')} what={t('unknownDo')} brand={link.info?.me.brand} />;
  const closed = end || link.gone;
  if (closed) return <Gone reason={closed} text={closed === 'expired' ? t('foGone') : undefined} brand={link.info?.me.brand} />;
  if (!link.info) return <Waiting link={link} />;
  const { me, tickets } = link.info, brand = me.brand || (me.guildName ? { name: me.guildName } : null);
  const Sub = heading === 'h1' ? 'h2' : 'h4';
  const view = id => send(`voir ${id}`, () => api.get(`/guest/tickets/${id}`), setEnd).then(r => r && setOpen(r));
  const logout = async () => { await api.post('/guest/logout').catch(() => {}); setEnd('left'); };
  return (
    <ClientPage brand={brand} icon={Lock} title={t('guTitle')} from={t('guHello', { name: me.label })} wide plain>
      {!open && <Explain ask={t('guAsk')} effect={t('guEffect')} next={t('guNext', { date: pageDate(me.expiresAt) })} />}
      <div className="flex flex-wrap items-center gap-3">
        {open && <button type="button" onClick={() => setOpen(null)} className={OTHER}><ArrowLeft size={14} aria-hidden="true" />{t('guList')}</button>}
        {me.includeNotes && <span className="text-xs text-ink-2">{t('guNotes')}</span>}
        <button type="button" onClick={logout} className={`${OTHER} ml-auto`}><LogOut size={14} aria-hidden="true" />{t('guOut')}</button>
      </div>
      <Trouble trouble={trouble} />
      {open ? <>
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4">
          <div className="flex flex-wrap items-start gap-2">
            <Sub className="text-lg font-bold text-ink-1 flex-1 min-w-0 wrap-anywhere"><span className="font-mono text-ink-4 mr-1.5">#{open.ticket.id}</span>{open.ticket.subject || '—'}</Sub>
            <State status={open.ticket.status} />
          </div>
          <p className="text-xs text-ink-3 mt-1 wrap-anywhere">{open.ticket.owner_tag} · {t('guOpened', { date: pageDate(open.ticket.created_at) })}{open.ticket.closed_at ? ` · ${t('guClosed', { date: pageDate(open.ticket.closed_at) })}` : ''}</p>
        </div>
        <ol className="space-y-2.5">
          {open.messages.map(m => (
            <li key={m.id} className={`rounded-xl border px-4 py-2.5 ${m.source === 'web' || m.source === 'discord' ? 'border-dashed border-overlay/10 bg-overlay/2' : m.source === 'user' ? 'border-overlay/6 bg-surface-card' : 'border-primary/20 bg-primary/5'}`}>
              <p className="text-xs text-ink-3 wrap-anywhere"><strong className="text-ink-1">{m.author_tag}</strong> · {t(SOURCE[m.source] || 'guSystem')} · {pageDate(m.created_at)}</p>
              {m.deleted_at ? <p className="text-sm text-ink-3 mt-1 italic">{t('guDeleted')}</p> : <p className="text-sm text-ink-2 mt-1 whitespace-pre-wrap wrap-break-word"><MessageContent text={m.content} /></p>}
            </li>
          ))}
        </ol>
      </> : (
        <section aria-label={t('guList')} className="space-y-2">
          <Sub className="text-sm font-semibold text-ink-1">{t('guList')}</Sub>
          {!tickets.length && <p className="text-sm text-ink-3">{t('guEmpty')}</p>}
          <ul className="space-y-2">{tickets.map(x => (
            <li key={x.id}><button type="button" onClick={() => view(x.id)} disabled={busy} className="w-full text-left flex items-center gap-2 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 hover:border-overlay/12">
              <span className="font-mono text-ink-4 text-xs">#{x.id}</span><span className="flex-1 min-w-0 wrap-anywhere text-sm text-ink-1">{x.subject || '—'}</span><State status={x.status} />
            </button></li>))}</ul>
        </section>
      )}
    </ClientPage>
  );
}
