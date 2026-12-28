// « Chats du site » (v23.2, utils/liveChat.js): the visitors who are talking to the team now, those who
// left and the last conversations. The same rights and the same tickets as the list of tickets.
//   GET /api/live-chats        → { offer, chats }
//   GET /api/live-chats/count  → { waiting }: who is there and waits, for the menu
const express = require('express');
const router = express.Router();
const chat = require('../../utils/liveChat');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { hasPerm } = require('./tickets/common');

router.use((req, res, next) => (hasPerm(req, 'view_tickets') ? next() : res.status(403).json({ error: 'Permission insuffisante' })));
const vis = req => visibilityFilter(req, 't.visibility_grade_id');

router.get('/', async (req, res, next) => {
  try {
    const { timezone, ...offer } = await chat.offer(req.guildDb), inUse = await chat.inUse(req.guildDb);
    res.json({ offer: inUse ? offer : { ...offer, on: false, open: false, why: 'off' }, chats: await chat.listChats(req.guildDb, await vis(req)) });
  } catch (err) { next(err); }
});
router.get('/count', async (req, res, next) => {
  try { res.json({ waiting: await chat.waitingCount(req.guildDb, await vis(req)) }); } catch (err) { next(err); }
});

module.exports = router;
