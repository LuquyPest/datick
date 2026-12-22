// GET /api/search?q= — global search of the command palette (utils/globalSearch.js, v12)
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

module.exports = router;
