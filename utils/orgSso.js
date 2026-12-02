// Identity providers of the organisations (v10, conception/v10.md §3.2): as many OpenID Connect or
// SAML 2.0 providers as there are client organisations, each one for its own e-mail domains. The
// sign-in pages ask for the address and send the person to the provider of its domain.
//
// A provider is believed for ITS domains only: an answer whose address is not in one of them is
// refused, even signed. Its people are either requesters (member space, as with the e-mail link)
// or staff (dashboard; an account may be created at the first sign-in, never as founder).
//
// Setting (instance_settings « org_sso »): { providers: [{ id, name, type, enabled, domains,
//   audience: 'members'|'staff', autoCreate, role: 'nouveau'|'support', organizationId,
//   oidc: { issuer, clientId, clientSecret (sealed) },
//   saml: { entryPoint, idpIssuer, idpCert, emailAttribute, nameAttribute } }] }
const crypto = require('crypto');
const { getSetting, setSetting } = require('./instanceSettings');
const { globalQuery } = require('./globalDb');
const { seal, open } = require('./secretBox');

const KEY = 'org_sso';
const MAX = 200;
const TYPES = ['oidc', 'saml'];
const AUDIENCES = ['members', 'staff'];
const ROLES = ['nouveau', 'support'];
const ID_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const base = () => String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
const urls = id => ({
  login: `${base()}/api/auth/sso/${id}/login`,
  callback: `${base()}/api/auth/sso/${id}/callback`,
  issuer: `${base()}/api/auth/sso/${id}/metadata`,
  acs: `${base()}/api/auth/sso/${id}/acs`,
  slo: `${base()}/api/auth/sso/${id}/slo`,
});
const fail = (reason, msg) => Object.assign(new Error(msg || reason), { reason });

async function load() {
  const s = await getSetting(KEY, {});
  return Array.isArray(s?.providers) ? s.providers : [];
}
const get = async id => (await load()).find(p => p.id === id) || null;

// For Instance → Connexion: never a secret
async function publicList() {
  return (await load()).map(p => ({
    id: p.id, name: p.name, type: p.type, enabled: !!p.enabled, domains: p.domains, audience: p.audience, autoCreate: !!p.autoCreate, role: p.role, organizationId: p.organizationId ?? null,
    oidc: p.type === 'oidc' ? { issuer: p.oidc?.issuer || '', clientId: p.oidc?.clientId || '', secretSet: !!p.oidc?.clientSecret } : undefined,
    saml: p.type === 'saml' ? { entryPoint: p.saml?.entryPoint || '', idpIssuer: p.saml?.idpIssuer || '', idpCertSet: !!p.saml?.idpCert, emailAttribute: p.saml?.emailAttribute || 'email', nameAttribute: p.saml?.nameAttribute || 'displayName' } : undefined,
    urls: urls(p.id),
  }));
}
// For the sign-in pages: is there at least one provider for this audience?
async function anyFor(audience) { return (await load()).some(p => p.enabled && p.audience === audience); }

// Instance → Connexion: the whole list at once; an empty secret keeps the stored one
async function save(input) {
  const current = await load();
  const list = Array.isArray(input) ? input.slice(0, MAX) : [];
  const out = [], seen = new Map();
  const { PUBLIC_DOMAINS } = require('./organizations');
  for (const raw of list) {
    const name = String(raw?.name || '').trim().slice(0, 80);
    if (!name) return { error: 'Chaque fournisseur a un nom' };
    let id = String(raw?.id || '').trim().toLowerCase();
    if (!id) id = (name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'org') + '-' + crypto.randomBytes(2).toString('hex');
    if (!ID_RE.test(id)) return { error: `Identifiant invalide : ${id}` };
    if (out.some(p => p.id === id)) return { error: `Identifiant en double : ${id}` };
    const cur = current.find(p => p.id === id) || {};
    const type = TYPES.includes(raw?.type) ? raw.type : 'oidc';
    const domains = [...new Set((Array.isArray(raw?.domains) ? raw.domains : String(raw?.domains || '').split(/[\s,;]+/)).map(d => String(d).trim().toLowerCase().replace(/^@/, '')).filter(Boolean))].slice(0, 50);
    for (const d of domains) {
      if (!DOMAIN_RE.test(d)) return { error: `Domaine invalide : ${d}` };
      if (PUBLIC_DOMAINS.has(d)) return { error: `${d} est une messagerie publique : un fournisseur d'organisation ne peut pas le couvrir` };
      if (seen.has(d)) return { error: `Le domaine ${d} est déjà couvert par « ${seen.get(d)} »` };
      seen.set(d, name);
    }
    const p = {
      id, name, type, enabled: !!raw?.enabled, domains,
      audience: AUDIENCES.includes(raw?.audience) ? raw.audience : 'members',
      autoCreate: !!raw?.autoCreate, role: ROLES.includes(raw?.role) ? raw.role : 'nouveau',
      organizationId: Number.isInteger(Number(raw?.organizationId)) && Number(raw.organizationId) > 0 ? Number(raw.organizationId) : null,
    };
    if (type === 'oidc') {
      const issuer = String(raw?.oidc?.issuer || '').trim().replace(/\/+$/, '').slice(0, 300);
      const secret = typeof raw?.oidc?.clientSecret === 'string' && raw.oidc.clientSecret.trim() ? seal(raw.oidc.clientSecret.trim()) : cur.oidc?.clientSecret || '';
      p.oidc = { issuer, clientId: String(raw?.oidc?.clientId || '').trim().slice(0, 300), clientSecret: secret };
      if (p.enabled) {
        try { if (new URL(issuer).protocol !== 'https:') throw new Error(); } catch { return { error: `« ${name} » : émetteur OpenID Connect en https://` }; }
        if (!p.oidc.clientId || !p.oidc.clientSecret) return { error: `« ${name} » : identifiant et secret client requis` };
      }
    } else {
      const S = require('./saml');
      const str = (k, max = 300) => String(raw?.saml?.[k] || '').trim().slice(0, max);
      p.saml = { entryPoint: str('entryPoint', 500), idpIssuer: str('idpIssuer'), emailAttribute: str('emailAttribute', 200) || 'email', nameAttribute: str('nameAttribute', 200) || 'displayName', idpCert: cur.saml?.idpCert || '' };
      if (typeof raw?.saml?.idpCert === 'string' && raw.saml.idpCert.trim()) {
        const m = S.PEM_RE.exec(raw.saml.idpCert.trim()) || (/^[A-Za-z0-9+/=\s]{200,}$/.test(raw.saml.idpCert.trim()) ? [raw.saml.idpCert.trim()] : null);
        if (!m) return { error: `« ${name} » : certificat du fournisseur en PEM` };
        p.saml.idpCert = S.certBody(m[0]);
      }
      if (p.enabled) {
        try { if (new URL(p.saml.entryPoint).protocol !== 'https:') throw new Error(); } catch { return { error: `« ${name} » : adresse de connexion SAML en https://` }; }
        if (!p.saml.idpCert) return { error: `« ${name} » : certificat de signature du fournisseur requis` };
      }
    }
    if (p.enabled && !domains.length) return { error: `« ${name} » : au moins un domaine` };
    if (p.enabled && !base().startsWith('https://')) return { error: 'L\'instance doit être servie en https pour les fournisseurs d\'identité' };
    out.push(p);
  }
  // The organisation of a provider must exist in the space; its domains then route its people to it
  const space = await require('./spaceMode').theSpace();
  for (const p of out.filter(x => x.organizationId)) {
    if (!space) return { error: 'Aucun espace : l\'organisation ne peut pas être choisie' };
    const db = require('./tenantDb').getTenantDb(space);
    const [org] = await db('SELECT id FROM organizations WHERE id = ?', [p.organizationId]).catch(() => []);
    if (!org) return { error: `« ${p.name} » : organisation introuvable` };
  }
  await setSetting(KEY, { providers: out });
  if (space) {
    const db = require('./tenantDb').getTenantDb(space);
    for (const p of out.filter(x => x.organizationId)) {
      for (const d of p.domains) await db('INSERT IGNORE INTO organization_domains (domain, organization_id) VALUES (?, ?)', [d, p.organizationId]).catch(() => null);
    }
    await require('./organizations').attachByDomain(db).catch(() => null);
  }
  return { value: await publicList() };
}

const domainOf = email => String(email || '').trim().toLowerCase().split('@')[1] || '';
// The enabled provider of an address, for one audience (null if none)
async function forEmail(email, audience) {
  const d = domainOf(email);
  if (!d) return null;
  return (await load()).find(p => p.enabled && p.audience === audience && p.domains.includes(d)) || null;
}

// ── Start and return ──
async function startUrl(p, loginHint) {
  const u = urls(p.id);
  if (p.type === 'oidc') {
    const lp = require('./loginProviders');
    return lp.oidcAuthorize({ key: `sso:${p.id}`, issuer: p.oidc.issuer, clientId: p.oidc.clientId, redirectUri: u.callback, prompt: 'select_account', loginHint });
  }
  const sp = require('./saml').spFor({ ...p.saml, logoutUrl: '' }, u);
  return { url: await sp.getAuthorizeUrlAsync(p.id, undefined, {}), pending: { provider: `sso:${p.id}`, at: Date.now() } };
}

// Checks what came back is for one of the provider's domains → { subject, email, name }
function within(p, who) {
  const email = String(who.email || '').trim().toLowerCase();
  if (!email || !p.domains.includes(domainOf(email))) throw fail('sso_domain', `Adresse hors des domaines de « ${p.name} »`);
  return { subject: String(who.subject).slice(0, 255), email, name: String(who.name || email).slice(0, 100) };
}
async function finishOidc(p, pending, code) {
  const who = await require('./loginProviders').oidcFinish({ key: `sso:${p.id}`, issuer: p.oidc.issuer, clientId: p.oidc.clientId, clientSecret: open(p.oidc.clientSecret), redirectUri: urls(p.id).callback, label: p.name, trustEmail: 'domain' }, pending, code);
  return within(p, who);
}
async function finishSaml(p, body) {
  const S = require('./saml');
  let r;
  try { r = await S.spFor({ ...p.saml, logoutUrl: '' }, urls(p.id)).validatePostResponseAsync({ SAMLResponse: String(body?.SAMLResponse || '').slice(0, 300000), RelayState: String(body?.RelayState || '').slice(0, 200) }); }
  catch (err) { throw fail('saml_invalid', `SAML : ${err.message}`); }
  const prof = r?.profile;
  if (!prof?.nameID) throw fail('saml_invalid', 'SAML : pas de NameID');
  const email = (S.attr(prof, p.saml.emailAttribute)[0] || prof.email || prof.mail || (/@/.test(prof.nameID) ? prof.nameID : '')).trim().toLowerCase();
  const name = S.attr(prof, p.saml.nameAttribute)[0] || prof.displayName || email;
  return within(p, { subject: prof.nameID, email, name });
}
async function metadata(p) {
  return require('./saml').spFor({ ...(p.saml || {}), idpCert: p.saml?.idpCert || 'MA==', entryPoint: p.saml?.entryPoint || `${base()}/`, logoutUrl: '' }, urls(p.id)).generateServiceProviderMetadata(null, null);
}

const audit = (action, details) => globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)',
  ['sso', 'Fournisseur d\'organisation', action, JSON.stringify(details).slice(0, 4000)]).catch(() => null);

// Staff: the account of this person (identity, else the same verified address, else created when
// the provider allows it), added to the space's team. → account or throws { reason }
async function staffAccount(p, who) {
  const accounts = require('./accounts');
  const provider = `sso:${p.id}`;
  let account = await accounts.accountByIdentity(provider, who.subject);
  if (!account) {
    const byMail = await accounts.findByVerifiedEmail(who.email);
    if (byMail) account = byMail;
  }
  if (account) {
    const [o] = await globalQuery('SELECT instance_owner FROM accounts WHERE id = ?', [account.id]);
    const discordOwner = await require('./instance').ownerIds(null).then(ids => ids.includes(String(account.id))).catch(() => false);
    if (Number(o?.instance_owner) || discordOwner) throw fail('sso_owner', 'Le propriétaire de l\'instance ne se connecte pas par un fournisseur d\'organisation');
  }
  if (!account) {
    if (!p.autoCreate) throw fail('sso_no_account');
    const [taken] = await globalQuery('SELECT id FROM accounts WHERE email = ?', [who.email]);
    if (taken) throw fail('sso_no_account'); // an unconfirmed account has this address: not taken over
    const id = `u_${crypto.randomBytes(12).toString('hex')}`;
    await globalQuery('INSERT INTO accounts (id, email, email_verified, display_name) VALUES (?, ?, 1, ?)', [id, who.email, who.name]);
    account = await accounts.getAccount(id);
    await audit('sso_account_created', { provider: p.id, account: id, email: who.email });
  }
  if (account.disabled) throw fail('account_disabled');
  await accounts.linkIdentity(provider, who.subject, account.id);
  // In the team of the space (never as founder; a role set by hand is kept)
  const space = await require('./spaceMode').theSpace();
  if (space && p.autoCreate) {
    const db = require('./tenantDb').getTenantDb(space);
    const r = await db("INSERT IGNORE INTO dashboard_users (user_id, username, avatar, role, discord_has_role, approved_by, approved_at) VALUES (?, ?, NULL, ?, 0, ?, NOW())",
      [account.id, String(account.display_name).slice(0, 100), p.role, `sso:${p.id}`.slice(0, 32)]);
    if (r.affectedRows) await audit('sso_member_add', { provider: p.id, account: account.id, guild: space, role: p.role });
  }
  return account;
}

// Requester: the same identity as the e-mail link of the member space
function memberIdentity(who) {
  const web = require('./webRequesters');
  return { id: web.webOwnerIdFor(who.email), username: who.name || who.email, avatar: null, email: who.email };
}

module.exports = { KEY, TYPES, AUDIENCES, ROLES, load, get, publicList, anyFor, save, forEmail, startUrl, finishOidc, finishSaml, metadata, staffAccount, memberIdentity, urls, domainOf };
