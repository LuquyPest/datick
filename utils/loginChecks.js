// Instance → Connexion (v21.5): where each way to sign in really stands, and a trial of a provider that
// signs nobody in. The trial reads what the provider publishes about itself, then hands it an invented
// code: a provider that refuses the code has accepted the application; one that refuses the application
// says that its identifier or its secret is wrong. No session, no account, nothing kept but the result.
const axios = require('axios');
const { globalQuery } = require('./globalDb');
const { getSetting, setSetting } = require('./instanceSettings');
const { config } = require('./config');
const { clean } = require('./errorText');
const LP = () => require('./loginProviders');
const KEYS = ['discord', 'google', 'microsoft', 'oidc'];
const RESULTS = 'login_checks';
const HTTP = { timeout: 10000, maxContentLength: 1024 * 1024, maxRedirects: 0, validateStatus: () => true };
const DISCORD_TOKEN = 'https://discord.com/api/oauth2/token';
const base = () => (config.webServerBaseUrl || '').replace(/\/$/, '');
const why = err => err.code || clean(err.message, 120);

// ok: true, false, or null when the answer does not tell
async function tryCode({ key, url, clientId, clientSecret, redirectUri }) {
  const r = await axios.post(url, new URLSearchParams({ grant_type: 'authorization_code', code: 'essai-de-configuration', redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret, code_verifier: 'essai-de-configuration-sans-connexion-de-personne' }),
    { ...HTTP, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' } });
  const said = typeof r.data?.error === 'string' ? r.data.error.slice(0, 60) : null;
  if (['invalid_client', 'unauthorized_client'].includes(said) || r.status === 401) return { ok: false, said };
  // Microsoft may look at the code before it looks at the secret: this answer proves nothing there
  if (said === 'invalid_grant') return { ok: key === 'microsoft' ? null : true, said };
  if (said === 'redirect_uri_mismatch') return { ok: false, said, redirect: true };
  return { ok: null, said: said || `HTTP ${r.status}` };
}

// checks: [{ id, ok: true | false | null, said? }], in the order they are made; the first failure stops there
async function check(key, input) {
  const lp = LP();
  if (!KEYS.includes(key)) return { error: 'Moyen de connexion inconnu', status: 404 };
  const r = await lp.prepare({ [key]: { ...(input && typeof input === 'object' ? input : {}), enabled: false } });
  if (r.error) return { error: r.error, status: 400 };
  const p = r.settings[key], checks = [], done = () => ({ checks, ok: checks.every(c => c.ok !== false), sure: checks.every(c => c.ok === true) });
  const add = (id, ok, said) => { checks.push({ id, ok, ...(said ? { said: String(said).slice(0, 200) } : {}) }); return ok !== false; };
  add('https', /^https:\/\/|^http:\/\/localhost(:|\/|$)/.test(base()), base() || null); // a trial on one's own machine is accepted by the providers
  const app = key === 'discord' ? { clientId: config.clientId, clientSecret: config.dashboard?.discordClientSecret } : { clientId: p.clientId, clientSecret: p.clientSecret ? require('./secretBox').open(p.clientSecret) : '' };
  if (!add('fields', !!(app.clientId && app.clientSecret && (key !== 'oidc' || p.issuer)))) return done();
  let url = DISCORD_TOKEN;
  if (key !== 'discord') {
    const issuer = lp.issuerOf(key, p);
    try {
      const doc = await lp.discovery(issuer, { fresh: true });
      const named = String(doc.issuer || '').replace(/\/+$/, '');
      add('reach', true, new URL(doc.token_endpoint).host);
      if (!add('issuer', named === issuer || /\{tenantid\}/.test(named), named)) return done();
      url = doc.token_endpoint;
    } catch (err) { add('reach', false, why(err)); return done(); }
  }
  try { const t = await tryCode({ key, url, ...app, redirectUri: key === 'discord' ? config.dashboard.discordCallbackUrl || `${base()}/api/auth/discord/callback` : `${base()}/api/auth/oidc/${key}/callback` }); add(t.redirect ? 'redirect' : 'app', t.ok, t.said); }
  catch (err) { add(key === 'discord' ? 'reach' : 'app', key === 'discord' ? false : null, why(err)); }
  return done();
}

// The trial of what is saved is remembered with the settings it was made on: changed since, it says nothing
const SETTINGS = ['clientId', 'clientSecret', 'tenant', 'issuer']; // the secret is sealed (utils/secretBox.js)
const signOf = p => require('crypto').createHash('sha256').update(JSON.stringify(SETTINGS.map(k => p[k] || ''))).digest('hex').slice(0, 12);
async function test(key, input = null) {
  const r = await check(key, input || {});
  if (r.error) return r;
  const changed = input && ['clientId', 'tenant', 'issuer'].some(k => input[k] !== undefined) || !!input?.clientSecret;
  const saved = (await LP().load())[key], same = !changed || (!input.clientSecret && ['clientId', 'tenant', 'issuer'].every(k => input[k] === undefined || String(input[k]).trim().replace(/\/$/, '') === String(saved[k] || '')));
  if (same) await setSetting(RESULTS, { ...await getSetting(RESULTS), [key]: { at: new Date().toISOString(), ok: r.ok, sure: r.sure, sign: signOf(saved) } });
  return { ...r, saved: same };
}

// state: on, off, incomplete (turned on, cannot work), refused (its last trial failed)
const stateOf = (enabled, configured, last) => (!enabled ? 'off' : !configured ? 'incomplete' : last && !last.ok ? 'refused' : 'on');
async function states() {
  const [s, results, used] = await Promise.all([LP().publicSettings(), getSetting(RESULTS), globalQuery('SELECT provider, COUNT(DISTINCT account_id) AS n, MAX(last_used_at) AS last FROM account_identities GROUP BY provider')]);
  const raw = await LP().load(), of = test => used.filter(u => test(u.provider));
  const sum = list => ({ people: list.reduce((n, u) => n + Number(u.n), 0), lastUsedAt: list.map(u => u.last).filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0] || null });
  const out = {};
  for (const k of KEYS) {
    const last = results[k]?.sign === signOf(raw[k]) ? { at: results[k].at, ok: results[k].ok, sure: results[k].sure } : null;
    out[k] = { state: stateOf(s[k].enabled, s[k].configured, last), lastTest: last, ...sum(of(p => p === (k === 'discord' ? 'discord' : `oidc:${k}`))) };
  }
  const [ldap, saml, orgs, scim, mail, [pw]] = await Promise.all([
    require('./ldapDirectory').publicSettings().catch(() => null), require('./saml').publicSettings().catch(() => null), require('./orgSso').publicList().catch(() => null), require('./scim').publicSettings().catch(() => null), require('./mailOAuth').publicSettings().catch(() => null),
    globalQuery('SELECT COUNT(*) AS n FROM accounts WHERE password_hash IS NOT NULL AND disabled = 0')]);
  const mailOn = ['google', 'microsoft'].filter(k => mail?.[k]?.configured);
  const unknown = { state: 'unknown' }; // could not be read: never said to be off
  return { ...out, password: { state: 'on', people: Number(pw.n) },
    ldap: !ldap ? unknown : { state: stateOf(!!ldap.enabled, !!ldap.configured), ...sum(of(p => p === 'ldap')) },
    saml: !saml ? unknown : { state: stateOf(!!saml.enabled, !!(saml.idpCertSet && saml.entryPoint)), ...sum(of(p => p === 'saml')) },
    orgs: !orgs ? unknown : { state: orgs.some(p => p.enabled) ? 'on' : 'off', n: orgs.filter(p => p.enabled).length, ...sum(of(p => p.startsWith('sso:'))) },
    scim: !scim ? unknown : { state: stateOf(!!scim.enabled, !!scim.tokenSet), n: scim.mappings.length },
    mail: !mail ? unknown : { state: mailOn.length ? 'on' : 'off', n: mailOn.length } };
}

module.exports = { test, states, KEYS };
