import React, { useEffect, useState } from 'react';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Réglages → Messageries (v12.4, utils/messaging.js; v14.9: Messenger, Instagram): one card per channel
export const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const KEPT = '•••••• (laisser vide pour garder)';
const date = d => new Date(d).toLocaleString();

export function Text({ label, ...props }) {
  return <label className="block text-[11px] font-semibold text-ink-3">{label}<input autoComplete="off" {...props} className={`${INPUT} mt-1 font-normal`} /></label>;
}
export function Copyable({ label, value }) {
  return (
    <div className="text-[11px] text-ink-3">
      <p className="font-semibold">{label}</p>
      <p className="mt-1 flex items-start gap-1.5">
        <code className="px-1.5 py-1 rounded bg-overlay/6 text-ink-2 break-all" translate="no">{value}</code>
        <button type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => toast.success('Copié'))} aria-label={`Copier : ${label}`} className="p-1.5 rounded text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
      </p>
    </div>
  );
}

const CARDS = {
  whatsapp: { name: 'WhatsApp', help: 'Il faut un numéro WhatsApp Business relié à une application Meta (API Cloud).' },
  messenger: { name: 'Messenger', help: 'Il faut une page Facebook reliée à une application Meta. L\'abonnement de la page aux messages est fait à l\'enregistrement.' },
  instagram: { name: 'Instagram', help: 'Il faut un compte Instagram professionnel relié à ta page Facebook, et la même application Meta.' },
  telegram: { name: 'Telegram', help: 'Crée un bot avec @BotFather et colle son jeton ici : l\'adresse de réception est donnée à Telegram toute seule.' },
  sms: { name: 'SMS', help: 'Un numéro Twilio, ou toute passerelle capable d\'appeler une adresse. Chaque SMS envoyé est facturé par ton fournisseur.' },
};

const META = ['messenger', 'instagram'];

function Card({ channel, state, onSaved }) {
  const { name, help } = CARDS[channel];
  const [f, setF] = useState({ provider: 'twilio', ...state });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const run = async (fn, done) => {
    setBusy(true);
    try { const { data } = await fn(); onSaved(data); setF({ provider: 'twilio', ...data[channel] }); toast.success(done); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const text = (k, label, placeholder) => <Text key={k} label={label} value={f[k] || ''} onChange={e => set(k, e.target.value)} placeholder={placeholder} />;
  const secret = (k, label) => <Text key={k} label={label} type="password" value={f[k] || ''} onChange={e => set(k, e.target.value)} placeholder={state[`${k}Set`] ? KEPT : ''} />;
  return (
    <section aria-labelledby={`canal-${channel}`} className="border border-overlay/8 rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <h3 id={`canal-${channel}`} className="text-sm font-semibold text-ink-1 flex-1" translate="no">{name}</h3>
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!f.enabled} onChange={e => set('enabled', e.target.checked)} aria-label={`Activer ${name}`} className="accent-primary" />Actif</label>
      </div>
      <p className="text-xs text-ink-3">{help}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {channel === 'whatsapp' && <>
          {text('phoneNumberId', 'Identifiant du numéro (Phone number ID)', '106540352242922')}
          {text('businessId', 'Identifiant du compte WhatsApp Business (pour les modèles)', '102290129340398')}
          {secret('accessToken', 'Jeton d\'accès permanent')}
          {secret('appSecret', 'Clé secrète de l\'application (App secret)')}
        </>}
        {META.includes(channel) && <>
          {text('pageId', 'Identifiant de la page Facebook', '104253000000000')}
          {channel === 'instagram' && text('accountId', 'Identifiant du compte Instagram', '17841400000000000')}
          {secret('pageToken', 'Jeton de la page')}
          {secret('appSecret', 'Clé secrète de l\'application (App secret)')}
        </>}
        {channel === 'telegram' && secret('botToken', 'Jeton du bot')}
        {channel === 'sms' && <>
          <label className="block text-[11px] font-semibold text-ink-3">Fournisseur
            <select value={f.provider} onChange={e => set('provider', e.target.value)} className={`${INPUT} mt-1 font-normal`}><option value="twilio">Twilio</option><option value="http">HTTP générique (JSON)</option></select>
          </label>
          {f.provider === 'twilio' ? <>
            {text('from', 'Numéro Twilio', '+33644600000')}
            {text('accountSid', 'Account SID', 'AC…')}
            {secret('authToken', 'Jeton Twilio')}
          </> : <>
            {text('url', 'Adresse d\'envoi de la passerelle', 'https://passerelle.example/sms')}
            {secret('token', 'Jeton (en-tête Authorization: Bearer)')}
          </>}
        </>}
        <Text label="Rouvrir un ticket fermé depuis moins de (heures)" type="number" min={0} max={720} value={f.reopenHours ?? 24} onChange={e => set('reopenHours', e.target.value === '' ? '' : Number(e.target.value))} />
      </div>
      <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.ack !== false} onChange={e => set('ack', e.target.checked)} className="accent-primary" />Envoyer l'accusé de réception à l'ouverture d'un ticket</label>
      {state.url && channel !== 'telegram' && <Copyable label={channel !== 'sms' ? 'Adresse de rappel (Callback URL), champ « messages »' : 'Adresse à appeler à chaque SMS reçu (POST)'} value={state.url} />}
      {state.verifyToken && <Copyable label="Jeton de vérification (Verify token)" value={state.verifyToken} />}
      {channel === 'telegram' && state.enabled && state.username && <p className="text-xs text-ink-2"><span>Le bot reçoit les messages :</span> <a href={`https://t.me/${state.username}`} target="_blank" rel="noreferrer" className="text-primary-light hover:underline" translate="no">{`@${state.username}`}</a></p>}
      {META.includes(channel) && <p className="text-[11px] text-ink-3">Meta n'accepte une réponse que dans les 24 heures après le dernier message de la personne.</p>}
      {state.lastInboundAt && <p className="text-[11px] text-ink-4">{`Dernier message reçu : ${date(state.lastInboundAt)}`}</p>}
      {state.lastError && <p role="alert" className="text-xs text-red-400 wrap-break-word">{state.lastError}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run(() => api.put(`/messaging-settings/${channel}`, f), 'Enregistré')} aria-label={`Enregistrer ${name}`} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>
        {state.url && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/messaging-settings/${channel}/new-address`), 'Nouvelle adresse créée')} title="L'adresse actuelle cesse de marcher tout de suite" className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><RefreshCw size={12} /> Changer l'adresse</button>}
      </div>
    </section>
  );
}

export default function MessagingSettings() {
  const [state, setState] = useState(null);
  useEffect(() => { api.get('/messaging-settings').then(r => setState(r.data)).catch(() => setState(false)); }, []);
  if (state === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!state) return <p className="text-xs text-ink-4">Indisponible.</p>;
  return <div className="space-y-4">{Object.keys(CARDS).map(c => <Card key={c} channel={c} state={state[c]} onSaved={setState} />)}</div>;
}
