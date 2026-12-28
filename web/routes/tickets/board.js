// The Kanban board (v16.1): GET /api/tickets/board — each column with its real total and its first tickets,
// with the filters of the list. ?column=<key>&offset=<n>: the next tickets of one column.
// v17: ?group=stage (default: the statuses, then the closed tickets) | assignee | team | priority (open
// tickets only), and a limit per column, told and never enforced: it stops nobody.
// v22.4: ?rows=assignee | team | priority | organization cuts the columns into lines (open tickets only), each
// cell with its total and its first tickets; ?row=<key>&column=<key>&offset=<n>: the next ones of a cell.
// Each ticket says since when it is in its column, when that is known. ?tags=1 adds its tags.
const express = require('express');
const router = express.Router();
const { slaStatus } = require('../../../utils/sla');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { hasPerm } = require('./common');
const { ticketListWhere, attachAssignees, LIST_COLS } = require('./list').parts;

const ROWS = ['assignee', 'team', 'priority', 'organization'], CELL_STEP = 10, ROW_STEP = 30;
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

// Since when a ticket is in its column (v22.4): a priority has no date of its own
const sinceOf = (group, key, given) => t => (t.status === 'closed' ? t.closed_at : group === 'stage' ? t.stage_changed_at || t.created_at : group === 'team' ? (key === NONE ? null : t.team_since) : group === 'assignee' ? given?.get(`${t.id}:${key}`) || null : null);
const givenOn = async (req, group, ids) => (group === 'assignee' && ids.length ? new Map((await req.guildDb('SELECT ticket_id, user_id, assigned_at FROM ticket_assignees WHERE ticket_id IN (?)', [ids])).map(a => [`${a.ticket_id}:${a.user_id}`, a.assigned_at])) : null);
async function withTags(req, tickets) {
  if (req.query.tags !== '1' || !tickets.length) return tickets;
  const by = new Map();
  for (const t of await req.guildDb('SELECT a.ticket_id, t.id, t.name, t.color FROM ticket_tag_assignments a JOIN ticket_tags t ON t.id = a.tag_id WHERE a.ticket_id IN (?) ORDER BY t.name', [tickets.map(t => t.id)])) { if (!by.has(t.ticket_id)) by.set(t.ticket_id, []); by.get(t.ticket_id).push({ id: t.id, name: t.name, color: t.color }); }
  return tickets.map(t => ({ ...t, tags: by.get(t.id) || [] }));
}

// ── Lines (v22.4) ──
// The keys of a ticket for a grouping, from its light row: several for several people
const keysOf = (kind, t, { known, people }) => (kind === 'stage' ? [known.has(t.stage) ? t.stage : 'open'] : kind === 'priority' ? [t.priority || 'normal'] : kind === 'organization' ? [t.organization_id ? String(t.organization_id) : NONE]
  : kind === 'team' ? [t.team_id && known.has(String(t.team_id)) ? String(t.team_id) : NONE] : people.get(t.id) || [NONE]);
async function rowsBoard(req, res, { group, shape, w, sort, limits, all, types }) {
  const kind = req.query.rows, me = req.session.user.id, order = require('../../../utils/ticketSort').orderBy(sort.keys);
  // Every open ticket, its keys only, in the order of the board: the cells are counted and cut from it
  const light = await req.guildDb(`SELECT id, stage, priority, team_id, organization_id FROM tickets ${w.whereClause} AND status <> 'closed' ORDER BY ${order}, id DESC`, w.params);
  const people = new Map(), columns = shape.columns.filter(c => c.key !== 'closed');
  if ([group, kind].includes('assignee') && light.length) for (const a of await req.guildDb('SELECT ticket_id, user_id FROM ticket_assignees WHERE ticket_id IN (?) ORDER BY assigned_at', [light.map(t => t.id)])) { if (!people.has(a.ticket_id)) people.set(a.ticket_id, []); people.get(a.ticket_id).push(String(a.user_id)); }
  const teams = kind === 'team' || group === 'team' ? await req.guildDb('SELECT id, name FROM teams') : [];
  const known = k => ({ people, known: new Set(k === 'stage' ? columns.map(c => c.key) : teams.map(t => String(t.id))) }), inCol = known(group), inRow = known(kind);
  const cells = new Map(), colTotals = new Map(), rowTotals = new Map(), plus = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const t of light) {
    const cs = keysOf(group, t, inCol), rs = keysOf(kind, t, inRow);
    cs.forEach(c => plus(colTotals, c)); rs.forEach(r => plus(rowTotals, r));
    for (const r of rs) for (const c of cs) { const k = JSON.stringify([r, c]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t.id); }
  }
  const full = async (list, step, offset = 0) => {
    const picked = [...new Set(list.flatMap(x => x.ids.slice(offset, offset + step)))], given = await givenOn(req, group, picked);
    const rows = picked.length ? await withTags(req, await attachAssignees(req, await req.guildDb(`SELECT ${LIST_COLS} FROM tickets WHERE id IN (?)`, [picked]))) : [], by = new Map(rows.map(t => [t.id, { ...t, sla: slaStatus(t, w.slaCfg) }]));
    return list.map(({ r, c, ids }) => { const since = sinceOf(group, c, given); return { row: r, column: c, total: ids.length, tickets: ids.slice(offset, offset + step).map(id => by.get(id)).filter(Boolean).map(t => ({ ...t, since: since(t) })) }; });
  };
  if (typeof req.query.row === 'string') {
    const r = req.query.row, c = String(req.query.column || ''), [cell] = await full([{ r, c, ids: cells.get(JSON.stringify([r, c])) || [] }], BOARD_STEP, Math.max(0, parseInt(req.query.offset) || 0));
    return res.json({ group, rows: kind, cell });
  }
  // The names of the lines: those that hold something, me first, « nobody » at the end
  const keys = [...rowTotals.keys()], ids = keys.filter(k => k !== NONE);
  const named = kind === 'priority' ? PRIORITIES.map(key => ({ key })) : !ids.length ? [] : kind === 'assignee' ? (await req.guildDb('SELECT user_id, username FROM dashboard_users WHERE user_id IN (?)', [ids])).map(u => ({ key: String(u.user_id), label: u.username, ...(String(u.user_id) === String(me) ? { me: true } : {}) }))
    : kind === 'team' ? teams.map(t => ({ key: String(t.id), label: t.name })) : (await req.guildDb('SELECT id, name FROM organizations WHERE id IN (?)', [ids])).map(o => ({ key: String(o.id), label: o.name }));
  const names = new Map(named.map(n => [n.key, n])), lines = kind === 'priority' ? named.filter(n => rowTotals.has(n.key))
    : [...ids.map(key => names.get(key) || { key, label: key }).sort((a, b) => !!b.me - !!a.me || String(a.label).localeCompare(String(b.label))), ...(rowTotals.has(NONE) ? [{ key: NONE }] : [])];
  const upTo = Math.min(300, Math.max(ROW_STEP, parseInt(req.query.upto) || 0)), shown = lines.slice(0, upTo), empty = req.query.empty === '1' || !shape.people;
  // Columns with nothing at all: as without lines, only the people are trimmed
  const cols = columns.filter(c => empty || c.key === NONE || c.me || colTotals.get(c.key) || limits[c.key]);
  const wanted = shown.flatMap(r => cols.map(c => ({ r: r.key, c: c.key, ids: cells.get(JSON.stringify([r.key, c.key])) || [] }))).filter(x => x.ids.length);
  res.json({
    group, rows: kind, step: CELL_STEP, types, total: light.length,
    columns: cols.map(c => ({ ...c, total: colTotals.get(c.key) || 0, tickets: [], ...(limits[c.key] ? { limit: limits[c.key], all: all.get(c.key) || 0 } : {}) })),
    lines: shown.map(r => ({ ...r, total: rowTotals.get(r.key) || 0 })), moreLines: lines.length - shown.length,
    cells: await full(wanted, CELL_STEP), ...(shape.people ? { hidden: columns.length - cols.length } : {}),
  });
}

router.get('/board', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const group = req.query.group === undefined ? 'stage' : String(req.query.group);
    if (!GROUPS.includes(group) || (req.query.rows !== undefined && (!ROWS.includes(req.query.rows) || req.query.rows === group))) return res.status(400).json({ error: 'Regroupement inconnu' });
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
    const tt = await require('../../../utils/ticketTypes').typeSettings(req.guildDb), types = { enabled: tt.enabled, labels: tt.labels };
    if (req.query.rows !== undefined) return await rowsBoard(req, res, { group, shape, w, sort, limits, all, types });
    const trim = shape.people && !only && req.query.empty !== '1';
    const shown = shape.columns.filter(c => (only ? c.key === only : !trim || c.key === NONE || c.me || totals.get(c.key) || limits[c.key]));
    const columns = await Promise.all(shown.map(async c => {
      const total = totals.get(c.key) || 0, [sql, values] = shape.one(c.key);
      const rows = total > offset ? await req.guildDb(
        `SELECT ${LIST_COLS} FROM tickets ${w.whereClause}${shape.open ? " AND status <> 'closed'" : ''} AND ${sql} ORDER BY ${require('../../../utils/ticketSort').orderBy(sort.keys)}, id DESC LIMIT ? OFFSET ?`,
        [...w.params, ...values, BOARD_STEP, offset]) : [];
      const since = sinceOf(group, c.key, await givenOn(req, group, rows.map(t => t.id)));
      return { ...c, total, ...(limits[c.key] ? { limit: limits[c.key], all: all.get(c.key) || 0 } : {}), tickets: await withTags(req, await attachAssignees(req, rows.map(t => ({ ...t, sla: slaStatus(t, w.slaCfg), since: since(t) })))) };
    }));
    res.json({ group, columns, step: BOARD_STEP, types, ...(trim ? { hidden: shape.columns.length - shown.length } : {}) });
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
