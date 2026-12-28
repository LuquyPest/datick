import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import ClientPage, { Confirm, Done, Explain, Gone, Main, Waiting, useClient, useLink, useSend, useToken } from '../components/ClientPage';
import MessageContent from '../components/MessageContent';
import { t } from '../i18n/clientPages';
import { STR } from '../i18n/member';

// /solution#<space>.<token>: the requester confirms the solution the staff proposed
// (utils/resolution.js). The token stays in the fragment: never sent in a URL to the server.
export default function Solution() {
  const { api } = useClient();
  const [token, forget] = useToken('/solution');
  const link = useLink(() => (token ? api.post('/resolution/link', { token }).then(r => r.data) : Promise.reject({ gone: true })), [token]);
  const { send, busy, trouble, clear } = useSend();
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(null);
  if (gone || link.gone) return <Gone reason={gone || link.gone} brand={link.info?.brand} />;
  if (!link.info) return <Waiting link={link} />;
  const { brand, ticketId, subject, solution } = link.info;
  const accept = async () => {
    if (await send('accept', attempt => api.post('/resolution/accept', { token, attempt }), setGone)) { setDone(true); forget(); }
  };
  return (
    <ClientPage brand={brand} icon={CheckCircle2} title={STR.solTitle} from={`#${ticketId}${subject ? ` · ${subject}` : ''}`}>
      {done ? <Done>{STR.solThanks}</Done> : <>
        <div className="text-sm text-ink-1 whitespace-pre-wrap wrap-anywhere bg-overlay/4 border-l-4 border-overlay/20 rounded-r-xl px-4 py-3"><MessageContent text={solution} /></div>
        <Explain ask={t('soAsk')} effect={t('soEffect')} next={t('soNext')} />
        {sure ? <Confirm brand={brand} title={t('soSure')} yes={t('soDo')} onYes={accept} onBack={() => { setSure(false); clear(); }} busy={busy} trouble={trouble} />
          : <Main brand={brand} icon={CheckCircle2} onClick={() => setSure(true)} className="w-full">{STR.solAccept}</Main>}
        <p className="text-sm text-ink-2">{STR.solNotYet}</p>
      </>}
    </ClientPage>
  );
}
