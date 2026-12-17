import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Loader2, Lock } from 'lucide-react';
import api from '../api';
import { STR, MEMBER_LANG, memberLocale } from '../i18n/member';

// /secret#sec_<space>_<token> (utils/ticketSecrets.js): opens a secret once, or gives the one that was
// asked. The token stays in the fragment, and nothing is used before the click: a chat or a mail filter
// that visits the link changes nothing.
export default function SecretLink() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(null);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { document.title = STR.secTitle; }, []);
  const failed = err => setError(err.response?.status === 410 || !err.response ? STR.solGone : err.response.status === 429 ? STR.ssoError.too_many : STR.error2);
  useEffect(() => {
    if (!token) { setError(STR.solGone); return; }
    api.post('/secrets/link', { token }).then(r => setInfo(r.data)).catch(failed);
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const forget = () => window.history.replaceState(null, '', '/secret'); // the link is used: out of the address bar
  const open = async () => {
    setBusy(true);
    try { setValue((await api.post('/secrets/open', { token })).data.value); forget(); } catch (err) { failed(err); }
    setBusy(false);
  };
  const give = async e => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/secrets/give', { token, value: typed }); setTyped(''); setDone(true); forget(); } catch (err) { failed(err); }
    setBusy(false);
  };
  const button = 'w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2';
  return (
    <div data-no-translate lang={MEMBER_LANG} className="min-h-screen bg-base flex items-center justify-center p-4">
      <main className="w-full max-w-lg bg-surface-card border border-overlay/8 rounded-2xl p-6 space-y-4">
        {error ? <p className="text-sm text-ink-2 text-center" role="alert">{error}</p>
          : !info ? <div className="flex justify-center py-6"><Loader2 className="animate-spin text-ink-4" /></div>
          : done ? <p className="text-sm text-ink-1 text-center" role="status">{STR.secSent}</p>
          : (
            <>
              <p className="text-xs text-ink-3">{info.space}</p>
              <h1 className="text-lg font-bold text-ink-1 inline-flex items-center gap-2"><KeyRound size={18} className="text-primary-light shrink-0" aria-hidden="true" />{info.kind === 'request' ? STR.secAskTitle : STR.secTitle}</h1>
              {info.label && <p className="text-sm text-ink-1 break-words">{info.label}</p>}
              {info.kind === 'request' ? (
                <form onSubmit={give} className="space-y-3">
                  <label className="block text-xs text-ink-3">{STR.secValue}
                    <textarea value={typed} onChange={e => setTyped(e.target.value)} rows={3} maxLength={4000} required autoComplete="off" spellCheck={false}
                      className="mt-1 w-full bg-surface border border-overlay/8 text-ink-1 rounded-xl px-3 py-2 text-sm font-mono focus:outline-hidden focus:border-primary" />
                  </label>
                  <p className="text-xs text-ink-3">{STR.secAskHint}</p>
                  <button type="submit" disabled={busy || !typed.trim()} className={button}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} aria-hidden="true" />}{STR.send}</button>
                </form>
              ) : value === null ? (
                <>
                  <p className="text-sm text-ink-2">{STR.secOnce}</p>
                  <button type="button" onClick={open} disabled={busy} className={button}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} aria-hidden="true" />}{STR.secOpen}</button>
                </>
              ) : (
                <>
                  <pre className="text-sm text-ink-1 bg-overlay/4 rounded-xl px-4 py-3 whitespace-pre-wrap break-all font-mono" aria-live="polite">{value}</pre>
                  <button type="button" onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})} className={button}><Copy size={14} aria-hidden="true" />{copied ? STR.secCopied : STR.secCopy}</button>
                  <p className="text-xs text-ink-3">{STR.secGone}</p>
                </>
              )}
              {value === null && <p className="text-xs text-ink-4">{STR.secUntil.replace('{date}', new Date(info.expiresAt).toLocaleString(memberLocale, { dateStyle: 'medium', timeStyle: 'short' }))}</p>}
            </>
          )}
      </main>
    </div>
  );
}
