import React, { useId, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';

// Profil → Sécurité → Double authentification: turned on, turned off or its recovery codes made anew,
// each with a code of the application. The new codes go up to the page (onCodes), which keeps them on
// screen until the person says they are saved: the server never gives them again.
function TotpInput({ value, onChange, autoFocus, label = 'Code 2FA' }) {
  const uid = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={`${uid}-1`} className="text-xs font-medium text-ink-3">{label}</label>
      <input id={`${uid}-1`} type="text" inputMode="numeric" value={value}
        onChange={e => onChange(e.target.value)} placeholder="000 000" maxLength={7}
        autoFocus={autoFocus}
        className="w-full px-3 py-3 rounded-xl bg-overlay/4 border border-overlay/8
                   text-base text-ink-1 placeholder-ink-4 outline-hidden focus:border-primary/50
                   text-center tracking-[0.4em] font-mono transition-colors" />
    </div>
  );
}

export default function TwoFactor({ enabled: twoFaEnabled, loading, required, onCodes, onChange }) {
  const [twoFaStep, setTwoFaStep]         = useState('idle');
  const [qrDataUrl, setQrDataUrl]         = useState('');
  const [secret, setSecret]               = useState('');
  const [showSecret, setShowSecret]       = useState(false);
  const [totpCode, setTotpCode]           = useState('');
  const [twoFaActionLoading, set2FaAL]    = useState(false);
  const [twoFaError, setTwoFaError]       = useState('');

  const reset2Fa = () => { setTwoFaStep('idle'); setTotpCode(''); setTwoFaError(''); setQrDataUrl(''); setSecret(''); setShowSecret(false); };

  const start2FaSetup = async () => {
    set2FaAL(true); setTwoFaError('');
    try {
      const r = await api.post('/profile/2fa/setup');
      setQrDataUrl(r.data.qrDataUrl);
      setSecret(r.data.secret);
      setTotpCode('');
      setTwoFaStep('setup');
    } catch (err) { setTwoFaError(err.response?.data?.error || 'Erreur'); }
    set2FaAL(false);
  };

  const confirm2FaEnable = async (e) => {
    e.preventDefault();
    set2FaAL(true); setTwoFaError('');
    try {
      const r = await api.post('/profile/2fa/enable', { code: totpCode });
      reset2Fa();
      onCodes(r.data.recoveryCodes || null);
      onChange(true);
      toast.success('2FA activé — ton compte est maintenant protégé');
    } catch (err) { setTwoFaError(err.response?.data?.error || 'Code invalide'); }
    set2FaAL(false);
  };

  const confirmRegenCodes = async (e) => {
    e.preventDefault();
    set2FaAL(true); setTwoFaError('');
    try {
      const r = await api.post('/profile/2fa/recovery-codes', { code: totpCode });
      reset2Fa();
      onCodes(r.data.recoveryCodes);
      onChange(true);
    } catch (err) { setTwoFaError(err.response?.data?.error || 'Code invalide'); }
    set2FaAL(false);
  };

  const confirm2FaDisable = async (e) => {
    e.preventDefault();
    set2FaAL(true); setTwoFaError('');
    try {
      await api.post('/profile/2fa/disable', { code: totpCode });
      reset2Fa();
      onChange(false);
      toast.success('2FA désactivé');
    } catch (err) { setTwoFaError(err.response?.data?.error || 'Code invalide'); }
    set2FaAL(false);
  };

  return (
    <div className="space-y-3">
      {required && !twoFaEnabled && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2" role="alert">
          Cet espace impose la double authentification : active-la ci-dessous pour accéder au dashboard.
        </p>
      )}
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-2 font-medium">Double authentification (2FA)</p>
        {loading ? (
          <Loader2 size={14} className="animate-spin text-ink-4" />
        ) : (
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border
                           ${twoFaEnabled
                             ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20'
                             : 'text-ink-4 bg-overlay/4 border-overlay/8'}`}>
            {twoFaEnabled ? '● Activé' : '○ Désactivé'}
          </span>
        )}
      </div>

      {twoFaStep === 'idle' && !loading && (
        <>
          <p className="text-xs text-ink-4">
            {twoFaEnabled
              ? 'Ton compte est protégé. Tu devras entrer un code à chaque connexion.'
              : 'Protège ton compte avec une application comme Google Authenticator ou Authy.'}
          </p>
          {twoFaEnabled ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { setTwoFaStep('regen'); setTotpCode(''); setTwoFaError(''); }}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
                           text-ink-2 border border-overlay/8 hover:bg-overlay/5 transition-all">
                <ShieldCheck size={14} /> Nouveaux codes de secours
              </button>
              <button onClick={() => { setTwoFaStep('disable'); setTotpCode(''); setTwoFaError(''); }}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
                           text-red-400 border border-red-500/20 hover:bg-red-500/10 transition-all">
                <ShieldOff size={14} /> Désactiver le 2FA
              </button>
            </div>
          ) : (
            <button onClick={start2FaSetup} disabled={twoFaActionLoading}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold
                         text-white bg-primary hover:bg-primary-light disabled:opacity-60 transition-all">
              {twoFaActionLoading ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              Activer le 2FA
            </button>
          )}
        </>
      )}

      {twoFaStep === 'setup' && (
        <form onSubmit={confirm2FaEnable} className="space-y-4">
          <p className="text-xs text-ink-3 text-center">
            Scanne le QR avec ton application, puis entre le code pour confirmer.
          </p>
          {qrDataUrl && (
            <div className="flex justify-center">
              <img src={qrDataUrl} alt="QR 2FA"
                className="w-36 h-36 rounded-xl border border-overlay/10 p-2 bg-white" />
            </div>
          )}
          {secret && (
            <div className="text-center">
              <button type="button" onClick={() => setShowSecret(s => !s)}
                className="text-[10px] text-ink-4 hover:text-ink-2 flex items-center gap-1 mx-auto transition-colors">
                {showSecret ? <EyeOff size={10} /> : <Eye size={10} />}
                {showSecret ? 'Masquer' : 'Afficher'} la clé manuelle
              </button>
              {showSecret && (
                <p className="text-[10px] font-mono text-ink-3 mt-1 break-all select-all px-2">{secret}</p>
              )}
            </div>
          )}
          <TotpInput value={totpCode} onChange={setTotpCode} autoFocus />
          {twoFaError && <p className="text-xs text-red-400 text-center">{twoFaError}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset2Fa}
              className="flex-1 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1
                         hover:bg-overlay/5 transition-all">Annuler</button>
            <button type="submit"
              disabled={twoFaActionLoading || totpCode.replace(/\s/g, '').length < 6}
              className="flex-1 py-2 rounded-xl text-sm font-semibold text-white bg-primary
                         hover:bg-primary-light disabled:opacity-60 transition-all
                         flex items-center justify-center gap-2">
              {twoFaActionLoading ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Confirmer
            </button>
          </div>
        </form>
      )}

      {twoFaStep === 'regen' && (
        <form onSubmit={confirmRegenCodes} className="space-y-4">
          <p className="text-xs text-ink-3 text-center">
            Entre le code de ton application : les anciens codes de secours seront invalidés.
          </p>
          <TotpInput value={totpCode} onChange={setTotpCode} autoFocus />
          {twoFaError && <p className="text-xs text-red-400 text-center">{twoFaError}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset2Fa}
              className="flex-1 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1
                         hover:bg-overlay/5 transition-all">Annuler</button>
            <button type="submit"
              disabled={twoFaActionLoading || totpCode.replace(/\s/g, '').length < 6}
              className="flex-1 py-2 rounded-xl text-sm font-semibold text-white bg-primary
                         hover:bg-primary-light disabled:opacity-60 transition-all
                         flex items-center justify-center gap-2">
              {twoFaActionLoading ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Générer
            </button>
          </div>
        </form>
      )}

      {twoFaStep === 'disable' && (
        <form onSubmit={confirm2FaDisable} className="space-y-4">
          <p className="text-xs text-ink-3 text-center">
            Entre le code de ton application pour confirmer la désactivation.
          </p>
          <TotpInput value={totpCode} onChange={setTotpCode} autoFocus />
          {twoFaError && <p className="text-xs text-red-400 text-center">{twoFaError}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset2Fa}
              className="flex-1 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1
                         hover:bg-overlay/5 transition-all">Annuler</button>
            <button type="submit"
              disabled={twoFaActionLoading || totpCode.replace(/\s/g, '').length < 6}
              className="flex-1 py-2 rounded-xl text-sm font-semibold text-white bg-red-600
                         hover:bg-red-500 disabled:opacity-60 transition-all
                         flex items-center justify-center gap-2">
              {twoFaActionLoading ? <Loader2 size={13} className="animate-spin" /> : <ShieldOff size={13} />}
              Désactiver
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
