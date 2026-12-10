import React, { useEffect, useState } from 'react';
import { Building2, Copy, Plus, Trash2, Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Instance → Connexion → Organisations (v10, utils/orgSso.js): one identity provider per client
// organisation, for its own e-mail domains. Secrets and certificates are never sent back: an empty
// field keeps the stored one.
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const blank = () => ({ id: '', name: '', type: 'oidc', enabled: true, domains: [], audience: 'members', autoCreate: false, role: 'nouveau', organizationId: null, oidc: { issuer: '', clientId: '' }, saml: { entryPoint: '', idpIssuer: '', emailAttribute: 'email', nameAttribute: 'displayName' }, isNew: true });

function Copyable({ label, value }) {
  if (!value) return null;
  return (
    <div className="text-[11px] text-ink-3">{label}
      <div className="flex gap-1 mt-0.5">
        <input readOnly value={value} aria-label={label} className={`${INPUT} font-mono`} translate="no" />
        <button type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => toast.success('Copié')).catch(() => {})} aria-label={`Copier : ${label}`} className="px-2 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
      </div>
    </div>
  );
}

export default function OrgSsoSettings() {
  const [list, setList] = useState(null);
  const [orgs, setOrgs] = useState([]);
  const [teams, setTeams] = useState([]);
  const [diag, setDiag] = useState({}); // id → checks (v11)
  const [scimToken, setScimToken] = useState({}); // id → token shown once (v11)
  const [secrets, setSecrets] = useState({}); // index → { clientSecret, idpCert }
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/instance/org-sso').then(r => { setList(r.data.providers); setOrgs(r.data.organizations || []); setTeams(r.data.teams || []); setSecrets({}); }).catch(() => setList(false));
  useEffect(() => { load(); }, []);
  if (!Array.isArray(list)) return null;
  const set = (i, patch) => setList(l => l.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setIn = (i, group, k, v) => setList(l => l.map((p, j) => (j === i ? { ...p, [group]: { ...p[group], [k]: v } } : p)));
  const sec = (i, k, v) => setSecrets(s => ({ ...s, [i]: { ...s[i], [k]: v } }));
  const save = async () => {
    setBusy(true);
    try {
      const providers = list.map((p, i) => ({
        ...p, domains: Array.isArray(p.domains) ? p.domains : String(p.domains || '').split(/[\s,;]+/).filter(Boolean),
        oidc: p.type === 'oidc' ? { ...p.oidc, clientSecret: secrets[i]?.clientSecret || '' } : undefined,
        saml: p.type === 'saml' ? { ...p.saml, idpCert: secrets[i]?.idpCert || '' } : undefined,
      }));
      const { data } = await api.put('/instance/org-sso', { providers });
      setList(data.providers); setSecrets({});
      toast.success('Fournisseurs d\'organisation enregistrés');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const field = (label, value, onChange, props = {}) => (
    <label className="block text-[11px] text-ink-3">{label}<input value={value ?? ''} onChange={e => onChange(e.target.value)} className={`${INPUT} mt-0.5`} {...props} /></label>
  );
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><Building2 size={15} aria-hidden="true" />Organisations</h2>
      <p className="text-xs text-ink-3">Un fournisseur d'identité par organisation cliente (Entra ID, Okta, Google Workspace, Keycloak…), pour ses propres domaines. Sur les pages de connexion, la personne tape son adresse et part vers le fournisseur de son domaine. Un fournisseur n'est cru que pour ses domaines.</p>
      <p className="text-xs text-ink-3">Une organisation peut avoir plusieurs fournisseurs pour les mêmes domaines : la personne choisit le sien après avoir tapé son adresse.</p>
      {list.length === 0 && <p className="text-[11px] text-ink-4">Aucun fournisseur d'organisation.</p>}
      {list.map((p, i) => (
        <fieldset key={p.id || `new-${i}`} className="border border-overlay/8 rounded-xl p-3 space-y-2">
          <legend className="px-1 text-xs font-medium text-ink-2" translate="no">{p.name || 'Nouveau fournisseur'}</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {field('Nom (affiché à la personne)', p.name, v => set(i, { name: v }), { maxLength: 80 })}
            <label className="block text-[11px] text-ink-3">Protocole
              <select value={p.type} onChange={e => set(i, { type: e.target.value })} disabled={!p.isNew} className={`${INPUT} mt-0.5`}>
                <option value="oidc">OpenID Connect</option><option value="saml">SAML 2.0</option>
              </select>
            </label>
            {field('Domaines (séparés par des virgules)', Array.isArray(p.domains) ? p.domains.join(', ') : p.domains, v => set(i, { domains: v }), { placeholder: 'client-a.fr, client-a.com' })}
            <label className="flex items-center gap-2 text-xs text-ink-1 mt-4"><input type="checkbox" checked={!!p.enabled} onChange={e => set(i, { enabled: e.target.checked })} className="accent-primary" />Activé</label>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-[11px] text-ink-3">Ces personnes sont
              <select value={p.audience} onChange={e => set(i, { audience: e.target.value })} className={`${INPUT} mt-0.5`}>
                <option value="members">Des demandeurs (espace membre)</option><option value="staff">Du staff (dashboard)</option>
              </select>
            </label>
            {p.audience === 'staff' && <>
              <label className="flex items-center gap-2 text-xs text-ink-1 mt-4"><input type="checkbox" checked={!!p.autoCreate} onChange={e => set(i, { autoCreate: e.target.checked })} className="accent-primary" />Créer le compte à la première connexion</label>
              <label className="block text-[11px] text-ink-3">Rôle dans l'équipe
                <select value={p.role} onChange={e => set(i, { role: e.target.value })} disabled={!p.autoCreate} className={`${INPUT} mt-0.5`}>
                  <option value="nouveau">Nouveau (à valider par un fondateur)</option><option value="support">Support</option>
                </select>
              </label>
            </>}
            <label className="block text-[11px] text-ink-3">Organisation de l'espace
              <select value={p.organizationId || ''} onChange={e => set(i, { organizationId: e.target.value ? Number(e.target.value) : null })} className={`${INPUT} mt-0.5`}>
                <option value="">—</option>
                {orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          </div>
          {p.type === 'oidc' ? (
            <div className="grid gap-2 sm:grid-cols-3">
              {field('Émetteur (issuer, https://…)', p.oidc?.issuer, v => setIn(i, 'oidc', 'issuer', v), { placeholder: 'https://login.microsoftonline.com/<tenant>/v2.0' })}
              {field('Identifiant client', p.oidc?.clientId, v => setIn(i, 'oidc', 'clientId', v), { autoComplete: 'off' })}
              {field('Secret client', secrets[i]?.clientSecret || '', v => sec(i, 'clientSecret', v), { type: 'password', autoComplete: 'new-password', placeholder: p.oidc?.secretSet ? '•••••• (enregistré, laisser vide pour garder)' : '' })}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {field('Adresse de connexion du fournisseur (SSO, https://…)', p.saml?.entryPoint, v => setIn(i, 'saml', 'entryPoint', v))}
              {field('Identifiant du fournisseur (entity ID, facultatif)', p.saml?.idpIssuer, v => setIn(i, 'saml', 'idpIssuer', v))}
              {field('Attribut de l\'adresse e-mail', p.saml?.emailAttribute, v => setIn(i, 'saml', 'emailAttribute', v))}
              {field('Attribut du nom', p.saml?.nameAttribute, v => setIn(i, 'saml', 'nameAttribute', v))}
              <label className="block text-[11px] text-ink-3 sm:col-span-2">Certificat de signature du fournisseur (PEM)
                <textarea rows={3} value={secrets[i]?.idpCert || ''} onChange={e => sec(i, 'idpCert', e.target.value)} className={`${INPUT} mt-0.5 font-mono`}
                  placeholder={p.saml?.idpCertSet ? '•••••• (enregistré, laisser vide pour garder)' : '-----BEGIN CERTIFICATE-----'} />
              </label>
            </div>
          )}
          {p.urls && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Copyable label="Lien de connexion direct (à donner à l'organisation)" value={p.urls.login} />
              {p.type === 'oidc' ? <Copyable label="Adresse de retour (redirect URI)" value={p.urls.callback} />
                : <><Copyable label="Identifiant et métadonnées (entity ID)" value={p.urls.issuer} /><Copyable label="Adresse de retour (ACS)" value={p.urls.acs} /></>}
            </div>
          )}
          {p.domainProof && !p.isNew && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-ink-3">Preuve des domaines : l'organisation ajoute cet enregistrement TXT dans la zone DNS de chaque domaine. Tant qu'un domaine n'est pas vérifié, un compte qui existe déjà n'y est pas rattaché par son adresse (le fournisseur marche pour les nouveaux comptes et les demandeurs).</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Copyable label="Nom (devant chaque domaine)" value={`${p.domainProof.name}.${(Array.isArray(p.domains) && p.domains[0]) || 'domaine'}`} />
                <Copyable label="Valeur TXT" value={p.domainProof.value} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(Array.isArray(p.domains) ? p.domains : []).map(d => (
                  <span key={d} className={p.verifiedDomains?.[d] ? 'text-emerald-400' : 'text-amber-400'}><span translate="no">{d}</span>{p.verifiedDomains?.[d] ? ' : vérifié' : ' : non vérifié'}</span>
                ))}
                <button type="button" onClick={() => api.post(`/instance/org-sso/${p.id}/verify-domains`).then(r => {
                  set(i, { verifiedDomains: r.data.verifiedDomains });
                  const bad = r.data.results.filter(x => !x.ok);
                  if (bad.length) toast.error(`Non vérifié : ${bad.map(x => `${x.domain} (${x.detail})`).join(', ')}`); else toast.success('Domaines vérifiés');
                }).catch(err => toast.error(err.response?.data?.error || 'Erreur'))}
                  className="px-3 py-1.5 rounded-lg border border-overlay/8 text-ink-2 hover:bg-overlay/4">Vérifier les domaines</button>
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-ink-1"><input type="checkbox" checked={!!p.required} onChange={e => set(i, { required: e.target.checked })} className="accent-primary" />SSO obligatoire sur les domaines vérifiés</label>
            <p className="text-[11px] text-ink-3">{p.audience === 'staff'
              ? 'Un compte dont l\'adresse confirmée est sur un domaine vérifié ne se connecte plus que par ce fournisseur (ou un autre de la même organisation) : ni mot de passe, ni passkey, ni LDAP, ni Discord. Le propriétaire de l\'instance et les fondateurs d\'espace ne sont jamais concernés.'
              : 'Un demandeur dont l\'adresse est sur un domaine vérifié ne reçoit plus de lien par e-mail : il passe par ce fournisseur.'}</p>
            {p.required && !Object.keys(p.verifiedDomains || {}).length && (
              <p className="text-[11px] text-amber-400" role="status">Aucun domaine vérifié : l'obligation ne s'applique pas encore.</p>
            )}
            {p.audience === 'staff' && field('Comptes de secours (identifiants de compte, séparés par des virgules, 10 au plus)', Array.isArray(p.breakGlass) ? p.breakGlass.join(', ') : p.breakGlass, v => set(i, { breakGlass: v }), { placeholder: 'u_…' })}
            {p.audience === 'staff' && <p className="text-[11px] text-ink-3">Ils se connectent comme d'habitude si le fournisseur est en panne ; chaque connexion est inscrite au journal de l'instance.</p>}
          </div>
          <details className="rounded-lg border border-overlay/6 px-3 py-2">
            <summary className="text-xs text-ink-2 cursor-pointer">Réglages avancés</summary>
            <div className="grid gap-2 sm:grid-cols-2 mt-2">
              {field('Logo de l\'organisation (https://…)', p.logoUrl, v => set(i, { logoUrl: v }))}
              {field('Adresses propres (séparées par des virgules)', Array.isArray(p.hosts) ? p.hosts.join(', ') : p.hosts, v => set(i, { hosts: v }), { placeholder: 'support.client-a.fr' })}
              {field('Attribut ou réclamation des groupes', p.groupsAttribute || 'groups', v => set(i, { groupsAttribute: v }))}
              {p.type === 'saml' && field('Adresse de déconnexion du fournisseur (SLO, https://…)', p.logoutUrl, v => set(i, { logoutUrl: v }))}
              {p.type === 'saml' && p.urls?.slo && <Copyable label="Adresse de déconnexion de Datick (SLO)" value={p.urls.slo} />}
            </div>
            {p.audience === 'staff' && (
              <fieldset className="mt-2 space-y-1.5">
                <legend className="text-[11px] text-ink-3">Groupes du fournisseur → rôle et équipe (jamais fondateur)</legend>
                {(p.groupRules || []).map((g, k) => (
                  <div key={k} className="grid gap-2 grid-cols-[1fr_auto_1fr_auto] items-end">
                    {field('Groupe', g.group, v => set(i, { groupRules: p.groupRules.map((x, m) => (m === k ? { ...x, group: v } : x)) }))}
                    <label className="block text-[11px] text-ink-3">Rôle
                      <select value={g.role} onChange={e => set(i, { groupRules: p.groupRules.map((x, m) => (m === k ? { ...x, role: e.target.value } : x)) })} className={`${INPUT} mt-0.5`}>
                        <option value="nouveau">Nouveau</option><option value="support">Support</option>
                      </select>
                    </label>
                    <label className="block text-[11px] text-ink-3">Équipe
                      <select value={g.teamId || ''} onChange={e => set(i, { groupRules: p.groupRules.map((x, m) => (m === k ? { ...x, teamId: e.target.value ? Number(e.target.value) : null } : x)) })} className={`${INPUT} mt-0.5`}>
                        <option value="">—</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </label>
                    <button type="button" onClick={() => set(i, { groupRules: p.groupRules.filter((_, m) => m !== k) })} aria-label="Retirer la règle" className="p-2 text-ink-4 hover:text-red-400"><Trash2 size={13} /></button>
                  </div>
                ))}
                <button type="button" onClick={() => set(i, { groupRules: [...(p.groupRules || []), { group: '', role: 'support', teamId: null }] })} className="text-xs text-primary-light inline-flex items-center gap-1"><Plus size={12} />Ajouter une règle de groupe</button>
              </fieldset>
            )}
          </details>
          {!p.isNew && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => api.get(`/instance/org-sso/${p.id}/diagnose`).then(r => setDiag(d => ({ ...d, [p.id]: r.data.checks }))).catch(err => toast.error(err.response?.data?.error || 'Erreur'))}
                className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4">Tester</button>
              <button type="button" onClick={() => api.post(`/instance/org-sso/${p.id}/test-login`).then(r => window.open(r.data.url, '_blank', 'noopener')).catch(err => toast.error(err.response?.data?.error || 'Erreur'))}
                className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4">Connexion d'essai</button>
              <button type="button" onClick={() => api.post(`/instance/org-sso/${p.id}/scim-token`).then(r => setScimToken(t => ({ ...t, [p.id]: r.data }))).catch(err => toast.error(err.response?.data?.error || 'Erreur'))}
                className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4">{p.scimTokenSet ? 'Nouveau jeton SCIM' : 'Jeton SCIM de l\'organisation'}</button>
            </div>
          )}
          {diag[p.id] && (
            <ul className="text-xs space-y-0.5">
              {diag[p.id].map(c => <li key={c.label} className={c.ok ? (c.warn ? 'text-amber-400' : 'text-emerald-400') : 'text-red-400'}><span>{c.label}</span> : <span translate="no">{c.detail}</span></li>)}
            </ul>
          )}
          {scimToken[p.id] && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Copyable label="Adresse SCIM (Tenant URL)" value={scimToken[p.id].url} />
              <Copyable label="Jeton SCIM, affiché une seule fois" value={scimToken[p.id].token} />
            </div>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={() => setList(l => l.filter((_, j) => j !== i))} className="text-xs text-red-400 inline-flex items-center gap-1"><Trash2 size={12} />Retirer ce fournisseur</button>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setList(l => [...l, blank()])} className="text-xs text-primary-light inline-flex items-center gap-1"><Plus size={12} />Ajouter une organisation</button>
      </div>
      <button type="button" onClick={save} disabled={busy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-2">
        {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Enregistrer
      </button>
    </section>
  );
}
