import React, { useEffect, useState } from 'react';
import { Fingerprint, Loader2, ShieldCheck } from 'lucide-react';
import api from '../api';
import useDialog from '../hooks/useDialog';
import { onAsk } from '../utils/identity';

// « Confirme que c'est toi » before a sensitive setting: the password, a 2FA code or a passkey. The
// refused request is sent again on its own afterwards. An account without any of them never sees it.
const canPasskey = () => typeof window.PublicKeyCredential === 'function';
const LABEL = { password: 'Mot de passe', totp: 'Code à 6 chiffres ou code de secours' };
function Ask({ methods, onDone }) {
  const [method, setMethod] = useState(methods.find(m => LABEL[m]));
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useDialog(() => onDone(false), { busy });
  const other = methods.find(m => LABEL[m] && m !== method);
  const send = async body => {
    setBusy(true); setError('');
    try { await api.post('/identity', body); onDone(true); } catch (err) { setError(err.response?.data?.error || 'Erreur'); setValue(''); setBusy(false); }
  };
  const passkey = async () => {
    setBusy(true); setError('');
    try {
      const { startAuthentication } = await import('@simplewebauthn/browser');
      const { data } = await api.post('/auth/passkey/options');
      const response = await startAuthentication({ optionsJSON: data.options });
      await send({ challengeId: data.challengeId, response });
    } catch (err) { if (err?.name !== 'NotAllowedError') setError(err.response?.data?.error || 'Passkey impossible'); setBusy(false); }
  };
  return (
    <div ref={ref} className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="identity-title">
      <form onSubmit={e => { e.preventDefault(); send(method === 'password' ? { password: value } : { code: value.trim() }); }}
        className="w-full max-w-sm bg-surface-card border border-overlay/8 rounded-2xl p-5 space-y-4">
        <div className="space-y-1">
          <h2 id="identity-title" className="text-sm font-semibold text-ink-1 flex items-center gap-2"><ShieldCheck size={16} className="text-primary-light" aria-hidden="true" /><span>Confirme que c'est toi</span></h2>
          <p className="text-xs text-ink-3">Ce réglage est sensible. La confirmation reste valable un quart d'heure.</p>
        </div>
        {method && (
          <label key={method} className="block space-y-1 text-xs text-ink-3"><span className="block">{LABEL[method]}</span>
            <input type={method === 'password' ? 'password' : 'text'} autoComplete={method === 'password' ? 'current-password' : 'one-time-code'} value={value} onChange={e => setValue(e.target.value)}
              aria-invalid={!!error} aria-describedby={error ? 'identity-error' : undefined} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" />
          </label>
        )}
        {error && <p id="identity-error" role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy || !value.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Confirmer</button>
          <button type="button" onClick={() => onDone(false)} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-ink-1">Annuler</button>
        </div>
        {(other || (methods.includes('passkey') && canPasskey())) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-overlay/6 pt-3">
            {other && <button type="button" disabled={busy} onClick={() => { setMethod(other); setValue(''); setError(''); }} className="min-h-6 text-xs text-ink-2 underline underline-offset-2 hover:text-ink-1">{other === 'password' ? 'Utiliser mon mot de passe' : 'Utiliser un code 2FA'}</button>}
            {methods.includes('passkey') && canPasskey() && <button type="button" disabled={busy} onClick={passkey} className="min-h-6 text-xs text-ink-2 underline underline-offset-2 hover:text-ink-1 inline-flex items-center gap-1"><Fingerprint size={12} aria-hidden="true" />Utiliser une passkey</button>}
          </div>
        )}
      </form>
    </div>
  );
}

export default function IdentityDialog() {
  const [ask, setAsk] = useState(null);
  useEffect(() => onAsk(setAsk), []);
  if (!ask) return null;
  return <Ask methods={ask.methods} onDone={ok => { setAsk(null); ask.done(ok); }} />;
}
