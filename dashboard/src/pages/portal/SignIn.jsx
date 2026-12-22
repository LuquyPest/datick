import React, { useEffect, useState } from 'react';
import { INPUT } from './shell';
import { Link } from 'react-router-dom';
import { Loader2, Mail } from 'lucide-react';
import OrgContextBanner from '../../components/OrgContextBanner';
import OrgSsoForm from '../../components/OrgSsoForm';
import { STR } from '../../i18n/member';
import api from '../../api';

// Signing in to the member space (pages/MemberPortal.jsx)

// Sign-in: Discord and/or a link sent by e-mail, whichever the instance offers
export function LoginCard({ error }) {
  const [options, setOptions] = useState(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [mailError, setMailError] = useState('');
  useEffect(() => { api.get('/member/login-options').then(r => setOptions(r.data)).catch(() => setOptions({ discord: true, email: false })); }, []);
  const sendLink = async e => {
    e.preventDefault();
    setBusy(true); setMailError('');
    try { await api.post('/member/auth/email', { email: email.trim() }); setSent(true); } catch (err) { setMailError(err.response?.data?.error || STR.error2); }
    setBusy(false);
  };
  return (
    <div className="max-w-sm mx-auto mt-16 text-center space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink-1">{STR.title}</h1>
        <p className="text-sm text-ink-3 mt-1">{STR.subtitle}</p>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{STR.error[error] || STR.ssoError?.[error] || STR.error.oauth_failed}</p>}
      {!options ? <Loader2 className="animate-spin text-ink-4 mx-auto" /> : <>
        {options.orgSso && <OrgContextBanner audience="members" text={{ title: STR.orgFor, button: STR.orgContinue }} />}
        {options.discord && <>
          <a href="/api/member/auth/discord"
            className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#5865F2] hover:bg-[#4752c4] text-white font-semibold text-sm transition-colors">
            {STR.login}
          </a>
          <p className="text-xs text-ink-4">{STR.loginHint}</p>
        </>}
        {options.discord && options.email && (
          <p className="flex items-center gap-3 text-xs text-ink-4"><span className="h-px flex-1 bg-overlay/8" />{STR.or}<span className="h-px flex-1 bg-overlay/8" /></p>
        )}
        {options.email && (sent ? <p className="text-sm text-emerald-400" role="status">{STR.linkSent}</p> : (
          <form onSubmit={sendLink} className="space-y-2 text-left">
            <label className="block">
              <span className="text-sm text-ink-2 font-medium block mb-1">{STR.emailLabel}</span>
              <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} className={INPUT} />
            </label>
            {mailError && <p className="text-sm text-red-400" role="alert">{mailError}</p>}
            <button type="submit" disabled={busy || !email.trim()}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-primary text-white font-semibold text-sm disabled:opacity-50">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />} {STR.loginEmail}
            </button>
            <p className="text-xs text-ink-4 text-center">{STR.emailHint}</p>
          </form>
        ))}
        {options.orgSso && <>
          {(options.discord || options.email) && <p className="flex items-center gap-3 text-xs text-ink-4"><span className="h-px flex-1 bg-overlay/8" />{STR.or}<span className="h-px flex-1 bg-overlay/8" /></p>}
          <OrgSsoForm audience="members" text={{ button: STR.orgLogin, email: STR.orgEmail, submit: STR.orgSubmit, none: STR.orgNone, failed: STR.error2, choose: STR.orgChoose }} />
        </>}
        {!options.discord && !options.email && !options.orgSso && <p className="text-sm text-ink-3">{STR.noLogin}</p>}
      </>}
    </div>
  );
}

// Landing of the link received by e-mail: the token is in the fragment (#…), used once
export function EmailLinkLanding() {
  const [error, setError] = useState('');
  useEffect(() => {
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    api.post('/member/auth/email/verify', { token })
      .then(() => { window.location.href = '/espace'; })
      .catch(err => setError(err.response?.data?.error || STR.error2));
  }, []);
  return (
    <div className="max-w-sm mx-auto mt-16 text-center space-y-4">
      {error ? <>
        <p className="text-sm text-red-400" role="alert">{error}</p>
        <Link to="/espace" className="inline-block text-sm text-primary-light underline">{STR.newLink}</Link>
      </> : <p className="text-sm text-ink-3 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> {STR.signingIn}</p>}
    </div>
  );
}
