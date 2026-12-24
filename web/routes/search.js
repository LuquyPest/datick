// GET /api/search?q= — a ticket, an organisation… picked by its name (utils/globalSearch.js, v12);
// GET /api/search/results — the search page and the palette (v21.1)
const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../utils/gradePermissions');

const canView = req => req.userIsFondateur || req.userPermissions?.has('view_tickets');
const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

// Same rule as the knowledge base page (utils/kbAccess.js): a team article stays within the team,
// a grades' article within those grades (v12)
const faqFilter = req => require('../../utils/kbAccess').staffFilter(req);

// Custom objects (v13): the types this member may see
const objectTypes = async req => require('../../utils/objects').typesFor(req.guildDb, {
  founder: req.userIsFondateur, gradeIds: await require('../../utils/gradePermissions').getUserGradeIds(req.session.user.id, req.guildDb),
});

router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const manage = canManage(req);
    const r = await require('../../utils/globalSearch').searchForgiving(req.guildDb, q, {
      vis: canView(req) ? await visibilityFilter(req) : { sql: '0=1', params: [] },
      canManage: manage,
      faqFilter: manage ? await faqFilter(req) : null,
      objectTypes: await objectTypes(req),
    });
    res.json(r);
  } catch (err) { next(err); }
});

// ── v21.1: the search page, and the palette. Each type with the rights of its own page: tickets, messages and
// contacts for « view_tickets » and what they may see of them, articles of « Base de connaissances », names of
// the organisations, inventory when it is on, objects of the types they may see, values of the fields they may read
const S = require('../../utils/globalSearch');
const pick = (v, list) => (list.includes(v) ? v : null);
router.get('/results', async (req, res, next) => {
  try {
    const p = req.query, db = req.guildDb, view = canView(req);
    const given = k => typeof p[k] === 'string' && p[k] !== '';
    const bad = [['type', S.TYPES], ['status', ['open', 'closed']], ['days', ['7', '30', '90', '365']], ['priority', ['low', 'normal', 'urgent']], ['source', Object.keys(require('../../utils/messageSearch').SOURCES)]].find(([k, list]) => given(k) && !pick(p[k], list));
    if (bad) return res.status(400).json({ error: `Filtre invalide : ${bad[0]}` });
    const nobody = { sql: '0=1', params: [] }, FA = require('../../utils/fieldAccess');
    const viewer = await FA.viewerOfReq(req);
    const ctx = {
      view, guildId: req.guildId, vis: view ? await visibilityFilter(req) : nobody, visT: view ? await visibilityFilter(req, 't.visibility_grade_id') : nobody,
      faqFilter: await faqFilter(req), objectTypes: await objectTypes(req),
      fields: view ? (await db('SELECT id, label, view_access, view_grade_ids FROM ticket_fields WHERE active = 1')).filter(f => FA.canSeeField(f, viewer)) : [],
    };
    const types = given('types') ? p.types.split(',').filter(t => S.TYPES.includes(t)) : S.TYPES;
    res.json(await S.findForgiving(db, typeof p.q === 'string' ? p.q : '', ctx, {
      type: given('type') ? p.type : null, types, page: Math.max(1, Math.min(500, parseInt(p.page) || 1)), exact: p.exact === '1', source: given('source') ? p.source : '',
      filters: { status: given('status') ? p.status : null, days: Number(p.days) || null, team: parseInt(p.team) || null, priority: given('priority') ? p.priority : null },
    }));
  } catch (err) { next(err); }
});

// My last searches in this space, read by nobody else: ten, forgotten after 90 days
const KEPT = 10, mine = req => String(req.session.user.id);
const recent = async req => (await req.guildDb(`SELECT q FROM recent_searches WHERE user_id = ? AND used_at > NOW() - INTERVAL 90 DAY ORDER BY used_at DESC LIMIT ${KEPT}`, [mine(req)])).map(r => r.q);
router.get('/recent', async (req, res, next) => { try { res.json(await recent(req)); } catch (err) { next(err); } });
router.post('/recent', async (req, res, next) => {
  try {
    const q = typeof req.body?.q === 'string' ? req.body.q.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
    if (q.length < 2) return res.status(400).json({ error: 'Saisis au moins 2 caractères' });
    if (!req.session.user.demo) { // the visitors of the demo share one account
      await req.guildDb('INSERT INTO recent_searches (user_id, q, used_at) VALUES (?, ?, NOW(3)) ON DUPLICATE KEY UPDATE q = VALUES(q), used_at = VALUES(used_at)', [mine(req), q]);
      await req.guildDb(`DELETE FROM recent_searches WHERE used_at < NOW() - INTERVAL 90 DAY OR (user_id = ? AND q NOT IN (SELECT q FROM (SELECT q FROM recent_searches WHERE user_id = ? ORDER BY used_at DESC LIMIT ${KEPT}) k))`, [mine(req), mine(req)]);
    }
    res.json(await recent(req));
  } catch (err) { next(err); }
});
// { q }: that one; without it, all of them
router.delete('/recent', async (req, res, next) => {
  try {
    const q = typeof req.body?.q === 'string' ? req.body.q : null;
    await req.guildDb(`DELETE FROM recent_searches WHERE user_id = ?${q === null ? '' : ' AND q = ?'}`, [mine(req), ...(q === null ? [] : [q])]);
    res.json(await recent(req));
  } catch (err) { next(err); }
});

module.exports = router;
