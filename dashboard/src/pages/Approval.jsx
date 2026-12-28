import React, { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import ClientPage, { Confirm, Done, Explain, FIELD, Gone, Main, OTHER, Waiting, useClient, useLink, useSend, useToken } from '../components/ClientPage';
import { pageDate, t } from '../i18n/clientPages';

// /validation#<token>: someone outside the team gives or refuses their agreement on a ticket
// (utils/approvals.js). The token stays in the fragment: never sent in a URL to the server.
export default function Approval() {
  const { api } = useClient();
  const [token, forget] = useToken('/validation');
  const link = useLink(() => (token ? api.post('/approvals/link', { token }).then(r => r.data) : Promise.reject({ gone: true })), [token]);
  const { send, busy, trouble, clear } = useSend();
  const [comment, setComment] = useState('');
  const [asked, setAsked] = useState(null); // the answer to confirm
  const [done, setDone] = useState(null);
  const [gone, setGone] = useState(null);
  if (gone || link.gone) return <Gone reason={gone || link.gone} brand={link.info?.brand} />;
  if (!link.info) return <Waiting link={link} />;
  const { brand, by, ticketId, subject, reason, open, expiresAt } = link.info;
  const answer = async () => {
    const r = await send(JSON.stringify([asked, comment]), attempt => api.post('/approvals/decide', { token, decision: asked, comment, attempt }), setGone);
    if (r) { setDone(asked); forget(); } // the link is spent: it leaves the address bar
  };
  return (
    <ClientPage brand={brand} icon={BadgeCheck} title={t('apTitle')} from={!done && `${t('apFrom', { by, id: ticketId })}${subject ? ` — ${subject}` : ''}`}>
      {done ? <Done>{t(done === 'approved' ? 'apDoneYes' : 'apDoneNo')}</Done> : <>
        <blockquote className="text-sm text-ink-1 bg-overlay/4 border-l-4 border-overlay/20 rounded-r-xl px-3 py-2.5 whitespace-pre-wrap wrap-anywhere">{reason}</blockquote>
        <Explain ask={t('apAsk')} effect={t(open === false ? 'apOver' : 'apEffect')} next={t('apNext', { by })} />
        <label className="block text-sm text-ink-2">{t('apComment')}
          <textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} rows={3} disabled={busy} className={FIELD} />
        </label>
        {asked ? <Confirm key={asked} brand={brand} title={t(asked === 'approved' ? 'apSureYes' : 'apSureNo')} yes={t(asked === 'approved' ? 'apDoYes' : 'apDoNo')} onYes={answer} onBack={() => { setAsked(null); clear(); }} busy={busy} trouble={trouble} />
          : <div className="flex flex-wrap gap-2">
            <Main brand={brand} onClick={() => setAsked('approved')} className="flex-1 min-w-40">{t('apYes')}</Main>
            <button type="button" onClick={() => setAsked('rejected')} className={`${OTHER} flex-1 min-w-40`}>{t('apNo')}</button>
          </div>}
        <p className="text-xs text-ink-3">{expiresAt && <>{t('until', { date: pageDate(expiresAt) })} </>}{t('only')}</p>
      </>}
    </ClientPage>
  );
}
