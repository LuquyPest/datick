// Dashboards (v5.6, conception/v5.md §3.16): personal or shared boards made of widgets — counters,
// a curve of tickets created and closed, a list of tickets, SLA objectives met, satisfaction — each
// with its filters (team, priority, type, organisation, subject, period). Every figure is computed
// for whoever looks at it, through their visibility of the tickets.
// v21.4: a wall screen (utils/wallScreens.js) is a board of another kind: same table, same sharing, same
// versions. A shared board carries its settings only, never a figure.
const { parseJsonField } = require('./jsonField');

const KINDS = ['count', 'chart', 'list', 'sla', 'satisfaction', 'fcr'];
const METRICS = ['open', 'unassigned', 'mine', 'created', 'closed', 'breached', 'waiting'];
const SHARING = ['private', 'team', 'space'];
const MAX_WIDGETS = 24, MAX_BOARDS = 20, MAX_VERSIONS = 20, MAX_TICKETS = 200;
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function cleanWidget(w) {
  if (!w || !KINDS.includes(w.kind)) return { error: 'Bloc inconnu' };
  const f = w.filters && typeof w.filters === 'object' ? w.filters : {};
  const int = v => (v === undefined || v === null || v === '' ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);
  const filters = { team: int(f.team), organization: int(f.organization), priority: ['low', 'normal', 'urgent'].includes(f.priority) ? f.priority : null,
    type: ['incident', 'request'].includes(f.type) ? f.type : null, subject: typeof f.subject === 'string' ? f.subject.slice(0, 100) || null : null,
    days: Math.min(Math.max(int(f.days) || 30, 1), 365) };
  if (Number.isNaN(filters.team) || Number.isNaN(filters.organization)) return { error: 'Filtre invalide' };
  const out = { kind: w.kind, title: text(w.title, 60), filters };
  // Columns taken on the page, 1 to 3; without it, as before (a chart takes two)
  if ([1, 2, 3].includes(Number(w.size))) out.size = Number(w.size);
  if (w.kind === 'count') { if (!METRICS.includes(w.metric)) return { error: 'Compteur inconnu' }; out.metric = w.metric; }
  if (w.kind === 'list') out.limit = Math.min(Math.max(int(w.limit) || 10, 1), 25);
  return { value: out };
}
// What a board and a wall screen have in common: a name, and who sees it
function cleanCommon(input = {}) {
  const name = text(input.name, 60);
  if (!name) return { error: 'Nom du tableau requis' };
  const sharing = SHARING.includes(input.sharing) ? input.sharing : 'private';
  const teamId = sharing === 'team' ? Number(input.teamId) || null : null;
  if (sharing === 'team' && !teamId) return { error: 'Choisis l\'équipe avec qui partager' };
  return { value: { name, description: text(input.description, 200) || null, sharing, teamId } };
}
function cleanBoard(input = {}) {
  const c = cleanCommon(input);
  if (c.error) return c;
  const raw = Array.isArray(input.widgets) ? input.widgets : [];
  if (raw.length > MAX_WIDGETS) return { error: `${MAX_WIDGETS} blocs au plus` };
  const widgets = [];
  for (const w of raw) { const r = cleanWidget(w); if (r.error) return r; widgets.push(r.value); }
  return { value: { ...c.value, widgets } };
}

const shape = (b, me) => ({ id: b.id, name: b.name, description: b.description || null, widgets: parseJsonField(b.widgets, []) || [], sharing: b.sharing, teamId: b.team_id || null,
  ownerId: b.owner_id, ownerName: b.owner_name || null, mine: String(b.owner_id) === String(me), updatedAt: b.updated_at || b.created_at || null,
  ...(b.kind === 'wall' ? { settings: parseJsonField(b.settings, {}) || {} } : {}) });
// Mine, and those shared with the space or one of my teams
async function listBoards(db, userId, kind = 'board') {
  const teams = (await db('SELECT team_id FROM team_members WHERE user_id = ?', [userId])).map(r => r.team_id);
  const rows = await db(`SELECT b.*, u.username AS owner_name FROM dashboards b LEFT JOIN dashboard_users u ON u.user_id = b.owner_id
    WHERE b.kind = ? AND (b.owner_id = ? OR b.sharing = 'space'${teams.length ? " OR (b.sharing = 'team' AND b.team_id IN (?))" : ''}) ORDER BY b.owner_id = ? DESC, b.name, b.id`,
  [kind, userId, ...(teams.length ? [teams] : []), userId]);
  return withIssues(db, rows.map(b => shape(b, userId)), kind);
}
// What its author has to correct: a team or an organisation deleted since, nobody left to share with, and
// for a wall screen, a board it cannot show to those who see the screen. Said to the author only.
async function withIssues(db, boards, kind) {
  if (!boards.some(b => b.mine)) return boards;
  const [teams, orgs, others] = await Promise.all([db('SELECT id FROM teams'), db('SELECT id FROM organizations'), kind === 'wall' ? db("SELECT id, sharing, team_id, owner_id FROM dashboards WHERE kind = 'board'") : []]);
  const T = new Set(teams.map(t => t.id)), O = new Set(orgs.map(o => o.id)), B = new Map(others.map(b => [b.id, b]));
  return boards.map(b => {
    if (!b.mine) return b;
    const issues = [];
    if (b.sharing === 'team' && !T.has(b.teamId)) issues.push({ what: 'shared-team' });
    b.widgets.forEach((w, i) => {
      if (w.filters?.team && !T.has(w.filters.team)) issues.push({ what: 'team', block: i });
      if (w.filters?.organization && !O.has(w.filters.organization)) issues.push({ what: 'organization', block: i });
    });
    (b.settings?.views || []).forEach((v, i) => {
      if (v.team && !T.has(v.team)) issues.push({ what: 'team', view: i });
      if (!v.board) return;
      const seen = B.get(v.board), wide = { private: 0, team: 1, space: 2 };
      if (!seen) issues.push({ what: 'board', view: i });
      else if (wide[seen.sharing] < wide[b.sharing] || (seen.sharing === 'team' && b.sharing === 'team' && seen.team_id !== b.teamId)) issues.push({ what: 'board-hidden', view: i });
    });
    return { ...b, issues };
  });
}

const saved = b => ({ name: b.name, description: b.description || null, widgets: parseJsonField(b.widgets, []) || [], settings: parseJsonField(b.settings, null) });
async function keepVersion(db, id, data, tag) {
  await db('INSERT INTO dashboard_versions (dashboard_id, data, created_by_tag) VALUES (?, ?, ?)', [id, JSON.stringify(data), tag ? String(tag).slice(0, 100) : null]);
  const old = await db('SELECT id FROM dashboard_versions WHERE dashboard_id = ? ORDER BY id DESC LIMIT 1000 OFFSET ?', [id, MAX_VERSIONS]);
  if (old.length) await db('DELETE FROM dashboard_versions WHERE id IN (?)', [old.map(r => r.id)]);
}
const ownBoard = async (db, id, userId, kind) => (await db('SELECT * FROM dashboards WHERE id = ? AND owner_id = ? AND kind = ?', [id, userId, kind]))[0] || null;

// clean: cleanBoard, or the one of the wall screens
async function saveBoard(db, id, input, userId, { isFounder = false, tag = null, kind = 'board', clean = cleanBoard } = {}) {
  const r = clean(input);
  if (r.error) return r;
  const v = { widgets: [], settings: null, ...r.value };
  const old = id ? await ownBoard(db, id, userId, kind) : null;
  if (id && !old) return { error: 'Tableau introuvable (seul son auteur le modifie)', status: 404 };
  if (v.sharing === 'space' && !isFounder && old?.sharing !== 'space') return { error: 'Seuls les fondateurs partagent avec tout le staff', status: 403 };
  const sameTeam = old?.sharing === 'team' && old.team_id === v.teamId;
  if (v.sharing === 'team' && !isFounder && !sameTeam && !(await db('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?', [v.teamId, userId])).length) return { error: 'On ne partage qu\'avec une équipe dont on fait partie' };
  if (v.sharing === 'team' && !(await db('SELECT 1 FROM teams WHERE id = ?', [v.teamId])).length) return { error: 'Équipe introuvable' };
  if (v.settings) {
    // A wall screen turns between boards its author sees
    const mine = new Set((await listBoards(db, userId)).map(b => b.id)), before = new Set((parseJsonField(old?.settings, {})?.views || []).map(x => x.board));
    if (v.settings.views.some(x => x.board && !mine.has(x.board) && !before.has(x.board))) return { error: 'Tableau introuvable dans les vues de l\'écran' };
  }
  const cols = [v.name, v.description, JSON.stringify(v.widgets), v.settings ? JSON.stringify(v.settings) : null, v.sharing, v.teamId];
  const now = { name: v.name, description: v.description, widgets: v.widgets, settings: v.settings };
  if (old) {
    // The first change also keeps what there was before the versions existed
    if (!(await db('SELECT 1 FROM dashboard_versions WHERE dashboard_id = ? LIMIT 1', [id])).length) await keepVersion(db, id, saved(old), tag);
    await db('UPDATE dashboards SET name = ?, description = ?, widgets = ?, settings = ?, sharing = ?, team_id = ?, updated_at = NOW() WHERE id = ?', [...cols, id]);
    if (JSON.stringify(saved(old)) !== JSON.stringify(now)) await keepVersion(db, id, now, tag);
    return { ok: true, id };
  }
  const [n] = await db('SELECT COUNT(*) AS n FROM dashboards WHERE owner_id = ? AND kind = ?', [userId, kind]);
  if (Number(n.n) >= MAX_BOARDS) return { error: `${MAX_BOARDS} tableaux au plus` };
  const made = (await db('INSERT INTO dashboards (name, description, widgets, settings, sharing, team_id, owner_id, kind, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())', [...cols, userId, kind])).insertId;
  await keepVersion(db, made, now, tag);
  return { ok: true, id: made };
}
async function deleteBoard(db, id, userId, kind = 'board') {
  const r = await db('DELETE FROM dashboards WHERE id = ? AND owner_id = ? AND kind = ?', [id, userId, kind]);
  return r.affectedRows ? { ok: true } : { error: 'Tableau introuvable (seul son auteur le supprime)', status: 404 };
}
// The versions of a board, for its author; taking one back changes its content, never who sees it
async function listVersions(db, id, userId, kind = 'board') {
  if (!await ownBoard(db, id, userId, kind)) return { error: 'Tableau introuvable', status: 404 };
  return { versions: (await db('SELECT id, data, created_by_tag, created_at FROM dashboard_versions WHERE dashboard_id = ? ORDER BY id DESC', [id]))
    .map(r => ({ id: r.id, by: r.created_by_tag || null, at: r.created_at, ...parseJsonField(r.data, {}) })) };
}

// ── Data of one widget, for the viewer (vis: their visibility filter on tickets `t`) ──
function where(f, vis) {
  const parts = [vis.sql], params = [...vis.params];
  if (f.team) { parts.push('t.team_id = ?'); params.push(f.team); }
  if (f.organization) { parts.push('(t.organization_id = ? OR t.organization_id IN (SELECT id FROM organizations WHERE parent_id = ?))'); params.push(f.organization, f.organization); }
  if (f.priority) { parts.push('t.priority = ?'); params.push(f.priority); }
  if (f.type) { parts.push("COALESCE(t.ticket_type, 'request') = ?"); params.push(f.type); }
  if (f.subject) { parts.push("(t.subject = ? OR t.subject LIKE CONCAT(?, ' › %'))"); params.push(f.subject, f.subject); }
  return { sql: parts.join(' AND '), params };
}
// The condition of a counter
function counted(metric, userId, since) {
  return {
    open: ["t.status = 'open'", []], unassigned: ["t.status = 'open' AND NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id)", []],
    mine: ["t.status = 'open' AND EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id AND a.user_id = ?)", [userId]],
    created: ['t.created_at >= ?', [since]], closed: ["t.status = 'closed' AND t.closed_at >= ?", [since]],
    breached: [require('./slaPolicies').OBJECTIVE_BREACHED_SQL.replace(/\b(status|first_response_at|tto_due_at|resolved_at|sla_paused_at|ttr_due_at|nrt_due_at|ola_due_at)\b/g, 't.$1'), []],
    waiting: ["t.status = 'open' AND t.stage = 'waiting'", []],
  }[metric];
}
// v21.4: the tickets a counter counts, through the same filter as the counter
async function ticketsBehind(db, w, { userId, vis }) {
  const c = cleanWidget(w);
  if (c.error) return c;
  if (c.value.kind !== 'count') return { error: 'Ce bloc ne compte pas de tickets' };
  const f = c.value.filters, wh = where(f, vis), [sql, params] = counted(c.value.metric, userId, new Date(Date.now() - f.days * 864e5));
  const [n] = await db(`SELECT COUNT(*) AS n FROM tickets t WHERE ${wh.sql} AND ${sql}`, [...wh.params, ...params]);
  const tickets = await db(`SELECT t.id, t.subject, t.owner_tag, t.status, t.created_at,
      (SELECT GROUP_CONCAT(u.username ORDER BY u.username SEPARATOR ', ') FROM ticket_assignees a JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = t.id) AS assignees
    FROM tickets t WHERE ${wh.sql} AND ${sql} ORDER BY t.created_at DESC, t.id DESC LIMIT ?`, [...wh.params, ...params, MAX_TICKETS]);
  return { value: { total: Number(n.n), tickets } };
}
async function widgetData(db, w, { userId, vis }) {
  const c = cleanWidget(w);
  if (c.error) return c;
  const x = c.value, f = x.filters, wh = where(f, vis);
  const since = new Date(Date.now() - f.days * 864e5);
  if (x.kind === 'count') {
    const extra = counted(x.metric, userId, since);
    const [r] = await db(`SELECT COUNT(*) AS n FROM tickets t WHERE ${wh.sql} AND ${extra[0]}`, [...wh.params, ...extra[1]]);
    return { value: { kind: 'count', metric: x.metric, count: Number(r.n) } };
  }
  if (x.kind === 'chart') {
    const created = await db(`SELECT DATE(t.created_at) AS d, COUNT(*) AS n FROM tickets t WHERE ${wh.sql} AND t.created_at >= ? GROUP BY DATE(t.created_at)`, [...wh.params, since]);
    const closed = await db(`SELECT DATE(t.closed_at) AS d, COUNT(*) AS n FROM tickets t WHERE ${wh.sql} AND t.closed_at >= ? GROUP BY DATE(t.closed_at)`, [...wh.params, since]);
    const key = d => new Date(d).toISOString().slice(0, 10);
    const cm = new Map(created.map(r => [key(r.d), Number(r.n)])), xm = new Map(closed.map(r => [key(r.d), Number(r.n)]));
    const days = [];
    for (let i = f.days - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); days.push({ day: d, created: cm.get(d) || 0, closed: xm.get(d) || 0 }); }
    return { value: { kind: 'chart', days } };
  }
  if (x.kind === 'list') {
    const rows = await db(`SELECT t.id, t.subject, t.priority, t.stage, t.created_at, t.owner_tag FROM tickets t WHERE ${wh.sql} AND t.status = 'open' ORDER BY t.priority = 'urgent' DESC, t.created_at ASC LIMIT ?`, [...wh.params, x.limit]);
    return { value: { kind: 'list', tickets: rows } };
  }
  if (x.kind === 'sla') {
    const [r] = await db(`SELECT SUM(t.tto_due_at IS NOT NULL AND t.first_response_at IS NOT NULL) AS tto_n, SUM(t.first_response_at IS NOT NULL AND t.first_response_at <= t.tto_due_at) AS tto_ok,
        SUM(t.ttr_due_at IS NOT NULL AND COALESCE(t.resolved_at, t.closed_at) IS NOT NULL) AS ttr_n, SUM(COALESCE(t.resolved_at, t.closed_at) <= t.ttr_due_at) AS ttr_ok
      FROM tickets t WHERE ${wh.sql} AND t.created_at >= ? AND t.sla_policy_id IS NOT NULL`, [...wh.params, since]);
    const pct = (ok, n) => (Number(n) ? Math.round(Number(ok) / Number(n) * 100) : null);
    return { value: { kind: 'sla', ttoPct: pct(r.tto_ok, r.tto_n), ttrPct: pct(r.ttr_ok, r.ttr_n), tickets: Number(r.tto_n || 0) } };
  }
  if (x.kind === 'fcr') {
    // First contact resolution of the tickets closed over the period (utils/fcr.js, v7)
    const rows = await db(`SELECT t.id, t.status FROM tickets t WHERE ${wh.sql} AND t.status = 'closed' AND t.closed_at >= ? AND t.merged_into IS NULL LIMIT 20000`, [...wh.params, since]);
    const r = await require('./fcr').rate(db, rows);
    return { value: { kind: 'fcr', pct: r.pct, first: r.first, answered: r.answered } };
  }
  const [s] = await db(`SELECT COUNT(*) AS n, AVG(r.rating) AS avg, SUM(r.rating >= 4) AS good FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id WHERE ${wh.sql} AND r.rated_at >= ?`, [...wh.params, since]);
  const dist = await db(`SELECT r.rating, COUNT(*) AS n FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id WHERE ${wh.sql} AND r.rated_at >= ? GROUP BY r.rating`, [...wh.params, since]);
  return { value: { kind: 'satisfaction', count: Number(s.n), average: s.avg === null ? null : Math.round(Number(s.avg) * 10) / 10, goodPct: Number(s.n) ? Math.round(Number(s.good) / Number(s.n) * 100) : null,
    distribution: [1, 2, 3, 4, 5].map(n => Number(dist.find(d => Number(d.rating) === n)?.n || 0)) } };
}

module.exports = { KINDS, METRICS, cleanWidget, cleanBoard, cleanCommon, listBoards, saveBoard, deleteBoard, listVersions, widgetData, ticketsBehind };
