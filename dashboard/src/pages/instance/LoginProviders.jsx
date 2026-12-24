import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Copy, FlaskConical, HelpCircle, KeyRound, Loader2, Lock, Mail, ShieldCheck, Users, XCircle } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import LdapDirectory from '../../components/LdapDirectory';
import SamlSettings from '../../components/SamlSettings';
import OrgSsoSettings from '../../components/OrgSsoSettings';
import ScimSettings from '../../components/ScimSettings';
import Folds from '../../components/Fold';
import { useParam } from '../../components/Connections';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';

const INPUT = 'w-full bg-surface border border-overlay/8 rounded-lg px-2.5 py-2 text-sm text-ink-1';

// What the owner pastes on the provider's side, and where to find the identifier and the secret
const HELP = {
  google: 'Console Google Cloud → API et services → Identifiants → ID client OAuth (application Web).',
  microsoft: 'Portail Azure → Microsoft Entra ID → Inscriptions d\'applications → Nouvelle inscription (plateforme Web), puis Certificats et secrets.',
  oidc: 'Keycloak, Authentik, Okta, Zitadel… : un client confidentiel avec le flux « authorization code ».',
};

function CopyField({ label, value }) {
  return (
    <div className="text-xs text-ink-3">
      {label}
      <div className="mt-1 flex items-center gap-1.5">
        <code className="flex-1 min-w-0 truncate bg-overlay/4 rounded-lg px-2.5 py-1.5 text-ink-2" translate="no">{value}</code>
        <button type="button" aria-label={`Copier : ${label}`} title="Copier" onClick={() => navigator.clipboard?.writeText(value).then(() => toast.success('Copié'))}
          className="p-1.5 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
      </div>
    </div>
  );
}

// Instance → Connexion → Boîtes e-mail: the OAuth2 applications the spaces use to connect their
// support mailbox with Google or Microsoft (utils/mailOAuth.js, v5.0)
const MAIL_HELP = {
  google: 'Console Google Cloud : active l\'API Gmail, crée un ID client OAuth (application Web). Pour Google Workspace, choisis l\'audience « Interne » : en mode « Test », Google coupe l\'accès au bout de 7 jours.',
  microsoft: 'Portail Azure → Microsoft Entra ID → Inscriptions d\'applications (plateforme Web), avec les autorisations déléguées IMAP.AccessAsUser.All, SMTP.Send et offline_access d\'Office 365 Exchange Online. SMTP authentifié doit être permis sur la boîte.',
};
function MailboxApps() {
  const [m, setM] = useState(null);
  const [secrets, setSecrets] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/instance/mail-oauth').then(r => setM(r.data)).catch(() => setM(false)); }, []);
  if (!m) return null;
  const set = (k, f, v) => setM(x => ({ ...x, [k]: { ...x[k], [f]: v } }));
  const save = async () => {
    setBusy(true);
    try {
      const body = Object.fromEntries(['google', 'microsoft'].map(k => [k, { clientId: m[k].clientId, tenant: m[k].tenant, clientSecret: secrets[k] || '' }]));
      setM((await api.put('/instance/mail-oauth', body)).data); setSecrets({});
      toast.success('Applications e-mail enregistrées');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <section className="space-y-3" aria-labelledby="mail-apps">
      <div>
        <h2 id="mail-apps" className="text-base font-bold text-ink-1">Boîtes e-mail</h2>
        <p className="text-sm text-ink-3 mt-1">Pour que les espaces connectent leur boîte de support Gmail ou Microsoft 365 sans mot de passe d'application (Paramètres → Intégrations → Tickets par e-mail). L'application se déclare une fois ici ; chaque espace connecte ensuite sa boîte.</p>
      </div>
      {[['google', 'Google (Gmail, Workspace)'], ['microsoft', 'Microsoft 365 (Outlook)']].map(([k, label]) => (
        <div key={k} className="glass-dark rounded-2xl border border-overlay/8 px-5 py-4 space-y-3">
          <p className="text-sm font-semibold text-ink-1">{label}{m[k].configured ? <span className="text-emerald-400 text-xs font-normal"> · prête</span> : <span className="text-ink-4 text-xs font-normal"> · non déclarée</span>}</p>
          <p className="text-xs text-ink-3">{MAIL_HELP[k]}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-xs text-ink-3">Identifiant de l'application (client ID)
              <input value={m[k].clientId || ''} onChange={e => set(k, 'clientId', e.target.value)} className={`${INPUT} mt-1`} autoComplete="off" />
            </label>
            <label className="block text-xs text-ink-3">Secret de l'application
              <input type="password" autoComplete="new-password" value={secrets[k] || ''} onChange={e => setSecrets(x => ({ ...x, [k]: e.target.value }))}
                placeholder={m[k].secretSet ? '•••••••• (inchangé)' : ''} className={`${INPUT} mt-1`} />
            </label>
            {k === 'microsoft' && (
              <label className="block text-xs text-ink-3">Annuaire (tenant)
                <input value={m[k].tenant || ''} onChange={e => set(k, 'tenant', e.target.value)} placeholder="common" className={`${INPUT} mt-1`} autoComplete="off" />
              </label>
            )}
          </div>
          <CopyField label="Adresse de retour à déclarer chez le fournisseur" value={m[k].callbackUrl} />
        </div>
      ))}
      <button onClick={save} disabled={busy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-2">
        {busy && <Loader2 size={14} className="animate-spin" />} Enregistrer les applications e-mail
      </button>
    </section>
  );
}

// Where a way to sign in really stands (v21.5, utils/loginChecks.js): an icon and a word
const STATE = {
  on: ['Activé', CheckCircle2, 'text-emerald-400'], off: ['Désactivé', null, 'text-ink-3'], incomplete: ['Activé, mais incomplet', AlertTriangle, 'text-amber-400'],
  refused: ['Refusé au dernier essai', XCircle, 'text-red-400'], unknown: ['État illisible', HelpCircle, 'text-amber-400'],
};
function StateWord({ state }) {
  const [label, Icon, tone] = STATE[state] || STATE.unknown;
  return <span className={`inline-flex items-center gap-1 text-xs font-medium ${tone}`}>{Icon && <Icon size={13} aria-hidden="true" />}{label}</span>;
}
const used = s => [s?.people > 0 && `${s.people} personne(s)`, s?.lastUsedAt && `Dernière connexion : ${fmtDate(s.lastUsedAt)}`];

const Dots = ({ items }) => items.filter(Boolean).map((x, i) => <React.Fragment key={x}>{i > 0 && ' · '}<span>{x}</span></React.Fragment>);

// What a trial looks at: what it is, and what to do when it is refused
const CHECKS = {
  https:    ['L\'adresse publique de Datick est en https', 'Les fournisseurs refusent une adresse de retour sans https. Règle PUBLIC_URL.'],
  fields:   ['L\'identifiant, le secret et l\'adresse sont remplis', 'Complète le formulaire.'],
  reach:    ['Le fournisseur répond', 'Vérifie l\'adresse, et que le serveur de Datick peut la joindre.'],
  issuer:   ['Le fournisseur porte le nom attendu', 'L\'adresse saisie doit être exactement celle qu\'il annonce (issuer).'],
  redirect: ['L\'adresse de retour est déclarée chez le fournisseur', 'Copie l\'adresse de retour dans les réglages de l\'application.'],
  app:      ['L\'application est acceptée', 'L\'identifiant ou le secret n\'est pas le bon. Un secret peut aussi avoir expiré.'],
};
function TestResult({ r }) {
  return (
    <div role="status" className="rounded-xl border border-overlay/8 bg-surface p-3 space-y-2">
      <p className="text-sm font-semibold text-ink-1">{!r.ok ? 'Ce moyen ne marcherait pas' : r.sure ? 'La configuration est bonne' : 'Rien d\'anormal, mais l\'essai ne permet pas de conclure'}</p>
      <ul className="space-y-1.5">
        {r.checks.map(c => {
          const [label, fix] = CHECKS[c.id], [Icon, tone, word] = c.ok === true ? [CheckCircle2, 'text-emerald-400', 'Réussi'] : c.ok === false ? [XCircle, 'text-red-400', 'Échec'] : [HelpCircle, 'text-amber-400', 'Sans réponse claire'];
          return (
            <li key={c.id} className="flex items-start gap-2 text-xs">
              <Icon size={14} role="img" aria-label={word} className={`mt-0.5 shrink-0 ${tone}`} />
              <div className="min-w-0"><p className="text-ink-1">{label}</p>
                {c.ok === false && <p className="text-ink-3">{fix}</p>}
                {c.ok === null && <p className="text-ink-3">Le fournisseur a répondu sans dire si l'application est la bonne. Une vraie connexion le dira.</p>}
                {c.ok !== true && c.said && <p className="text-ink-3 wrap-anywhere"><span>Réponse</span> : <code translate="no">{c.said}</code></p>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-ink-3">{r.saved ? 'Personne n\'a été connecté et aucun compte n\'a été touché.' : 'Personne n\'a été connecté. Ces réglages ne sont pas encore enregistrés.'}</p>
    </div>
  );
}

const OAUTH = ['discord', 'google', 'microsoft', 'oidc'], NAMES = { discord: 'Discord', google: 'Google', microsoft: 'Microsoft', oidc: 'OpenID Connect' };
// One provider: its settings, a trial, and its own « Enregistrer »
function Provider({ k, saved, onSaved, onTested }) {
  const [v, setV] = useState(saved[k]), [secret, setSecret] = useState(''), [result, setResult] = useState(null), [busy, setBusy] = useState('');
  const set = (key, x) => { setV(o => ({ ...o, [key]: x })); setResult(null); };
  const body = () => (k === 'discord' ? { enabled: !!v.enabled } : { enabled: !!v.enabled, clientId: v.clientId, tenant: v.tenant, name: v.name, issuer: v.issuer, clientSecret: secret });
  const run = async (what, fn) => { setBusy(what); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(''); };
  const save = () => run('save', async () => { const { data } = await api.put('/instance/login-providers', { [k]: body() }); setV(data[k]); setSecret(''); onSaved(data); toast.success('Moyen de connexion enregistré'); });
  const test = () => run('test', async () => { setResult((await api.post(`/instance/login-providers/${k}/test`, body())).data); onTested(); });
  const field = (label, key, props = {}) => <label className="block text-xs text-ink-3">{label}<input value={v[key] ?? ''} onChange={e => set(key, e.target.value)} className={`${INPUT} mt-1`} autoComplete="off" {...props} /></label>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">{k === 'discord' ? 'La connexion avec un compte Discord. Elle est distincte de l\'intégration Discord : le bot, les MP et les salons continuent sans elle, et l\'espace membre garde sa connexion Discord.' : HELP[k]}</p>
      {k === 'discord' && !saved.discordApp && <p className="text-xs text-amber-400">Aucune application Discord n'est configurée sur cette instance : ce moyen reste indisponible.</p>}
      {k !== 'discord' && (
        <>
          <CopyField label="Adresse de retour à déclarer chez le fournisseur" value={v.callbackUrl} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {k === 'oidc' && field('Nom affiché', 'name', { placeholder: 'Keycloak', maxLength: 40 })}
            {k === 'oidc' && field('Adresse du fournisseur (issuer)', 'issuer', { placeholder: 'https://sso.example.com/realms/equipe' })}
            {field('Identifiant de l\'application (client ID)', 'clientId')}
            <label className="block text-xs text-ink-3">Secret de l'application
              <input type="password" autoComplete="new-password" value={secret} onChange={e => { setSecret(e.target.value); setResult(null); }} placeholder={v.secretSet ? '•••••••• (inchangé)' : ''} className={`${INPUT} mt-1`} />
            </label>
            {k === 'microsoft' && field('Annuaire (tenant)', 'tenant', { placeholder: 'common' })}
          </div>
        </>
      )}
      {k === 'microsoft' && <p className="text-xs text-ink-3">Microsoft ne garantit pas l'adresse e-mail de ses comptes : chacun relie Microsoft depuis Profil → Sécurité, sauf si l'application renvoie la revendication facultative <code translate="no">xms_edov</code>.</p>}
      <label className="flex items-center gap-2 text-sm font-medium text-ink-1"><input type="checkbox" checked={!!v.enabled} onChange={e => set('enabled', e.target.checked)} className="accent-primary" /><span>{`Proposer ${k === 'oidc' && v.name ? v.name : NAMES[k]} à la connexion`}</span></label>
      {result && <TestResult r={result} />}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={test} disabled={!!busy} className={SECONDARY}>{busy === 'test' ? <Loader2 size={13} className="animate-spin" /> : <FlaskConical size={13} aria-hidden="true" />}Essayer sans connecter personne</button>
        <button type="button" onClick={save} disabled={!!busy} className={PRIMARY}>{busy === 'save' && <Loader2 size={13} className="animate-spin" />}Enregistrer</button>
      </div>
    </div>
  );
}

// Instance → Connexion: every way to sign in, with where it really stands, one open at a time (v21.5).
// E-mail and password is always available; the server refuses a change that would leave the owner without a
// way to sign in.
export default function LoginProviders() {
  const [saved, setSaved] = useState(null), [states, setStates] = useState({}), [open, setOpen] = useParam('moyen');
  const loadStates = useCallback(() => api.get('/instance/login-state').then(r => setStates(r.data)).catch(() => setStates(false)), []);
  useEffect(() => { api.get('/instance/login-providers').then(r => setSaved(r.data)).catch(() => setSaved(false)); }, []);
  useEffect(() => { loadStates(); }, [loadStates, open]); // a part closed may have been changed
  if (saved === null) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (saved === false) return <p className="p-6 text-sm text-ink-4">Indisponible.</p>;
  const st = id => (states === false ? { state: 'unknown' } : states[id]);
  const part = (id, key, label, icon, content, more = '') => {
    const s = st(key), tested = s?.lastTest && `Essayé le ${fmtDate(s.lastTest.at)}`;
    return { id, name: label, icon, content, title: <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5"><span>{label}</span>{s && <StateWord state={s.state} />}</span>, summary: <Dots items={[more, ...used(s), tested]} /> };
  };
  const items = [
    part('mot-de-passe', 'password', 'E-mail et mot de passe', Lock, <p className="text-sm text-ink-3">Toujours possible, pour que personne ne reste dehors si un fournisseur tombe. Chacun règle son mot de passe et sa double authentification dans Profil → Sécurité.</p>),
    ...OAUTH.map(k => part(k, k, k === 'oidc' && saved.oidc.name ? saved.oidc.name : NAMES[k], KeyRound, <Provider k={k} saved={saved} onSaved={d => { setSaved(d); loadStates(); }} onTested={loadStates} />)),
    part('annuaire', 'ldap', 'Annuaire LDAP / Active Directory', Users, <LdapDirectory />),
    part('saml', 'saml', 'SAML 2.0', ShieldCheck, <SamlSettings />),
    part('organisations', 'orgs', 'Organisations', Building2, <OrgSsoSettings />, st('orgs')?.n ? `${st('orgs').n} fournisseur(s)` : ''),
    part('scim', 'scim', 'SCIM 2.0', Users, <ScimSettings />, st('scim')?.n ? `${st('scim').n} groupe(s)` : ''),
    part('boites', 'mail', 'Boîtes e-mail', Mail, <MailboxApps />, 'Pour les espaces qui connectent une boîte Gmail ou Microsoft 365'),
  ];
  const wrong = states ? OAUTH.concat('ldap', 'saml', 'scim').filter(k => ['refused', 'incomplete'].includes(states[k]?.state)).length : 0;
  return (
    <div className="p-4 sm:p-6 max-w-4xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-1 inline-flex items-center gap-2"><KeyRound size={18} aria-hidden="true" />Connexion</h1>
        <p className="text-sm text-ink-3 mt-1">
          Les moyens de se connecter au dashboard. L'adresse e-mail et le mot de passe restent toujours possibles. Un compte Google, Microsoft ou OpenID Connect
          se relie à un compte existant par son adresse e-mail si le fournisseur la garantit, ou depuis Profil → Sécurité. Personne ne reçoit de compte en se connectant :
          les comptes viennent des invitations.
        </p>
      </div>
      {wrong > 0 && <p role="status" className="flex items-center gap-2 rounded-2xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm text-ink-1"><AlertTriangle size={17} aria-hidden="true" className="shrink-0 text-amber-400" /><span>{`${wrong} moyen(s) activé(s) ne marchent pas : ouvre-les pour les corriger.`}</span></p>}
      <Folds items={items} open={open || null} onOpen={id => setOpen(id || '')} />
    </div>
  );
}
