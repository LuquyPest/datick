import React, { useEffect, useState } from 'react';
import { Fingerprint, Trash2, Loader2 } from 'lucide-react';
import { startRegistration, startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import api from '../api';
import toast from 'react-hot-toast';
import { ask } from '../utils/ask';
import { fmtDate } from '../utils/format';

// Passkeys (v11, utils/passkeys.js): Réglages → Profil lists, adds and removes them
export default function Passkeys({ onChange }) {
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/profile/passkeys').then(r => setList(r.data)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!browserSupportsWebAuthn()) return <p className="text-xs text-ink-4">Ce navigateur ne gère pas les passkeys.</p>;
  if (!Array.isArray(list)) return null;
  const remove = async p => {
    if (!await ask('Retirer cette passkey ? L\'appareil ne pourra plus s\'en servir pour te connecter.', 'Retirer')) return;
    try { await api.delete(`/profile/passkeys/${encodeURIComponent(p.id)}`); await load(); onChange?.(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const add = async () => {
    setBusy(true);
    try {
      const { data: optionsJSON } = await api.post('/profile/passkeys/options');
      const response = await startRegistration({ optionsJSON });
      await api.post('/profile/passkeys', { response, name });
      setName(''); toast.success('Passkey ajoutée'); await load(); onChange?.();
    } catch (err) { if (err?.name !== 'NotAllowedError') toast.error(err.response?.data?.error || err.message || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-3">Une passkey (empreinte, visage, code de l'appareil ou clé de sécurité) permet de se connecter sans mot de passe, et sert de second facteur à la place du code à 6 chiffres.</p>
      {list.length > 0 && (
        <ul className="space-y-1">
          {list.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-sm text-ink-2 border border-overlay/6 rounded-lg px-3 py-1.5">
              <span className="inline-flex items-center gap-2"><Fingerprint size={14} aria-hidden="true" /><span translate="no">{p.name}</span>
                <span className="text-[11px] text-ink-4">{p.lastUsedAt ? <>· <span>Dernière utilisation</span> {fmtDate(p.lastUsedAt)}</> : <>· <span>Jamais utilisée</span></>}</span></span>
              <button type="button" onClick={() => remove(p)} aria-label="Retirer la passkey" className="p-1 text-ink-4 hover:text-red-400"><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-xs text-ink-3">Nom (facultatif)
          <input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Téléphone, ordinateur…" className="mt-1 block bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs" />
        </label>
        <button type="button" onClick={add} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Fingerprint size={12} aria-hidden="true" />}Ajouter une passkey
        </button>
      </div>
    </div>
  );
}

// Sign-in with a passkey (login page, or the second factor of a sign-in waiting for its code)
export function PasskeyButton({ label, onError, className = '' }) {
  const [busy, setBusy] = useState(false);
  if (!browserSupportsWebAuthn()) return null;
  const go = async () => {
    setBusy(true); onError?.('');
    try {
      const { data } = await api.post('/auth/passkey/options');
      const response = await startAuthentication({ optionsJSON: data.options });
      const { data: r } = await api.post('/auth/passkey/verify', { challengeId: data.challengeId, response });
      window.location.href = r.totp ? '/totp-verify' : (r.redirect || '/select-guild');
    } catch (err) { if (err?.name !== 'NotAllowedError') onError?.(err.response?.data?.error || 'Connexion par passkey impossible'); setBusy(false); }
  };
  return (
    <button type="button" onClick={go} disabled={busy} className={`flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl border border-overlay/10 text-sm font-semibold text-ink-1 hover:bg-overlay/5 disabled:opacity-50 ${className}`}>
      {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Fingerprint size={15} aria-hidden="true" />} {label}
    </button>
  );
}
