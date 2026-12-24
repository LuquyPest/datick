import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import TestButton from './TestButton';
import { Connections, SaveStep, Steps, useIntegrations } from './Connections';
import { Copyable, KEPT, Prepare, Text } from './MessagingSettings';
import { SECONDARY } from './RecordPage';

// Paramètres → Intégrations → Slack et Microsoft Teams (v5.2, utils/chatIntegrations.js; v20.3: step by step)
const PREPARE = {
  slack: { list: ['Crée une application Slack pour ton espace de travail.', 'Active « Incoming Webhooks » et choisis le canal qui recevra les notifications.', 'Copie l\'adresse du webhook.'], href: 'https://api.slack.com/apps', name: 'Slack' },
  teams: { list: ['Dans le canal Teams, ouvre « Workflows ».', 'Choisis « publier dans un canal quand un webhook est reçu ».', 'Copie l\'adresse donnée à la fin.'] },
};

function One({ kind, state, onSaved, x, active: shown }) {
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = !!(url || secret);
  useLeaveGuard(dirty);
  const save = async (active, done = 'Enregistré') => {
    setBusy(true);
    try {
      const body = { active, ...(url ? { webhookUrl: url } : {}), ...(kind === 'slack' && secret ? { signingSecret: secret } : {}) };
      const { data } = await api.put(`/chat/${kind}`, body); setUrl(''); setSecret(''); onSaved(data); toast.success(done);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const button = <SaveStep busy={busy} dirty={dirty} disabled={!dirty} onClick={() => save(state.active)} />;
  const steps = [
    { id: 'preparer', title: 'Créer l\'adresse du canal', done: state.configured, body: <Prepare {...PREPARE[kind]} /> },
    { id: 'cles', title: 'Coller l\'adresse', done: state.configured, hint: 'Chiffrée à l\'enregistrement, elle ne revient jamais dans cette page.', body: <>
      <Text label={kind === 'slack' ? 'Adresse du webhook entrant (Incoming Webhooks)' : 'Adresse du webhook entrant (Workflows → « publier dans un canal quand un webhook est reçu »)'} type="password" value={url} onChange={e => setUrl(e.target.value)} placeholder={state.configured ? KEPT : kind === 'slack' ? 'https://hooks.slack.com/services/…' : 'https://….webhook.office.com/…'} />
      {button}</> },
    ...(kind === 'slack' ? [{ id: 'bouton', title: 'Bouton « Prendre »', done: state.hasSecret, optional: true, body: <>
      <Text label="Signing secret de l'app Slack (pour le bouton « Prendre »)" type="password" value={secret} onChange={e => setSecret(e.target.value)} placeholder={state.hasSecret ? KEPT : 'Basic Information → App Credentials'} />
      <Copyable label="Interactivity → Request URL" value={state.actionUrl} />
      <p className="text-xs text-ink-3">La première fois qu'une personne clique sur « Prendre », Slack lui donne un lien pour relier son compte ; ensuite le bouton agit avec ses droits.</p>
      {button}</> }] : []),
    { id: 'service', title: 'Mettre en service', done: state.active, body: <>
      {kind === 'teams' && <p className="text-xs text-ink-3">Teams ne renvoie pas les clics d'un webhook : « Prendre » et « Répondre » ouvrent le ticket dans le dashboard.</p>}
      {!state.configured && <p className="text-xs text-ink-3">Colle d'abord l'adresse du canal.</p>}
      {state.active ? <button type="button" disabled={busy} onClick={() => save(false, 'Notifications en pause')} className={SECONDARY}>Mettre en pause</button>
        : <SaveStep busy={busy} disabled={!state.configured && !url} onClick={() => save(true, 'Canal en service')} label="Mettre en service" />}</> },
    { id: 'verifier', title: 'Essayer', done: !!x?.okAt && x.state !== 'failed', body: <>
      <p className="text-xs text-ink-3">Un message d'essai est publié dans le canal : les personnes qui le suivent le verront.</p>
      <TestButton url={`/chat/${kind}/test`} label="Publier un message d'essai" describe={() => 'Message publié dans le canal.'} disabled={!state.active} onDone={() => onSaved()} /></> },
  ];
  return (
    <>
      <Steps steps={steps} active={shown} label={`Brancher ${kind === 'slack' ? 'Slack' : 'Microsoft Teams'}`} />
      <p className="text-xs text-ink-3"><span>Ce qui part dans ce canal se choisit dans les notifications de l'équipe.</span> <Link to="/reglages/notifications" className="text-primary-light hover:underline">Choisir les notifications</Link></p>
    </>
  );
}

export default function ChatIntegrations() {
  const [state, setState] = useState(null);
  const integrations = useIntegrations();
  useEffect(() => { api.get('/chat').then(r => setState(r.data)).catch(() => setState(false)); }, []);
  if (state === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!state) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const saved = d => { if (d) setState(d); integrations.reload(); };
  return <Connections label="Slack et Teams" integrations={integrations} items={['slack', 'teams'].map(k => ({ id: k, body: on => <One kind={k} state={state[k]} onSaved={saved} x={integrations.byId[k]} active={on} /> }))} />;
}
