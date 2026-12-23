// Identity confirmed again before the most sensitive settings (v16): an open session is not enough to
// read or change them, the person also gives their password, a 2FA code (or a recovery code) or a
// passkey. Good for 15 minutes, on that session only; signing in with one of them counts too.
// An account with neither password nor 2FA (Discord, Google, SAML…) has nothing to give: it goes
// through as before, and so does the demonstration.
//   guard       Express middleware over the list below; 403 { code: 'identity_required', methods }
//   confirm     the check itself (web/routes/identity.js)
const { globalQuery } = require('./globalDb');

const VALID_MS = 15 * 60 * 1000;
const WRITES = ['POST', 'PUT', 'PATCH', 'DELETE'];
// [methods, path]
const GUARDED = [
  [['GET', ...WRITES], /^\/api\/api-keys(\/|$)/],
  [WRITES, /^\/api\/space-backup(\/|$)/],
  [WRITES, /^\/api\/config\/import$/],
  [WRITES, /^\/api\/test-space\/apply$/],
  [WRITES, /^\/api\/users\/[^/]+\/role$/],
  [['GET'], /^\/api\/instance\/backup-key$/],
  [WRITES, /^\/api\/instance\/(login-providers|saml|scim|org-sso|ldap|mail-oauth|space-mode|guilds|restore|backup|siem|update)(\/|$)/],
  [WRITES, /^\/api\/profile\/(email|passkeys|identities)(\/|$)/],
];
// Fields of the settings that decide who gets in (PATCH /api/config sends the whole page: only a change counts)
const CONFIG_FIELDS = ['require2fa', 'ipAllowlist', 'idleTimeoutMinutes', 'idleTimeoutFounderMinutes'];

async function methodsOf(userId) {
  const [[account], [totp]] = await Promise.all([
    globalQuery('SELECT password_hash IS NOT NULL AS pw FROM accounts WHERE id = ?', [String(userId)]),
    globalQuery('SELECT 1 AS x FROM user_totp WHERE user_id = ? AND totp_enabled = 1', [String(userId)]),
  ]);
  const password = !!Number(account?.pw), code = !!totp;
  if (!password && !code) return [];
  const passkey = await require('./passkeys').hasPasskey(userId);
  return [...(password ? ['password'] : []), ...(code ? ['totp'] : []), ...(passkey ? ['passkey'] : [])];
}

const isFresh = session => Number(session?.identityAt) > Date.now() - VALID_MS;
const markFresh = session => { session.identityAt = Date.now(); };

// null when the request may go on, else the body of the refusal
async function refusal(req) {
  const user = req.session?.user;
  if (!user || user.demo || isFresh(req.session)) return null;
  const methods = await methodsOf(user.id);
  return methods.length ? { error: 'Confirme ton identité pour continuer', code: 'identity_required', methods } : null;
}

async function guard(req, res, next) {
  try {
    const path = req.originalUrl.split('?')[0].replace(/\/+$/, '').toLowerCase();
    if (!GUARDED.some(([methods, re]) => methods.includes(req.method) && re.test(path))) return next();
    const no = await refusal(req);
    return no ? res.status(403).json(no) : next();
  } catch (err) { return next(err); }
}

const same = (a, b) => {
  const flat = v => (v === undefined || v === null || v === '' || v === 'none' || v === false || Number(v) === 0 && !Array.isArray(v) || (Array.isArray(v) && !v.length) ? null : JSON.stringify(v));
  return flat(a) === flat(b);
};
const touchesAccess = (current, updates) => CONFIG_FIELDS.some(f => f in updates && !same(current[f], updates[f]));

// { ok } or { error, status }. The limits are those of the sign-in: per account, shared with it.
async function confirm(req, { password, code, challengeId, response } = {}) {
  const user = req.session.user;
  const methods = await methodsOf(user.id);
  if (!methods.length) return { ok: true };
  let ok = false;
  if (response && methods.includes('passkey')) {
    const r = await require('./passkeys').authenticate(challengeId, response);
    ok = String(r.userId) === String(user.id);
  } else if (typeof code === 'string' && code.trim() && methods.includes('totp')) {
    const r = await checkCode(user.id, code.trim());
    if (r.error) return r;
    ok = r.ok;
  } else if (typeof password === 'string' && password && password.length <= 200 && methods.includes('password')) {
    const lock = await require('./signInLock').open('pw', user.id, req.ip);
    if (lock.blocked) return { error: 'Trop de tentatives : réessaie dans un quart d\'heure', status: 429 };
    ok = await require('./passwords').verifyPassword(password, await require('./accounts').passwordHashOf(user.id));
    if (ok) await lock.succeeded(); else await lock.failed();
  } else return { error: 'Donne ton mot de passe ou un code', status: 400 };
  if (!ok) return { error: 'Mot de passe ou code incorrect', status: 400 };
  markFresh(req.session);
  return { ok: true };
}

// A 6-digit code (never accepted twice) or a recovery code (used up)
async function checkCode(userId, code) {
  const { verifyTotp, consumeRecoveryCode, takeTotpAttempt, clearTotpAttempts } = require('./totp');
  if (!(await takeTotpAttempt(userId))) return { error: 'Trop de tentatives : réessaie dans un quart d\'heure', status: 429 };
  const [row] = await globalQuery('SELECT totp_secret, totp_last_step, recovery_codes FROM user_totp WHERE user_id = ? AND totp_enabled = 1', [String(userId)]);
  if (!row) return { ok: false };
  let done;
  if (/^[0-9a-f]{5}-?[0-9a-f]{5}$/i.test(code)) {
    const left = consumeRecoveryCode(code, row.recovery_codes);
    done = left && await globalQuery('UPDATE user_totp SET recovery_codes = ? WHERE user_id = ? AND recovery_codes = ?', [JSON.stringify(left), String(userId), row.recovery_codes]);
  } else {
    const step = verifyTotp(code, row.totp_secret, row.totp_last_step);
    done = step && await globalQuery('UPDATE user_totp SET totp_last_step = ? WHERE user_id = ? AND COALESCE(totp_last_step, 0) < ?', [step, String(userId), step]);
  }
  if (!done?.affectedRows) return { ok: false };
  await clearTotpAttempts(userId);
  return { ok: true };
}

module.exports = { VALID_MS, methodsOf, isFresh, markFresh, refusal, guard, touchesAccess, confirm };
