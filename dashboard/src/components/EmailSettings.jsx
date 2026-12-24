import React, { useEffect, useState } from 'react';
import { Loader2, Mail, CheckCircle2, XCircle, Copy, RefreshCw } from 'lucide-react';
import EmailTemplateEditor from './EmailTemplateEditor';
import api from '../api';
import toast from 'react-hot-toast';
import EmailAddresses from './EmailAddresses';
import EmailSigning from './EmailSigning';
import EmailQuarantine from './EmailQuarantine';
import EmailDiagnostics from './EmailDiagnostics';
import EmailOutbox from './EmailOutbox';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { OneConnection, SaveStep, Steps, useIntegrations } from './Connections';
import { SECONDARY } from './RecordPage';

// Reception by webhook (utils/inboundEmail.js): where to paste the address at each provider
const INBOUND = {
  mailgun: { label: 'Mailgun', help: 'Receiving → Create route : action « forward » vers cette adresse (ajoute /mime à la fin pour recevoir le message brut). Colle la clé de signature des webhooks (Sending → Webhooks) : chaque requête est vérifiée.' },
  postmark: { label: 'Postmark', help: 'Serveur → Default Inbound Stream → Settings : colle cette adresse dans « Webhook URL ». Coche « Include raw email content » si tu veux le message d\'origine complet.' },
  sendgrid: { label: 'SendGrid', help: 'Settings → Inbound Parse → Add Host & URL : colle cette adresse et coche « POST the raw, full MIME message ».' },
  ses: { label: 'Amazon SES', help: 'Règle de réception SES avec une action SNS (encodage Base64) vers un sujet SNS, puis un abonnement HTTPS de ce sujet vers cette adresse : il est confirmé tout seul. Seuls les messages signés par Amazon et venant du sujet indiqué sont acceptés.' },
};
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';

// Tickets by e-mail (Paramètres → Intégrations): the support mailbox of the server. Saved on its
// own (it has passwords): « Enregistrer » here, not the save bar of the page. v20.3: step by step, one
// subject open at a time.
export default function EmailSettings() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null);
  const [pw, setPw] = useState({ imapPassword: '', smtpPassword: '' });
  const [saved, setSaved] = useState({}), [touched, setTouched] = useState(false);
  const integrations = useIntegrations();
  useLeaveGuard(touched);
  const take = d => { setS(d); setSaved(d); setTouched(false); integrations.reload(); };
  useEffect(() => { api.get('/email').then(r => { setS(r.data); setSaved(r.data); }).catch(() => setS(false)); }, []);
  // Back from Google / Microsoft (web/routes/emailSettings.js): ?email=connected or the reason
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const code = p.get('email');
    if (!code) return;
    const msg = { connected: ['Boîte connectée', true], no_refresh: ['Le fournisseur n\'a pas donné d\'accès durable : retire l\'accès de Datick dans ton compte, puis reconnecte la boîte', false],
      no_address: ['Le fournisseur n\'a pas donné l\'adresse de la boîte', false], invalid_state: ['La connexion a expiré, recommence', false], provider_off: ['Application non déclarée sur l\'instance', false] }[code] || ['Connexion refusée par le fournisseur', false];
    (msg[1] ? toast.success : toast.error)(msg[0]);
    p.delete('email');
    window.history.replaceState(null, '', `${window.location.pathname}?${p}`);
  }, []);
  if (s === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (s === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const set = (k, v) => { if (!['uiMode', 'inEdit'].includes(k)) setTouched(true); setS(x => ({ ...x, [k]: v })); };
  const att = s.attachments || {};
  const setAtt = (k, v) => { if (k !== 'usage') setTouched(true); setS(x => ({ ...x, attachments: { ...x.attachments, [k]: v } })); };
  const purge = async all => {
    if (!await ask(all ? 'Supprimer les pièces jointes de tous les tickets fermés ?' : `Supprimer maintenant les pièces jointes des tickets fermés depuis plus de ${att.retentionDays} jours ?`)) return;
    setBusy(true);
    try {
      const r = await api.post('/email/attachments/purge', { all });
      setAtt('usage', r.data.usage);
      toast.success(`${r.data.files} fichier(s) supprimé(s)`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const mb = b => `${(Number(b || 0) / 1048576).toFixed(1).replace('.', ',')} Mo`;
  const save = async (more = {}) => {
    setBusy(true);
    try {
      const { usage, ...attachments } = att;
      const r = await api.put('/email', { ...s, enabled: !!saved.enabled, ...pw, ...more, attachments: { ...attachments, blocked: String(attachments.blocked ?? '') } });
      take(r.data); setPw({ imapPassword: '', smtpPassword: '' });
      toast.success('enabled' in more ? (r.data.enabled ? 'Tickets par e-mail activés' : 'Tickets par e-mail en pause') : 'Réglages enregistrés');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const connect = async provider => {
    setBusy(true);
    try { window.location.href = (await api.post(`/email/oauth/${provider}/start`)).data.url; }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const disconnect = async () => {
    if (!await ask('Déconnecter la boîte ? Elle ne sera plus lue tant qu\'elle n\'est pas reconnectée.')) return;
    setBusy(true);
    try { take((await api.post('/email/oauth/disconnect')).data); toast.success('Boîte déconnectée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const inb = s.inbound || { mode: 'imap' };
  const [inEdit, setInEdit] = [s.inEdit || { mode: inb.mode, provider: inb.provider || 'mailgun', topicArn: inb.topicArn || '', signingKey: '' }, v => set('inEdit', v)];
  const saveInbound = async () => {
    setBusy(true);
    try { const r = await api.put('/email/inbound', inEdit); setS(x => ({ ...x, ...(touched ? { inbound: r.data.inbound } : r.data), inEdit: undefined })); integrations.reload(); toast.success(inEdit.mode === 'webhook' ? 'Réception par webhook enregistrée' : 'Relève de la boîte (IMAP) rétablie'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const newInboundUrl = async () => {
    if (!await ask('Créer une nouvelle adresse de réception ? L\'adresse collée chez le fournisseur cessera aussitôt de marcher.')) return;
    setBusy(true);
    try { { const d = (await api.post('/email/inbound/token')).data; setS(x => ({ ...x, inbound: d.inbound })); } toast.success('Nouvelle adresse créée : colle-la chez le fournisseur'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const webhook = inb.mode === 'webhook';
  const oauth = s.authMode === 'google' || s.authMode === 'microsoft';
  const [mode, setMode] = [oauth ? s.authMode : (s.uiMode || 'password'), m => set('uiMode', m)];
  const PROVIDER = { google: 'Google (Gmail, Workspace)', microsoft: 'Microsoft 365 (Outlook)' };
  const runTest = async () => {
    setBusy(true); setTest(null);
    try { setTest((await api.post('/email/test')).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false); integrations.reload();
  };
  const field = (label, key, props = {}) => (
    <label className="block text-xs text-ink-3">{label}
      <input value={s[key] ?? ''} onChange={e => set(key, props.type === 'number' ? Number(e.target.value) : e.target.value)} className={`${INPUT} mt-1`} {...props} />
    </label>
  );
  const password = (label, key, isSet) => (
    <label className="block text-xs text-ink-3">{label}
      <input type="password" autoComplete="new-password" value={pw[key]} onChange={e => { setTouched(true); setPw(p => ({ ...p, [key]: e.target.value })); }}
        placeholder={isSet ? '•••••••• (inchangé)' : ''} className={`${INPUT} mt-1`} />
    </label>
  );
  const Result = ({ label, r }) => r && (
    <span className={`inline-flex items-center gap-1.5 text-xs ${r.ok ? 'text-emerald-400' : 'text-red-400'}`}>
      {r.ok ? <CheckCircle2 size={13} aria-hidden="true" /> : <XCircle size={13} aria-hidden="true" />}{label} : {r.ok ? 'connexion réussie' : r.error}
    </span>
  );
  const x = integrations.byId.email;
  const canSend = [oauth, webhook, s.smtpPasswordSet].some(Boolean), has = !!saved.address && canSend;
  const button = <SaveStep busy={busy} dirty={touched} onClick={() => save()} />;
  const steps = [
    { id: 'cles', title: 'Relier la boîte', done: has, hint: 'Les mots de passe sont chiffrés à l\'enregistrement et ne reviennent jamais dans cette page.', body: <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {field('Adresse du support', 'address', { type: 'email', placeholder: 'support@example.com' })}
        {field('Nom affiché (facultatif)', 'displayName', { placeholder: 'Support Sunset' })}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-ink-2 mb-1">Connexion à la boîte</legend>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Connexion à la boîte">
          {[['password', 'Identifiant et mot de passe'], ['google', PROVIDER.google], ['microsoft', PROVIDER.microsoft]].map(([m, label]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={oauth && m !== s.authMode} onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-lg text-xs border disabled:opacity-40 ${mode === m ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>
          ))}
        </div>
        {oauth ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" aria-hidden="true" />Connectée avec {PROVIDER[s.authMode]} : <strong className="text-ink-1">{s.oauthAccount}</strong></span>
            <button type="button" onClick={() => connect(s.authMode)} disabled={busy} className="px-2.5 py-1 rounded-md border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 disabled:opacity-50">Reconnecter</button>
            <button type="button" onClick={disconnect} disabled={busy} className="px-2.5 py-1 rounded-md border border-overlay/8 text-xs text-ink-3 hover:text-red-400 disabled:opacity-50">Déconnecter</button>
          </div>
        ) : mode !== 'password' && (
          s.oauthAvailable?.[mode] ? (
            <div className="space-y-1.5">
              <button type="button" onClick={() => connect(mode)} disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-2">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />} Se connecter avec {mode === 'google' ? 'Google' : 'Microsoft'}
              </button>
              <p className="text-xs text-ink-3">Tu choisis la boîte du support chez {mode === 'google' ? 'Google' : 'Microsoft'} et tu autorises Datick à la lire et à envoyer depuis elle. Aucun mot de passe n'est enregistré.</p>
            </div>
          ) : <p className="text-xs text-amber-400">Le propriétaire de l'instance doit d'abord déclarer l'application {mode === 'google' ? 'Google' : 'Microsoft'} (Instance → Connexion → Boîtes e-mail).</p>
        )}
      </fieldset>
      {mode === 'password' && !oauth && <>
      {!webhook && <fieldset className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <legend className="text-xs font-semibold text-ink-2 mb-1">Réception (IMAP)</legend>
        {field('Serveur', 'imapHost', { placeholder: 'imap.example.com' })}
        <label className="block text-xs text-ink-3">Port
          <select value={s.imapPort} onChange={e => set('imapPort', Number(e.target.value))} className={`${INPUT} mt-1`}>
            <option value={993}>993 (TLS)</option><option value={143}>143</option>
          </select>
        </label>
        {field('Identifiant', 'imapUser', { autoComplete: 'off' })}
        {password('Mot de passe', 'imapPassword', s.imapPasswordSet)}
      </fieldset>}
      <fieldset className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <legend className="text-xs font-semibold text-ink-2 mb-1">Envoi (SMTP)</legend>
        {field('Serveur', 'smtpHost', { placeholder: 'smtp.example.com' })}
        <label className="block text-xs text-ink-3">Port
          <select value={s.smtpPort} onChange={e => set('smtpPort', Number(e.target.value))} className={`${INPUT} mt-1`}>
            <option value={587}>587 (STARTTLS)</option><option value={465}>465 (TLS)</option><option value={25}>25</option><option value={2525}>2525</option>
          </select>
        </label>
        {field('Identifiant', 'smtpUser', { autoComplete: 'off' })}
        {password('Mot de passe', 'smtpPassword', s.smtpPasswordSet)}
      </fieldset>
      </>}
      {button}
    </> },
    { id: 'arrivee', title: 'Choisir l\'arrivée des e-mails', done: has && (!webhook || !!inb.url), hint: webhook ? `Envoyés par ${INBOUND[inb.provider]?.label || inb.provider}` : 'La boîte est relevée chaque minute.', body: <>
      <fieldset className="space-y-2">
        <legend className="sr-only">Arrivée des e-mails</legend>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Arrivée des e-mails">
          {[['imap', 'Relever la boîte (IMAP), chaque minute'], ['webhook', 'Envoyés par un service (webhook), instantané']].map(([m, label]) => (
            <button key={m} type="button" role="radio" aria-checked={inEdit.mode === m} onClick={() => setInEdit({ ...inEdit, mode: m })}
              className={`px-3 py-1.5 rounded-lg text-xs border ${inEdit.mode === m ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>
          ))}
        </div>
        {inEdit.mode === 'webhook' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="block text-xs text-ink-3">Service
                <select value={inEdit.provider} onChange={e => setInEdit({ ...inEdit, provider: e.target.value })} className={`${INPUT} mt-1`}>
                  {Object.entries(INBOUND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
              {inEdit.provider === 'mailgun' && (
                <label className="block text-xs text-ink-3">Clé de signature des webhooks
                  <input type="password" autoComplete="new-password" value={inEdit.signingKey} onChange={e => setInEdit({ ...inEdit, signingKey: e.target.value })}
                    placeholder={inb.signingKeySet ? '•••••••• (inchangée)' : ''} className={`${INPUT} mt-1`} />
                </label>
              )}
              {inEdit.provider === 'ses' && (
                <label className="block text-xs text-ink-3">ARN du sujet SNS
                  <input value={inEdit.topicArn} onChange={e => setInEdit({ ...inEdit, topicArn: e.target.value })} placeholder="arn:aws:sns:eu-west-1:123456789012:support" className={`${INPUT} mt-1`} autoComplete="off" />
                </label>
              )}
            </div>
            <p className="text-xs text-ink-3">{INBOUND[inEdit.provider]?.help}</p>
          </div>
        )}
        {webhook && inb.url && inEdit.mode === 'webhook' && inEdit.provider === inb.provider && (
          <div className="text-xs text-ink-3">Adresse de réception, à coller chez {INBOUND[inb.provider]?.label}
            <div className="mt-1 flex items-center gap-1.5">
              <code className="flex-1 min-w-0 truncate bg-overlay/4 rounded-lg px-2.5 py-1.5 text-ink-2" translate="no">{inb.url}</code>
              <button type="button" aria-label="Copier l'adresse de réception" title="Copier" onClick={() => navigator.clipboard?.writeText(inb.url).then(() => toast.success('Copiée'))}
                className="p-1.5 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
              <button type="button" aria-label="Nouvelle adresse de réception" title="Nouvelle adresse" onClick={newInboundUrl} disabled={busy}
                className="p-1.5 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1 disabled:opacity-50"><RefreshCw size={12} /></button>
            </div>
            <p className="mt-1" role="status">{inb.lastInboundAt ? `Dernier e-mail reçu le ${fmtDate(inb.lastInboundAt)}` : 'Aucun e-mail reçu pour l\'instant.'} L'adresse contient un secret : ne la partage pas.</p>
          </div>
        )}
        <SaveStep busy={busy} dirty={!!s.inEdit} onClick={saveInbound} label="Enregistrer l'arrivée des e-mails" />
      </fieldset>
    </> },
    { id: 'verifier', title: 'Vérifier la connexion', done: !!x?.okAt && x.state !== 'failed', body: <>
      <p className="text-xs text-ink-3">Datick se connecte à la boîte et au serveur d'envoi. Aucun e-mail ne part.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={runTest} disabled={busy || touched || !(s.imapPasswordSet || s.oauthConnected)} className={SECONDARY}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />} Tester la connexion
        </button>
        <span role="status" className="flex flex-wrap gap-3"><Result label="IMAP" r={test?.imap} /> <Result label="SMTP" r={test?.smtp} /></span>
      </div>
    </> },
    { id: 'service', title: 'Mettre en service', done: !!saved.enabled, body: <>
      <p className="text-xs text-ink-3">Chaque e-mail reçu sur l'adresse du support ouvre un ticket ; les réponses de l'équipe partent par e-mail.</p>
      <SaveStep busy={busy} dirty={touched} disabled={!has} onClick={() => save({ enabled: true })} label={saved.enabled ? 'Enregistrer' : 'Mettre en service'}>
        {saved.enabled && <button type="button" onClick={() => save({ enabled: false })} disabled={busy} className={SECONDARY}>Mettre en pause</button>}
      </SaveStep>
    </> },
  ];
  const more = [
    { id: 'adresses', title: 'Autres adresses', hint: 'Une adresse par sujet, dans la même boîte', body: <EmailAddresses /> },
    { id: 'filtrage', title: 'Filtrage des e-mails reçus', hint: 'Expéditeurs, spam, taille, réponse à un ticket fermé', body: <>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="block text-xs text-ink-3">Expéditeurs refusés (domaines ou adresses, un par ligne) : ignorés sans réponse
            <textarea value={s.filters?.blocked || ''} onChange={e => set('filters', { ...s.filters, blocked: e.target.value })} rows={3} placeholder={'publicite.example\nquelquun@exemple.fr'} className={`${INPUT} mt-1`} />
          </label>
          <label className="block text-xs text-ink-3">Seulement ces domaines (vide = tout le monde) : les autres vont en quarantaine
            <textarea value={s.filters?.allowed || ''} onChange={e => set('filters', { ...s.filters, allowed: e.target.value })} rows={3} placeholder="mon-entreprise.fr" className={`${INPUT} mt-1`} />
          </label>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="block text-xs text-ink-3">Spam signalé par le serveur de messagerie
            <select value={s.filters?.spamAction || 'quarantine'} onChange={e => set('filters', { ...s.filters, spamAction: e.target.value })} className={`${INPUT} mt-1`}>
              <option value="quarantine">Mettre en quarantaine</option><option value="drop">Ignorer</option><option value="off">Laisser passer</option>
            </select>
          </label>
          <label className="block text-xs text-ink-3">Score de spam à partir duquel filtrer
            <input type="number" min={1} max={30} step={0.5} value={s.filters?.spamThreshold ?? 5} onChange={e => set('filters', { ...s.filters, spamThreshold: Number(e.target.value) })} className={`${INPUT} mt-1`} />
          </label>
          <label className="block text-xs text-ink-3">Taille maximale d'un e-mail (Mo)
            <input type="number" min={1} max={10} value={s.filters?.maxMb ?? 10} onChange={e => set('filters', { ...s.filters, maxMb: Number(e.target.value) })} className={`${INPUT} mt-1`} />
          </label>
        </div>
        <label className="block text-xs text-ink-3 max-w-md">Réponse à un ticket fermé : le rouvrir pendant (jours, 0 = ouvrir un nouveau ticket)
          <input type="number" min={0} max={90} value={s.reopenDays ?? 0} onChange={e => set('reopenDays', Number(e.target.value))} className={`${INPUT} mt-1`} />
        </label>
        <p className="text-[11px] text-ink-4">Les réponses automatiques et les messages qui tournent en boucle (le même message reçu plus de 3 fois en 24 h) sont toujours ignorés.</p>
      {button}
    </> },
    { id: 'quarantaine', title: 'Quarantaine', hint: s.quarantineCount ? `${s.quarantineCount} message(s) à regarder` : 'Aucun message en quarantaine.', body: <>
      <p className="text-xs text-ink-3">Gardés 30 jours. Libérer un message le traite comme s'il venait d'arriver.</p>
      <EmailQuarantine onCount={n => setS(x => (x && x.quarantineCount !== n ? { ...x, quarantineCount: n } : x))} />
    </> },
    { id: 'apparence', title: 'Apparence des e-mails', hint: 'Couleurs, modèle et signature de l\'espace', body: <>
        <label className="flex items-center gap-2 text-sm text-ink-1">
          <input type="checkbox" checked={s.branded !== false} onChange={e => set('branded', e.target.checked)} className="accent-primary" />
          Mettre en forme aux couleurs de l'espace (nom, logo et couleur de l'espace membre)
        </label>
        {s.branded !== false && <EmailTemplateEditor />}
        <label className="block text-xs text-ink-3">Signature de l'espace, sous chaque réponse du staff (après celle de la personne, réglée dans son profil)
          <textarea value={s.signature || ''} onChange={e => set('signature', e.target.value)} rows={3} maxLength={1000} placeholder={"L'équipe support\nhttps://exemple.fr/aide"} className={`${INPUT} mt-1`} />
        </label>
      {button}
    </> },
    { id: 'pieces', title: 'Pièces jointes reçues', hint: att.enabled ? 'Conservées sur le serveur' : 'Seul leur nom est noté dans le ticket', body: <>
        <label className="flex items-center gap-2 text-sm text-ink-1">
          <input type="checkbox" checked={!!att.enabled} onChange={e => setAtt('enabled', e.target.checked)} className="accent-primary" />
          Conserver les pièces jointes sur le serveur (sinon, seul leur nom est noté dans le ticket)
        </label>
        {att.enabled && (
          <>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="block text-xs text-ink-3">Taille maximale par fichier (Mo)
                <input type="number" min={1} max={25} value={att.maxMb ?? 10} onChange={e => setAtt('maxMb', Number(e.target.value))} className={`${INPUT} mt-1`} />
              </label>
              <label className="block text-xs text-ink-3">Espace total (Mo)
                <input type="number" min={10} max={50000} value={att.quotaMb ?? 500} onChange={e => setAtt('quotaMb', Number(e.target.value))} className={`${INPUT} mt-1`} />
              </label>
              <label className="block text-xs text-ink-3">Garder après la fermeture du ticket (jours, 0 = toujours)
                <input type="number" min={0} max={3650} value={att.retentionDays ?? 0} onChange={e => setAtt('retentionDays', Number(e.target.value))} className={`${INPUT} mt-1`} />
              </label>
            </div>
            {att.retentionSaved === false && (
              <p className="text-xs text-ink-3">Conservation jamais réglée : les pièces jointes sont gardées sans limite. Choisis une durée, 90 jours par exemple, puis enregistre : les fichiers des tickets fermés depuis plus longtemps seront supprimés la nuit suivante.</p>
            )}
            <label className="block text-xs text-ink-3">Types refusés (extensions, séparées par des virgules)
              <input value={Array.isArray(att.blocked) ? att.blocked.join(', ') : att.blocked || ''} onChange={e => setAtt('blocked', e.target.value)} className={`${INPUT} mt-1`} />
            </label>
            <p className="text-[11px] text-ink-4">Le contenu est vérifié aussi : un programme renommé en .pdf est refusé comme un .exe.</p>
            <label className="flex items-center gap-2 text-sm text-ink-1">
              <input type="checkbox" checked={!!att.postDiscord} onChange={e => setAtt('postDiscord', e.target.checked)} className="accent-primary" />
              Les publier aussi dans le salon Discord du ticket (8 Mo maximum par fichier)
            </label>
          </>
        )}
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
          <span role="status">Utilisé : {att.usage?.files ?? 0} fichier(s), {mb(att.usage?.bytes)}{att.enabled ? ` sur ${att.quotaMb} Mo` : ''}</span>
          {att.instance?.limitMb > 0 && <span>{`Pièces jointes et images de la base : ${mb(att.instance.bytes)} sur ${att.instance.limitMb} Mo accordés à l'espace par le propriétaire de l'instance`}</span>}
          {att.retentionDays > 0 && <button onClick={() => purge(false)} disabled={busy} className="px-2.5 py-1 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50">Appliquer la conservation maintenant</button>}
          <button onClick={() => purge(true)} disabled={busy} className="px-2.5 py-1 rounded-md border border-overlay/8 text-ink-3 hover:text-red-400 disabled:opacity-50">Supprimer celles des tickets fermés</button>
        </div>
      {button}
    </> },
    { id: 'signature', title: 'Signature du domaine et des personnes', hint: 'DKIM et S/MIME', body: <EmailSigning /> },
    { id: 'envoi', title: 'File d\'envoi', hint: 'Les e-mails partis, en attente ou refusés', body: <>
      <p className="text-xs text-ink-3">Un message que le serveur d'envoi refuse ou ne reçoit pas est gardé et renvoyé seul, de plus en plus espacé, pendant près de deux jours. Un refus définitif (adresse inconnue…) l'arrête tout de suite. L'historique des envois est gardé 30 jours.</p>
      <EmailOutbox />
    </> },
    { id: 'diagnostic', title: 'Diagnostic', hint: 'Pourquoi un e-mail n\'a pas ouvert de ticket, et ce qui aide les tiens à arriver', body: <EmailDiagnostics /> },
  ];
  return (
    <OneConnection id="email" integrations={integrations}>
      <Steps steps={steps} label="Brancher l'e-mail" />
      <section aria-labelledby="email-suite" className="space-y-2"><h3 id="email-suite" className="text-sm font-semibold text-ink-1">Réglages et suivi</h3><Steps steps={more} numbered={false} label="Réglages et suivi" /></section>
      {saved.enabled && (
        <p className="text-xs text-ink-3" role="status">
          {s.lastError ? <span className="text-red-400">{s.lastError}</span>
            : s.lastFetchAt ? `Boîte lue le ${fmtDate(s.lastFetchAt)}` : 'La boîte est lue chaque minute.'}
        </p>
      )}
    </OneConnection>
  );
}
