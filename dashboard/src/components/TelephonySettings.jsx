import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { Copyable, INPUT, KEPT, Text } from './MessagingSettings';

// Réglages → Téléphonie (v13, utils/telephony.js)
const EXAMPLE = '{ "id": "appel-42", "event": "ringing", "from": "+33612345678", "agent": "prenom" }';
export default function TelephonySettings() {
  const [state, setState] = useState(null);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const take = d => { setState(d); setF({ ...d, authToken: '' }); };
  useEffect(() => { api.get('/telephony-settings').then(r => take(r.data)).catch(() => setState(false)); }, []);
  if (state === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!state) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const run = async (fn, done) => { setBusy(true); try { take((await fn()).data); toast.success(done); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const text = (k, label, placeholder, more) => <Text label={label} value={f[k] ?? ''} onChange={e => set(k, e.target.value)} placeholder={placeholder} {...more} />;
  const box = (k, label) => <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!f[k]} onChange={e => set(k, e.target.checked)} className="accent-primary" />{label}</label>;
  const twilio = f.provider === 'twilio';
  return (
    <form onSubmit={e => { e.preventDefault(); run(() => api.put('/telephony-settings', f), 'Enregistré'); }} className="space-y-3">
      {box('enabled', 'Recevoir les appels dans Datick')}
      <label className="block text-[11px] font-semibold text-ink-3 max-w-xs">Fournisseur
        <select value={f.provider} onChange={e => set('provider', e.target.value)} className={`${INPUT} mt-1 font-normal`}><option value="twilio">Twilio</option><option value="http">Autre standard (HTTP, JSON)</option></select>
      </label>
      {twilio ? (
        <>
          <p className="text-xs text-ink-3">Datick répond au numéro Twilio, fait sonner ton équipe et prend les messages. Il branche le numéro tout seul à l'enregistrement. Twilio facture les appels reçus et transférés.</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {text('number', 'Numéro Twilio', '+33644600000')}
            {text('accountSid', 'Account SID', 'AC…')}
            <Text label="Jeton Twilio" type="password" value={f.authToken || ''} onChange={e => set('authToken', e.target.value)} placeholder={state.authTokenSet ? KEPT : ''} />
            {text('forwardTo', 'Téléphone de l\'équipe à faire sonner', '+33612345678')}
            <Text label="Sonnerie avant la messagerie (secondes)" type="number" min={5} max={60} value={f.ringSeconds ?? 20} onChange={e => set('ringSeconds', Number(e.target.value))} />
            {text('greeting', 'Phrase d\'accueil', 'Bonjour, ici le support.', { maxLength: 500 })}
          </div>
          {box('voicemail', 'Prendre un message vocal quand personne ne répond (3 minutes au plus)')}
          {box('useHours', 'Ne pas faire sonner l\'équipe en dehors des horaires de l\'espace')}
        </>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-ink-3">Ton standard (3CX, Asterisk…) ou un outil comme Zapier ou Make appelle cette adresse à chaque étape d'un appel : ringing, answered, ended, missed ou voicemail.</p>
          {state.url && state.provider === 'http' ? <Copyable label="Adresse à appeler (POST)" value={state.url} /> : <p className="text-xs text-ink-4">L'adresse à appeler apparaît après l'enregistrement.</p>}
          <code className="block px-2 py-1.5 rounded bg-overlay/6 text-[11px] text-ink-2 break-all" translate="no">{EXAMPLE}</code>
        </div>
      )}
      {box('missedTicket', 'Ouvrir un ticket pour un appel manqué')}
      {state.lastCallAt && <p className="text-[11px] text-ink-4">{`Dernier appel : ${new Date(state.lastCallAt).toLocaleString()}`}</p>}
      {state.lastError && <p role="alert" className="text-xs text-red-400 wrap-break-word">{state.lastError}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>
        {state.url && <button type="button" disabled={busy} onClick={() => run(() => api.post('/telephony-settings/new-address'), 'Nouvelle adresse créée')} title="L'adresse actuelle cesse de marcher tout de suite" className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><RefreshCw size={12} aria-hidden="true" /> Changer l'adresse</button>}
      </div>
    </form>
  );
}
