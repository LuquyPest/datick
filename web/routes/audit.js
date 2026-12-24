// Guild event journal: list with filters, metadata (labels) and analytics.
const express = require('express');
const router = express.Router();
const { ACTIONS, CATEGORIES, SOURCES, VIEWS, recordEvent, dashboardActor } = require('../../utils/audit');
const { csvCell } = require('../../utils/csv');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

router.use((req, res, next) => {
  if (!req.userIsFondateur && !req.userPermissions.has('view_audit')) {
    return res.status(403).json({ error: 'Permission insuffisante' });
  }
  next();
});

// Builds WHERE from the query string; returns null + sends 400 on invalid input.
function buildFilters(req, res) {
  const q = k => (typeof req.query[k] === 'string' ? req.query[k].trim() : '');
  const where = [];
  const params = [];
  const action = q('action'), category = q('category'), source = q('source');
  const actor = q('actor'), actorId = q('actorId'), ticket = q('ticket'), from = q('from'), to = q('to'), search = q('q');

  if (action) {
    if (!ACTIONS[action]) { res.status(400).json({ error: 'Action inconnue' }); return null; }
    where.push('action = ?'); params.push(action);
  }
  if (category) {
    const actions = Object.keys(ACTIONS).filter(a => ACTIONS[a][1] === category);
    if (!actions.length) { res.status(400).json({ error: 'Catégorie inconnue' }); return null; }
    where.push('action IN (?)'); params.push(actions);
  }
  const view = q('view'); // v20.4: a quick view
  if (view) {
    if (!Object.hasOwn(VIEWS, view)) { res.status(400).json({ error: 'Vue inconnue' }); return null; }
    where.push('action IN (?)'); params.push(VIEWS[view][1]);
  }
  if (source) {
    if (!SOURCES[source]) { res.status(400).json({ error: 'Source inconnue' }); return null; }
    where.push('source = ?'); params.push(source);
  }
  if (actor) {
    where.push('(actor_id = ? OR actor_tag LIKE ?)');
    params.push(actor, `%${actor.slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`);
  }
  // v16.5: one person, chosen by name
  if (actorId) { where.push('actor_id = ?'); params.push(actorId.slice(0, 32)); }
  if (ticket) {
    const id = parseInt(ticket.replace(/^#/, ''));
    if (!id) { res.status(400).json({ error: 'Numéro de ticket invalide' }); return null; }
    where.push('ticket_id = ?'); params.push(id);
  }
  if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) { res.status(400).json({ error: 'Date invalide' }); return null; }
  if (from) { where.push('created_at >= ?'); params.push(from); }
  if (to)   { where.push('created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  if (search) {
    where.push('(CAST(details AS CHAR) LIKE ? OR target_id = ?)');
    params.push(`%${search.slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`, search.slice(0, 50));
  }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

const parseDetails = d => {
  if (d == null) return null;
  if (typeof d !== 'string') return d;
  try { return JSON.parse(d); } catch { return d; }
};

// GET /api/audit/meta — labels for actions, categories and sources
// GET /api/audit/confidential-access?page= — who opened which confidential ticket, and when.
// Founders only: confidential tickets are theirs alone, view_audit is not enough.
router.get('/confidential-access', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
  try {
    const page = Math.max(1, Math.min(200, parseInt(req.query.page) || 1));
    const [rows, [{ total }]] = await Promise.all([
      req.guildDb(`SELECT l.id, l.ticket_id, l.user_id, l.user_tag, l.kind, l.ip, l.created_at, t.status
                   FROM ticket_access_log l LEFT JOIN tickets t ON t.id = l.ticket_id ORDER BY l.created_at DESC, l.id DESC LIMIT 50 OFFSET ?`, [(page - 1) * 50]),
      req.guildDb('SELECT COUNT(*) AS total FROM ticket_access_log'),
    ]);
    res.json({ rows, total: Number(total), page, pages: Math.max(1, Math.ceil(Number(total) / 50)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Tamper-evident journal (v12, utils/auditChain.js) ──
const chain = require('../../utils/auditChain');
const fail = (res, e) => { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur serveur' }); };
const founder = (req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Réservé aux fondateurs' }));

router.get('/chain', async (req, res) => {
  try { res.json(await chain.status(req.guildDb)); } catch (e) { fail(res, e); }
});
// Answers after 8 s at most: a long check goes on, GET /chain says when it is over
router.post('/chain/verify', async (req, res) => {
  try {
    const check = chain.startCheck(req.guildDb);
    check.catch(() => null);
    let timer;
    await Promise.race([check, new Promise(resolve => { timer = setTimeout(resolve, 8000); })]);
    clearTimeout(timer);
    res.json(await chain.status(req.guildDb));
  } catch (e) { fail(res, e); }
});
router.get('/chain/proof', async (req, res) => {
  try {
    const p = await chain.proof(req.guildDb);
    res.setHeader('Content-Disposition', `attachment; filename="preuve-journal-${p.at.slice(0, 10)}.json"`);
    res.json(p);
  } catch (e) { fail(res, e); }
});
router.post('/chain/proof', async (req, res) => {
  try { res.json(await chain.checkProof(req.guildDb, req.body)); } catch (e) { fail(res, e); }
});
// After a break: the state found is written in the journal, then a new chain starts on what is there
router.post('/chain/restart', founder, async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    if (!reason) return res.status(400).json({ error: 'Indique pourquoi la chaîne redémarre' });
    const before = await chain.startCheck(req.guildDb);
    if (before.ok) return res.status(409).json({ error: 'Le journal est intact : rien à redémarrer' });
    await chain.restart(req.guildDb);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'audit_chain_restart', details: { reason, problems: before.problems } });
    await chain.startCheck(req.guildDb);
    res.json(await chain.status(req.guildDb));
  } catch (e) { fail(res, e); }
});

router.get('/meta', (req, res) => {
  res.json({
    actions: Object.fromEntries(Object.entries(ACTIONS).map(([k, [label, category]]) => [k, { label, category }])),
    categories: CATEGORIES,
    sources: SOURCES,
    views: Object.fromEntries(Object.entries(VIEWS).map(([k, [label]]) => [k, label])),
  });
});

// Names behind the identifiers of a page of the journal: staff first, then contacts. An actor written
// under an identifier (a requester who rated, an old account) is shown by name
const idLike = v => /^(\d{17,20}|[a-z]{2,4}:[0-9a-f]{24})$/.test(String(v || ''));
async function namesOf(db, ids) {
  const list = [...new Set(ids.filter(idLike))];
  if (!list.length) return new Map();
  const [contacts, staff] = await Promise.all([
    db('SELECT ci.value AS id, COALESCE(c.display_name, ci.label) AS name FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value IN (?)', [list]),
    db('SELECT user_id AS id, username AS name FROM dashboard_users WHERE user_id IN (?)', [list]),
  ]);
  return new Map([...contacts, ...staff].filter(x => x.name).map(x => [x.id, x.name]));
}

// GET /api/audit/actors?q= (part of a name) or ?id= — who did something in this journal (v16.5)
router.get('/actors', async (req, res) => {
  try {
    const db = req.guildDb, q = String(req.query.q || '').trim().slice(0, 100), id = String(req.query.id || '').slice(0, 32);
    if (!q && !id) return res.json([]);
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    // Also those the journal knows by an identifier only
    const known = id ? [] : (await db('SELECT user_id AS id FROM dashboard_users WHERE username LIKE ? UNION SELECT ci.value FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE c.display_name LIKE ? OR ci.label LIKE ? LIMIT 50', [like, like, like])).map(x => x.id);
    const rows = await db(`SELECT l.actor_id AS id, l.actor_tag AS name, x.n FROM audit_log l JOIN (SELECT MAX(id) AS last_id, COUNT(*) AS n FROM audit_log
      WHERE ${id ? 'actor_id = ?' : `actor_tag LIKE ?${known.length ? ' OR actor_id IN (?)' : ''}`} GROUP BY actor_id ORDER BY n DESC LIMIT 10) x ON x.last_id = l.id ORDER BY x.n DESC, l.id DESC`, id ? [id] : known.length ? [like, known] : [like]);
    const names = await namesOf(db, rows.map(r => r.id));
    res.json(rows.map(r => ({ id: r.id, name: names.get(r.id) || r.name, n: Number(r.n) })));
  } catch (err) { fail(res, err); }
});

// GET /api/audit?page=&action=&category=&source=&actor=&ticket=&from=&to=&q=
router.get('/', async (req, res) => {
  const f = buildFilters(req, res);
  if (!f) return;
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 50));
  const offset = req.query.offset === undefined ? (page - 1) * limit : Math.max(0, parseInt(req.query.offset) || 0);
  try {
    const [rows, [{ total }]] = await Promise.all([
      req.guildDb(
        `SELECT id, actor_id, actor_tag, action, source, ticket_id, target_type, target_id, details, created_at
         FROM audit_log ${f.sql} ORDER BY id DESC LIMIT ? OFFSET ?`,
        [...f.params, limit, offset]
      ),
      req.guildDb(`SELECT COUNT(*) AS total FROM audit_log ${f.sql}`, f.params),
    ]);
    const names = await namesOf(req.guildDb, rows.flatMap(r => [idLike(r.actor_tag) ? r.actor_id : null, r.target_id]));
    res.json({ rows: rows.map(r => ({ ...r, actor_tag: (idLike(r.actor_tag) && names.get(r.actor_id)) || r.actor_tag, target_name: names.get(r.target_id) || null, details: parseDetails(r.details) })), total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/audit/export — same filters, CSV (max 10 000 lines)
router.get('/export', async (req, res) => {
  const f = buildFilters(req, res);
  if (!f) return;
  try {
    const rows = await req.guildDb(
      `SELECT created_at, actor_tag, actor_id, source, action, ticket_id, target_type, target_id, details
       FROM audit_log ${f.sql} ORDER BY id DESC LIMIT 10000`,
      f.params
    );
    const header = ['Date', 'Acteur', 'ID acteur', 'Source', 'Action', 'Ticket', 'Cible', 'ID cible', 'Détails'];
    const lines = rows.map(r => [
      new Date(r.created_at).toISOString(), r.actor_tag, r.actor_id, SOURCES[r.source] || r.source,
      ACTIONS[r.action]?.[0] || r.action, r.ticket_id, r.target_type, r.target_id,
      typeof r.details === 'string' ? r.details : JSON.stringify(r.details),
    ].map(csvCell).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="journal.csv"');
    res.send('﻿' + [header.join(','), ...lines].join('\n'));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/audit/stats?days=30 (+ same filters) — analytics of the journal
router.get('/stats', async (req, res) => {
  const f = buildFilters(req, res);
  if (!f) return;
  const days = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365);
  const where = `${f.sql ? f.sql + ' AND' : 'WHERE'} created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`;
  const params = [...f.params, days - 1];
  try {
    const [byDayAction, byActor, bySource, byHour, [{ total }]] = await Promise.all([
      req.guildDb(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, action, COUNT(*) AS n FROM audit_log ${where} GROUP BY day, action`, params),
      req.guildDb(`SELECT actor_id, actor_tag, source, COUNT(*) AS n FROM audit_log ${where} GROUP BY actor_id, actor_tag, source ORDER BY n DESC LIMIT 10`, params),
      req.guildDb(`SELECT source, COUNT(*) AS n FROM audit_log ${where} GROUP BY source`, params),
      req.guildDb(`SELECT HOUR(created_at) AS hour, COUNT(*) AS n FROM audit_log ${where} GROUP BY hour`, params),
      req.guildDb(`SELECT COUNT(*) AS total FROM audit_log ${where}`, params),
    ]);

    // One entry per day of the period, with a count per category
    const timeline = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const day = d.toISOString().slice(0, 10);
      timeline.push({ day, ...Object.fromEntries(Object.keys(CATEGORIES).map(c => [c, 0])) });
    }
    const byDay = new Map(timeline.map(t => [t.day, t]));
    const actionTotals = {};
    for (const r of byDayAction) {
      const cat = ACTIONS[r.action]?.[1];
      const n = Number(r.n);
      actionTotals[r.action] = (actionTotals[r.action] || 0) + n;
      if (cat && byDay.has(r.day)) byDay.get(r.day)[cat] += n;
    }

    res.json({
      days,
      total: Number(total),
      timeline,
      actions: Object.entries(actionTotals).map(([action, n]) => ({ action, n })).sort((a, b) => b.n - a.n),
      actors: byActor.map(r => ({ ...r, n: Number(r.n) })),
      sources: bySource.map(r => ({ source: r.source, n: Number(r.n) })),
      hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, n: Number(byHour.find(r => r.hour === h)?.n || 0) })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
