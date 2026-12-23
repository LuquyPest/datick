// Lists of tickets: the main one and its filters, search, queue, export; opening a ticket
const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../../utils/gradePermissions');
const { workQueue, MINE, NOBODY } = require('../../../utils/ticketQueue');
const { slaStatus, breachedSql } = require('../../../utils/sla');
const FA = require('../../../utils/fieldAccess');
const { csvCell: csvEscape } = require('../../../utils/csv');
const { dashboardActor } = require('../../../utils/audit');
const { searchMessages, SOURCES } = require('../../../utils/messageSearch');
const { SNOWFLAKE_RE, STAGE_RE, VALID_PRIORITY, VALID_STATUS, getManager, hasPerm } = require('./common');
const { sendStaffReply } = require('./messages');

const DATE_RE        = /^\d{4}-\d{2}-\d{2}$/;

// Adds `assignees: [{ user_id, username, avatar }]` to each ticket row.
async function attachAssignees(req, tickets) {
  if (!tickets.length) return tickets;
  const rows = await req.guildDb(
    `SELECT a.ticket_id, a.user_id, COALESCE(u.username, a.user_id) AS username, u.avatar
     FROM ticket_assignees a LEFT JOIN dashboard_users u ON u.user_id = a.user_id
     WHERE a.ticket_id IN (?) ORDER BY a.assigned_at ASC`,
    [tickets.map(t => t.id)]
  );
  const byTicket = new Map();
  for (const r of rows) {
    if (!byTicket.has(r.ticket_id)) byTicket.set(r.ticket_id, []);
    byTicket.get(r.ticket_id).push({ user_id: r.user_id, username: r.username, avatar: r.avatar });
  }
  return tickets.map(t => ({ ...t, assignees: byTicket.get(t.id) || [] }));
}

// v12: the WHERE of the ticket list, from its filters (query string of GET /api/tickets, or a saved
// view): used by the list and by the view counters (POST /api/tickets/counts).
// → { whereClause, params, slaCfg } or { error }
async function ticketListWhere(req, q) {
  const str = k => (typeof q[k] === 'string' ? q[k] : '');
  // Operators in the search box (tag:VIP de:pseudo avant:2026-10-01 étape:attente…): utils/searchQuery.js
  const search = require('../../../utils/searchQuery').parseSearch(str('subject'));
  if (search.error) return { error: search.error };
  const op = search.filters;
  // v12: the operators become clauses (OR inside one, NOT with « - »), turned into SQL further down
  const status = str('status'), priority = str('priority'), subject = search.text.slice(0, 100);
  const stage = str('stage'), claimed = str('claimed');
  const dateFrom = op.after || str('dateFrom'), dateTo = str('dateTo');
  const assignee = str('assignee') === 'me' ? req.session.user.id : str('assignee');
  // assigné:pseudo — the names are looked up once; an unknown one is an error, not an empty list
  const SQ = require('../../../utils/searchQuery');
  const staff = {};
  const names = SQ.assigneeNames(search.clauses);
  if (names.length) {
    const rows = await req.guildDb("SELECT user_id, username FROM dashboard_users WHERE username IN (?) AND role IN ('support', 'fondateur')", [names]);
    for (const u of rows) staff[String(u.username).toLowerCase()] = u.user_id;
    const unknown = names.find(n => !staff[n.toLowerCase()]);
    if (unknown) return { error: `Membre du staff inconnu : ${unknown}` };
  }
  const following = str('following') === 'me';
  const tag = parseInt(str('tag')) || null;
  const team = str('team') === 'none' ? 'none' : parseInt(str('team')) || null;
  const organization = str('organization') === 'none' ? 'none' : parseInt(str('organization')) || null;
  const ticketType = ['incident', 'request'].includes(str('type')) ? str('type') : null;
  const sla = str('sla');
  const fieldId = parseInt(str('field')) || null, fieldValue = str('fieldValue').slice(0, 100);
  if (status   && !VALID_STATUS.has(status))    return { error: 'Statut invalide' };
  if (priority && !VALID_PRIORITY.has(priority)) return { error: 'Priorité invalide' };
  if (stage    && !STAGE_RE.test(stage))         return { error: 'Étape invalide' };
  if (assignee && !SNOWFLAKE_RE.test(assignee))  return { error: 'Assigné invalide' };
  if ((dateFrom && !DATE_RE.test(dateFrom)) || (dateTo && !DATE_RE.test(dateTo))) return { error: 'Date invalide' };

  const where = [];
  const params = [];

  const vis = await visibilityFilter(req);
  where.push(vis.sql);
  params.push(...vis.params);
  if (status)   { where.push('status = ?');     params.push(status); }
  if (priority) { where.push('priority = ?');   params.push(priority); }
  if (ticketType) { where.push('ticket_type = ?'); params.push(ticketType); }
  if (subject)  { where.push('subject LIKE ?'); params.push(`%${subject}%`); }
  // Archives (Paramètres → Tickets → Rétention): out of the default list, still found by a
  // search; « archived=only » shows them alone, « archived=all » with the others
  const archived = str('archived');
  const arch = await require('../../../utils/ticketRetention').archiveSql(req.guildDb);
  if (arch && archived === 'only') { where.push(arch.onlySql); params.push(...arch.params); }
  else if (arch && archived !== 'all' && !subject && !op.subject.length) { where.push(arch.sql); params.push(...arch.params); }
  if (stage)    { where.push('stage = ?');      params.push(stage); }
  if (claimed === 'true')  where.push('EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id)');
  if (claimed === 'false') where.push('NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id)');
  if (following) { where.push('EXISTS (SELECT 1 FROM ticket_followers tf WHERE tf.ticket_id = tickets.id AND tf.user_id = ?)'); params.push(req.session.user.id); }
  const like = v => `%${v.replace(/[%_\\]/g, '\\$&')}%`;
  for (const w of search.notWords) { where.push('subject NOT LIKE ?'); params.push(like(w)); }
  if (op.before) { where.push('created_at < ?'); params.push(op.before); }
  if (assignee) { where.push('EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id AND a.user_id = ?)'); params.push(assignee); }
  if (dateFrom) { where.push('created_at >= ?'); params.push(dateFrom); }
  if (dateTo)   { where.push('created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(dateTo); }
  if (tag)      { where.push('EXISTS (SELECT 1 FROM ticket_tag_assignments ta WHERE ta.ticket_id = tickets.id AND ta.tag_id = ?)'); params.push(tag); }
  if (team === 'none') where.push('team_id IS NULL');
  else if (team) { where.push('team_id = ?'); params.push(team); }
  // Organisation (utils/organizations.js): with its sub-organisations
  if (organization === 'none') where.push('organization_id IS NULL');
  else if (organization) { where.push('(organization_id = ? OR organization_id IN (SELECT id FROM organizations WHERE parent_id = ?))'); params.push(organization, organization); }
  const slaCfg = await require('../../../utils/stages').withStageSla(req.guildDb, (await req.guildDb('SELECT sla_open_hours, sla_waiting_hours, sla_in_progress_hours FROM guild_config WHERE id = 1'))[0]);
  // Overdue: a stage deadline passed, or a missed SLA objective (time to first response or to resolution)
  const bSla = breachedSql(slaCfg);
  const breached = { sql: `${bSla.sql} OR ${require('../../../utils/slaPolicies').OBJECTIVE_BREACHED_SQL}`, params: bSla.params };
  if (sla === 'breached') { where.push(`(${breached.sql})`); params.push(...breached.params); }
  // v12: the operators of the search box (utils/searchQuery.js)
  // v12 (ROADMAP 2.6): a field the person may not see filters nothing out of it (no guessing its values)
  const rights = await FA.fieldRights(req.guildDb, await FA.viewerOfReq(req));
  const ops = SQ.buildWhere(search.clauses, { me: req.session.user.id, staff, breached, hiddenFields: rights.hidden });
  // v12 (views, ROADMAP 1.13): « match=any » — at least one of the operators instead of all of them
  if (str('match') === 'any' && ops.where.length > 1) where.push(`(${ops.where.join(' OR ')})`);
  else where.push(...ops.where);
  params.push(...ops.params);
  if (fieldId && fieldValue && rights.hidden.includes(fieldId)) where.push('1 = 0');
  else if (fieldId && fieldValue) {
    const { FILTER_SQL, filterParams } = require('../../../utils/ticketFields');
    where.push(`EXISTS (SELECT 1 FROM ticket_field_values fv JOIN ticket_fields f ON f.id = fv.field_id WHERE fv.ticket_id = tickets.id AND fv.field_id = ? AND ${FILTER_SQL})`);
    params.push(fieldId, ...filterParams(fieldValue));
  }

  const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  return { whereClause, params, slaCfg, text: subject };
}

const LIST_COLS = 'id, owner_id, owner_tag, channel_id, claimed_by, status, stage, stage_changed_at, subject, priority, priority_level, visibility_grade_id, team_id, ticket_type, resolved_at, first_response_at, sla_policy_id, tto_due_at, ttr_due_at, sla_paused_at, nrt_since, nrt_due_at, team_since, ola_due_at, organization_id, last_message_at, created_at, closed_at, closed_by_tag';

// The Kanban board (v16.1): every status with its real total and its first tickets, with the filters of
// the list. ?column=<status>&offset=<n>: the next tickets of one column.
const BOARD_STEP = 50;
router.get('/board', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const { status: _s, stage: _g, ...filters } = req.query;
    const w = await ticketListWhere(req, filters);
    if (w.error) return res.status(400).json({ error: w.error });
    const sort = require('../../../utils/ticketSort').parse(typeof req.query.sort === 'string' ? req.query.sort : '');
    if (sort.error) return res.status(400).json({ error: sort.error });
    const known = (await require('../../../utils/stages').listStages(req.guildDb)).map(s => s.key);
    const keys = [...known, 'closed'];
    const only = typeof req.query.column === 'string' ? req.query.column : '';
    if (only && !keys.includes(only)) return res.status(400).json({ error: 'Étape invalide' });
    const offset = only ? Math.max(0, parseInt(req.query.offset) || 0) : 0;
    // A ticket whose own status was deleted stands under « open »
    const columnOf = "CASE WHEN status = 'closed' THEN 'closed' WHEN stage IN (?) THEN stage ELSE 'open' END";
    const totals = new Map((await req.guildDb(`SELECT col, COUNT(*) AS n FROM (SELECT ${columnOf} AS col FROM tickets ${w.whereClause}) x GROUP BY col`, [known, ...w.params])).map(r => [r.col, Number(r.n)]));
    const columns = await Promise.all((only ? [only] : keys).map(async key => {
      const total = totals.get(key) || 0;
      const [sql, values] = key === 'closed' ? ["status = 'closed'", []] : key === 'open' ? ["status <> 'closed' AND (stage IS NULL OR stage = 'open' OR stage NOT IN (?))", [known]] : ["status <> 'closed' AND stage = ?", [key]];
      const rows = total > offset ? await req.guildDb(
        `SELECT ${LIST_COLS} FROM tickets ${w.whereClause} AND ${sql} ORDER BY ${require('../../../utils/ticketSort').orderBy(sort.keys)}, id DESC LIMIT ? OFFSET ?`,
        [...w.params, ...values, BOARD_STEP, offset]) : [];
      return { key, total, tickets: await attachAssignees(req, rows.map(t => ({ ...t, sla: slaStatus(t, w.slaCfg) }))) };
    }));
    res.json({ columns, step: BOARD_STEP });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    let w = await ticketListWhere(req, req.query);
    if (w.error) return res.status(400).json({ error: w.error });
    const sort = require('../../../utils/ticketSort').parse(typeof req.query.sort === 'string' ? req.query.sort : '');
    if (sort.error) return res.status(400).json({ error: sort.error });
    // v12.3: nothing found with these words: a typing mistake? (utils/didYouMean.js)
    let corrected = null;
    if (w.text && req.query.exact !== '1' && !(await req.guildDb(`SELECT 1 FROM tickets ${w.whereClause} LIMIT 1`, w.params)).length) {
      const better = await require('../../../utils/didYouMean').suggest(req.guildDb, w.text, await visibilityFilter(req));
      const again = better && await ticketListWhere(req, { ...req.query, subject: req.query.subject.replace(w.text, () => better) });
      if (again && !again.error && again.text === better && (await req.guildDb(`SELECT 1 FROM tickets ${again.whereClause} LIMIT 1`, again.params)).length) { w = again; corrected = better; }
    }
    const { whereClause, params, slaCfg } = w;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;

    const [tickets, [{ total }]] = await Promise.all([
      req.guildDb(
        `SELECT ${LIST_COLS} FROM tickets ${whereClause} ORDER BY ${require('../../../utils/ticketSort').orderBy(sort.keys)} LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      req.guildDb(`SELECT COUNT(*) as total FROM tickets ${whereClause}`, params)
    ]);

    const objectivesOf = require('../../../utils/slaPolicies').objectives;
    const withSla = tickets.map(t => ({ ...t, sla: slaStatus(t, slaCfg), objectives: objectivesOf(t) }));
    const tt = await require('../../../utils/ticketTypes').typeSettings(req.guildDb);
    res.json({ ...(corrected ? { corrected } : {}), tickets: await attachAssignees(req, withSla), total, page, pages: Math.ceil(total / limit), types: { enabled: tt.enabled, labels: tt.labels }, priorityMatrix: (await require('../../../utils/priorityMatrix').matrixSettings(req.guildDb)).enabled });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// v15.2: GET /api/tickets/ids?<filters>&sort= — the numbers of the tickets of a list, in its order (« Traiter
// à la suite »): the same filters and visibility as GET /api/tickets, 200 at most
router.get('/ids', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const w = await ticketListWhere(req, req.query);
    if (w.error) return res.status(400).json({ error: w.error });
    const TS = require('../../../utils/ticketSort'), sort = TS.parse(typeof req.query.sort === 'string' ? req.query.sort : '');
    if (sort.error) return res.status(400).json({ error: sort.error });
    const rows = await req.guildDb(`SELECT id FROM tickets ${w.whereClause} ORDER BY ${TS.orderBy(sort.keys)} LIMIT 200`, w.params);
    const [{ total }] = await req.guildDb(`SELECT COUNT(*) AS total FROM tickets ${w.whereClause}`, w.params);
    res.json({ ids: rows.map(r => r.id), total: Number(total) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: POST /api/tickets/counts { views: { key: filters } } — how many tickets each set of filters
// gives (the same filters as GET /api/tickets, with the reader's visibility), for the view counters.
// An invalid set gives null. 40 sets at most.
router.post('/counts', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  const views = req.body?.views;
  if (!views || typeof views !== 'object' || Array.isArray(views)) return res.status(400).json({ error: 'Vues attendues' });
  const keys = Object.keys(views).slice(0, 40);
  try {
    const out = {};
    for (const k of keys) {
      const f = views[k];
      if (!f || typeof f !== 'object' || Array.isArray(f)) { out[k] = null; continue; }
      const w = await ticketListWhere(req, f);
      out[k] = w.error ? null : Number((await req.guildDb(`SELECT COUNT(*) AS n FROM tickets ${w.whereClause}`, w.params))[0].n);
    }
    res.json(out);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/search?q=…&source=member|staff|notes&status=&page= — full-text search in
// conversations and subjects, limited to the tickets the user can see
router.get('/search', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (q.length < 2) return res.status(400).json({ error: 'Saisis au moins 2 caractères' });
    const source = typeof req.query.source === 'string' && SOURCES[req.query.source] ? req.query.source : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && !VALID_STATUS.has(status)) return res.status(400).json({ error: 'Statut invalide' });
    const page = Math.max(1, Math.min(500, parseInt(req.query.page) || 1));
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const found = await searchMessages(req.guildDb, { q, source, status, vis, page });
    // v12.3: nothing found: the same search with the closest known words
    const better = !found.total && req.query.exact !== '1' ? await require('../../../utils/didYouMean').suggest(req.guildDb, q, await visibilityFilter(req)) : null;
    const again = better ? await searchMessages(req.guildDb, { q: better, source, status, vis, page }) : null;
    res.json(again?.total ? { ...again, corrected: better } : found);
  } catch (err) {
    if (err.status === 422) return res.status(422).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// v12 (ROADMAP 1.14): GET /api/tickets/brief?ids=1,2,3 — number, subject and status of the tickets of
// my tabs that I can still see (in the order asked; the others are left out)
router.get('/brief', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  const ids = [...new Set(String(req.query.ids || '').split(',').map(n => parseInt(n)).filter(n => n > 0))].slice(0, 20);
  if (!ids.length) return res.json([]);
  try {
    const vis = await visibilityFilter(req);
    const rows = await req.guildDb(
      `SELECT id, subject, status, owner_tag, priority, stage, stage_changed_at, created_at, last_message_at, visibility_grade_id,
              first_response_at, resolved_at, closed_at, sla_policy_id, tto_due_at, ttr_due_at, sla_paused_at, nrt_since, nrt_due_at, team_since, ola_due_at
       FROM tickets WHERE id IN (?) AND ${vis.sql}`, [ids, ...vis.params]);
    // v12.2: what the tabs show — the SLA state (colour) and, on hover, the last message
    // (no excerpt for a confidential ticket: reading it is logged, a glance at a tab must not bypass that)
    const lasts = rows.length ? await req.guildDb(
      `SELECT n.ticket_id, n.source, n.author_tag, n.created_at, LEFT(n.content, 300) AS content FROM ticket_notes n
       JOIN (SELECT ticket_id, MAX(id) AS id FROM ticket_notes WHERE ticket_id IN (?) AND deleted_at IS NULL GROUP BY ticket_id) m ON m.id = n.id`,
      [rows.map(r => r.id)]) : [];
    const lastOf = new Map(lasts.map(n => [n.ticket_id, n]));
    const slaCfg = await require('../../../utils/stages').withStageSla(req.guildDb, (await req.guildDb('SELECT sla_open_hours, sla_waiting_hours, sla_in_progress_hours FROM guild_config WHERE id = 1'))[0]);
    const objectivesOf = require('../../../utils/slaPolicies').objectives;
    const { CONFIDENTIAL } = require('../../../utils/gradePermissions');
    const now = Date.now();
    const brief = t => {
      let sla = null;
      if (t.status === 'open') {
        const ob = objectivesOf(t, now), states = [slaStatus(t, slaCfg, now)?.state, ...[ob?.tto, ob?.nrt, ob?.ttr, ob?.ola].filter(Boolean).map(o => o.state)];
        sla = states.includes('breached') ? 'breached' : states.includes('warning') ? 'warning' : null;
      }
      const n = lastOf.get(t.id);
      const confidential = t.visibility_grade_id === CONFIDENTIAL;
      return { id: t.id, subject: t.subject, status: t.status, owner_tag: t.owner_tag, priority: t.priority, stage: t.stage,
        last_message_at: t.last_message_at, sla, confidential,
        last: n ? { source: n.source, author_tag: n.author_tag, created_at: n.created_at, excerpt: confidential ? null : String(n.content || '').replace(/\s+/g, ' ').trim().slice(0, 160) } : null };
    };
    const byId = new Map(rows.map(r => [r.id, brief(r)]));
    res.json(ids.filter(id => byId.has(id)).map(id => byId.get(id)));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/queue?scope=mine|unassigned — personal work queue sorted by urgency:
// utils/ticketQueue.js
router.get('/queue', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const scope = ['unassigned', 'team'].includes(req.query.scope) ? req.query.scope : 'mine';
    const vis = await visibilityFilter(req);
    // team: the tickets of my teams (v4.2), or of one of them (?team=id)
    const myTeams = scope === 'team' ? await require('../../../utils/teams').teamIdsOf(req.guildDb, req.session.user.id) : [];
    const oneTeam = parseInt(req.query.team) || null;
    // v8 (team inbox): several teams at once (?teams=1,2); founders may choose any team
    const asked = String(req.query.teams || '').split(',').map(Number).filter(n => n > 0).slice(0, 20);
    const allowed = id => req.userIsFondateur || myTeams.includes(id);
    const teamIds = asked.length ? asked.filter(allowed) : oneTeam ? (allowed(oneTeam) ? [oneTeam] : []) : myTeams;
    const where = scope === 'mine' ? { sql: MINE, params: [req.session.user.id] }
      : scope === 'team' ? (teamIds.length ? { sql: 'team_id IN (?)', params: [teamIds] } : { sql: '0 = 1', params: [] })
      : { sql: NOBODY, params: [] };
    const queue = await workQueue(req.guildDb, where, vis);
    res.json({ scope, tickets: await attachAssignees(req, queue) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/export', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  // v12 (ROADMAP 4.1): written 5,000 tickets at a time (newest first), never the whole table in
  // memory: a space of a million tickets is exported with the memory of a few thousand
  const COLS = 'id, owner_tag, subject, status, priority, claimed_by, created_at, closed_at, closed_by_tag';
  const line = t => [
    t.id,
    csvEscape(t.owner_tag),
    csvEscape(t.subject),
    t.status,
    t.priority,
    csvEscape(t.claimed_by),
    t.created_at ? new Date(t.created_at).toISOString() : '',
    t.closed_at  ? new Date(t.closed_at).toISOString()  : '',
    csvEscape(t.closed_by_tag),
  ].join(',');
  try {
    let page = await req.guildDb(`SELECT ${COLS} FROM tickets ORDER BY id DESC LIMIT 5000`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="tickets.csv"');
    res.write('\uFEFFID,Utilisateur,Sujet,Statut,Priorité,Pris en charge,Créé le,Fermé le,Fermé par');
    while (page.length) {
      if (!res.write('\n' + page.map(line).join('\n'))) await new Promise(resolve => res.once('drain', resolve));
      if (res.destroyed) return;
      page = page.length < 5000 ? [] : await req.guildDb(`SELECT ${COLS} FROM tickets WHERE id < ? ORDER BY id DESC LIMIT 5000`, [page[page.length - 1].id]);
    }
    res.end();
  } catch (err) {
    console.error(err);
    if (res.headersSent) res.destroy(); else res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/staff — staff members tickets can be assigned to
router.get('/staff', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const staff = await req.guildDb(
      "SELECT user_id, username, avatar, role, availability, vacation_mode FROM dashboard_users WHERE role IN ('support', 'fondateur') ORDER BY username ASC"
    );
    res.json(staff);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/member-search?q= — server members matching a name or an ID (staff opening a ticket)
router.get('/member-search', async (req, res) => {
  if (!hasPerm(req, 'create_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
  const q = String(req.query.q || '').trim().slice(0, 32);
  if (q.length < 2) return res.json([]);
  try {
    const guild = await req.app.locals.client?.guilds.fetch(req.guildId).catch(() => null);
    if (!guild) return res.json([]);
    const found = SNOWFLAKE_RE.test(q)
      ? [await guild.members.fetch(q).catch(() => null)].filter(Boolean)
      : [...(await guild.members.search({ query: q, limit: 10 }).catch(() => new Map())).values()];
    res.json(found.filter(m => !m.user.bot).map(m => ({ id: m.id, username: m.user.username, displayName: m.displayName, avatar: m.user.displayAvatarURL({ size: 64 }) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/open { userId, subject?, message } — the staff opens a ticket to contact a
// member (sanction, follow-up, refund…); the message is sent to them as the first reply.
router.post('/open', async (req, res) => {
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, 'create_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const userId = String(req.body.userId || '');
    const subject = typeof req.body.subject === 'string' ? req.body.subject.replace(/\s+/g, ' ').trim().slice(0, 100) || null : null;
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!SNOWFLAKE_RE.test(userId)) return res.status(400).json({ error: 'Membre invalide' });
    if (!message) return res.status(400).json({ error: 'Message requis' });
    if (message.length > 2000) return res.status(400).json({ error: 'Message trop long (max 2000 caractères)' });
    if (userId === req.session.user.id) return res.status(400).json({ error: 'Tu ne peux pas ouvrir un ticket pour toi-même' });
    const client = req.app.locals.client;
    if (!client) return res.status(503).json({ error: 'Bot Discord non disponible' });
    const guild = await client.guilds.fetch(req.guildId).catch(() => null);
    const member = await guild?.members.fetch(userId).catch(() => null);
    if (!member || member.user.bot) return res.status(404).json({ error: 'Membre introuvable sur le serveur' });

    const { ticket } = await getManager(req).openTicketForMember(member.user, { subject, byUser: dashboardActor(req) });
    const [fresh] = await req.guildDb('SELECT * FROM tickets WHERE id = ?', [ticket.id]);
    await sendStaffReply(req, fresh, { content: message, anonymous: false });
    res.json({ ok: true, id: ticket.id });
  } catch (err) {
    console.error(err);
    if (err.code === 'TICKET_CAPACITY') return res.status(409).json({ error: 'Plus de place pour un salon de ticket sur le serveur (format « Salons uniquement »)' });
    res.status(500).json({ error: err.message?.includes('fils') ? err.message : 'Ouverture du ticket impossible' });
  }
});

module.exports = router;
