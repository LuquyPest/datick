// Passkeys (WebAuthn) of the dashboard accounts (v11, conception/v11.md §3.2), with
// @simplewebauthn/server: added from Réglages → Profil, used to sign in without a password, or as
// the second factor instead of a TOTP code. The relying party is the instance's public address
// (origin and host checked); the signature counter is kept and checked. A passkey that checked the
// person (user verification: PIN, fingerprint, face) is strong enough to sign in alone; otherwise
// an account with TOTP still has to give its code.
//
// Table (bootstrap.js): webauthn_credentials (id, user_id, public_key, counter, transports, name,
// created_at, last_used_at).
const crypto = require('crypto');
const { globalQuery } = require('./globalDb');

const MAX_PER_ACCOUNT = 10;
const CHALLENGE_TTL = 300;
const fail = (status, error) => Object.assign(new Error(error), { status, expose: true });

function rp() {
  const base = String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
  let u;
  try { u = new URL(base); } catch { throw fail(409, 'Adresse publique de l\'instance non réglée'); }
  return { origin: u.origin, rpID: u.hostname, rpName: require('./instance').instanceName(null) || 'Datick' };
}
const redis = () => require('./redis').getRedis();

async function list(userId) {
  const rows = await globalQuery('SELECT id, name, transports, created_at, last_used_at FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at', [String(userId)]);
  return rows.map(r => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
}
const count = async userId => Number((await globalQuery('SELECT COUNT(*) AS n FROM webauthn_credentials WHERE user_id = ?', [String(userId)]))[0].n);
const hasPasskey = async userId => (await count(userId).catch(() => 0)) > 0;

// ── Adding one (signed in) ──
async function registrationOptions(user) {
  const { generateRegistrationOptions } = require('@simplewebauthn/server');
  if (await count(user.id) >= MAX_PER_ACCOUNT) throw fail(400, `${MAX_PER_ACCOUNT} passkeys au plus par compte`);
  const { rpID, rpName } = rp();
  const existing = await globalQuery('SELECT id, transports FROM webauthn_credentials WHERE user_id = ?', [String(user.id)]);
  const options = await generateRegistrationOptions({
    rpName, rpID, userName: String(user.username || user.id).slice(0, 64), userDisplayName: String(user.username || user.id).slice(0, 64),
    userID: new TextEncoder().encode(String(user.id)), attestationType: 'none',
    excludeCredentials: existing.map(c => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  });
  await redis().set(`webauthn:reg:${user.id}`, options.challenge, 'EX', CHALLENGE_TTL);
  return options;
}
async function register(user, response, name) {
  const { verifyRegistrationResponse } = require('@simplewebauthn/server');
  const expectedChallenge = await redis().getdel(`webauthn:reg:${user.id}`);
  if (!expectedChallenge) throw fail(400, 'Demande expirée, recommence');
  const { origin, rpID } = rp();
  let v;
  try { v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false }); }
  catch (err) { throw fail(400, `Passkey refusée : ${err.message}`); }
  if (!v.verified || !v.registrationInfo) throw fail(400, 'Passkey refusée');
  const c = v.registrationInfo.credential;
  const label = String(name || '').trim().slice(0, 60) || `Passkey ${new Date().toISOString().slice(0, 10)}`;
  await globalQuery('INSERT INTO webauthn_credentials (id, user_id, public_key, counter, transports, name) VALUES (?, ?, ?, ?, ?, ?)',
    [c.id, String(user.id), Buffer.from(c.publicKey), Number(c.counter) || 0, JSON.stringify(c.transports || response?.response?.transports || []), label]);
  return { id: c.id, name: label };
}
async function remove(userId, id) {
  const r = await globalQuery('DELETE FROM webauthn_credentials WHERE user_id = ? AND id = ?', [String(userId), String(id)]);
  return r.affectedRows > 0;
}

// ── Signing in ──
// Any passkey of the instance (discoverable): the browser offers the ones it has for this site
async function authenticationOptions() {
  const { generateAuthenticationOptions } = require('@simplewebauthn/server');
  const options = await generateAuthenticationOptions({ rpID: rp().rpID, userVerification: 'preferred' });
  const challengeId = crypto.randomBytes(16).toString('hex');
  await redis().set(`webauthn:auth:${challengeId}`, options.challenge, 'EX', CHALLENGE_TTL);
  return { options, challengeId };
}
// → { userId, userVerified } or throws
async function authenticate(challengeId, response) {
  const { verifyAuthenticationResponse } = require('@simplewebauthn/server');
  if (!/^[a-f0-9]{32}$/.test(String(challengeId || ''))) throw fail(400, 'Demande invalide');
  const expectedChallenge = await redis().getdel(`webauthn:auth:${challengeId}`);
  if (!expectedChallenge) throw fail(400, 'Demande expirée, recommence');
  const [row] = await globalQuery('SELECT * FROM webauthn_credentials WHERE id = ?', [String(response?.id || '').slice(0, 512)]);
  if (!row) throw fail(401, 'Passkey inconnue');
  const { origin, rpID } = rp();
  let v;
  try {
    v = await verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false,
      credential: { id: row.id, publicKey: new Uint8Array(row.public_key), counter: Number(row.counter), transports: row.transports ? JSON.parse(row.transports) : undefined } });
  } catch (err) { throw fail(401, `Passkey refusée : ${err.message}`); }
  if (!v.verified) throw fail(401, 'Passkey refusée');
  await globalQuery('UPDATE webauthn_credentials SET counter = ?, last_used_at = NOW() WHERE id = ?', [Number(v.authenticationInfo.newCounter) || 0, row.id]);
  return { userId: row.user_id, userVerified: !!v.authenticationInfo.userVerified };
}

module.exports = { MAX_PER_ACCOUNT, list, hasPasskey, registrationOptions, register, remove, authenticationOptions, authenticate };
