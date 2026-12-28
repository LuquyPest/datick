import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import ClientPage, { Done, Explain, FIELD, Gone, MAIN, Main, Trouble, Waiting, useClient, useLink, useSend } from '../components/ClientPage';
import { translateText } from '../i18n';
import { pageDate, t } from '../i18n/clientPages';

// Kept while the person signs in, to come back here afterwards (pages/GuildSelect.jsx)
export const PENDING_KEY = 'datick.pendingInvitation';

// /invitation?token=… : link of an invitation to the team of a space (utils/invitations.js)
export default function Invitation() {
  const [params] = useSearchParams();
  const { api, sample, token: given } = useClient();
  const token = sample ? given : params.get('token') || '';
  const link = useLink(() => api.get('/auth/invitation', { params: { token } }).then(r => r.data), [token]);
  const { send, busy, trouble } = useSend();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [differ, setDiffer] = useState(false);
  const [done, setDone] = useState(null);
  const [gone, setGone] = useState(null);
  useEffect(() => { if (!sample) try { sessionStorage.removeItem(PENDING_KEY); } catch { /* storage off */ } }, [sample]);
  const closed = gone || link.gone;
  if (closed) return (
    <Gone reason={closed} brand={link.info?.brand} text={closed === 'used' ? t('inUsedText') : undefined} what={closed === 'used' ? t('inUsedDo') : undefined}>
      {closed === 'used' && <p><a href="/login" className="text-sm text-primary-light underline">{t('inLogin')}</a></p>}
    </Gone>);
  if (!link.info) return <Waiting link={link} />;
  const { info } = link, { brand, space } = info;
  const accept = async e => {
    e.preventDefault();
    if (!info.signedIn && password !== confirm) { setDiffer(true); return; }
    setDiffer(false);
    const r = await send(JSON.stringify([name, password]), attempt => api.post('/auth/invitation/accept', info.signedIn ? { token, attempt } : { token, displayName: name, password, attempt }), setGone);
    if (r) setDone(r);
  };
  const signIn = () => {
    if (sample) return;
    try { sessionStorage.setItem(PENDING_KEY, token); } catch { /* storage off */ }
    window.location.href = '/login';
  };
  const role = t(info.role === 'fondateur' ? 'inFounder' : 'inSupport');
  return (
    <ClientPage brand={brand} icon={UserPlus} title={t('inTitle', { space })} from={!done && t('inFrom', { by: info.invitedBy, role })}>
      {done ? <>
        <Done text={t('inNext')}>{t('inDone', { space })}</Done>
        <a href={done.redirect || '/select-guild'} className={MAIN}>{t(done.redirect === '/login' ? 'inLogin' : 'inOpen')}</a>
      </> : (
        <form onSubmit={accept} className="space-y-4">
          <Explain ask={info.signedIn ? t('inAskSigned', { name: info.signedIn.username }) : t(info.needsLogin ? 'inAskLogin' : 'inAskNew', { email: info.email })} effect={t('inEffect')} next={t('inNext')} />
          {!info.signedIn && !info.needsLogin && <>
            <label className="block text-sm text-ink-2">{t('inName')}<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} autoComplete="name" disabled={busy} className={FIELD} /></label>
            <label className="block text-sm text-ink-2">{t('inPassword')}<input type="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={busy} className={FIELD} /></label>
            <label className="block text-sm text-ink-2">{t('inAgain')}<input type="password" autoComplete="new-password" required value={confirm} onChange={e => { setConfirm(e.target.value); setDiffer(false); }} aria-invalid={differ} disabled={busy} className={FIELD} /></label>
          </>}
          {differ && <p role="alert" className="text-sm text-red-400">{t('inDiffer')}</p>}
          <Trouble trouble={trouble} said={translateText} />
          {info.needsLogin ? <Main brand={brand} onClick={signIn} className="w-full">{t('inLogin')}</Main>
            : <Main type="submit" brand={brand} busy={busy} disabled={!info.signedIn && (!name || !password)} className="w-full">{typeof trouble === 'string' ? t('retry') : t('inJoin')}</Main>}
          {info.expiresAt && <p className="text-xs text-ink-3">{t('until', { date: pageDate(info.expiresAt) })}</p>}
        </form>
      )}
    </ClientPage>
  );
}
