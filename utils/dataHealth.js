// State of the data of a space (v20.4): backups, imports, test space, retention, journal and stored
// files, read where each of them lives; and what waits for somebody, worst first. Read only.
const DAY = 86400000;
const RANK = { error: 0, warn: 1, info: 2 };
const LATE = { daily: 26 * 3600000, weekly: 7 * DAY + 2 * 3600000 }; // two hours of margin, as the backups of the instance
const CHECK_AGE = 90 * DAY, TEST_AGE = 30 * DAY, IMPORT_AGE = 7 * DAY;

const time = v => (v ? new Date(v).getTime() : 0);
const first = async p => (await p.catch(() => []))[0] || null;

async function backup(db, now) {
  const s = await first(db('SELECT enabled, frequency, weekday, hour, target, keep_count, verify_monthly, updated_at FROM backup_schedule WHERE id = 1'));
  const [last, sent, seen, checked] = await Promise.all([
    first(db('SELECT started_at, finished_at, ok, size, error FROM backup_runs WHERE ok IS NOT NULL ORDER BY id DESC LIMIT 1')),
    first(db('SELECT started_at, size FROM backup_runs WHERE ok = 1 ORDER BY id DESC LIMIT 1')),
    first(db("SELECT created_at FROM audit_log WHERE action = 'space_export' ORDER BY id DESC LIMIT 1")),
    first(db('SELECT checked_at, check_ok, check_rows, check_files, check_error FROM backup_runs WHERE checked_at IS NOT NULL ORDER BY checked_at DESC, id DESC LIMIT 1')),
  ]);
  const out = {
    enabled: !!Number(s?.enabled), frequency: s?.frequency || 'daily', hour: s?.hour ?? 3, weekday: s?.weekday ?? 1, target: s?.target || null, keep: s?.keep_count ?? null, monthly: !!Number(s?.verify_monthly),
    last: last ? { at: last.started_at, ok: !!Number(last.ok), error: last.error || null } : null,
    sent: sent ? { at: sent.started_at, size: Number(sent.size) || 0 } : null,
    downloadedAt: seen?.created_at || null,
    check: checked ? { at: checked.checked_at, ok: !!Number(checked.check_ok), rows: checked.check_rows === null ? null : Number(checked.check_rows), files: checked.check_files === null ? null : Number(checked.check_files), error: checked.check_error || null } : null,
  };
  const wait = [];
  if (!out.enabled) wait.push({ id: 'backup-none', level: 'warn', at: out.downloadedAt });
  else if (last && !out.last.ok) wait.push({ id: 'backup-failed', level: 'error', at: last.started_at, error: out.last.error });
  else if (now - Math.max(time(sent?.started_at), time(s.updated_at)) > LATE[out.frequency]) wait.push({ id: 'backup-late', level: 'error', at: sent?.started_at || null });
  if (out.check && !out.check.ok) wait.push({ id: 'backup-unreadable', level: 'error', at: out.check.at, error: out.check.error });
  else if (sent && now - time(checked?.checked_at) > CHECK_AGE) wait.push({ id: 'backup-unchecked', level: 'info', at: checked?.checked_at || null });
  return { card: out, wait };
}

async function imports(db, now) {
  const last = await first(db('SELECT id, source, kind, started_at, created, updated, refused, error FROM import_runs ORDER BY id DESC LIMIT 1'));
  const n = Number((await first(db('SELECT COUNT(*) AS n FROM import_runs')))?.n) || 0;
  const wait = last && (Number(last.refused) || last.error) && now - time(last.started_at) < IMPORT_AGE
    ? [{ id: last.error ? 'import-failed' : 'import-refused', level: last.error ? 'error' : 'warn', at: last.started_at, n: Number(last.refused), error: last.error || null }] : [];
  return { card: { runs: n, last: last ? { source: last.source, kind: last.kind, at: last.started_at, created: Number(last.created), updated: Number(last.updated), refused: Number(last.refused) } : null }, wait };
}

async function testSpace(guildId, now) {
  const g = await require('./testSpace').of(guildId).catch(() => null);
  return { card: { exists: !!g, at: g?.created_at || null }, wait: g && now - time(g.created_at) > TEST_AGE ? [{ id: 'test-old', level: 'info', at: g.created_at }] : [] };
}

async function retention(db) {
  const R = require('./ticketRetention');
  const s = await R.settings(db), due = await R.due(db, s);
  const last = await first(db("SELECT created_at, details FROM audit_log WHERE action = 'ticket_retention' ORDER BY id DESC LIMIT 1"));
  // Deleting is final: said the day before rather than the day after
  return { card: { ...s, due, last: last ? last.created_at : null }, wait: s.mode === 'delete' && due ? [{ id: 'retention-delete', level: 'warn', n: due }] : [] };
}

async function journal(db) {
  const c = await require('./auditChain').status(db).catch(() => null);
  const total = Number((await first(db('SELECT COUNT(*) AS n FROM audit_log')))?.n) || 0;
  const ok = c?.lastCheck ? !!c.lastCheck.ok : null;
  return { card: { lines: total, checkedAt: c?.lastCheck?.at || null, ok }, wait: ok === false ? [{ id: 'journal-changed', level: 'error', at: c.lastCheck.at }] : [] };
}

async function files(db, guildId) {
  const F = require('./fileStore');
  const u = await F.usage(db), limit = await F.limitMb(guildId);
  const share = limit ? u.bytes / (limit * F.MB) : null;
  return { card: { files: u.files, bytes: u.bytes, limitMb: limit || null, share }, wait: share !== null && share >= 0.8 ? [{ id: 'files-full', level: share >= 1 ? 'error' : 'warn', n: Math.round(share * 100) }] : [] };
}

async function overview(db, guildId, now = Date.now()) {
  const parts = { backup: backup(db, now), imports: imports(db, now), test: testSpace(guildId, now), retention: retention(db), journal: journal(db), files: files(db, guildId) };
  const cards = {}, waiting = [];
  for (const [k, p] of Object.entries(parts)) {
    const r = await p.catch(err => { require('./logger').warn('État des données', { part: k, err: err.message }); return null; });
    cards[k] = r?.card || null; // null: could not be read, and the page says so
    waiting.push(...(r?.wait || []).map(w => ({ ...w, part: k })));
  }
  return { cards, waiting: waiting.sort((a, b) => RANK[a.level] - RANK[b.level]) };
}

module.exports = { overview };
