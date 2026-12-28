// Planned maintenances of the status page (v23.3, conception/v23-statut.md): draft → planned (announced)
// → running → done, or cancelled. They begin and end by themselves (job « status-page »): each step is
// taken by one UPDATE that only one run can win, in the same transaction as the state of the components,
// the history and the notices — a stop at any moment leaves all of it or none, and the next run goes on.
const N = require('./statusNotices');
const S = require('./statusPage');
const { recordEvent } = require('./audit');

const REMIND = [60, 180, 1440, 2880, 10080]; // minutes before the start
const MAX_LENGTH_MS = 30 * 864e5, MAX_AHEAD_MS = 366 * 864e5, MAX_OPEN = 50;
const shape = m => ({ id: m.id, title: m.title, message: m.message || '', startsAt: m.starts_at, endsAt: m.ends_at, status: m.status, componentIds: N.idsOf(m.component_ids), changeId: m.change_id || null,
  tell: !!Number(m.tell), remindMinutes: m.remind_minutes || null, startedAt: m.started_at, endedAt: m.ended_at, endMessage: m.end_message || '', version: Number(m.version), by: m.created_by_tag || null, createdAt: m.created_at });
const event = (q, id, kind, by, detail = null) => q('INSERT INTO status_maintenance_events (maintenance_id, kind, detail, by_tag) VALUES (?, ?, ?, ?)', [id, kind, detail && JSON.stringify(detail), by]);

const get = async (db, id) => { const [m] = await db('SELECT * FROM status_maintenances WHERE id = ?', [id]); return m || null; };
// Drafts, those to come and in progress, then the last ended
async function list(db) {
  return (await db(`(SELECT * FROM status_maintenances WHERE status IN ('draft', 'planned', 'running') ORDER BY starts_at LIMIT 100)
    UNION ALL (SELECT * FROM status_maintenances WHERE status IN ('done', 'cancelled') ORDER BY COALESCE(ended_at, ends_at) DESC LIMIT 20)`)).map(shape);
}

// What was typed → columns. cur: the maintenance being changed
async function parse(db, b, cur = null) {
  const out = {}, has = k => b[k] !== undefined;
  if (!cur || has('title')) {
    out.title = typeof b.title === 'string' ? b.title.replace(/\s+/g, ' ').trim() : '';
    if (!out.title || out.title.length > 120) return { error: 'Titre requis (120 caractères max)' };
  }
  if (has('message')) {
    out.message = typeof b.message === 'string' ? b.message.trim() : '';
    if (out.message.length > 1500) return { error: '1500 caractères au plus' };
  }
  for (const [k, col] of [['startsAt', 'starts_at'], ['endsAt', 'ends_at']]) {
    if (cur && !has(k)) continue;
    const d = typeof b[k] === 'string' && b[k] ? new Date(b[k]) : null;
    if (!d || Number.isNaN(d.getTime())) return { error: 'Choisis le début et la fin' };
    out[col] = new Date(Math.floor(d.getTime() / 1000) * 1000); // the seconds are what the base keeps
  }
  const start = (out.starts_at || cur.starts_at).getTime(), stop = (out.ends_at || cur.ends_at).getTime();
  if (stop <= start) return { error: 'La fin doit suivre le début' };
  if (stop - start > MAX_LENGTH_MS) return { error: '30 jours au plus' };
  if (start - Date.now() > MAX_AHEAD_MS) return { error: 'Un an à l\'avance au plus' };
  if (has('componentIds')) {
    const ids = Array.isArray(b.componentIds) ? [...new Set(b.componentIds.map(Number))] : null;
    const known = (await S.listComponents(db)).map(c => c.id);
    if (!ids || !ids.every(id => known.includes(id))) return { error: 'Composants introuvables' };
    out.component_ids = ids.length ? JSON.stringify(ids) : null;
  }
  if (has('changeId')) {
    out.change_id = b.changeId ? parseInt(b.changeId) || 0 : null;
    if (out.change_id !== null && out.change_id !== cur?.change_id) {
      const [c] = await db('SELECT id FROM changes WHERE id = ?', [out.change_id]);
      if (!c) return { error: 'Changement introuvable', status: 404 };
    }
  }
  if (has('tell')) out.tell = b.tell ? 1 : 0;
  if (has('remindMinutes')) {
    out.remind_minutes = b.remindMinutes ? Number(b.remindMinutes) : null;
    if (out.remind_minutes !== null && !REMIND.includes(out.remind_minutes)) return { error: 'Rappel inconnu' };
  }
  return { value: out };
}

const varsOf = async (db, m, body = m.message) => {
  const names = new Map((await S.listComponents(db)).map(c => [c.id, c.name]));
  return { title: m.title, body: body || '', components: N.idsOf(m.component_ids).map(id => names.get(id)).filter(Boolean), startsAt: m.started_at || m.starts_at, endsAt: m.ended_at || m.ends_at };
};
const queue = async (q, m, kind, dedupe, by, body) => (Number(m.tell) ? N.queue(q, { kind, source: 'maintenance', sourceId: m.id, dedupe: `m${m.id}:${dedupe}`, vars: await varsOf(q, m, body), componentIds: N.idsOf(m.component_ids), by }) : 0);
// The reminder of a start this close was the announcement itself
const remindedNow = m => (m.remind_minutes && new Date(m.starts_at).getTime() - m.remind_minutes * 60000 <= Date.now() ? new Date() : null);

async function insert(db, b, actor) {
  const [{ n }] = await db("SELECT COUNT(*) AS n FROM status_maintenances WHERE status IN ('draft', 'planned', 'running')");
  if (Number(n) >= MAX_OPEN) return { error: `${MAX_OPEN} maintenances à venir au plus` };
  const p = await parse(db, b);
  if (p.error) return p;
  if (b.publish && p.value.ends_at.getTime() <= Date.now()) return { error: 'La fin est déjà passée' };
  const v = { message: '', tell: 1, ...p.value, created_by_tag: S.tagOf(actor) }, cols = Object.keys(v);
  const id = await db.transaction(async q => {
    const r = await q(`INSERT INTO status_maintenances (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map(c => v[c]));
    await event(q, r.insertId, 'created', S.tagOf(actor));
    return r.insertId;
  });
  await recordEvent(db, { actor, action: 'status_maintenance', targetType: 'status_maintenance', targetId: id, details: { title: v.title, what: 'created' } });
  return { ok: true, id };
}

const stale = { error: S.CHANGED, status: 409 };
// Changes it, publishes a draft, prolongs one in progress. version: the one the person read.
// quiet: the subscribers are not told of this change
async function save(db, guildId, id, b, actor) {
  if (!id) {
    const r = await insert(db, b, actor);
    return r.error || !b.publish ? r : save(db, guildId, r.id, { publish: true, version: 1 }, actor);
  }
  const cur = await get(db, id);
  if (!cur) return { error: 'Maintenance introuvable', status: 404 };
  if (Number(b.version) !== Number(cur.version)) return stale;
  if (['done', 'cancelled'].includes(cur.status)) return { error: 'Cette maintenance est terminée', status: 409 };
  const p = await parse(db, b, cur);
  if (p.error) return p;
  const v = p.value, by = S.tagOf(actor), publish = cur.status === 'draft' && b.publish === true;
  const same = (a, c) => (a instanceof Date || c instanceof Date ? new Date(a).getTime() === new Date(c).getTime() : String(a ?? '') === String(c ?? ''));
  const cols = Object.keys(v).filter(c => !same(v[c], cur[c]));
  if (cur.status === 'running' && cols.some(c => !['title', 'message', 'ends_at', 'tell'].includes(c))) return { error: 'Elle a commencé : seuls son texte et sa fin changent encore', status: 409 };
  if (!cols.length && !publish) return { ok: true, id };
  const m = { ...cur, ...v };
  if ((publish || (cur.status !== 'draft' && cols.includes('ends_at'))) && new Date(m.ends_at).getTime() <= Date.now()) return { error: 'La fin est déjà passée' };
  if (cur.status === 'planned' && cols.includes('starts_at') && new Date(m.starts_at).getTime() <= Date.now()) return { error: 'Le début est déjà passé' };
  const set = Object.fromEntries(cols.map(c => [c, v[c]]));
  if (publish) set.status = 'planned';
  if (publish || (cur.status === 'planned' && (cols.includes('starts_at') || cols.includes('remind_minutes')))) set.reminded_at = remindedNow(m);
  const keys = Object.keys(set), told = cols.some(c => ['title', 'message', 'starts_at', 'ends_at', 'component_ids'].includes(c));
  const done = await db.transaction(async q => {
    const r = await q(`UPDATE status_maintenances SET ${keys.map(k => `${k} = ?, `).join('')}version = version + 1 WHERE id = ? AND version = ? AND status = ?`, [...keys.map(k => set[k]), id, cur.version, cur.status]);
    if (!r.affectedRows) return null;
    if (cols.length) await event(q, id, 'edited', by, { fields: cols, ...(cols.includes('starts_at') || cols.includes('ends_at') ? { startsAt: m.starts_at, endsAt: m.ends_at } : {}) });
    if (publish) {
      await event(q, id, 'planned', by);
      // One that begins at once is told by its start alone
      return { sent: new Date(m.starts_at).getTime() <= Date.now() ? 0 : await queue(q, m, 'planned', 'planned', by) };
    }
    return { sent: cur.status !== 'draft' && told && !b.quiet ? await queue(q, m, 'changed', `changed:${Number(cur.version) + 1}`, by) : 0 };
  });
  if (!done) return stale;
  await recordEvent(db, { actor, action: 'status_maintenance', targetType: 'status_maintenance', targetId: id, details: { title: m.title, what: publish ? 'planned' : 'edited' } });
  await advance(db);
  await N.flush(db, guildId).catch(() => null);
  return { ok: true, id, sent: done.sent };
}

// Ended before its hour, or cancelled. message: what the page and the e-mails say of it
async function close(db, guildId, id, { version, message, quiet, cancel = false }, actor) {
  const cur = await get(db, id);
  if (!cur) return { error: 'Maintenance introuvable', status: 404 };
  if (Number(version) !== Number(cur.version)) return stale;
  if (!(cancel ? ['planned', 'running'] : ['running']).includes(cur.status)) return { error: cancel ? 'Seule une maintenance prévue ou en cours s\'annule' : 'Elle n\'est pas en cours', status: 409 };
  const text = typeof message === 'string' ? message.trim().slice(0, 1500) : '', by = S.tagOf(actor), status = cancel ? 'cancelled' : 'done', now = new Date();
  const m = { ...cur, ...(cur.status === 'running' ? { ended_at: now } : {}), ...(quiet ? { tell: 0 } : {}) };
  const done = await db.transaction(async q => {
    const r = await q('UPDATE status_maintenances SET status = ?, ended_at = ?, end_message = ?, version = version + 1 WHERE id = ? AND version = ? AND status = ?', [status, now, text || null, id, cur.version, cur.status]);
    if (!r.affectedRows) return null;
    await S.refresh(q, N.idsOf(cur.component_ids), { source: 'maintenance', sourceId: id, by });
    await event(q, id, status, by);
    return { sent: await queue(q, m, status, 'end', by, text) };
  });
  if (!done) return stale;
  await recordEvent(db, { actor, action: 'status_maintenance', targetType: 'status_maintenance', targetId: id, details: { title: cur.title, what: status } });
  await N.flush(db, guildId).catch(() => null);
  return { ok: true, id, sent: done.sent };
}
async function remove(db, id, version, actor) {
  const cur = await get(db, id);
  if (!cur) return { error: 'Maintenance introuvable', status: 404 };
  const r = await db("DELETE FROM status_maintenances WHERE id = ? AND status = 'draft' AND version = ?", [id, Number(version) || 0]);
  if (!r.affectedRows) return cur.status === 'draft' ? stale : { error: 'Une maintenance annoncée s\'annule, elle ne se supprime pas', status: 409 };
  await recordEvent(db, { actor, action: 'status_maintenance', targetType: 'status_maintenance', targetId: id, details: { title: cur.title, what: 'deleted' } });
  return { ok: true };
}

// ── What happens by itself ──
const STEPS = [
  { from: 'planned', to: 'running', due: 'starts_at', mark: 'started_at', kind: 'started' },
  { from: 'running', to: 'done', due: 'ends_at', mark: 'ended_at', kind: 'done' },
];
async function advance(db, now = new Date()) {
  let steps = 0;
  for (const s of STEPS) {
    for (const m of await db(`SELECT * FROM status_maintenances WHERE status = ? AND ${s.due} <= ? ORDER BY ${s.due}, id`, [s.from, now])) {
      const won = await db.transaction(async q => {
        // The same date and state as read: one changed meanwhile waits for the next run
        const r = await q(`UPDATE status_maintenances SET status = ?, ${s.mark} = ${s.due}, version = version + 1 WHERE id = ? AND status = ? AND ${s.due} <= ?`, [s.to, m.id, s.from, now]);
        if (!r.affectedRows) return false;
        await S.refresh(q, N.idsOf(m.component_ids), { source: 'maintenance', sourceId: m.id });
        await event(q, m.id, s.kind, null);
        await queue(q, m, s.kind, s.to === 'running' ? 'start' : 'end', null, s.to === 'done' ? '' : m.message);
        return true;
      });
      if (won) steps++;
    }
  }
  for (const m of await db("SELECT * FROM status_maintenances WHERE status = 'planned' AND remind_minutes IS NOT NULL AND reminded_at IS NULL AND starts_at > ?", [now])) {
    if (new Date(m.starts_at).getTime() - m.remind_minutes * 60000 > now.getTime()) continue;
    await db.transaction(async q => {
      const r = await q("UPDATE status_maintenances SET reminded_at = ? WHERE id = ? AND status = 'planned' AND reminded_at IS NULL AND version = ?", [now, m.id, m.version]);
      if (r.affectedRows) { await event(q, m.id, 'reminded', null); await queue(q, m, 'reminder', `reminder:${m.version}`, null); steps++; }
    });
  }
  return steps;
}

// The job, every minute: one short look at each space, the rest only where something waits
const RUN_MS = 45000, PER_SPACE = 500;
async function run() {
  const { getTenantDb } = require('./tenantDb'), until = Date.now() + RUN_MS;
  for (const { guild_id } of await require('./guildScan').getActiveGuilds().catch(() => [])) {
    const db = getTenantDb(guild_id);
    try {
      const [w] = await db(`SELECT EXISTS(SELECT 1 FROM status_maintenances WHERE status IN ('planned', 'running')) AS plans, EXISTS(SELECT 1 FROM status_deliveries) AS mails`);
      if (Number(w.plans)) await advance(db);
      if (Number(w.plans) || Number(w.mails)) { await N.tidy(db); await N.flush(db, guild_id, { limit: PER_SPACE, until }); }
    } catch (err) { require('./logger').error('Page de statut', { guildId: guild_id, err: err.message }); }
  }
}

// ── Read before it leaves ── the e-mail, how many people, and what else is planned at that time
async function preview(db, guildId, b, lang) {
  const cur = b.id ? await get(db, parseInt(b.id) || 0) : null;
  if (b.id && !cur) return { error: 'Maintenance introuvable', status: 404 };
  const ending = b.kind === 'done' || b.kind === 'cancelled', p = ending && cur ? { value: {} } : await parse(db, b, cur);
  if (p.error) return p;
  const m = { id: 0, status: 'planned', tell: 1, ...cur, ...p.value };
  if (ending) { Object.assign(m, { status: b.kind, end_message: typeof b.message === 'string' ? b.message.trim().slice(0, 1500) : '' }); if (cur?.status === 'running') m.ended_at = new Date(); }
  else if (m.status === 'draft') m.status = 'planned';
  const begins = m.status === 'planned' && new Date(m.starts_at).getTime() <= Date.now();
  if (begins) m.status = 'running';
  const kind = ending ? b.kind : cur && cur.status !== 'draft' ? 'changed' : begins ? 'started' : 'planned', ids = N.idsOf(m.component_ids);
  const near = ending ? [] : (await list(db)).filter(x => x.id !== m.id && ['planned', 'running'].includes(x.status) && new Date(x.startsAt) < new Date(m.ends_at) && new Date(x.endsAt) > new Date(m.starts_at));
  const { enabled } = await S.settings(db);
  return { ok: true, kind, online: enabled, tell: !!Number(m.tell), subscribers: enabled && Number(m.tell) ? await N.countFor(db, ids) : 0, draft: m,
    mail: N.render({ space: await S.spaceName(db, guildId), guildId }, kind, await varsOf(db, m, ending ? m.end_message : m.message), lang), near: near.map(x => ({ id: x.id, title: x.title, startsAt: x.startsAt, endsAt: x.endsAt })) };
}

module.exports = { REMIND, shape, get, list, save, close, remove, advance, run, preview };
