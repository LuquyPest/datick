import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import ClientPage, { Done, Explain, FIELD, Gone, MAIN, Main, OTHER, Trouble, useClient, useSend } from '../components/ClientPage';
import { translateText } from '../i18n';
import { t } from '../i18n/clientPages';

// /reset-password: ask for the link (no token) or choose a new password (?token= from the e-mail)
export default function ResetPassword() {
  const [params] = useSearchParams();
  const { api, sample, token: given } = useClient();
  const token = sample ? given : params.get('token');
  const { send, busy, trouble } = useSend();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [differ, setDiffer] = useState(false);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(sample && token === 'expired');
  const request = async e => {
    e.preventDefault();
    if (await send(email, () => api.post('/auth/password-reset', { email }))) setSent(true);
  };
  const choose = async e => {
    e.preventDefault();
    if (password !== confirm) { setDiffer(true); return; }
    if (await send(password, attempt => api.post('/auth/password-reset/confirm', { token, password, attempt }), () => setGone(true))) setDone(true);
  };
  const back = <p className="text-center"><a href="/login" className="text-sm text-ink-2 hover:text-ink-1 underline">{t('pwLogin')}</a></p>;
  if (gone) return <Gone text={t('pwGoneText')} what={t('pwGoneDo')}><p><a href="/reset-password" className={MAIN}>{t('pwOther')}</a></p>{back}</Gone>;
  return (
    <ClientPage icon={KeyRound} title={t(token ? 'pwNewTitle' : 'pwTitle')}>
      {done ? <><Done text={t('pwDoneText')}>{t('pwDone')}</Done><a href="/login" className={MAIN}>{t('inLogin')}</a></>
        : token ? (
          <form onSubmit={choose} className="space-y-4">
            <Explain ask={t('pwNewAsk')} effect={t('pwNewEffect')} next={t('pwNewNext')} />
            <label className="block text-sm text-ink-2">{t('inPassword')}<input type="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={busy} className={FIELD} /></label>
            <label className="block text-sm text-ink-2">{t('inAgain')}<input type="password" autoComplete="new-password" required value={confirm} onChange={e => { setConfirm(e.target.value); setDiffer(false); }} aria-invalid={differ} disabled={busy} className={FIELD} /></label>
            {differ && <p role="alert" className="text-sm text-red-400">{t('inDiffer')}</p>}
            <Trouble trouble={trouble} said={translateText} />
            <Main type="submit" busy={busy} disabled={!password} className="w-full">{typeof trouble === 'string' ? t('retry') : t('pwSave')}</Main>
          </form>
        ) : sent ? <>
          <Done text={t('pwSentText')}>{t('pwSent')}</Done>
          <p className="text-sm text-ink-2">{t('pwSentDo')}</p>
          <button type="button" onClick={() => setSent(false)} className={OTHER}>{t('pwOther')}</button>
        </> : (
          <form onSubmit={request} className="space-y-4">
            <Explain ask={t('pwAsk')} effect={t('pwEffect')} next={t('pwNext')} />
            <label className="block text-sm text-ink-2">{t('pwEmail')}<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} disabled={busy} className={FIELD} /></label>
            <Trouble trouble={trouble} said={translateText} />
            <Main type="submit" busy={busy} disabled={!email} className="w-full">{typeof trouble === 'string' ? t('retry') : t('pwSend')}</Main>
          </form>
        )}
      {!done && back}
    </ClientPage>
  );
}
