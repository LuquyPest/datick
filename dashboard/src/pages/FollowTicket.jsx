import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ClientPage, { Explain, Gone, Waiting, useClient, useLink } from '../components/ClientPage';
import { t } from '../i18n/clientPages';
import { STR } from '../i18n/member';
import { Progress, TicketView } from './portal/ticket';

// One request followed by its link (v14.9, /suivi/<space>/<ticket>#<secret>, utils/followLinks.js):
// no sign-in, and nothing but this ticket. The secret is taken off the address bar at once.
export default function FollowTicket() {
  const real = useParams();
  const { api, sample, token, params = real } = useClient(), { guildId, ticketId } = params;
  const [secret] = useState(() => (sample ? token : window.location.hash.slice(1)));
  const link = useLink(() => {
    if (secret && !sample) window.history.replaceState(window.history.state, '', window.location.pathname);
    // Without the secret (page loaded again): the session may still hold it
    return secret ? api.post('/member/follow', { guildId, ticketId: Number(ticketId), secret }).then(r => r.data) : api.get(`/member/tickets/${guildId}/${ticketId}`).then(r => ({ brand: r.data?.guild }));
  }, [guildId, ticketId, secret]);
  if (link.gone) return <Gone reason={link.gone} title={STR.follow.invalid} text={t('foGone')} what={t('foGoneDo')}><p><Link to="/espace" className="text-sm text-primary-light underline">{STR.follow.signIn}</Link></p></Gone>;
  if (!link.info) return <Waiting link={link} />;
  return (
    <ClientPage brand={link.info.brand} home wide plain>
      <Explain ask={t('foAsk')} effect={t('foEffect')} next={t('foNext')} />
      {sample ? <Example /> : <TicketView guildId={guildId} ticketId={ticketId} me={{ email: true }} followed />}
    </ClientPage>
  );
}

// What the preview shows in place of a real conversation
function Example() {
  const ago = h => new Date(Date.now() - h * 36e5).toISOString(), at = ago(26);
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-4">
      <p className="text-lg font-bold text-ink-1"><span className="font-mono text-ink-4 mr-1.5">#128</span>{STR.homePage.sample}</p>
      <Progress ticket={{ id: 128, status: 'open', stage: 'in_progress', assigned: true, created_at: at }} />
      <textarea rows={3} aria-label={STR.replyPh} placeholder={STR.replyPh} className="w-full bg-surface border border-overlay/12 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4" />
    </div>
  );
}
