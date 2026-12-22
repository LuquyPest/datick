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
//   saml: { entryPoint, idpIssuer, idpCert, emailAttribute, nameAttribute },
//   domainToken, verifiedDomains: { domain: ISO date } (v12: proof by DNS TXT),
//   required, breakGlass: [account ids] (v12, ROADMAP 2.7) }] }
//
// v12 (ROADMAP 2.7):
//   - several providers for one organisation: a domain may be listed by several providers of the
//     same organisation (never by two organisations); the sign-in page then offers the choice.
//   - SSO required (« required »): for its PROVEN domains only, an account whose verified address is
//     there signs in through its organisation's provider, not with a password, a passkey, LDAP,
//     Discord or the instance's own OIDC/SAML; for requesters, no e-mail link either.
//   - break-glass accounts (« breakGlass », staff, 10 at most): still sign in the usual way when the
//     provider is down; each such sign-in is in the instance journal. The instance owner and the
//     space founders are never held (as for the take-over by address).
const crypto = require('crypto');
const { getSetting, setSetting } = require('./instanceSettings');
const { globalQuery } = require('./globalDb');
const { seal, open } = require('./secretBox');

const KEY = 'org_sso';
const MAX = 200;
const TYPES = ['oidc', 'saml'];
const AUDIENCES = ['members', 'staff'];
const ROLES = ['nouveau', 'support'];
const MAX_BREAK_GLASS = 10;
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

// v12 (ROADMAP 1.16): proof that the organisation holds a domain — TXT record
// « _datick-challenge.<domain> » = « datick-domain-verification=<token of the provider> ».
// Without it, a provider never takes over an existing account by its address.
const TXT_NAME = '_datick-challenge';
const txtValue = p => `datick-domain-verification=${p.domainToken}`;
const resolver = { txt: name => require('dns').promises.resolveTxt(name) };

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
    // v11
    groupsAttribute: p.groupsAttribute || 'groups', groupRules: p.groupRules || [], logoUrl: p.logoUrl || '', hosts: p.hosts || [],
    logoutUrl: p.saml?.logoutUrl || '', scimTokenSet: !!p.scimTokenHash,
    // v12: the TXT record that proves each domain, and the domains proven
    domainProof: p.domainToken ? { name: TXT_NAME, value: txtValue(p) } : null, verifiedDomains: p.verifiedDomains || {},
    // v12 (2.7)
    required: !!p.required, breakGlass: Array.isArray(p.breakGlass) ? p.breakGlass : [],
  }));
}
// For the sign-in pages: is there at least one provider for this audience?
async function anyFor(audience) { return (await load()).some(p => p.enabled && p.audience === audience); }

// Instance → Connexion: the whole list at once; an empty secret keeps the stored one
async function save(input) {
  const current = await load();
  const list = Array.isArray(input) ? input.slice(0, MAX) : [];
  const out = [], seen = new Map(), seenHosts = new Map();
  const orgOf = raw => (Number.isInteger(Number(raw?.organizationId)) && Number(raw.organizationId) > 0 ? Number(raw.organizationId) : null);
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
      // v12 (2.7): shared only between providers of one organisation
      const prev = seen.get(d);
      if (prev && (prev.org === null || prev.org !== orgOf(raw))) return { error: `Le domaine ${d} est déjà couvert par « ${prev.name} »` };
      if (!prev) seen.set(d, { name, org: orgOf(raw) });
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
        const m = S.PEM_RE.exec(raw.saml.idpCert.trim().slice(0, 20000)) || (/^[A-Za-z0-9+/=\s]{200,}$/.test(raw.saml.idpCert.trim()) ? [raw.saml.idpCert.trim()] : null);
        if (!m) return { error: `« ${name} » : certificat du fournisseur en PEM` };
        p.saml.idpCert = S.certBody(m[0]);
      }
      if (p.enabled) {
        try { if (new URL(p.saml.entryPoint).protocol !== 'https:') throw new Error(); } catch { return { error: `« ${name} » : adresse de connexion SAML en https://` }; }
        if (!p.saml.idpCert) return { error: `« ${name} » : certificat de signature du fournisseur requis` };
      }
    }
    // v11: groups → role and team (staff), logo and own addresses, SAML logout, SCIM token kept
    p.groupsAttribute = String(raw?.groupsAttribute || 'groups').trim().slice(0, 200) || 'groups';
    p.groupRules = [];
    for (const g of Array.isArray(raw?.groupRules) ? raw.groupRules.slice(0, 50) : []) {
      const group = String(g?.group || '').trim().slice(0, 200);
      if (!group) continue;
      p.groupRules.push({ group, role: ROLES.includes(g?.role) ? g.role : 'support', teamId: Number.isInteger(Number(g?.teamId)) && Number(g.teamId) > 0 ? Number(g.teamId) : null });
    }
    p.logoUrl = String(raw?.logoUrl || '').trim().slice(0, 500);
    if (p.logoUrl) { try { if (new URL(p.logoUrl).protocol !== 'https:') throw new Error(); } catch { return { error: `« ${name} » : logo en https://` }; } }
    p.hosts = [...new Set((Array.isArray(raw?.hosts) ? raw.hosts : String(raw?.hosts || '').split(/[\s,;]+/)).map(h => String(h).trim().toLowerCase()).filter(Boolean))].slice(0, 10);
    for (const h of p.hosts) {
      if (!DOMAIN_RE.test(h)) return { error: `Adresse invalide : ${h}` };
      if (base() && new URL(base()).hostname === h) return { error: `${h} est l'adresse de l'instance : choisis une adresse propre à l'organisation` };
      if (seenHosts.has(h)) return { error: `L'adresse ${h} est déjà prise par « ${seenHosts.get(h)} »` };
      seenHosts.set(h, name);
    }
    if (p.saml) {
      p.saml.logoutUrl = String(raw?.logoutUrl ?? raw?.saml?.logoutUrl ?? '').trim().slice(0, 500);
      if (p.saml.logoutUrl) { try { if (new URL(p.saml.logoutUrl).protocol !== 'https:') throw new Error(); } catch { return { error: `« ${name} » : adresse de déconnexion SAML en https://` }; } }
    }
    if (cur.scimTokenHash) p.scimTokenHash = cur.scimTokenHash;
    // v12 (2.7): SSO required for its proven domains, break-glass accounts (staff)
    p.required = !!raw?.required;
    p.breakGlass = [...new Set((Array.isArray(raw?.breakGlass) ? raw.breakGlass : String(raw?.breakGlass || '').split(/[\s,;]+/)).map(x => String(x).trim()).filter(Boolean))];
    if (p.breakGlass.length > MAX_BREAK_GLASS) return { error: `« ${name} » : ${MAX_BREAK_GLASS} comptes de secours au plus` };
    if (p.breakGlass.some(x => !/^[\w-]{1,64}$/.test(x))) return { error: `« ${name} » : compte de secours invalide` };
    if (p.audience !== 'staff') p.breakGlass = [];
    // v12: the token stays; a domain keeps its proof only while it is listed
    p.domainToken = cur.domainToken || crypto.randomBytes(16).toString('hex');
    p.verifiedDomains = Object.fromEntries(Object.entries(cur.verifiedDomains || {}).filter(([d]) => domains.includes(d)));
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
// The enabled providers of an address, for one audience (v12: several for one organisation)
async function forEmailAll(email, audience) {
  const d = domainOf(email);
  if (!d) return [];
  return (await load()).filter(p => p.enabled && p.audience === audience && p.domains.includes(d));
}
// The first of them (null if none)
async function forEmail(email, audience) { return (await forEmailAll(email, audience))[0] || null; }

// v12 (2.7): the provider that requires SSO for this address (enabled, required, domain proven)
async function requiredFor(email, audience) {
  const d = domainOf(email);
  if (!d) return null;
  return (await load()).find(p => p.enabled && p.required && p.audience === audience && p.domains.includes(d) && p.verifiedDomains?.[d]) || null;
}

// v12 (2.7): may this account sign in another way than its organisation's provider?
// → null (yes) or { provider: { id, name }, error }. method: password, passkey, ldap, oidc, saml, discord
async function signInBlocked(accountId, method) {
  const account = await require('./accounts').getAccount(accountId).catch(() => null);
  if (!account?.email || !account.email_verified) return null;
  const p = await requiredFor(account.email, 'staff');
  if (!p) return null;
  const [o] = await globalQuery('SELECT instance_owner FROM accounts WHERE id = ?', [account.id]);
  const discordOwner = await require('./instance').ownerIds(null).then(ids => ids.includes(String(account.id))).catch(() => false);
  if (Number(o?.instance_owner) || discordOwner || await foundsASpace(account.id)) return null;
  if ((p.breakGlass || []).includes(String(account.id))) {
    await audit('sso_break_glass', { provider: p.id, account: account.id, method });
    return null;
  }
  return { provider: { id: p.id, name: p.name }, error: `Ton organisation demande de te connecter par « ${p.name} » : utilise « Continuer avec l'adresse de mon organisation »` };
}

// ── Start and return ──
// relayState (SAML): the provider's id, or « test:<nonce> » for a sign-in test (v11)
async function startUrl(p, loginHint, relayState = p.id) {
  const u = urls(p.id);
  if (p.type === 'oidc') {
    const lp = require('./loginProviders');
    return lp.oidcAuthorize({ key: `sso:${p.id}`, issuer: p.oidc.issuer, clientId: p.oidc.clientId, redirectUri: u.callback, prompt: 'select_account', loginHint });
  }
  const sp = require('./saml').spFor({ ...p.saml, logoutUrl: '' }, u);
  return { url: await sp.getAuthorizeUrlAsync(relayState, undefined, {}), pending: { provider: `sso:${p.id}`, at: Date.now() } };
}

const asList = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(x => String(x).slice(0, 200)).slice(0, 200);
// Checks what came back is for one of the provider's domains → { subject, email, name, groups }
// (test: the check is reported instead of thrown)
function within(p, who, { test = false } = {}) {
  const email = String(who.email || '').trim().toLowerCase();
  const inDomain = !!email && p.domains.includes(domainOf(email));
  if (!inDomain && !test) throw fail('sso_domain', `Adresse hors des domaines de « ${p.name} »`);
  return { subject: String(who.subject).slice(0, 255), email, name: String(who.name || email).slice(0, 100), groups: asList(who.groups), inDomain, slo: who.slo || null };
}
async function finishOidc(p, pending, code, opts = {}) {
  const who = await require('./loginProviders').oidcFinish({ key: `sso:${p.id}`, issuer: p.oidc.issuer, clientId: p.oidc.clientId, clientSecret: open(p.oidc.clientSecret), redirectUri: urls(p.id).callback, label: p.name, trustEmail: 'domain' }, pending, code);
  return within(p, { ...who, groups: who.claims?.[p.groupsAttribute || 'groups'] }, opts);
}
async function finishSaml(p, body, opts = {}) {
  const S = require('./saml');
  let r;
  try { r = await S.spFor({ ...p.saml, logoutUrl: '' }, urls(p.id)).validatePostResponseAsync({ SAMLResponse: String(body?.SAMLResponse || '').slice(0, 300000), RelayState: String(body?.RelayState || '').slice(0, 200) }); }
  catch (err) { throw fail('saml_invalid', `SAML : ${err.message}`); }
  const prof = r?.profile;
  if (!prof?.nameID) throw fail('saml_invalid', 'SAML : pas de NameID');
  const email = (S.attr(prof, p.saml.emailAttribute)[0] || prof.email || prof.mail || (/@/.test(prof.nameID) ? prof.nameID : '')).trim().toLowerCase();
  const name = S.attr(prof, p.saml.nameAttribute)[0] || prof.displayName || email;
  const slo = { provider: p.id, nameID: String(prof.nameID), nameIDFormat: prof.nameIDFormat || null, sessionIndex: prof.sessionIndex || null };
  return within(p, { subject: prof.nameID, email, name, groups: S.attr(prof, p.groupsAttribute || 'groups'), slo }, opts);
}
async function metadata(p) {
  return require('./saml').spFor({ ...(p.saml || {}), idpCert: p.saml?.idpCert || 'MA==', entryPoint: p.saml?.entryPoint || `${base()}/` }, urls(p.id)).generateServiceProviderMetadata(null, null);
}

const audit = (action, details) => globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)',
  ['sso', 'Fournisseur d\'organisation', action, JSON.stringify(details).slice(0, 4000)]).catch(() => null);

// Groups → role and team (v11): only for a membership this provider gave (approved_by sso:<id>);
// the best role of the matching groups (support over nouveau), never founder
async function applyGroupRules(p, accountId, groups, name = accountId) {
  const rules = (p.groupRules || []).filter(r => groups.includes(r.group));
  if (!rules.length) return null;
  const space = await require('./spaceMode').theSpace();
  if (!space) return null;
  const db = require('./tenantDb').getTenantDb(space);
  const [row] = await db('SELECT role, approved_by FROM dashboard_users WHERE user_id = ?', [accountId]);
  const mine = `sso:${p.id}`.slice(0, 32);
  const role = rules.some(r => r.role === 'support') ? 'support' : 'nouveau';
  if (!row) {
    await db('INSERT INTO dashboard_users (user_id, username, avatar, role, discord_has_role, approved_by, approved_at) VALUES (?, ?, NULL, ?, 0, ?, NOW())', [accountId, String(name).slice(0, 100), role, mine]);
    await audit('sso_member_add', { provider: p.id, account: accountId, role, groups: rules.map(r => r.group) });
  } else if (row.approved_by === mine && row.role !== role && row.role !== 'fondateur') {
    await db('UPDATE dashboard_users SET role = ? WHERE user_id = ?', [role, accountId]);
    await audit('sso_member_role', { provider: p.id, account: accountId, role });
  }
  for (const teamId of [...new Set(rules.map(r => r.teamId).filter(Boolean))]) {
    await db('INSERT IGNORE INTO team_members (team_id, user_id) SELECT id, ? FROM teams WHERE id = ?', [accountId, teamId]).catch(() => null);
  }
  return role;
}

// Founder of at least one active space?
async function foundsASpace(accountId) {
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  for (const { guild_id: g } of guilds) {
    const [row] = await require('./tenantDb').getTenantDb(g)("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role = 'fondateur'", [String(accountId)]).catch(() => []);
    if (row) return true;
  }
  return false;
}

// « Vérifier les domaines »: reads the TXT record of each domain; a domain without it loses its proof
async function verifyDomains(id) {
  const list = await load();
  const p = list.find(x => x.id === id);
  if (!p) return null;
  if (!p.domainToken) p.domainToken = crypto.randomBytes(16).toString('hex');
  const want = txtValue(p);
  const results = [];
  const verified = {};
  for (const d of p.domains) {
    let ok = false, detail;
    try {
      const records = (await resolver.txt(`${TXT_NAME}.${d}`)).map(chunks => chunks.join(''));
      ok = records.includes(want);
      detail = ok ? 'enregistrement trouvé' : 'enregistrement TXT présent mais différent';
    } catch (err) { detail = ['ENOTFOUND', 'ENODATA'].includes(err.code) ? 'aucun enregistrement TXT' : `DNS : ${err.code || err.message}`; }
    if (ok) verified[d] = p.verifiedDomains?.[d] || new Date().toISOString();
    results.push({ domain: d, ok, detail });
  }
  const gained = Object.keys(verified).filter(d => !p.verifiedDomains?.[d]);
  const lost = Object.keys(p.verifiedDomains || {}).filter(d => !verified[d]);
  p.verifiedDomains = verified;
  await setSetting(KEY, { providers: list });
  if (gained.length || lost.length) await audit('sso_domains_verified', { provider: p.id, verified: gained, lost });
  return { results, verifiedDomains: verified };
}

// Staff: the account of this person (identity, else the same verified address, else created when
// the provider allows it), added to the space's team. → account or throws { reason }
async function staffAccount(p, who) {
  const accounts = require('./accounts');
  const provider = `sso:${p.id}`;
  let account = await accounts.accountByIdentity(provider, who.subject);
  let byAddress = false;
  if (!account) {
    const byMail = await accounts.findByVerifiedEmail(who.email);
    if (byMail) { account = byMail; byAddress = true; }
  }
  if (account) {
    const [o] = await globalQuery('SELECT instance_owner FROM accounts WHERE id = ?', [account.id]);
    const discordOwner = await require('./instance').ownerIds(null).then(ids => ids.includes(String(account.id))).catch(() => false);
    if (Number(o?.instance_owner) || discordOwner) throw fail('sso_owner', 'Le propriétaire de l\'instance ne se connecte pas par un fournisseur d\'organisation');
  }
  if (byAddress) {
    // v12: an existing account is taken over by its address only for a proven domain, and never
    // a founder's (a provider must not open a space it does not belong to)
    if (!p.verifiedDomains?.[domainOf(who.email)]) throw fail('sso_unverified_domain', `Domaine de « ${p.name} » non vérifié : un compte existant n'y est pas rattaché par son adresse`);
    if (await foundsASpace(account.id)) throw fail('sso_founder', 'Un fondateur d\'espace se connecte par son moyen habituel, pas par le fournisseur d\'une organisation');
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
  await applyGroupRules(p, account.id, who.groups || [], account.display_name);
  return account;
}

// An account provisioned by the SCIM of a staff provider joins the team as at the first sign-in
async function grantStaff(p, accountId, name) {
  if (p.audience !== 'staff' || !p.autoCreate) return false;
  const space = await require('./spaceMode').theSpace();
  if (!space) return false;
  const r = await require('./tenantDb').getTenantDb(space)("INSERT IGNORE INTO dashboard_users (user_id, username, avatar, role, discord_has_role, approved_by, approved_at) VALUES (?, ?, NULL, ?, 0, ?, NOW())",
    [accountId, String(name).slice(0, 100), p.role, `sso:${p.id}`.slice(0, 32)]);
  if (r.affectedRows) await audit('sso_member_add', { provider: p.id, account: accountId, role: p.role, via: 'scim' });
  return !!r.affectedRows;
}

// ── « Tester » (v11): what can be checked without signing in, then a sign-in test ──
async function diagnose(p) {
  const checks = [{ label: 'Instance servie en https', ok: base().startsWith('https://'), detail: base() || 'adresse publique non réglée' }];
  checks.push({ label: 'Domaines', ok: p.domains.length > 0, detail: p.domains.join(', ') || 'aucun' });
  // v12: an unproven domain works, but an existing account is not taken over by its address there
  const unproven = p.domains.filter(d => !p.verifiedDomains?.[d]);
  checks.push({ label: 'Domaines vérifiés (DNS TXT)', ok: true, warn: unproven.length > 0, detail: unproven.length ? `non vérifiés : ${unproven.join(', ')}` : 'tous' });
  if (p.type === 'oidc') {
    try {
      const doc = await require('./loginProviders').discovery(p.oidc.issuer);
      checks.push({ label: 'Découverte OpenID Connect', ok: String(doc.issuer || '').replace(/\/+$/, '') === p.oidc.issuer || /\{tenantid\}/.test(String(doc.issuer)), detail: `émetteur ${doc.issuer}` });
    } catch (err) { checks.push({ label: 'Découverte OpenID Connect', ok: false, detail: `illisible : ${err.message}` }); }
    checks.push({ label: 'Identifiant et secret client', ok: !!(p.oidc.clientId && p.oidc.clientSecret), detail: p.oidc.clientId || 'non fourni' });
  } else {
    try {
      const pem = `-----BEGIN CERTIFICATE-----\n${p.saml.idpCert.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----`;
      const c = new crypto.X509Certificate(pem);
      const days = Math.floor((Date.parse(c.validTo) - Date.now()) / 86400000);
      checks.push({ label: 'Certificat du fournisseur', ok: days > 0, warn: days > 0 && days < 30, detail: `${days > 0 ? `valable encore ${days} jour(s)` : 'expiré'} (${c.validTo})` });
    } catch (err) { checks.push({ label: 'Certificat du fournisseur', ok: false, detail: p.saml?.idpCert ? `illisible : ${err.message}` : 'non fourni' }); }
    try {
      const r = await fetch(p.saml.entryPoint, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000) });
      checks.push({ label: 'Adresse de connexion du fournisseur', ok: r.status < 500, detail: `répond ${r.status}` });
    } catch (err) { checks.push({ label: 'Adresse de connexion du fournisseur', ok: false, detail: `injoignable : ${err.cause?.code || err.message}` }); }
  }
  return { checks, ok: checks.every(c => c.ok) };
}
const TEST_KEY = nonce => `orgsso:test:${nonce}`;
async function testStart(p) {
  const nonce = crypto.randomBytes(16).toString('hex');
  await require('./redis').getRedis().set(TEST_KEY(nonce), p.id, 'EX', 600);
  const start = await startUrl(p, null, `test:${nonce}`);
  return { ...start, nonce };
}
async function consumeTest(p, nonce) {
  if (!/^[a-f0-9]{32}$/.test(String(nonce || ''))) return false;
  return (await require('./redis').getRedis().getdel(TEST_KEY(nonce))) === p.id;
}
// What a sign-in test shows: never a session
async function testReport(p, who) {
  const accounts = require('./accounts');
  const linked = p.audience === 'staff' ? await accounts.accountByIdentity(`sso:${p.id}`, who.subject).catch(() => null) : null;
  const account = linked || (p.audience === 'staff' ? await accounts.findByVerifiedEmail(who.email).catch(() => null) : null);
  // v12: what would happen to an account found by its address
  const byMail = account && !linked
    ? (!p.verifiedDomains?.[domainOf(who.email)] ? 'trouvé par l\'adresse : rattachement refusé, domaine non vérifié' : (await foundsASpace(account.id)) ? 'trouvé par l\'adresse : rattachement refusé, fondateur d\'un espace' : 'trouvé par l\'adresse : il serait rattaché')
    : null;
  const rules = (p.groupRules || []).filter(r => (who.groups || []).includes(r.group));
  return [
    ['Identifiant (sujet)', who.subject], ['Adresse e-mail', who.email || '— (absente)'], ['Dans les domaines', who.inDomain ? 'oui' : `NON (${p.domains.join(', ')})`],
    ['Nom', who.name], ['Groupes', (who.groups || []).join(', ') || '—'],
    ...(p.audience === 'staff' ? [['Compte Datick', byMail || (account ? 'trouvé' : p.autoCreate ? 'aucun : il serait créé' : 'aucun : la connexion serait refusée')], ['Règles de groupes', rules.map(r => `${r.group} → ${r.role}`).join(', ') || 'aucune ne s\'applique']] : [['Public', 'demandeur (espace membre)']]),
  ];
}

// ── Single logout (v11, SAML organisation providers) ──
async function logoutUrlFor(info) {
  const p = info?.provider ? await get(info.provider) : null;
  if (!p || p.type !== 'saml' || !p.saml?.logoutUrl || !info.nameID) return null;
  return require('./saml').spFor(p.saml, urls(p.id)).getLogoutUrlAsync({ nameID: info.nameID, nameIDFormat: info.nameIDFormat || undefined, sessionIndex: info.sessionIndex || undefined }, '', {});
}
async function handleSlo(p, query, originalQuery) {
  if (!p || p.type !== 'saml' || !p.saml?.logoutUrl) throw fail('saml_off', 'SLO off');
  const isRequest = typeof query?.SAMLRequest === 'string';
  if (isRequest && !/(^|&)Signature=/.test(String(originalQuery || ''))) throw fail('saml_invalid', 'SAML : demande de déconnexion non signée');
  const sp = require('./saml').spFor(p.saml, urls(p.id));
  let r;
  try { r = await sp.validateRedirectAsync(query, originalQuery); } catch (err) { throw fail('saml_invalid', `SAML : ${err.message}`); }
  if (!isRequest) return { kind: 'response' };
  const nameID = String(r?.profile?.nameID || '');
  const account = nameID ? await require('./accounts').accountByIdentity(`sso:${p.id}`, nameID.slice(0, 255)) : null;
  const closed = account ? await require('./sessionsRevoke').revokeAllSessions(account.id) : 0;
  const responseUrl = await sp.getLogoutResponseUrlAsync(r.profile, query.RelayState || '', {}, true);
  return { kind: 'request', closed, responseUrl };
}

// ── The organisation's own sign-in page (v11): by its own address or the provider's direct link ──
async function context({ host = '', id = '' } = {}) {
  const list = (await load()).filter(p => p.enabled);
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  const p = (id && list.find(x => x.id === id)) || (h && list.find(x => (x.hosts || []).includes(h))) || null;
  if (!p) return null;
  return { id: p.id, name: p.name, logoUrl: p.logoUrl ? `/api/auth/sso/${p.id}/logo` : null, audience: p.audience, loginUrl: `/api/auth/sso/${p.id}/login` };
}
// The logo, served by Datick itself (the CSP only allows its own images): fetched from a public
// address only, an image of 512 KB at most, kept an hour
async function logo(p) {
  if (!p?.logoUrl) return null;
  const redis = require('./redis').getRedis();
  const key = `orgsso:logo:${p.id}:${crypto.createHash('sha1').update(p.logoUrl).digest('hex').slice(0, 12)}`;
  const hit = await redis.getBuffer(key).catch(() => null);
  if (hit && hit.length > 20) return { type: hit.subarray(0, 40).toString('latin1').split('\n')[0], body: hit.subarray(hit.indexOf(10) + 1) };
  const u = new URL(p.logoUrl);
  const ip = await require('./webhookEmitter').resolveAndPin(u.hostname);
  if (!ip) return null;
  const r = await require('axios').get(p.logoUrl, { responseType: 'arraybuffer', timeout: 8000, maxContentLength: 512 * 1024, maxRedirects: 0,
    lookup: (h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }); // the address just checked, not a second resolution
  const type = String(r.headers['content-type'] || '').split(';')[0].trim();
  if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(type)) return null;
  const body = Buffer.from(r.data);
  await redis.set(key, Buffer.concat([Buffer.from(`${type}\n`), body]), 'EX', 3600).catch(() => null);
  return { type, body };
}

// ── SCIM of one organisation (v11): its own token, limited to its domains ──
async function newScimToken(id) {
  const list = await load();
  const p = list.find(x => x.id === id);
  if (!p) return null;
  const token = `scimorg_${crypto.randomBytes(32).toString('base64url')}`;
  p.scimTokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await setSetting(KEY, { providers: list });
  await audit('sso_scim_token', { provider: id });
  return token;
}
async function providerForScimToken(token) {
  if (!/^scimorg_[A-Za-z0-9_-]{20,}$/.test(String(token || ''))) return null;
  const h = crypto.createHash('sha256').update(token).digest();
  for (const p of await load()) {
    if (p.enabled && p.scimTokenHash && crypto.timingSafeEqual(h, Buffer.from(p.scimTokenHash, 'hex'))) return p;
  }
  return null;
}

// Requester: the same identity as the e-mail link of the member space
function memberIdentity(who) {
  const web = require('./webRequesters');
  return { id: web.webOwnerIdFor(who.email), username: who.name || who.email, avatar: null, email: who.email };
}

module.exports = { forEmailAll, requiredFor, signInBlocked, MAX_BREAK_GLASS, TXT_NAME, resolver, verifyDomains, foundsASpace, KEY, TYPES, AUDIENCES, ROLES, load, get, publicList, anyFor, save, forEmail, startUrl, finishOidc, finishSaml, metadata, staffAccount, memberIdentity, urls, domainOf,
  applyGroupRules, grantStaff, logo, diagnose, testStart, consumeTest, testReport, logoutUrlFor, handleSlo, context, newScimToken, providerForScimToken };
