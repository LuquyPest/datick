import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';
import TestButton from './TestButton';
import { Connections, SaveStep, Steps, useIntegrations } from './Connections';
import { Copyable, KEPT, Prepare, Text } from './MessagingSettings';
import { SECONDARY } from './RecordPage';
import { CrmBody } from './CrmSettings';

// Paramètres → Intégrations → Jira, GitHub, GitLab (v7, utils/devIntegrations.js) and the CRM (v20.3: one
// list, step by step)
const LABELS = { github: 'GitHub', gitlab: 'GitLab', jira: 'Jira' };
const PREPARE = {
  github: { list: ['Crée un jeton à grain fin, limité au dépôt voulu.', 'Donne-lui l\'accès « Issues : lecture et écriture ».'], href: 'https://github.com/settings/personal-access-tokens', name: 'GitHub' },
  gitlab: { list: ['Crée un jeton de projet ou personnel.', 'Donne-lui la portée « api ».'] },
  jira: { list: ['Connecte-toi avec le compte qui créera les issues.', 'Crée un jeton d\'API Atlassian (Sécurité → Jetons d\'API).'], href: 'https://id.atlassian.com/manage-profile/security/api-tokens', name: 'Atlassian' },
};
const HOOK = {
  github: 'Dans le dépôt : Settings → Webhooks. Événement « Issues », type application/json, et le secret : la dernière partie de l\'adresse.',
  gitlab: 'Dans le projet : Settings → Webhooks. Événement « Issues events », et le jeton secret : la dernière partie de l\'adresse.',
  jira: 'Dans Jira : Système → WebHooks. Événement « issue mise à jour ».',
};

function Provider({ k, s, onSaved, x, active }) {
  const [f, setF] = useState({ ...s, token: '' });
  const [busy, setBusy] = useState(false), [touched, setTouched] = useState(false);
  useLeaveGuard(touched);
  const set = (key, v) => { setTouched(true); setF(o => ({ ...o, [key]: v })); };
  const save = async (extra = {}, done = `${LABELS[k]} enregistré`) => {
    setBusy(true);
    try { const { data } = await api.put(`/dev-integrations/${k}`, { ...f, ...extra }); setF({ ...data[k], token: '' }); setTouched(false); onSaved(data); toast.success(done); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const field = (key, label, ph) => <Text key={key} label={label} value={f[key] || ''} onChange={e => set(key, e.target.value)} placeholder={ph} />;
  const steps = [
    { id: 'preparer', title: 'Créer le jeton', done: s.hasToken, body: <Prepare {...PREPARE[k]} /> },
    { id: 'cles', title: 'Dire quel projet', done: s.hasToken, hint: 'Le jeton est chiffré à l\'enregistrement et ne revient jamais dans cette page.', body: <>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {k === 'github' && field('repo', 'Dépôt GitHub', 'propriétaire/dépôt')}
        {k === 'gitlab' && <>{field('baseUrl', 'Adresse de GitLab', 'https://gitlab.com')}{field('project', 'Projet GitLab', 'groupe/projet')}</>}
        {k === 'jira' && <>{field('baseUrl', 'Adresse de Jira', 'https://societe.atlassian.net')}{field('email', 'Adresse e-mail du compte Jira', 'support@exemple.fr')}{field('project', 'Clé du projet Jira', 'SUP')}{field('issueType', 'Type de ticket Jira', 'Task')}</>}
        <Text label="Jeton d'accès" type="password" value={f.token} onChange={e => set('token', e.target.value)} placeholder={s.hasToken ? KEPT : ''} />
      </div>
      <SaveStep busy={busy} dirty={touched} onClick={() => save()} /></> },
    { id: 'verifier', title: 'Vérifier l\'accès', done: !!x?.okAt && x.state !== 'failed', body: <>
      <p className="text-xs text-ink-3">Datick lit le projet avec le jeton enregistré. Aucune issue n'est créée.</p>
      <TestButton url={`/dev-integrations/${k}/test`} label="Vérifier" disabled={!s.hasToken || touched} onDone={() => onSaved()} /></> },
    { id: 'service', title: 'Mettre en service', done: s.enabled, body: <>
      <p className="text-xs text-ink-3">Depuis un ticket, créer ou lier une issue ; son état s'affiche sur le ticket et une note interne dit quand elle est fermée.</p>
      {s.enabled ? <button type="button" disabled={busy} onClick={() => save({ enabled: false }, 'Branchement en pause')} className={SECONDARY}>Mettre en pause</button>
        : <SaveStep busy={busy} onClick={() => save({ enabled: true }, 'Branchement en service')} label="Mettre en service" />}</> },
    { id: 'retour', title: 'Suivre la fermeture des issues', optional: true, body: s.webhookUrl ? <>
      <p className="text-xs text-ink-3">{HOOK[k]}</p>
      <Copyable label="Adresse du webhook" value={s.webhookUrl} />
      <button type="button" disabled={busy} onClick={async () => await ask('Changer l\'adresse ? L\'actuelle cesse aussitôt de marcher : il faudra coller la nouvelle chez le service.') && save({ newSecret: true })} className={SECONDARY}>Nouveau secret</button></>
      : <p className="text-xs text-ink-3">L'adresse apparaît une fois le jeton enregistré.</p> },
  ];
  return <Steps steps={steps} active={active} label={`Brancher ${LABELS[k]}`} />;
}

export default function DevIntegrationsSettings() {
  const [s, setS] = useState(null);
  const integrations = useIntegrations();
  useEffect(() => { api.get('/dev-integrations').then(r => setS(r.data?.github ? r.data : false)).catch(() => setS(false)); }, []);
  if (s === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  const saved = d => { if (d) setS(d); integrations.reload(); };
  return <Connections label="Jira, GitHub et CRM" integrations={integrations} items={[
    ...(s ? ['github', 'gitlab', 'jira'].map(k => ({ id: k, body: on => <Provider k={k} s={s[k]} onSaved={saved} x={integrations.byId[k]} active={on} /> })) : []),
    { id: 'crm', hint: 'HubSpot ou Salesforce, en lecture seule', body: on => <CrmBody x={integrations.byId.crm} active={on} onSaved={integrations.reload} /> },
  ]} />;
}
