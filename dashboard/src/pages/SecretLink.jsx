import React, { useState } from 'react';
import { Copy, KeyRound, Lock } from 'lucide-react';
import ClientPage, { Confirm, Done, Explain, FIELD, Gone, Main, Trouble, Waiting, useClient, useLink, useSend, useToken } from '../components/ClientPage';
import { pageDate, t } from '../i18n/clientPages';
import { STR } from '../i18n/member';

// /secret#sec_<space>_<token> (utils/ticketSecrets.js): opens a secret once, or gives the one that was
// asked. The token stays in the fragment, and nothing is used before the click: a chat or a mail filter
// that visits the link changes nothing.
export default function SecretLink() {
  const { api } = useClient();
  const [token, forget] = useToken('/secret');
  const link = useLink(() => (token ? api.post('/secrets/link', { token }).then(r => r.data) : Promise.reject({ gone: true })), [token]);
  const { send, busy, trouble, clear } = useSend();
  const [value, setValue] = useState(null);
  const [typed, setTyped] = useState('');
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [gone, setGone] = useState(null);
  const closed = gone || link.gone;
  if (closed) return <Gone reason={closed} brand={link.info?.brand} text={closed === 'used' ? t('seUsedText') : undefined} what={closed === 'used' ? t('seUsedDo') : undefined} />;
  if (!link.info) return <Waiting link={link} />;
  const { brand, kind, label, expiresAt } = link.info, asks = kind === 'request';
  const back = () => { setSure(false); clear(); };
  // The link is used: out of the address bar
  const open = async () => { const r = await send('open', attempt => api.post('/secrets/open', { token, attempt }), setGone); if (r) { setValue(r.value); forget(); } };
  const give = async () => { if (await send(typed, attempt => api.post('/secrets/give', { token, value: typed, attempt }), setGone)) { setTyped(''); setDone(true); forget(); } };
  return (
    <ClientPage brand={brand} icon={KeyRound} title={asks ? STR.secAskTitle : STR.secTitle} from={label}>
      {done ? <Done text=" ">{STR.secSent}</Done> : value !== null ? <>
        <pre className="text-sm text-ink-1 bg-overlay/4 rounded-xl px-4 py-3 whitespace-pre-wrap break-all font-mono" aria-live="polite">{value}</pre>
        <Main brand={brand} icon={Copy} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})} className="w-full">{copied ? STR.secCopied : STR.secCopy}</Main>
        <p className="text-sm text-ink-2">{STR.secGone}</p>
      </> : <>
        <Explain ask={t(asks ? 'seAskGive' : 'seAskOpen')} effect={t(asks ? 'seEffectGive' : 'seEffectOpen')} next={t(asks ? 'seNextGive' : 'seNextOpen')} />
        {asks && <label className="block text-sm text-ink-2">{STR.secValue}
          <textarea value={typed} onChange={e => setTyped(e.target.value)} rows={3} maxLength={4000} autoComplete="off" spellCheck={false} disabled={busy} className={`${FIELD} font-mono`} />
        </label>}
        {sure ? <Confirm brand={brand} title={t(asks ? 'seSureGive' : 'seSure')} text={t(asks ? 'seSureGiveText' : 'seSureText')} yes={t(asks ? 'seDoGive' : 'seDo')} onYes={asks ? give : open} onBack={back} busy={busy} trouble={trouble} />
          : <Main brand={brand} icon={Lock} disabled={asks && !typed.trim()} onClick={() => setSure(true)} className="w-full">{asks ? STR.send : STR.secOpen}</Main>}
        <Trouble trouble={sure ? null : trouble} />
        <p className="text-xs text-ink-3">{t('until', { date: pageDate(expiresAt) })} {t('only')}</p>
      </>}
    </ClientPage>
  );
}
