// v19.5: what goes with a ticket, an incident, a problem, a change or a release, and their common history.
// A chain: incident → problem → change → release. From a record the chain is followed both ways, never
// back: what is linked to it directly, then through those (« via »).
const { parseJsonField } = require('./jsonField');
const { visibilityFilter } = require('./gradePermissions');

const RANK = { incident: 0, problem: 1, change: 2, release: 3 };
const TYPES = [...Object.keys(RANK), 'meeting'];
const RELATIONS = ['problem', 'cause', 'fix']; // incident_links.kind
const MAX_NODES = 100;

// Who reads: which modules are on, what this person may see of the incidents
async function reader(req) {
  const db = req.guildDb, perms = req.userPermissions || await require('./gradePermissions').getUserPermissions(req.session.user.id, db);
  const [c] = await db('SELECT problems_enabled, changes_enabled FROM guild_config WHERE id = 1');
  const has = p => !!req.userIsFondateur || perms.has(p);
  return { userId: String(req.session.user.id), founder: !!req.userIsFondateur, manage: has('manage_settings'), write: has('reply_ticket'), incidents: has('view_tickets'),
    problems: Number(c?.problems_enabled) === 1, changes: Number(c?.changes_enabled) === 1, vis: await visibilityFilter(req, 't.visibility_grade_id') };
}
const reads = (who, type) => (type === 'incident' ? who.incidents : type === 'problem' ? who.problems : who.changes);

// The review of an incident names a problem: seen with the review itself
const REVIEW = who => (who.manage ? '' : 'AND r.published_at IS NOT NULL');
// Direct links of one record → [{ type, id, relation: cause | fix | review (written there alone) | null }]
async function direct(db, type, id, who) {
  const q = async (to, sql, params) => (reads(who, to) ? (await db(sql, params)).map(r => ({ type: to, id: r.id, relation: r.relation || null })) : []);
  if (type === 'incident') return (await Promise.all([
    q('problem', `SELECT target_id AS id, NULL AS relation FROM incident_links WHERE incident_id = ? AND kind = 'problem' UNION ALL SELECT r.problem_id, 'review' FROM incident_reviews r WHERE r.incident_id = ? AND r.problem_id IS NOT NULL ${REVIEW(who)} ORDER BY relation IS NOT NULL`, [id, id]),
    q('change', "SELECT target_id AS id, kind AS relation FROM incident_links WHERE incident_id = ? AND kind IN ('cause', 'fix')", [id])])).flat();
  if (type === 'problem') return (await Promise.all([
    q('incident', `SELECT incident_id AS id, NULL AS relation FROM incident_links WHERE kind = 'problem' AND target_id = ? UNION ALL SELECT r.incident_id, 'review' FROM incident_reviews r WHERE r.problem_id = ? ${REVIEW(who)} ORDER BY relation IS NOT NULL`, [id, id]),
    q('change', "SELECT change_id AS id FROM change_links WHERE kind = 'problem' AND target_id = ?", [id])])).flat();
  if (type === 'change') return (await Promise.all([
    q('incident', "SELECT incident_id AS id, kind AS relation FROM incident_links WHERE kind IN ('cause', 'fix') AND target_id = ?", [id]),
    q('problem', "SELECT target_id AS id FROM change_links WHERE kind = 'problem' AND change_id = ?", [id]),
    q('release', 'SELECT release_id AS id FROM release_changes WHERE change_id = ?', [id])])).flat();
  if (type === 'release') return q('change', 'SELECT change_id AS id FROM release_changes WHERE release_id = ?', [id]);
  return q('change', 'SELECT change_id AS id FROM cab_agenda WHERE meeting_id = ?', [id]); // meeting
}

const TABLES = { incident: ['incidents', "IF(x.resolved_at IS NULL, x.state, 'resolved')"], problem: ['problems', 'x.status'], change: ['changes', 'x.status'], release: ['releases', 'x.status'], meeting: ['cab_meetings', 'x.status'] };
async function titles(db, type, ids) {
  if (!ids.length) return new Map();
  const [table, status] = TABLES[type];
  return new Map((await db(`SELECT x.id, x.title, ${status} AS status FROM ${table} x WHERE x.id IN (?)`, [ids])).map(r => [r.id, { title: r.title, status: r.status }]));
}

const TICKETS = { incident: 'SELECT ticket_id AS id FROM incident_tickets WHERE incident_id = ?', problem: 'SELECT ticket_id AS id FROM problem_tickets WHERE problem_id = ?', change: "SELECT target_id AS id FROM change_links WHERE kind = 'ticket' AND change_id = ?" };
async function ticketsOf(db, type, id, who) {
  if (!TICKETS[type]) return null;
  const from = `FROM (${TICKETS[type]}) l JOIN tickets t ON t.id = l.id AND t.deleted_at IS NULL`;
  const [all] = await db(`SELECT COUNT(*) AS n, COALESCE(SUM(t.status = 'open'), 0) AS open ${from}`, [id]);
  const list = await db(`SELECT t.id, t.subject, t.status ${from} WHERE ${who.vis.sql} ORDER BY t.status = 'open' DESC, t.id DESC LIMIT 5`, [id, ...who.vis.params]);
  return { total: Number(all.n), open: Number(all.open), list };
}

// The chain around a record. → { incidents, problems, changes, releases: [{ id, title, status, relation, via }], tickets }
async function related(db, type, id, who) {
  const seen = new Map([[`${type}:${id}`, null]]), found = [];
  let turn = (await direct(db, type, id, who)).map(x => ({ ...x, dir: Math.sign(RANK[x.type] - (RANK[type] ?? RANK.release + 1)), via: null }));
  while (turn.length && found.length < MAX_NODES) {
    const next = [];
    for (const x of turn) {
      const key = `${x.type}:${x.id}`;
      if (seen.has(key) || found.length >= MAX_NODES) continue;
      seen.set(key, x); found.push(x);
      for (const y of await direct(db, x.type, x.id, who)) if (Math.sign(RANK[y.type] - RANK[x.type]) === x.dir) next.push({ ...y, dir: x.dir, via: { type: x.type, id: x.id } });
    }
    turn = next;
  }
  const names = {};
  for (const t of Object.keys(RANK)) names[t] = await titles(db, t, found.filter(x => x.type === t).map(x => x.id));
  const of = t => found.filter(x => x.type === t && names[t].has(x.id)).map(x => ({ id: x.id, ...names[t].get(x.id), relation: x.relation, via: x.via && { ...x.via, title: names[x.via.type].get(x.via.id)?.title || '' } }));
  return { incidents: of('incident'), problems: of('problem'), changes: of('change'), releases: of('release'), tickets: await ticketsOf(db, type, id, who) };
}

// ── Links of an incident (utils/incidents.js keeps its timeline) ──
async function linkIncident(db, incidentId, relation, targetId, actor) {
  if (!RELATIONS.includes(relation)) return { error: 'Lien inconnu' };
  const type = relation === 'problem' ? 'problem' : 'change', target = (await titles(db, type, [targetId])).get(targetId);
  if (!target) return { error: type === 'problem' ? 'Problème introuvable' : 'Changement introuvable', status: 404 };
  const r = await db('INSERT IGNORE INTO incident_links (incident_id, kind, target_id) VALUES (?, ?, ?)', [incidentId, relation, targetId]);
  if (r.affectedRows) await require('./incidents').addEvent(db, incidentId, { kind: 'record_linked', message: target.title, propagated: { type, relation, id: targetId }, actor });
  return { ok: true, added: !!r.affectedRows };
}
async function unlinkIncident(db, incidentId, relation, targetId, actor) {
  const r = await db('DELETE FROM incident_links WHERE incident_id = ? AND kind = ? AND target_id = ?', [incidentId, relation, targetId]);
  if (!r.affectedRows) return { error: 'Ce lien n\'existe pas', status: 404 };
  const type = relation === 'problem' ? 'problem' : 'change', target = (await titles(db, type, [targetId])).get(targetId);
  await require('./incidents').addEvent(db, incidentId, { kind: 'record_unlinked', message: target?.title || null, propagated: { type, relation, id: targetId }, actor });
  return { ok: true };
}

// ── Common history ──
// Who did what, in words anyone reading the records may see: never a ticket, a requester, nor what a draft
// review holds. From the journal of the space, and from the timeline of the incidents.
const LOGGED = ['problem_create', 'problem_update', 'problem_resolve', 'change_create', 'change_update', 'change_status', 'change_approval', 'change_link', 'release_create', 'release_update', 'release_status', 'release_change_add', 'cab_meeting', 'cab_decision'];
const TARGET = { problem: 'problem', change: 'change', release: 'release', meeting: 'cab_meeting' };
const TYPE_OF = Object.fromEntries(Object.entries(TARGET).map(([k, v]) => [v, k]));
const KEPT = ['opened', 'state', 'update', 'edited', 'role', 'resolved', 'record_linked', 'record_unlinked'];
const MAX = 300;
function safe(action, d) {
  if (['change_status', 'release_status'].includes(action)) return { from: d.from || null, to: d.to || d.status || null, release: d.release || null, meeting: d.cab || null };
  if (['change_approval', 'cab_decision'].includes(action)) return { decision: d.decision, note: action === 'cab_decision' ? d.note || null : null };
  if (action === 'cab_meeting') return { to: d.status || null };
  if (action === 'change_link') return d.kind === 'problem' ? { problem: d.id } : { ticket: true };
  if (action === 'release_change_add') return { change: d.change };
  if (d.approverAdded || d.approverRemoved) return { fields: ['approvers'] };
  if (Array.isArray(d.fields)) return { fields: d.fields.map(String) };
  return {};
}
// targets: [{ type, id }], or null for the whole space · type: one kind only
async function history(db, who, { targets = null, type = null, limit = 60 } = {}) {
  const n = Math.min(MAX, Math.max(1, limit)), out = [];
  const wanted = Object.keys(TARGET).filter(t => reads(who, t) && (!type || t === type));
  const pick = t => targets.filter(x => x.type === t).map(x => String(x.id));
  const scope = targets ? wanted.map(t => [TARGET[t], pick(t)]).filter(([, l]) => l.length) : wanted.map(t => [TARGET[t], null]);
  if (scope.length) {
    const rows = await db(`SELECT id, actor_tag, action, target_type, target_id, details, created_at FROM audit_log WHERE action IN (?) AND (${scope.map(([, l]) => `(target_type = ?${l ? ' AND target_id IN (?)' : ''})`).join(' OR ')}) ORDER BY id DESC LIMIT ?`,
      [LOGGED, ...scope.flatMap(([t, l]) => (l ? [t, l] : [t])), n]);
    for (const r of rows) out.push({ id: `a${r.id}`, at: r.created_at, actor: r.actor_tag, type: TYPE_OF[r.target_type], objectId: Number(r.target_id), action: r.action, detail: safe(r.action, parseJsonField(r.details, null) || {}) });
  }
  const incidents = targets ? pick('incident') : null;
  if (reads(who, 'incident') && (!type || type === 'incident') && (!incidents || incidents.length)) {
    const rows = await db(`SELECT id, incident_id, kind, state, message, propagated, author_tag, created_at FROM incident_updates WHERE kind IN (?) ${incidents ? 'AND incident_id IN (?)' : ''} ORDER BY id DESC LIMIT ?`, [KEPT, ...(incidents ? [incidents] : []), n]);
    for (const r of rows) {
      const p = parseJsonField(r.propagated, null) || {};
      if (p.type && !reads(who, p.type)) continue;
      out.push({ id: `i${r.id}`, at: r.created_at, actor: r.author_tag, type: 'incident', objectId: r.incident_id, action: `incident_${r.kind}`,
        detail: { ...(r.state ? { to: r.state } : {}), ...(['update', 'resolved', 'record_linked', 'record_unlinked'].includes(r.kind) ? { text: r.message } : {}), ...(r.kind === 'role' ? { role: p.role, name: p.name } : {}), ...(p.type ? { linked: { type: p.type, id: p.id, relation: p.relation } } : {}) } });
    }
  }
  out.sort((a, b) => new Date(b.at) - new Date(a.at));
  const list = out.slice(0, n);
  for (const t of TYPES) {
    const names = await titles(db, t, [...new Set(list.filter(x => x.type === t).map(x => x.objectId))]);
    for (const x of list) if (x.type === t) x.title = names.get(x.objectId)?.title || null;
  }
  return { events: list.filter(x => x.title), more: out.length > n && n < MAX };
}

module.exports = { TYPES, RELATIONS, reader, reads, direct, titles, related, linkIncident, unlinkIncident, history };
