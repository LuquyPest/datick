// Collisions on a ticket (v12). Two people — or a person and a rule — changing the same field at the
// same moment used to overwrite each other without a word.
//
// Fields: a page sends « expected », the value it shows, with each change. The change is made only if
// the ticket still holds that value; otherwise 409 with the current value and who acted last on the
// ticket, and nothing is written. The check and the write run under a short lock per ticket (Redis,
// released when the response ends, 10 s at most), so two requests cannot both pass the check.
// Without « expected » (API, scripts, older pages) nothing changes.
//
// Replies: a page sends « since », the last message it shows. When public messages arrived after it
// (the requester, or a colleague's reply) and the person did not confirm (« force »), 409 with those
// messages. The page already warns from the live updates; this check holds when one was missed. It
// runs under the same lock as the fields (v12, ROADMAP 4.2: two replies at the same moment).
const crypto = require('crypto');

// Field name in the request → column of tickets (fixed list: never a column from the request)
const COLUMNS = { priority: 'priority', subject: 'subject', team: 'team_id', type: 'ticket_type', stage: 'stage', visibility: 'visibility_grade_id' };
// v21: what a ticket carries several of: the whole list shown is expected, since each change was chosen from it
const LISTS = {
  tags: (db, ticket) => db('SELECT t.id, t.name, t.color FROM ticket_tag_assignments a JOIN ticket_tags t ON t.id = a.tag_id WHERE a.ticket_id = ? ORDER BY t.name, t.id', [ticket.id]),
  // As the page shows them: those of the subject are not chosen on the ticket
  skills: async (db, ticket) => (await require('./skills').ofTicket(db, ticket)).filter(x => x.from === 'ticket'),
  assignees: (db, ticket) => db('SELECT a.user_id AS id, u.username AS name FROM ticket_assignees a LEFT JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = ? ORDER BY a.assigned_at', [ticket.id]), // v22.4
};
const LIST_CHANGED = { tags: 'Les tags ont été modifiés entre-temps', skills: 'Les compétences ont été modifiées entre-temps', assignees: 'Les personnes de ce ticket ont changé entre-temps' };
const LOCK_MS = 10000;
const WAIT_MS = 3000;
const PUBLIC_SOURCES = ['user', 'reply', 'scheduled', 'discord'];

const norm = v => (v === undefined || v === null || v === '' ? null : String(v));

async function lockTicket(guildId, ticketId) {
  const { getRedis } = require('./redis');
  const key = `lock:tedit:${guildId}:${ticketId}`;
  const token = crypto.randomBytes(8).toString('hex');
  const end = Date.now() + WAIT_MS;
  while (!(await getRedis().set(key, token, 'PX', LOCK_MS, 'NX'))) {
    if (Date.now() > end) return null;
    await new Promise(r => setTimeout(r, 50));
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    // Only our own lock (it may have expired and been taken by another request meanwhile)
    if ((await getRedis().get(key).catch(() => null)) === token) await getRedis().del(key).catch(() => null);
  };
}

// Who acted last on the ticket, from its log
async function lastActor(db, ticketId) {
  const [ev] = await db('SELECT actor_tag, created_at FROM audit_log WHERE ticket_id = ? ORDER BY id DESC LIMIT 1', [ticketId]).catch(() => []);
  return { by: ev?.actor_tag || null, at: ev?.created_at || null };
}

// Before changing `field` of `ticket`. → true to go on, false when the answer was sent (409).
// With « expected », the lock is held until the response ends.
async function claimField(req, res, ticket, field) {
  const body = req.body || {};
  if (!Object.prototype.hasOwnProperty.call(body, 'expected')) return true;
  const column = COLUMNS[field];
  if (!column) throw new Error(`Champ inconnu : ${field}`);
  const release = await lockTicket(req.guildId, ticket.id);
  if (!release) {
    res.status(409).json({ error: 'Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', conflict: { field, busy: true } });
    return false;
  }
  res.once('close', () => { release(); });
  const [row] = await req.guildDb(`SELECT ${column} AS v FROM tickets WHERE id = ?`, [ticket.id]);
  if (norm(row?.v) === norm(body.expected)) return true;
  await release();
  const who = await lastActor(req.guildDb, ticket.id);
  res.status(409).json({ error: 'Ce champ a été modifié entre-temps', conflict: { field, current: row?.v ?? null, ...who } });
  return false;
}

// v12.3: the same for custom fields, several at once — expected: { fieldId: value shown }
async function claimFields(req, res, ticket, fieldIds) {
  const expected = req.body?.expected;
  if (!expected || typeof expected !== 'object' || Array.isArray(expected) || !fieldIds.length) return true;
  const release = await lockTicket(req.guildId, ticket.id);
  if (!release) {
    res.status(409).json({ error: 'Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', conflict: { field: 'fields', busy: true } });
    return false;
  }
  res.once('close', () => { release(); });
  const rows = await req.guildDb('SELECT f.id, f.label, v.value FROM ticket_fields f LEFT JOIN ticket_field_values v ON v.field_id = f.id AND v.ticket_id = ? WHERE f.id IN (?)', [ticket.id, fieldIds]);
  const changed = rows.filter(r => Object.hasOwn(expected, String(r.id)) && norm(r.value) !== norm(expected[r.id]));
  if (!changed.length) return true;
  await release();
  res.status(409).json({ error: 'Un champ a été modifié entre-temps', conflict: { field: 'fields', items: changed.map(r => ({ id: r.id, label: r.label, current: r.value ?? '' })), ...(await lastActor(req.guildDb, ticket.id)) } });
  return false;
}

// v21: a list of the ticket (LISTS) — expected: the ids shown, in any order. 409 with the list as it is now
async function claimList(req, res, ticket, list) {
  const expected = req.body?.expected;
  if (!Array.isArray(expected)) return true;
  if (!LISTS[list]) throw new Error(`Liste inconnue : ${list}`);
  const release = await lockTicket(req.guildId, ticket.id);
  if (!release) {
    res.status(409).json({ error: 'Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', conflict: { field: list, busy: true } });
    return false;
  }
  res.once('close', () => { release(); });
  const current = await LISTS[list](req.guildDb, ticket);
  const key = ids => [...new Set(ids.map(String))].sort().join();
  if (key(current.map(r => r.id)) === key(expected)) return true;
  await release();
  res.status(409).json({ error: LIST_CHANGED[list], conflict: { field: list, current, ...(await lastActor(req.guildDb, ticket.id)) } });
  return false;
}

// v21.5.1: urgency, impact and the level change together (one is computed from the two others), so the four values
// shown are expected — expected: { urgency, impact, level, forced }. `ticket` takes the values read under the lock:
// the new level is computed from them, not from those read before
async function claimMatrix(req, res, ticket) {
  const expected = req.body?.expected;
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) return true;
  const release = await lockTicket(req.guildId, ticket.id);
  if (!release) {
    res.status(409).json({ error: 'Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', conflict: { field: 'matrix', busy: true } });
    return false;
  }
  res.once('close', () => { release(); });
  const [row] = await req.guildDb('SELECT urgency, impact, priority_level, priority_forced, priority FROM tickets WHERE id = ?', [ticket.id]);
  const current = { urgency: row?.urgency ?? null, impact: row?.impact ?? null, level: row?.priority_level ?? null, forced: !!row?.priority_forced };
  if (['urgency', 'impact', 'level'].every(k => norm(current[k]) === norm(expected[k])) && current.forced === !!expected.forced) { Object.assign(ticket, row); return true; }
  await release();
  res.status(409).json({ error: 'La priorité a été modifiée entre-temps', conflict: { field: 'matrix', current, ...(await lastActor(req.guildDb, ticket.id)) } });
  return false;
}

// Before sending a reply. → true to go on, false when the answer was sent (409).
async function checkReply(req, res, ticket) {
  const body = req.body || {};
  const since = Number(body.since);
  const force = body.force === true || body.force === 'true';
  if (!Number.isInteger(since) || since < 0 || force) return true;
  // v12 (ROADMAP 4.2): under the ticket's lock until the response ends, so two people answering at
  // the same moment do not both pass: the second one sees the first one's reply and is told
  const release = await lockTicket(req.guildId, ticket.id);
  if (!release) {
    res.status(409).json({ error: 'Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', conflict: { field: 'reply', busy: true } });
    return false;
  }
  res.once('close', () => { release(); });
  const rows = await req.guildDb(
    `SELECT id, author_tag, source, LEFT(content, 160) AS excerpt, created_at FROM ticket_notes
     WHERE ticket_id = ? AND id > ? AND source IN (?) AND author_id <> ? ORDER BY id ASC LIMIT 5`,
    [ticket.id, since, PUBLIC_SOURCES, String(req.session.user.id)]);
  if (!rows.length) return true;
  await release();
  res.status(409).json({ error: 'De nouveaux messages sont arrivés pendant que tu écrivais', conflict: { field: 'reply', notes: rows } });
  return false;
}

module.exports = { claimField, claimFields, claimList, claimMatrix, checkReply, lockTicket, COLUMNS };
