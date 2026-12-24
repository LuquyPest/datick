import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import TestButton from './TestButton';
import { Connections, SaveStep, Steps, useIntegrations } from './Connections';
import { SECONDARY } from './RecordPage';
import { ask } from '../utils/ask';

// Réglages → Messageries (v12.4, utils/messaging.js; v14.9: Messenger, Instagram). v20.3: one line per
// channel, connected step by step
export const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const KEPT = '•••••• (laisser vide pour garder)';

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
// What to prepare at the service, before coming back with its keys
export function Prepare({ list, href, name }) {
  return (
    <>
      <ol className="list-decimal pl-5 space-y-1 text-xs text-ink-2">{list.map(t => <li key={t}>{t}</li>)}</ol>
      {href && <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary-light hover:underline"><ExternalLink size={12} aria-hidden="true" /><span>Ouvrir le site de</span> <span translate="no">{name}</span></a>}
    </>
  );
}

const META_APP = 'https://developers.facebook.com/apps/';
const CARDS = {
  whatsapp: { name: 'WhatsApp', help: 'Il faut un numéro WhatsApp Business relié à une application Meta (API Cloud).', site: [META_APP, 'Meta'],
    list: ['Crée une application Meta de type « Business » et ajoute-lui WhatsApp.', 'Relie ton numéro, puis note l\'identifiant du numéro (Phone number ID).', 'Crée un jeton d\'accès permanent pour un utilisateur système, avec le droit « whatsapp_business_messaging ».', 'Note la clé secrète de l\'application (Paramètres → Général).'] },
  messenger: { name: 'Messenger', help: 'Il faut une page Facebook reliée à une application Meta. L\'abonnement de la page aux messages est fait à l\'enregistrement.', site: [META_APP, 'Meta'],
    list: ['Crée une application Meta et ajoute-lui Messenger.', 'Relie ta page Facebook et crée son jeton.', 'Note l\'identifiant de la page, et la clé secrète de l\'application (Paramètres → Général).'] },
  instagram: { name: 'Instagram', help: 'Il faut un compte Instagram professionnel relié à ta page Facebook, et la même application Meta.', site: [META_APP, 'Meta'],
    list: ['Relie ton compte Instagram professionnel à ta page Facebook.', 'Dans l\'application Meta, ajoute Instagram et crée le jeton de la page.', 'Note l\'identifiant de la page, celui du compte Instagram et la clé secrète de l\'application.'] },
  telegram: { name: 'Telegram', help: 'Crée un bot avec @BotFather et colle son jeton ici : l\'adresse de réception est donnée à Telegram toute seule.', site: ['https://t.me/BotFather', '@BotFather'],
    list: ['Écris /newbot à @BotFather et choisis le nom du bot.', 'Copie le jeton qu\'il te donne.'] },
  sms: { name: 'SMS', help: 'Un numéro Twilio, ou toute passerelle capable d\'appeler une adresse. Chaque SMS envoyé est facturé par ton fournisseur.',
    list: ['Avec Twilio : prends un numéro qui accepte les SMS, puis note l\'Account SID et le jeton du compte.', 'Avec une autre passerelle : note son adresse d\'envoi et son jeton.'] },
};
const META = ['messenger', 'instagram'];
const NEEDS = { whatsapp: ['accessToken', 'appSecret'], messenger: ['pageToken', 'appSecret'], instagram: ['pageToken', 'appSecret'], telegram: ['botToken'] };
const ready = (c, s) => (c === 'sms' ? (s.provider === 'http' ? !!s.url : !!s.authTokenSet) : NEEDS[c].every(k => s[`${k}Set`]));

function Channel({ channel, state, onSaved, x, active }) {
  const { name, list, site } = CARDS[channel];
  const [f, setF] = useState({ provider: 'twilio', ...state });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useLeaveGuard(touched);
  const set = (k, v) => { setTouched(true); setF(x => ({ ...x, [k]: v })); };
  const run = async (fn, done) => {
    setBusy(true);
    try { const { data } = await fn(); setF({ provider: 'twilio', ...data[channel] }); setTouched(false); onSaved(data); toast.success(done); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const save = (more, done = 'Enregistré') => run(() => api.put(`/messaging-settings/${channel}`, { ...f, ...more }), done);
  const text = (k, label, placeholder) => <Text key={k} label={label} value={f[k] || ''} onChange={e => set(k, e.target.value)} placeholder={placeholder} />;
  const secret = (k, label) => <Text key={k} label={label} type="password" value={f[k] || ''} onChange={e => set(k, e.target.value)} placeholder={state[`${k}Set`] ? KEPT : ''} />;
  const has = ready(channel, state), gateway = channel === 'sms' && f.provider === 'http';
  const button = <SaveStep busy={busy} dirty={touched} onClick={() => save()} />;
  const steps = [
    { id: 'preparer', title: gateway || channel === 'sms' ? 'Préparer le numéro' : 'Préparer chez le service', done: has, body: <Prepare list={list} href={site?.[0]} name={site?.[1]} /> },
    { id: 'cles', title: 'Coller les clés', done: has, hint: 'Chiffrées à l\'enregistrement, elles ne reviennent jamais dans cette page.', body: <>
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
      </div>
      {button}
    </> },
    { id: 'verifier', title: 'Vérifier les clés', done: !!x?.okAt && x.state !== 'failed', optional: gateway, body: gateway
      ? <p className="text-xs text-ink-3">Une passerelle HTTP ne se vérifie qu'en envoyant un SMS : mets le canal en service, puis écris-toi depuis un téléphone.</p>
      : <><p className="text-xs text-ink-3">Datick lit le compte avec les clés enregistrées. Aucun message ne part.</p><TestButton url={`/messaging-settings/${channel}/test`} label="Vérifier" disabled={!has || touched} onDone={() => onSaved()} /></> },
    { id: 'service', title: 'Mettre en service', done: state.enabled, body: <>
      <Text label="Rouvrir un ticket fermé depuis moins de (heures)" type="number" min={0} max={720} value={f.reopenHours ?? 24} onChange={e => set('reopenHours', e.target.value === '' ? '' : Number(e.target.value))} />
      <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.ack !== false} onChange={e => set('ack', e.target.checked)} className="accent-primary" />Envoyer l'accusé de réception à l'ouverture d'un ticket</label>
      {META.includes(channel) && <p className="text-xs text-ink-3">Meta n'accepte une réponse que dans les 24 heures après le dernier message de la personne.</p>}
      <SaveStep busy={busy} dirty={touched} onClick={() => save({ enabled: true }, state.enabled ? 'Enregistré' : 'Canal en service')} label={state.enabled ? 'Enregistrer' : 'Mettre en service'}>
        {state.enabled && <button type="button" disabled={busy} onClick={() => save({ enabled: false }, 'Canal en pause')} className={SECONDARY}>Mettre en pause</button>}
      </SaveStep>
    </> },
    channel === 'telegram'
      ? { id: 'adresse', title: 'Partager le bot', done: !!state.lastInboundAt, body: state.enabled && state.username
        ? <p className="text-xs text-ink-2"><span>Le bot reçoit les messages :</span> <a href={`https://t.me/${state.username}`} target="_blank" rel="noreferrer" className="text-primary-light hover:underline" translate="no">{`@${state.username}`}</a></p>
        : <p className="text-xs text-ink-3">Le lien du bot apparaît une fois le canal en service.</p> }
      : { id: 'adresse', title: 'Donner l\'adresse de réception', done: !!state.lastInboundAt, body: state.url && state.enabled ? <>
        <p className="text-xs text-ink-3">{channel === 'sms' ? 'Colle cette adresse chez ton fournisseur : elle sera appelée à chaque SMS reçu.' : 'Dans l\'application Meta, ouvre « Webhooks », colle les deux valeurs et abonne-toi au champ « messages ».'}</p>
        <Copyable label={channel !== 'sms' ? 'Adresse de rappel (Callback URL), champ « messages »' : 'Adresse à appeler à chaque SMS reçu (POST)'} value={state.url} />
        {state.verifyToken && <Copyable label="Jeton de vérification (Verify token)" value={state.verifyToken} />}
        <button type="button" disabled={busy} onClick={async () => await ask('Changer l\'adresse ? L\'actuelle cesse aussitôt de marcher : il faudra coller la nouvelle chez le service.') && run(() => api.post(`/messaging-settings/${channel}/new-address`), 'Nouvelle adresse créée')} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Changer l'adresse</button>
        <p className="text-xs text-ink-3">L'étape se termine au premier message reçu.</p>
      </> : <p className="text-xs text-ink-3">L'adresse apparaît une fois le canal en service.</p> },
  ];
  return <><p className="text-xs text-ink-3">{CARDS[channel].help}</p><Steps steps={steps} active={active} label={`Brancher ${name}`} /></>;
}

export default function MessagingSettings() {
  const [state, setState] = useState(null);
  const integrations = useIntegrations();
  useEffect(() => { api.get('/messaging-settings').then(r => setState(r.data)).catch(() => setState(false)); }, []);
  if (state === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!state) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const saved = d => { if (d) setState(d); integrations.reload(); };
  return (
    <div className="space-y-3">
      <Connections label="Messageries" integrations={integrations} items={Object.keys(CARDS).map(c => ({ id: c, body: on => <Channel channel={c} state={state[c]} onSaved={saved} x={integrations.byId[c]} active={on} /> }))} />
      <p className="text-xs text-ink-3"><Link to="/reglages/branchements" className="text-primary-light hover:underline">Voir tous les branchements</Link></p>
    </div>
  );
}
