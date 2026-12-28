// The links that no longer work (v22.5, table closed_links): once an answer is given, the row it answered
// forgets the fingerprint of its link. It is kept here with the reason, so that whoever holds the link
// reads « already used », « cancelled » or « a more recent one was sent » instead of a dead end. Only the
// fingerprint, the kind of link, the reason and the fingerprint of the attempt: neither the answer nor
// the ticket. An unknown link never gets a reason: nothing tells whether something ever existed.
//   attempt  a random mark made by the page for one gesture. The network cuts before the answer comes
//            back, the page sends the same gesture again with the same mark: it is told « done », and
//            nothing is done twice. Another page, or another answer, has another mark.
const crypto = require('crypto');

const KEEP_DAYS = 90;
const REASONS = ['used', 'revoked', 'replaced', 'expired'];
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const ATTEMPT_RE = /^[A-Za-z0-9-]{16,64}$/;
const mark = attempt => (typeof attempt === 'string' && ATTEMPT_RE.test(attempt) ? sha(attempt) : null);

// Never stops what is being done: at worst the link says it no longer works, without the reason
async function keep(db, hash, kind, reason, attempt = null) {
  if (!hash || !REASONS.includes(reason)) return;
  await db('INSERT INTO closed_links (token_hash, kind, reason, attempt_hash) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE reason = VALUES(reason), attempt_hash = VALUES(attempt_hash)',
    [hash, kind, reason, mark(attempt)]).catch(err => console.error('liens fermés:', err.message));
}

// → { reason, again } or null. again: this very gesture was already recorded
async function why(db, hash, kind, attempt = null) {
  const [r] = await db('SELECT reason, attempt_hash FROM closed_links WHERE token_hash = ? AND kind = ?', [hash, kind]).catch(() => []);
  return r ? { reason: r.reason, again: !!r.attempt_hash && r.attempt_hash === mark(attempt) } : null;
}

// The same for a link that does not name its space (approvals, signatures): `expired` finds a row still
// holding the fingerprint in one space
async function whyAnywhere(hash, kind, { attempt = null, expired } = {}) {
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    const db = getTenantDb(guild_id), r = await why(db, hash, kind, attempt);
    if (r) return { ...r, db, guildId: guild_id };
    if (expired && (await db(expired, [hash]).catch(() => [])).length) return { reason: 'expired', again: false, db, guildId: guild_id };
  }
  return null;
}

const purge = async db => (await db('DELETE FROM closed_links WHERE created_at < NOW() - INTERVAL ? DAY', [KEEP_DAYS]).catch(() => ({ affectedRows: 0 }))).affectedRows;

// What the page receives: 410, the same sentence as before, and the reason when there is one
const gone = (res, closed) => res.status(410).json({ error: 'Ce lien a expiré ou a déjà servi', ...(closed?.reason ? { reason: closed.reason } : {}) });

module.exports = { KEEP_DAYS, sha, mark, keep, why, whyAnywhere, purge, gone };
