// Tamper-evident journal (v12, ROADMAP 4.5, conception/v12.md §3.33). Each row of audit_log gets a
// seal (audit_seals) that contains the hash of the previous one; the end of the chain is signed
// (audit_chain.mac) with a key derived from the instance's encryption key, which is not in the
// database. Changing, deleting or reordering a sealed row in the database shows at the next check.
//
//   body = sha256(salt | [actor_id, actor_tag, target_id, details])          the personal part
//   hash = sha256([version, previous hash, seq, id, date, action, source, ticket, target type, body])
//
// The journal may still lose personal data (GDPR erasure, anonymised tickets) and its old rows
// (retention): those go through redact() and purge() below, which leave a signed mark. The salt goes
// with the erased data, so the seal left behind cannot be used to guess it. Never UPDATE or DELETE
// audit_log anywhere else.
//
// Rows are sealed in batches just after the action (about a second), never during it.
const crypto = require('crypto');
const logger = require('./logger');

const VERSION = 'datick-audit-1';
const BATCH = 2000;
const WINDOW = 1000;      // ids below the last sealed one looked at again: two inserts may commit out of order
const SEAL_DELAY_MS = 1000;
const MAX_SAMPLES = 20;
const ZERO = Buffer.alloc(32);

const sha = (...parts) => { const h = crypto.createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const hex = b => (b ? Buffer.from(b).toString('hex') : null);
const same = (a, b) => !!a && !!b && Buffer.from(a).equals(Buffer.from(b));
const err = (message, status = 400) => Object.assign(new Error(message), { status });

// ── Signing keys: current first, then the previous ones (secretBox) ──
const keys = () => require('./secretBox').macKeys('audit-chain-v1');
const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();
const signedBy = (text, mac) => (mac ? keys().find(k => same(hmac(k.key, text), mac)) || null : null);

// (the chain's random uid, not the space's id: a space may change id when it is linked to Discord)
const chainText = c => ['chain', c.uid, c.start_seq, hex(c.start_hash), c.head_seq, hex(c.head_hash), c.head_audit_id, c.started].join('|');
const markText = (uid, s) => ['mark', uid, s.seq, hex(s.hash), s.state, hex(s.mark_hash)].join('|');

const bodyHash = (salt, r) => sha(salt || '', JSON.stringify([r.actor_id, r.actor_tag, r.target_id, r.d]));
const linkHash = (prev, seq, r, body) => sha(JSON.stringify([VERSION, hex(prev), Number(seq), Number(r.id), r.at, r.action, r.source, r.ticket_id == null ? null : Number(r.ticket_id), r.target_type, hex(body)]));

// Dates and details as text: the same bytes whatever the driver's time zone or JSON parsing
const ROW = `a.id, a.actor_id, a.actor_tag, a.action, a.source, a.ticket_id, a.target_type, a.target_id, CAST(a.details AS CHAR) AS d, DATE_FORMAT(a.created_at, '%Y-%m-%d %H:%i:%s') AS at`;
const SEAL = 's.seq, s.audit_id, s.salt, s.body_hash, s.hash, s.state, s.mark_hash, s.mark_mac';
const CHAIN = `SELECT uid, reason, start_seq, start_hash, head_seq, head_hash, head_audit_id, mac, last_check, DATE_FORMAT(started_at, '%Y-%m-%d %H:%i:%s') AS started, started_at FROM audit_chain WHERE id = 1`;

const num = c => c && { ...c, start_seq: Number(c.start_seq), head_seq: Number(c.head_seq), head_audit_id: Number(c.head_audit_id) };

// What is wrong with a sealed row: null, 'modified' or 'deleted' (prev: the previous seal's hash)
function rowProblem(uid, s, prev) {
  if (s.state) {
    if (!signedBy(markText(uid, s), s.mark_mac)) return 'modified';
    if (s.state === 'purged') return s.id == null ? null : 'modified';
  }
  if (s.id == null) return 'deleted';
  if (!same(bodyHash(s.salt, s), s.state === 'redacted' ? s.mark_hash : s.body_hash)) return 'modified';
  return same(linkHash(prev, s.seq, s, s.body_hash), s.hash) ? null : 'modified';
}

// ── Anchor: the last end of chain known to be good, kept in the global database ──
const anchorKey = guildId => `audit_anchor:${guildId}`;
const getAnchor = guildId => require('./instanceSettings').getSetting(anchorKey(guildId), {});
const setAnchor = (guildId, c) => require('./instanceSettings').setSetting(anchorKey(guildId), { uid: c.uid, seq: c.head_seq, hash: hex(c.head_hash), at: new Date().toISOString() });
const moveAnchor = async (from, to) => { const a = await getAnchor(from); await dropAnchor(from); if (a.uid) await require('./instanceSettings').setSetting(anchorKey(to), a); };
const dropAnchor = guildId => require('./globalDb').globalQuery('DELETE FROM instance_settings WHERE k = ?', [anchorKey(guildId)]);

// ── Writing: always under the lock of the chain's row ──
async function saveChain(q, c) {
  await q('UPDATE audit_chain SET uid = ?, reason = ?, started_at = ?, start_seq = ?, start_hash = ?, head_seq = ?, head_hash = ?, head_audit_id = ?, mac = ? WHERE id = 1',
    [c.uid, c.reason, c.started, c.start_seq, c.start_hash, c.head_seq, c.head_hash, c.head_audit_id, hmac(keys()[0].key, chainText(c))]);
}
async function newChain(q, reason) {
  const [{ now }] = await q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS now");
  const uid = crypto.randomBytes(16).toString('hex');
  const start = sha('genesis|', uid);
  const c = { uid, reason, started: now, start_seq: 0, start_hash: start, head_seq: 0, head_hash: start, head_audit_id: 0 };
  await saveChain(q, c);
  return c;
}
// The exclusive lock first: an INSERT IGNORE would take a shared one, and two of them upgrading deadlock
async function lockRow(q) {
  const read = async () => (await q(`${CHAIN} FOR UPDATE`))[0];
  const row = await read();
  if (row) return row;
  await q('INSERT IGNORE INTO audit_chain (id) VALUES (1)');
  return read();
}
// A transaction the database gave up on (deadlock with another writer) is played again
async function transaction(db, fn) {
  for (let i = 1; ; i++) {
    try { return await db.transaction(fn); }
    catch (e) { if (e.code !== 'ER_LOCK_DEADLOCK' || i >= 5) throw e; await new Promise(r => setTimeout(r, 20 * i + Math.random() * 50)); }
  }
}
// The chain, locked. Its signature is checked before anything is added: a forged end is never signed again.
async function lockChain(q) {
  const c = num(await lockRow(q));
  if (!c.uid) return newChain(q, 'init');
  const key = signedBy(chainText(c), c.mac);
  if (!key) throw Object.assign(err('Signature de la chaîne invalide', 409), { code: 'CHAIN_SIGNATURE' });
  if (key !== keys()[0] && key.id !== keys()[0].id) await rekey(q, c);
  return c;
}
// The encryption key was changed and the old one is still known: everything is signed again
async function rekey(q, c) {
  for (let last = 0; ;) {
    const marks = await q(`SELECT ${SEAL} FROM audit_seals s WHERE s.state IS NOT NULL AND s.seq > ? ORDER BY s.seq LIMIT ?`, [last, BATCH]);
    for (const m of marks) {
      if (signedBy(markText(c.uid, m), m.mark_mac)) await q('UPDATE audit_seals SET mark_mac = ? WHERE seq = ?', [hmac(keys()[0].key, markText(c.uid, m)), m.seq]);
    }
    if (marks.length < BATCH) break;
    last = marks.at(-1).seq;
  }
  await saveChain(q, c);
}

// Seals what is not sealed yet; { sealed, done }
async function sealNow(db, { maxMs = 50000 } = {}) {
  const started = Date.now();
  let sealed = 0;
  for (;;) {
    const n = await transaction(db, async q => {
      const c = await lockChain(q);
      const rows = await q(`SELECT ${ROW} FROM audit_log a LEFT JOIN audit_seals s ON s.audit_id = a.id WHERE a.id > ? AND s.seq IS NULL ORDER BY a.id LIMIT ?`, [c.head_audit_id - WINDOW, BATCH]);
      if (!rows.length) return 0;
      const values = rows.map(r => {
        const salt = crypto.randomBytes(16), body = bodyHash(salt, r);
        c.head_hash = linkHash(c.head_hash, ++c.head_seq, r, body);
        c.head_audit_id = Math.max(c.head_audit_id, Number(r.id));
        return [c.head_seq, r.id, salt, body, c.head_hash];
      });
      await q('INSERT INTO audit_seals (seq, audit_id, salt, body_hash, hash) VALUES ?', [values]);
      await saveChain(q, c);
      return rows.length;
    });
    sealed += n;
    if (n < BATCH) return { sealed, done: true };
    if (Date.now() - started > maxMs) return { sealed, done: false };
  }
}

// After an event: one sealing per space and per second at most
const timers = new Map();
function schedule(db) {
  if (!db?.guildId || !db.transaction || timers.has(db.guildId)) return;
  const t = setTimeout(() => {
    timers.delete(db.guildId);
    // What is missed here (restart, database busy) is taken by the job of every minute
    sealNow(db, { maxMs: 5000 }).catch(e => logger.debug?.('audit seal', { guildId: db.guildId, err: e.message }));
  }, SEAL_DELAY_MS);
  t.unref?.();
  timers.set(db.guildId, t);
}

const sealedRows = (q, c, where, params) => q(`SELECT ${SEAL}, p.hash AS prev_hash, ${ROW} FROM audit_log a LEFT JOIN audit_seals s ON s.audit_id = a.id LEFT JOIN audit_seals p ON p.seq = s.seq - 1 WHERE ${where}`, params)
  .then(rows => rows.map(r => ({ ...r, prev: r.seq != null && Number(r.seq) - 1 === c.start_seq ? c.start_hash : r.prev_hash })));
const saveMarks = (q, marks) => (marks.length ? q(`INSERT INTO audit_seals (seq, audit_id, salt, body_hash, hash, state, mark_hash, mark_mac) VALUES ?
  ON DUPLICATE KEY UPDATE salt = VALUES(salt), state = VALUES(state), mark_hash = VALUES(mark_hash), mark_mac = VALUES(mark_mac)`,
[marks.map(m => [m.seq, m.audit_id, m.salt, m.body_hash, m.hash, m.state, m.mark_hash, m.mark_mac])]) : null);
const sign = (uid, m) => ({ ...m, mark_mac: hmac(keys()[0].key, markText(uid, m)) });

// The chain for an erasure: a broken signature must not prevent it (the rows are then only changed)
const chainForErasure = q => lockChain(q).catch(e => { if (e.code === 'CHAIN_SIGNATURE') return null; throw e; });

// Erases personal data from journal rows: UPDATE audit_log SET <set> WHERE <where>. Rows intact until
// now get a signed mark; a row already tampered with gets none, so that it still shows.
async function redact(db, { set, setParams = [], where, params = [] }) {
  const ids = (await db(`SELECT id FROM audit_log WHERE ${where}`, params)).map(r => r.id);
  let changed = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    const part = ids.slice(i, i + BATCH);
    changed += await transaction(db, async q => {
      const c = await chainForErasure(q);
      const before = c ? await sealedRows(q, c, 'a.id IN (?)', [part]) : [];
      const intact = before.filter(r => r.seq != null && !rowProblem(c.uid, r, r.prev));
      const { affectedRows } = await q(`UPDATE audit_log SET ${set} WHERE id IN (?)`, [...setParams, part]);
      if (intact.length) {
        const old = new Map(intact.map(r => [Number(r.seq), r]));
        const after = await q(`SELECT ${SEAL}, ${ROW} FROM audit_seals s JOIN audit_log a ON a.id = s.audit_id WHERE s.seq IN (?)`, [[...old.keys()]]);
        const text = r => JSON.stringify([r.actor_id, r.actor_tag, r.target_id, r.d]);
        await saveMarks(q, after.filter(r => text(r) !== text(old.get(Number(r.seq)))).map(r => {
          const salt = crypto.randomBytes(16);
          return sign(c.uid, { ...r, salt, state: 'redacted', mark_hash: bodyHash(salt, r) });
        }));
      }
      return affectedRows;
    });
  }
  return changed;
}

// Retention: deletes the rows older than N days, then the seals at the beginning of the chain
async function purge(db, days) {
  if (!days || days <= 0) return 0;
  let deleted = 0;
  for (;;) {
    const n = await transaction(db, async q => {
      const c = await chainForErasure(q);
      const rows = c ? await sealedRows(q, c, 'a.created_at < DATE_SUB(NOW(), INTERVAL ? DAY) ORDER BY a.id LIMIT ?', [days, BATCH])
        : await q('SELECT id FROM audit_log WHERE created_at < DATE_SUB(NOW(), INTERVAL ? DAY) ORDER BY id LIMIT ?', [days, BATCH]);
      if (rows.length) {
        await q('DELETE FROM audit_log WHERE id IN (?)', [rows.map(r => r.id)]);
        if (c) await saveMarks(q, rows.filter(r => r.seq != null && !rowProblem(c.uid, r, r.prev)).map(r => sign(c.uid, { ...r, salt: null, state: 'purged', mark_hash: ZERO })));
      }
      return rows.length;
    });
    deleted += n;
    if (n < BATCH) break;
  }
  while (await transaction(db, q => compact(q))) { /* next batch */ }
  return deleted;
}
// Moves the start of the chain over the purged seals that follow it; true when more may follow
async function compact(q) {
  const c = await chainForErasure(q);
  if (!c) return false;
  const rows = await q(`SELECT ${SEAL} FROM audit_seals s WHERE s.seq > ? ORDER BY s.seq LIMIT ?`, [c.start_seq, BATCH]);
  let end = null;
  for (const s of rows) {
    if (Number(s.seq) !== (end ? Number(end.seq) : c.start_seq) + 1 || s.state !== 'purged' || !signedBy(markText(c.uid, s), s.mark_mac)) break;
    end = s;
  }
  if (!end) return false;
  c.start_seq = Number(end.seq); c.start_hash = end.hash;
  await q('DELETE FROM audit_seals WHERE seq <= ?', [c.start_seq]);
  await saveChain(q, c);
  return end === rows.at(-1) && rows.length === BATCH;
}

// ── Checking ──
// Reads the whole chain. problems: { modified, deleted, missing (seals), unsealed, end, signature, replaced, rollback }
async function verify(db, { anchor = true, save = true } = {}) {
  const guildId = db.guildId;
  const signatureError = await sealNow(db).then(() => null, e => { if (e.code === 'CHAIN_SIGNATURE') return e; throw e; });
  let out;
  for (let attempt = 0; attempt < 3; attempt++) { out = await walk(db); if (!out.moved) break; } // a purge ran meanwhile
  const { chain: c, problems, samples, checked, redacted } = out;
  if (signatureError && !problems.signature) problems.signature = 1;
  if (anchor && !problems.signature) {
    const a = await getAnchor(guildId);
    if (a.uid && a.uid !== c.uid) problems.replaced = 1;
    else if (a.uid && a.seq > c.head_seq) problems.rollback = 1;
    else if (a.uid && a.seq > c.start_seq) {
      const [s] = await db('SELECT hash FROM audit_seals WHERE seq = ?', [a.seq]);
      if (s && hex(s.hash) !== a.hash) problems.rollback = 1;
    }
  }
  const [{ n: unsealed }] = await db('SELECT COUNT(*) AS n FROM audit_log a LEFT JOIN audit_seals s ON s.audit_id = a.id WHERE a.id <= ? AND s.seq IS NULL', [c.head_audit_id - WINDOW]);
  if (Number(unsealed)) problems.unsealed = Number(unsealed);
  const ok = !Object.keys(problems).length;
  const result = { at: new Date().toISOString(), ok, checked, redacted, problems, samples };
  // The founders were already told about this break: kept, so that they are told once
  if (!ok) { const b = parse(c.last_check); if (b && !b.ok && b.notified) result.notified = true; }
  if (save) await db('UPDATE audit_chain SET last_check = ? WHERE id = 1', [JSON.stringify(result)]);
  if (save && ok) await setAnchor(guildId, c);
  return result;
}
async function walk(db) {
  const c = num((await db(CHAIN))[0]);
  const problems = {}, samples = [];
  let checked = 0, redacted = 0, last = c.start_seq, prev = c.start_hash;
  const add = (type, s = null, n = 1) => {
    problems[type] = (problems[type] || 0) + n;
    if (s && samples.length < MAX_SAMPLES) samples.push({ type, seq: Number(s.seq), auditId: Number(s.audit_id), action: s.action || null, at: s.at || null });
  };
  const moved = async () => { const n = num((await db(CHAIN))[0]); return n.uid !== c.uid || n.start_seq > c.start_seq; };
  if (!signedBy(chainText(c), c.mac)) add('signature');
  for (;;) {
    const rows = await db(`SELECT ${SEAL}, ${ROW} FROM audit_seals s LEFT JOIN audit_log a ON a.id = s.audit_id WHERE s.seq > ? AND s.seq <= ? ORDER BY s.seq LIMIT ?`, [last, c.head_seq, BATCH]);
    for (const s of rows) {
      const seq = Number(s.seq);
      if (seq !== last + 1) {
        if (await moved()) return { moved: true, chain: c, problems, samples, checked, redacted };
        add('missing', null, seq - last - 1);
        prev = null;
      }
      const p = rowProblem(c.uid, s, prev);
      // Right after missing seals the link cannot be recomputed: only the content is
      if (p && !(prev === null && p === 'modified' && !s.state && same(bodyHash(s.salt, s), s.body_hash))) add(p, s);
      if (s.state === 'redacted') redacted++;
      checked++; last = seq; prev = s.hash;
    }
    if (rows.length < BATCH) break;
  }
  if (last !== c.head_seq) {
    if (await moved()) return { moved: true, chain: c, problems, samples, checked, redacted };
    add('missing', null, c.head_seq - last);
  } else if (!same(prev, c.head_hash)) add('end');
  return { chain: c, problems, samples, checked, redacted };
}

// One check at a time per space; a long one goes on in the background
const running = new Map();
const shared = () => process.env.HA_MODE === 'active', checking = id => `audit:checking:${id}`, redis = () => require('./redis').getRedis();
function startCheck(db) {
  const id = db.guildId;
  if (!running.has(id)) {
    // HA_MODE=active (v13): said in Redis too, the page may ask another container whether it is over
    const say = shared() ? () => { redis().set(checking(id), '1', 'EX', 90).catch(() => null); } : null;
    say?.();
    const beat = say && setInterval(say, 30000);
    running.set(id, verify(db).finally(() => { clearInterval(beat); running.delete(id); return say && redis().del(checking(id)).catch(() => null); }));
  }
  return running.get(id);
}

const parse = v => (v && typeof v === 'string' ? JSON.parse(v) : v || null);
async function status(db) {
  const c = num((await db(CHAIN))[0]);
  const [{ n: pending }] = await db('SELECT COUNT(*) AS n FROM audit_log WHERE id > ?', [c?.head_audit_id || 0]);
  const base = { pending: Number(pending), running: running.has(db.guildId) || (shared() && !!(await redis().exists(checking(db.guildId)).catch(() => 0))) };
  if (!c?.uid) return { ...base, started: false, sealed: 0, lastCheck: null };
  return { ...base, started: true, reason: c.reason, startedAt: c.started_at, sealed: c.head_seq - c.start_seq, head: { seq: c.head_seq, hash: hex(c.head_hash) }, lastCheck: parse(c.last_check) };
}

// ── Proof: the end of the chain today, kept outside Datick; later it shows nothing before it changed ──
const proofText = p => ['proof', p.space, p.chain, p.seq, p.hash, p.at].join('|');
async function proof(db) {
  await sealNow(db);
  const c = num((await db(CHAIN))[0]);
  const p = { format: 'datick-audit-proof', version: 1, space: db.guildId, chain: c.uid, seq: c.head_seq, hash: hex(c.head_hash), at: new Date().toISOString() };
  return { ...p, signature: hmac(keys()[0].key, proofText(p)).toString('hex') };
}
// → { result: 'match' | 'changed' | 'other' (another chain: restarted since, or another space) | 'purged' }
async function checkProof(db, p) {
  if (!p || typeof p !== 'object' || p.format !== 'datick-audit-proof' || !Number.isSafeInteger(p.seq) || p.seq < 0 || !/^[0-9a-f]{64}$/.test(p.hash) || !/^[0-9a-f]{64}$/.test(p.signature) || typeof p.at !== 'string') throw err('Ce fichier n\'est pas une preuve du journal');
  if (!signedBy(proofText(p), Buffer.from(p.signature, 'hex'))) throw err('Signature de la preuve invalide : fichier modifié, ou clé de chiffrement changée depuis');
  const c = num((await db(CHAIN))[0]);
  const out = { at: p.at, seq: p.seq };
  if (c?.uid !== p.chain) return { ...out, result: 'other' };
  if (p.seq < c.start_seq) return { ...out, result: 'purged' };
  const [s] = p.seq === c.start_seq ? [{ hash: c.start_hash }] : await db('SELECT hash FROM audit_seals WHERE seq = ?', [p.seq]);
  return { ...out, result: s && hex(s.hash) === p.hash ? 'match' : 'changed' };
}

// ── New chain (founder, after a break that is explained; restored backup) ──
async function restart(db, reason = 'manual') {
  const c = await transaction(db, async q => {
    await lockRow(q);
    await q('DELETE FROM audit_seals');
    const n = await newChain(q, reason);
    await q('UPDATE audit_chain SET last_check = NULL WHERE id = 1');
    return n;
  });
  await setAnchor(db.guildId, c);
}
// A backup was put back: its chain goes on if it is this space's and intact, otherwise a new one starts
async function afterRestore(guildId) {
  const db = require('./tenantDb').getTenantDb(guildId);
  await dropAnchor(guildId);
  const [c] = await db(CHAIN);
  if (!c?.uid) return;
  const r = await verify(db, { anchor: false });
  if (r.ok) return;
  await restart(db, 'restore');
  const { recordEvent, SYSTEM } = require('./audit');
  await recordEvent(db, { actor: SYSTEM, action: 'audit_chain_restart', details: { reason: 'restore', problems: r.problems } });
}

// ── Jobs ──
async function eachSpace(fn) {
  for (const { guild_id } of await require('./guildScan').getActiveGuilds().catch(() => [])) {
    try { await fn(require('./tenantDb').getTenantDb(guild_id), String(guild_id)); }
    catch (e) { if (e.code !== 'CHAIN_SIGNATURE') logger.error('audit chain', { guildId: guild_id, err: e.message }); }
  }
}
const runSealing = () => eachSpace(db => sealNow(db));

// Daily: checks each space, tells its founders once when the journal no longer holds, and sends the
// end of the chain to the SIEM (a copy nobody can change from here)
async function runDailyCheck() {
  const anchors = [];
  await eachSpace(async (db, guildId) => {
    const r = await startCheck(db);
    if (!r.ok && !r.notified) await announce(db, guildId, r);
    const s = await status(db);
    if (r.ok && s.head) anchors.push({ guildId, ...s.head });
  });
  if (anchors.length) await require('./siem').sendAnchors(anchors).catch(e => logger.error('audit anchors', { err: e.message }));
}
async function announce(db, guildId, r) {
  await db('UPDATE audit_chain SET last_check = ? WHERE id = 1', [JSON.stringify({ ...r, notified: true })]);
  const { recordEvent, SYSTEM } = require('./audit');
  await recordEvent(db, { actor: SYSTEM, action: 'audit_chain_broken', details: { problems: r.problems } });
  const { sendToUser } = require('./sse');
  for (const { user_id } of await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'")) {
    sendToUser(guildId, String(user_id), 'followed', { ticketId: null, kind: 'audit_chain', link: '/audit?tab=integrity', title: 'Le journal d\'activité a été modifié',
      body: 'La vérification de cette nuit a trouvé des lignes changées ou supprimées hors de Datick.' });
  }
}

module.exports = { schedule, sealNow, redact, purge, verify, startCheck, status, proof, checkProof, restart, afterRestore, dropAnchor, moveAnchor, runSealing, runDailyCheck };
