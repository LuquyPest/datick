// Sign-in through the identity provider of one's organisation (utils/orgSso.js, v10):
//   POST /api/auth/sso/discover { email, for: staff|members } → { url, providers } of its domain, or { none }
//   GET  /api/auth/sso/:id/login?hint=…   → to the provider (OIDC or SAML)
//   GET  /api/auth/sso/:id/callback        ← OpenID Connect return
//   POST /api/auth/sso/:id/acs             ← SAML signed response (HTTP-POST, a plain form)
//   GET  /api/auth/sso/:id/metadata        → SAML metadata of Datick for this provider
// Mounted before the CSRF guard (the SAML provider posts a plain form). Staff: the 2FA of the
// account applies, then the dashboard; requesters: the member space, as with the e-mail link.
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const O = require('../../utils/orgSso');
const { allowBurst } = require('../../utils/rateLimit');
const { globalQuery } = require('../../utils/globalDb');

const helpers = () => require('./auth').helpers;
const portal = () => require('../../utils/memberPortal').portalUrl() || '/espace';
const sameText = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const backTo = (audience, reason) => (audience === 'members' ? `${portal()}?error=${reason}` : `/login?error=${reason}`);

router.post('/sso/discover', express.json({ limit: '4kb' }), async (req, res) => {
  try {
    if (!(await allowBurst(`ssodiscover:${req.ip}`, 30, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const audience = req.body?.for === 'members' ? 'members' : 'staff';
    if (!/^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/.test(email)) return res.status(400).json({ error: 'Adresse e-mail invalide' });
    // v12 (2.7): several providers for one organisation → the choice (the first one stays in url/name)
    const list = await O.forEmailAll(email, audience);
    if (!list.length) return res.json({ none: true });
    const providers = list.map(p => ({ id: p.id, name: p.name, url: `/api/auth/sso/${p.id}/login?hint=${encodeURIComponent(email)}` }));
    res.json({ url: providers[0].url, name: providers[0].name, providers });
  } catch (err) { console.error('sso discover:', err.message); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/auth/sso/context?id= — the organisation's own sign-in page (v11): by its address
// (request host) or the provider's direct link; public, says only the name, logo and audience
router.get('/sso/context', async (req, res) => {
  try { res.json(await O.context({ host: req.hostname, id: typeof req.query.id === 'string' ? req.query.id.slice(0, 40) : '' }) || { none: true }); }
  catch { res.json({ none: true }); }
});

router.get('/sso/:id/logo', async (req, res) => {
  try {
    const p = await O.get(String(req.params.id));
    const img = p?.enabled ? await O.logo(p) : null;
    if (!img) return res.status(404).end();
    // An SVG is shown as an image only, never run: its own policy forbids any script
    res.set({ 'Content-Type': img.type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    res.send(img.body);
  } catch { res.status(404).end(); }
});

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Sign-in test (v11): what the provider sent back, never a session
function testPage(res, p, rows, error = null) {
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Essai de connexion</title></head><body>
<h1>Essai de connexion — ${esc(p.name)}</h1><p>${esc(error ? `Réponse refusée : ${error}` : 'Réponse reçue et vérifiée.')}</p>
<table>${(rows || []).map(([k, v]) => `<tr><th align="left">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
<p>Aucune session n'a été ouverte. <a href="/instance/login">Retour</a></p></body></html>`);
}

router.get('/sso/:id/login', async (req, res) => {
  const p = await O.get(String(req.params.id)).catch(() => null);
  if (!p || !p.enabled) return res.redirect('/login?error=provider_off');
  try {
    if (!(await allowBurst(`ssostart:${req.ip}`, 60, 10 * 60 * 1000))) return res.redirect(backTo(p.audience, 'too_many'));
    const hint = typeof req.query.hint === 'string' ? req.query.hint.slice(0, 254) : null;
    const start = await O.startUrl(p, hint);
    req.session.orgSso = { id: p.id, ...start.pending };
    req.session.save(() => res.redirect(start.url));
  } catch (err) {
    console.error(`sso ${p.id} start:`, err.message);
    res.redirect(backTo(p.audience, 'oauth_failed'));
  }
});

// Signed in: requesters to the member space, staff to the dashboard (2FA first)
async function complete(req, res, p, who) {
  const { logLogin, trackSession, checkNewDeviceAlert } = helpers();
  if (p.audience === 'members') {
    const member = O.memberIdentity(who);
    const keep = Object.fromEntries(Object.entries(req.session).filter(([k]) => !['cookie', 'orgSso'].includes(k)));
    return req.session.regenerate(async err => {
      if (err) return res.redirect(backTo('members', 'oauth_failed'));
      Object.assign(req.session, keep);
      req.session.member = { ...member, via: `sso:${p.id}` };
      res.redirect(portal());
    });
  }
  const account = await O.staffAccount(p, who);
  await require('../../utils/accounts').touchLogin(account.id);
  const user = { id: account.id, username: account.display_name, avatar: account.avatar || null };
  const [totpRow] = await globalQuery('SELECT totp_enabled FROM user_totp WHERE user_id = ? AND totp_enabled = 1', [account.id]);
  if (totpRow) {
    logLogin(req, account.id, user.username, '2fa_required');
    return req.session.regenerate(err => {
      if (err) return res.redirect(backTo('staff', 'oauth_failed'));
      req.session.pendingTotp = { userId: user.id, username: user.username, avatar: user.avatar, discordAccessToken: null, method: 'sso' };
      res.redirect('/totp-verify');
    });
  }
  checkNewDeviceAlert(req, account.id).catch(() => null).finally(() => logLogin(req, account.id, user.username, 'success'));
  req.session.regenerate(err => {
    if (err) return res.redirect(backTo('staff', 'oauth_failed'));
    req.session.user = { ...user, role: null };
    req.session.authMethod = 'sso';
    if (who.slo) req.session.orgSlo = who.slo; // v11: for the single logout
    req.session.lastActivityAt = Date.now();
    req.session.save(() => trackSession(req, account.id));
    res.redirect('/select-guild');
  });
}
function failed(req, res, p, err) {
  const reason = err?.reason || 'oauth_failed';
  if (!['sso_domain', 'sso_no_account', 'sso_owner', 'sso_unverified_domain', 'sso_founder', 'account_disabled', 'invalid_state', 'oidc_invalid', 'saml_invalid'].includes(reason)) console.error(`sso ${p?.id}:`, err?.message);
  helpers().logLogin(req, 'inconnu', `sso:${p?.id || '?'}`, 'blocked');
  res.redirect(backTo(p?.audience || 'staff', reason));
}

router.get('/sso/:id/callback', async (req, res) => {
  const p = await O.get(String(req.params.id)).catch(() => null);
  const pending = req.session.orgSso;
  delete req.session.orgSso;
  if (!p || !p.enabled || p.type !== 'oidc') return res.redirect('/login?error=provider_off');
  if (!pending || pending.id !== p.id || !sameText(String(req.query.state || ''), pending.state || '')) return res.redirect(backTo(p.audience, 'invalid_state'));
  if (req.query.error || !req.query.code) return res.redirect(backTo(p.audience, 'oauth_failed'));
  if (pending.purpose === 'test') { // v11: sign-in test of the owner
    try { const who = await O.finishOidc(p, pending, String(req.query.code).slice(0, 2000), { test: true }); return testPage(res, p, await O.testReport(p, who)); }
    catch (err) { return testPage(res, p, [], err.message); }
  }
  try {
    const who = await O.finishOidc(p, pending, String(req.query.code).slice(0, 2000));
    await complete(req, res, p, who);
  } catch (err) { failed(req, res, p, err); }
});

router.post('/sso/:id/acs', express.urlencoded({ extended: false, limit: '512kb' }), async (req, res) => {
  const p = await O.get(String(req.params.id)).catch(() => null);
  if (!p || !p.enabled || p.type !== 'saml') return res.redirect('/login?error=provider_off');
  try {
    if (!(await allowBurst(`ssoacs:${req.ip}`, 30, 10 * 60 * 1000))) return res.redirect(backTo(p.audience, 'too_many'));
    const relay = String(req.body?.RelayState || '');
    if (relay.startsWith('test:')) { // v11: sign-in test of the owner, consumed once
      if (!(await O.consumeTest(p, relay.slice(5)))) return testPage(res, p, [], 'essai expiré ou déjà utilisé');
      try { const who = await O.finishSaml(p, req.body || {}, { test: true }); return testPage(res, p, await O.testReport(p, who)); }
      catch (err) { return testPage(res, p, [], err.message); }
    }
    const who = await O.finishSaml(p, req.body || {});
    delete req.session.orgSso;
    await complete(req, res, p, who);
  } catch (err) { failed(req, res, p, err); }
});

// GET /api/auth/sso/:id/slo — single logout of a SAML organisation provider (v11): its signed
// request closes every Datick session of the person; or its answer to ours
router.get('/sso/:id/slo', async (req, res) => {
  const p = await O.get(String(req.params.id)).catch(() => null);
  try {
    if (!(await allowBurst(`ssoslo:${req.ip}`, 30, 10 * 60 * 1000))) return res.status(429).end();
    const r = await O.handleSlo(p, req.query || {}, req.originalUrl.split('?')[1] || '');
    if (r.kind === 'request') return res.redirect(r.responseUrl);
    res.redirect('/login?logged_out=1');
  } catch (err) { res.redirect(`/login?error=${err.reason || 'saml_invalid'}`); }
});

router.get('/sso/:id/metadata', async (req, res) => {
  const p = await O.get(String(req.params.id)).catch(() => null);
  if (!p || p.type !== 'saml') return res.status(404).end();
  try { res.type('application/samlmetadata+xml').send(await O.metadata(p)); } catch (err) { console.error('sso metadata:', err.message); res.status(500).end(); }
});

module.exports = router;
