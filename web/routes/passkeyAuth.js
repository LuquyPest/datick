// Sign-in with a passkey (utils/passkeys.js, v11):
//   POST /api/auth/passkey/options              → { options, challengeId } (any passkey of this site)
//   POST /api/auth/passkey/verify { challengeId, response }
// Signed in alone when the passkey checked the person (user verification); otherwise an account
// with TOTP still gives its code. With a sign-in waiting for its second factor (pendingTotp), a
// passkey of that same account completes it.
const express = require('express');
const router = express.Router();
const { allowBurst } = require('../../utils/rateLimit');
const { globalQuery } = require('../../utils/globalDb');
const helpers = () => require('./auth').helpers;

router.post('/passkey/options', async (req, res) => {
  try {
    if (!(await allowBurst(`pkopt:${req.ip}`, 30, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    res.json(await require('../../utils/passkeys').authenticationOptions());
  } catch (err) { res.status(err.status || 500).json({ error: err.expose ? err.message : 'Erreur serveur' }); }
});

router.post('/passkey/verify', async (req, res) => {
  const { logLogin, trackSession, checkNewDeviceAlert } = helpers();
  try {
    if (!(await allowBurst(`pkver:${req.ip}`, 20, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await require('../../utils/passkeys').authenticate(req.body?.challengeId, req.body?.response);
    const account = await require('../../utils/accounts').getAccount(r.userId);
    if (!account) return res.status(401).json({ error: 'Compte introuvable' });
    if (account.disabled) { logLogin(req, account.id, account.display_name, 'disabled'); return res.status(403).json({ error: 'Ce compte est désactivé. Contacte le propriétaire de l\'instance.' }); }
    const pending = req.session.pendingTotp;
    // v12 (2.7): a primary sign-in with a passkey, for an organisation that requires its SSO
    if (!(pending && pending.userId === account.id)) {
      const ssoBlock = await require('../../utils/orgSso').signInBlocked(account.id, 'passkey');
      if (ssoBlock) { logLogin(req, account.id, account.display_name, 'sso_required'); return res.status(403).json({ error: ssoBlock.error, ssoRequired: ssoBlock.provider }); }
    }
    const [totpRow] = await globalQuery('SELECT totp_enabled FROM user_totp WHERE user_id = ? AND totp_enabled = 1', [account.id]);
    const user = pending && pending.userId === account.id
      ? { id: pending.userId, username: pending.username, avatar: pending.avatar, discordAccessToken: pending.discordAccessToken, method: pending.method }
      : { id: account.id, username: account.display_name, avatar: account.avatar || null, discordAccessToken: null, method: 'passkey' };
    // A primary sign-in with a passkey that did not check the person: the TOTP code is still due
    if (!(pending && pending.userId === account.id) && totpRow && !r.userVerified) {
      logLogin(req, account.id, user.username, '2fa_required');
      return req.session.regenerate(err => {
        if (err) return res.status(500).json({ error: 'Erreur serveur' });
        req.session.pendingTotp = { userId: user.id, username: user.username, avatar: user.avatar, discordAccessToken: null, method: 'passkey' };
        res.json({ ok: true, totp: true });
      });
    }
    await require('../../utils/accounts').touchLogin(account.id).catch(() => null);
    checkNewDeviceAlert(req, account.id).catch(() => null).finally(() => logLogin(req, account.id, user.username, 'success'));
    req.session.regenerate(err => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' });
      req.session.user = { id: user.id, username: user.username, avatar: user.avatar, role: null };
      if (user.discordAccessToken) req.session.discordAccessToken = user.discordAccessToken;
      req.session.authMethod = user.method || 'passkey';
      req.session.identityAt = Date.now(); // utils/identityCheck.js
      req.session.lastActivityAt = Date.now();
      req.session.save(() => trackSession(req, account.id));
      res.json({ ok: true, redirect: '/select-guild' });
    });
  } catch (err) {
    if (!err.expose) console.error('passkey verify:', err.message);
    helpers().logLogin(req, 'inconnu', 'passkey', 'blocked');
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Erreur serveur' });
  }
});

module.exports = router;
