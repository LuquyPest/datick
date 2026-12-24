// How well an account is protected (v21.2, conception/v21-profil.md): for its owner only. It says what
// is missing and where to do it; nothing is imposed here (the space does that, utils/twoFactorPolicy.js).
// Never a secret: numbers of codes left, never the codes nor their hashes.
const { globalQuery } = require('./globalDb');
const { SESSION_PREFIX, getRedis } = require('./redis');

const FEW_CODES = 3;
const OLD_SESSION_DAYS = 30;

async function sessionsOf(userId) {
  const rows = await globalQuery('SELECT session_id, last_seen_at FROM user_sessions WHERE user_id = ?', [String(userId)]);
  const alive = await Promise.all(rows.map(s => getRedis().exists(SESSION_PREFIX + s.session_id).catch(() => 1)));
  return rows.filter((s, i) => alive[i]);
}

// required: the space asks this person for a second factor
async function state(userId, { sid, required = false } = {}) {
  const uid = String(userId), lp = require('./loginProviders');
  const [[totp], passkeys, account, methods, sessions, failures, mail] = await Promise.all([
    globalQuery('SELECT totp_enabled, recovery_codes FROM user_totp WHERE user_id = ?', [uid]),
    require('./passkeys').list(uid), require('./accounts').getAccount(uid), lp.load().then(s => lp.methodsLeft(uid, lp.usableWith(s))),
    sessionsOf(uid), require('./signins').recentFailures(uid), require('./instanceMail').mailSettings(),
  ]);
  const on = !!Number(totp?.totp_enabled);
  let codes = 0;
  try { codes = on ? JSON.parse(totp.recovery_codes || '[]').length : 0; } catch { /* none */ }
  const old = sessions.filter(s => s.session_id !== sid && Date.now() - new Date(s.last_seen_at) > OLD_SESSION_DAYS * 86400000);
  const verified = !!account?.email && !!account.email_verified;
  const items = [
    required && !on && !passkeys.length && { id: '2fa-required', level: 'error' },
    !on && !(required && !passkeys.length) && { id: '2fa-off', level: passkeys.length ? 'info' : 'warn' },
    failures.n > 0 && (failures.blocked || failures.n >= require('./signins').REPEAT) && { id: 'signin-failed', level: 'warn', n: failures.n, at: failures.at },
    on && !codes && { id: 'recovery-none', level: 'warn' },
    on && codes > 0 && codes <= FEW_CODES && { id: 'recovery-low', level: 'warn', n: codes },
    old.length > 0 && { id: 'sessions-old', level: 'info', n: old.length },
    methods.length + (passkeys.length ? 1 : 0) < 2 && { id: 'one-way', level: 'info' },
    mail.enabled && !verified && { id: 'email-none', level: 'info' },
    on && !passkeys.length && { id: 'passkey-none', level: 'info' },
  ].filter(Boolean);
  return { totp: on, recoveryCodes: codes, passkeys: passkeys.length, methods: methods.length, password: methods.includes('password'), sessions: sessions.length, required, items };
}

module.exports = { state, FEW_CODES, OLD_SESSION_DAYS };
