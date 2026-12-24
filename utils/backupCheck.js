// Reading a scheduled backup back (v20.4): the last archive sent is fetched from its destination,
// decrypted with the stored passphrase and read to its last line, then forgotten. Nothing is
// restored, nothing is written but the result, next to the run that sent it. It is what tells a
// backup that exists from a backup that opens. By hand, or once a month (« verify_monthly »).
const SB = require('./spaceBackup');
const S = require('./scheduledBackup');

const MONTH_MS = 30 * 86400000;
const fail = (message, status) => Object.assign(new Error(message), { status, expose: true });

// Every line counted, and compared with what the archive says of itself → { spaces, rows, files, createdAt }
async function read(buf, passphrase) {
  const IB = require('./instanceBackup');
  const kind = IB.kindOf(buf);
  if (!kind) throw fail('Ce fichier n\'est pas une sauvegarde Datick', 400);
  const { header, end, plain } = await (kind === 'instance' ? IB : SB).inspect(buf, passphrase);
  let rows = 0, files = 0, spaces = 0, partRows = 0, partFiles = 0, globalRows = 0;
  for await (const o of SB.parseLines(plain)) {
    if (o.t) { rows++; partRows++; } else if (o.g) { rows++; globalRows++; } else if (o.f) { files++; partFiles++; }
    else if (o.end && o.rows != null) {
      if (o.rows !== partRows || o.files !== partFiles) throw fail('Archive incomplète : il manque des lignes', 422);
      spaces++; partRows = 0; partFiles = 0;
    }
  }
  if (kind === 'instance' && (end.spaces !== spaces || end.globalRows !== globalRows)) throw fail('Archive incomplète : il manque des lignes', 422);
  return { kind, spaces, rows, files, createdAt: header.createdAt || null };
}

const lastSent = async scope => (await scope.db(`SELECT id, name, started_at FROM ${scope.runs} WHERE ok = 1 AND name IS NOT NULL ORDER BY id DESC LIMIT 1`))[0] || null;

// → { ok, rows, files, name } or { ok: false, error }
async function check(scope, actor) {
  const run = await lastSent(scope);
  if (!run) throw fail('Aucune sauvegarde envoyée pour l\'instant : lances-en une d\'abord', 409);
  const redis = require('./redis').getRedis(), lock = `lock:backupcheck:${scope.key}`;
  if ((await redis.set(lock, '1', 'EX', 1800, 'NX').catch(() => 'OK')) !== 'OK') throw fail('Une vérification est déjà en cours', 409);
  let r;
  try {
    const got = await S.remoteFetch(scope, run.name);
    r = { ok: true, ...await read(got.buffer, got.passphrase) };
  } catch (err) { r = { ok: false, error: String(err.message || err).slice(0, 300) }; }
  finally { await redis.del(lock).catch(() => null); }
  await scope.db(`UPDATE ${scope.runs} SET checked_at = NOW(), check_ok = ?, check_rows = ?, check_files = ?, check_error = ? WHERE id = ?`, [r.ok ? 1 : 0, r.rows ?? null, r.files ?? null, r.error || null, run.id]);
  await scope.audit(actor, 'backup_checked', { ok: r.ok, name: run.name, ...(r.ok ? { rows: r.rows, files: r.files } : { error: r.error.slice(0, 200) }) }).catch(() => null);
  if (!r.ok) await (async () => scope.notify(`Vérification : ${r.error}`))().catch(() => null);
  return { ...r, name: run.name };
}

const last = async scope => (await scope.db(`SELECT id, name, checked_at, check_ok, check_rows, check_files, check_error FROM ${scope.runs} WHERE checked_at IS NOT NULL ORDER BY checked_at DESC, id DESC LIMIT 1`).catch(() => []))[0] || null;

// After a scheduled run: once a month, when the founder asked for it
async function monthly(scope, now = new Date()) {
  const [s] = await scope.db(`SELECT verify_monthly FROM ${scope.sched} WHERE id = 1`).catch(() => []);
  if (!Number(s?.verify_monthly)) return null;
  const before = await last(scope);
  if (before && now - new Date(before.checked_at) < MONTH_MS) return null;
  return check(scope, require('./audit').SYSTEM).catch(err => ({ ok: false, error: err.message }));
}

module.exports = { read, check, last, monthly };
