// GET /api/search?q= — global search of the command palette (utils/globalSearch.js, v12)
const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../utils/gradePermissions');

const canView = req => req.userIsFondateur || req.userPermissions?.has('view_tickets');
const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

// Same rule as the knowledge base page (web/routes/faq.js): a team article stays within the team
async function faqFilter(req) {
  if (req.userIsFondateur) return { sql: '1=1', params: [] };
  const mine = await require('../../utils/teams').teamIdsOf(req.guildDb, req.session.user.id);
  return mine.length ? { sql: "(visibility <> 'team' OR team_id IN (?))", params: [mine] } : { sql: "visibility <> 'team'", params: [] };
}

router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const manage = canManage(req);
    const r = await require('../../utils/globalSearch').search(req.guildDb, q, {
      vis: canView(req) ? await visibilityFilter(req) : { sql: '0=1', params: [] },
      canManage: manage,
      faqFilter: manage ? await faqFilter(req) : null,
    });
    res.json(r);
  } catch (err) { next(err); }
});

module.exports = router;
