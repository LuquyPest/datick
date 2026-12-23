// The Kanban board (v16.1): GET /api/tickets/board — each column with its real total and its first tickets,
// with the filters of the list. ?column=<key>&offset=<n>: the next tickets of one column.
// v17: ?group=stage (default: the statuses, then the closed tickets) | assignee | team | priority (open
// tickets only), and a limit per column, told and never enforced: it stops nobody.
const express = require('express');
const router = express.Router();
const { slaStatus } = require('../../../utils/sla');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { hasPerm } = require('./common');
const { ticketListWhere, attachAssignees, LIST_COLS } = require('./list').parts;

const BOARD_STEP = 50, GROUPS = ['stage', 'assignee', 'team', 'priority'], PRIORITIES = ['urgent', 'normal', 'low'], NONE = 'none';
const STAFF = "SELECT user_id, username FROM dashboard_users WHERE role IN ('support', 'fondateur')";
const parse = v => { try { return JSON.parse(v) || {}; } catch { return {}; } };
const limitsOf = async db => parse((await db('SELECT board_limits FROM guild_config WHERE id = 1'))[0]?.board_limits);

// The columns of a grouping: [{ key, label? }] and, for a query on tickets, the column of each ticket
// (« count ») and the condition of one column (« one »)
const SHAPES = {
  async stage(req) {
    const known = (await require('../../../utils/stages').listStages(req.guildDb)).map(s => s.key);
    // A ticket whose own status was deleted stands under « open »
    return {
      columns: [...known, 'closed'].map(key => ({ key })),
      count: ["CASE WHEN status = 'closed' THEN 'closed' WHEN stage IN (?) THEN stage ELSE 'open' END", [known]],
      one: key => (key === 'closed' ? ["status = 'closed'", []] : key === 'open' ? ["status <> 'closed' AND (stage IS NULL OR stage = 'open' OR stage NOT IN (?))", [known]] : ["status <> 'closed' AND stage = ?", [key]]),
    };
  },
  async priority() {
    return {
      columns: PRIORITIES.map(key => ({ key })), open: true, count: ["COALESCE(priority, 'normal')", []],
      one: key => (key === 'normal' ? ["(priority = 'normal' OR priority IS NULL)", []] : ['priority = ?', [key]]),
    };
  },
  async team(req) {
    const teams = await req.guildDb('SELECT id, name FROM teams ORDER BY name'), ids = [0, ...teams.map(t => t.id)];
    return {
      columns: [{ key: NONE }, ...teams.map(t => ({ key: String(t.id), label: t.name }))], open: true,
      count: [`CASE WHEN team_id IN (?) THEN team_id ELSE '${NONE}' END`, [ids]],
      one: key => (key === NONE ? ['(team_id IS NULL OR team_id NOT IN (?))', [ids]] : ['team_id = ?', [Number(key)]]),
    };
  },
  async assignee(req) {
    const staff = await req.guildDb(`${STAFF} ORDER BY username`), me = req.session.user.id;
    return {
      // Me first, then the others; those without a ticket only when asked (« trim » in the route)
      columns: [{ key: NONE }, ...staff.sort((a, b) => (b.user_id === me) - (a.user_id === me)).map(u => ({ key: u.user_id, label: u.username, ...(u.user_id === me ? { me: true } : {}) }))], open: true, people: true,
      one: key => (key === NONE ? ['NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id)', []] : ['EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id AND a.user_id = ?)', [key]]),
    };
  },
};

// Tickets of each column. A ticket with several people counts under each of them.
async function totalsOf(req, shape, w) {
  const where = `${w.whereClause}${shape.open ? " AND status <> 'closed'" : ''}`, out = new Map();
  if (!shape.people) {
    const [expr, values] = shape.count;
    for (const r of await req.guildDb(`SELECT col, COUNT(*) AS n FROM (SELECT ${expr} AS col FROM tickets ${where}) x GROUP BY col`, [...values, ...w.params])) out.set(String(r.col), Number(r.n));
    return out;
  }
  for (const r of await req.guildDb(`SELECT user_id, COUNT(*) AS n FROM ticket_assignees WHERE ticket_id IN (SELECT id FROM tickets ${where}) GROUP BY user_id`, w.params)) out.set(String(r.user_id), Number(r.n));
  const [{ n }] = await req.guildDb(`SELECT COUNT(*) AS n FROM tickets ${where} AND ${shape.one(NONE)[0]}`, w.params);
  return out.set(NONE, Number(n));
}

router.get('/board', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const group = req.query.group === undefined ? 'stage' : String(req.query.group);
    if (!GROUPS.includes(group)) return res.status(400).json({ error: 'Regroupement inconnu' });
    const { status: _s, stage, ...filters } = req.query;
    if (group !== 'stage' && stage) filters.stage = stage;
    const w = await ticketListWhere(req, filters);
    if (w.error) return res.status(400).json({ error: w.error });
    const sort = require('../../../utils/ticketSort').parse(typeof req.query.sort === 'string' ? req.query.sort : '');
    if (sort.error) return res.status(400).json({ error: sort.error });
    const shape = await SHAPES[group](req), only = typeof req.query.column === 'string' ? req.query.column : '';
    const totals = await totalsOf(req, shape, w);
    if (shape.people) { // someone who left the staff with tickets still theirs
      const known = new Set(shape.columns.map(c => c.key)), gone = [...totals.keys()].filter(k => !known.has(k));
      const names = new Map(gone.length ? (await req.guildDb('SELECT user_id, username FROM dashboard_users WHERE user_id IN (?)', [gone])).map(u => [u.user_id, u.username]) : []);
      shape.columns.push(...gone.map(k => ({ key: k, label: names.get(k) || k, gone: true })));
    }
    if (only && !shape.columns.some(c => c.key === only)) return res.status(400).json({ error: 'Statut invalide' });
    const offset = only ? Math.max(0, parseInt(req.query.offset) || 0) : 0;
    // A limit is held against every ticket of the column the person may see, whatever the filters
    const limits = (await limitsOf(req.guildDb))[group] || {};
    const all = Object.keys(limits).length ? await totalsOf(req, shape, await ticketListWhere(req, {})) : null;
    const trim = shape.people && !only && req.query.empty !== '1';
    const shown = shape.columns.filter(c => (only ? c.key === only : !trim || c.key === NONE || c.me || totals.get(c.key) || limits[c.key]));
    const columns = await Promise.all(shown.map(async c => {
      const total = totals.get(c.key) || 0, [sql, values] = shape.one(c.key);
      const rows = total > offset ? await req.guildDb(
        `SELECT ${LIST_COLS} FROM tickets ${w.whereClause}${shape.open ? " AND status <> 'closed'" : ''} AND ${sql} ORDER BY ${require('../../../utils/ticketSort').orderBy(sort.keys)}, id DESC LIMIT ? OFFSET ?`,
        [...w.params, ...values, BOARD_STEP, offset]) : [];
      return { ...c, total, ...(limits[c.key] ? { limit: limits[c.key], all: all.get(c.key) || 0 } : {}), tickets: await attachAssignees(req, rows.map(t => ({ ...t, sla: slaStatus(t, w.slaCfg) }))) };
    }));
    const tt = await require('../../../utils/ticketTypes').typeSettings(req.guildDb);
    res.json({ group, columns, step: BOARD_STEP, types: { enabled: tt.enabled, labels: tt.labels }, ...(trim ? { hidden: shape.columns.length - shown.length } : {}) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PUT /api/tickets/board/limit { group, column, limit } — « limit » null or 0 removes it
router.put('/board/limit', async (req, res) => {
  if (!hasPerm(req, 'manage_settings')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const group = String(req.body?.group || ''), column = String(req.body?.column || ''), limit = Number(req.body?.limit || 0);
    if (!GROUPS.includes(group)) return res.status(400).json({ error: 'Regroupement inconnu' });
    if (!Number.isInteger(limit) || limit < 0 || limit > 999) return res.status(400).json({ error: 'Limite : un nombre entre 1 et 999' });
    const known = (await SHAPES[group](req)).columns.map(c => c.key);
    if (!known.includes(column) || column === 'closed') return res.status(400).json({ error: 'Colonne inconnue' });
    const limits = await limitsOf(req.guildDb), before = limits[group]?.[column] || null;
    // The columns that no longer exist (deleted status, team, person) leave with the change
    const kept = Object.fromEntries(Object.entries({ ...limits[group], [column]: limit }).filter(([k, n]) => n > 0 && known.includes(k)));
    const next = { ...limits, [group]: kept };
    await req.guildDb('UPDATE guild_config SET board_limits = ? WHERE id = 1', [JSON.stringify(next)]);
    if ((limit || null) !== before) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { board_limits: { group, column, from: before, to: limit || null } } });
    res.json({ ok: true, limit: limit || null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
