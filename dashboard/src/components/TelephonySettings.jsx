import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';
import TestButton from './TestButton';
import { OneConnection, SaveStep, Steps, useIntegrations } from './Connections';
import { Copyable, INPUT, KEPT, Prepare, Text } from './MessagingSettings';
import { SECONDARY } from './RecordPage';

// Réglages → Téléphonie (v13, utils/telephony.js; v20.3: step by step, a call tried without writing it)
const EXAMPLE = '{ "id": "appel-42", "event": "ringing", "from": "+33612345678", "agent": "prenom" }';
const EVENT = { ringing: 'Le téléphone sonne', answered: 'Appel décroché', ended: 'Appel terminé', missed: 'Appel manqué', voicemail: 'Message vocal' };

// What a phone system would send, read by the server: nothing is written
function TryCall() {
  const [text, setText] = useState(EXAMPLE);
  const [r, setR] = useState(null);
  const run = () => api.post('/telephony-settings/test', { payload: text }).then(x => setR(x.data)).catch(err => setR({ error: err.response?.data?.error || 'Erreur' }));
  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-semibold text-ink-3">Un appel tel que ton standard l'enverrait (JSON)
        <textarea value={text} onChange={e => { setText(e.target.value); setR(null); }} rows={3} spellCheck={false} translate="no" className={`${INPUT} mt-1 font-mono font-normal`} />
      </label>
      <button type="button" onClick={run} className={SECONDARY}>Essayer sans rien enregistrer</button>
      <div role="status" className="text-xs">
        {r?.error && <p className="text-red-400">{r.error}</p>}
        {r?.call && <p className="text-emerald-400"><span>{EVENT[r.call.event]}</span>{r.call.phone && <> · <span translate="no">{r.call.phone}</span></>}{r.call.agent && <> · <span translate="no">{r.call.agent}</span></>} · <span>{r.call.ticket ? 'Un ticket s\'ouvrirait.' : 'Aucun ticket ne s\'ouvrirait.'}</span></p>}
      </div>
    </div>
  );
}

export default function TelephonySettings() {
  const [state, setState] = useState(null);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const integrations = useIntegrations();
  useLeaveGuard(touched);
  const take = d => { setState(d); setF({ ...d, authToken: '' }); setTouched(false); };
  useEffect(() => { api.get('/telephony-settings').then(r => take(r.data)).catch(() => setState(false)); }, []);
  if (state === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!state) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const set = (k, v) => { setTouched(true); setF(x => ({ ...x, [k]: v })); };
  const run = async (fn, done) => { setBusy(true); try { take((await fn()).data); integrations.reload(); toast.success(done); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const save = (more = {}, done = 'Enregistré') => run(() => api.put('/telephony-settings', { ...f, ...more }), done);
  const text = (k, label, placeholder, more) => <Text label={label} value={f[k] ?? ''} onChange={e => set(k, e.target.value)} placeholder={placeholder} {...more} />;
  const box = (k, label) => <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!f[k]} onChange={e => set(k, e.target.checked)} className="accent-primary" />{label}</label>;
  const twilio = f.provider === 'twilio', x = integrations.byId.phone;
  const has = twilio ? state.provider === 'twilio' && state.authTokenSet && !!state.number : state.provider === 'http' && !!state.url;
  const button = <SaveStep busy={busy} dirty={touched} onClick={() => save()} />;
  const service = { id: 'service', title: 'Mettre en service', done: state.enabled, body: <>
    {box('missedTicket', 'Ouvrir un ticket pour un appel manqué')}
    <SaveStep busy={busy} dirty={touched} onClick={() => save({ enabled: true }, state.enabled ? 'Enregistré' : 'Téléphonie en service')} label={state.enabled ? 'Enregistrer' : 'Mettre en service'}>
      {state.enabled && <button type="button" disabled={busy} onClick={() => save({ enabled: false }, 'Téléphonie en pause')} className={SECONDARY}>Mettre en pause</button>}
    </SaveStep>
  </> };
  const renew = state.url && <button type="button" disabled={busy} onClick={async () => await ask('Changer l\'adresse ? L\'actuelle cesse aussitôt de marcher : il faudra coller la nouvelle chez le service.') && run(() => api.post('/telephony-settings/new-address'), 'Nouvelle adresse créée')} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Changer l'adresse</button>;
  const steps = twilio ? [
    { id: 'preparer', title: 'Préparer le numéro', done: has, body: <Prepare list={['Prends chez Twilio un numéro qui reçoit les appels.', 'Note l\'Account SID et le jeton du compte.']} href="https://console.twilio.com/" name="Twilio" /> },
    { id: 'cles', title: 'Coller les clés', done: has, hint: 'Chiffrées à l\'enregistrement, elles ne reviennent jamais dans cette page.', body: <><div className="grid gap-2.5 sm:grid-cols-2">
      {text('number', 'Numéro Twilio', '+33644600000')}{text('accountSid', 'Account SID', 'AC…')}
      <Text label="Jeton Twilio" type="password" value={f.authToken || ''} onChange={e => set('authToken', e.target.value)} placeholder={state.authTokenSet ? KEPT : ''} />
    </div>{button}</> },
    { id: 'verifier', title: 'Vérifier le numéro', done: !!x?.okAt && x.state !== 'failed', body: <><p className="text-xs text-ink-3">Datick lit le compte et regarde si le numéro l'appelle bien. Aucun appel ne part.</p><TestButton url="/telephony-settings/test" label="Vérifier" disabled={!has || touched} onDone={integrations.reload} /></> },
    { id: 'accueil', title: 'Accueil et sonnerie', done: !!(state.forwardTo || state.voicemail) && has, body: <><div className="grid gap-2.5 sm:grid-cols-2">
      {text('forwardTo', 'Téléphone de l\'équipe à faire sonner', '+33612345678')}
      <Text label="Sonnerie avant la messagerie (secondes)" type="number" min={5} max={60} value={f.ringSeconds ?? 20} onChange={e => set('ringSeconds', Number(e.target.value))} />
      {text('greeting', 'Phrase d\'accueil', 'Bonjour, ici le support.', { maxLength: 500 })}
    </div>
      {box('voicemail', 'Prendre un message vocal quand personne ne répond (3 minutes au plus)')}
      {box('useHours', 'Ne pas faire sonner l\'équipe en dehors des horaires de l\'espace')}
      {button}{renew}</> },
    service,
  ] : [
    { id: 'cles', title: 'Donner l\'adresse au standard', done: has && !!state.lastCallAt, body: <>
      <p className="text-xs text-ink-3">Ton standard (3CX, Asterisk…) ou un outil comme Zapier ou Make appelle cette adresse à chaque étape d'un appel : ringing, answered, ended, missed ou voicemail.</p>
      {state.url && state.provider === 'http' ? <><Copyable label="Adresse à appeler (POST)" value={state.url} />{renew}</> : <><p className="text-xs text-ink-3">L'adresse à appeler apparaît après l'enregistrement.</p>{button}</>}
      <code className="block px-2 py-1.5 rounded bg-overlay/6 text-[11px] text-ink-2 break-all" translate="no">{EXAMPLE}</code>
      <p className="text-xs text-ink-3">L'étape se termine au premier appel reçu.</p>
    </> },
    { id: 'verifier', title: 'Essayer un appel', optional: true, body: state.provider === 'http' ? <TryCall /> : <p className="text-xs text-ink-3">Enregistre d'abord ce fournisseur.</p> },
    service,
  ];
  return (
    <OneConnection id="phone" integrations={integrations}>
      <label className="block text-[11px] font-semibold text-ink-3 max-w-xs">Fournisseur
        <select value={f.provider} onChange={e => set('provider', e.target.value)} className={`${INPUT} mt-1 font-normal`}><option value="twilio">Twilio</option><option value="http">Autre standard (HTTP, JSON)</option></select>
      </label>
      {twilio && <p className="text-xs text-ink-3">Datick répond au numéro Twilio, fait sonner ton équipe et prend les messages. Il branche le numéro tout seul à l'enregistrement. Twilio facture les appels reçus et transférés.</p>}
      <Steps key={f.provider} steps={steps} label="Brancher la téléphonie" />
      <p className="text-xs text-ink-3"><Link to="/appels" className="text-primary-light hover:underline">Ouvrir le journal des appels</Link></p>
    </OneConnection>
  );
}
