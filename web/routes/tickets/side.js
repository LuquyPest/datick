// Conversations with a third party, by e-mail, that the requester does not see (utils/sideConversations.js, v14.3)
// GET /api/tickets/:id/side ; POST { address, name, copies, subject, message, fileIds } ;
// POST /:sid/messages { message, copies, fileIds } ; /:sid/status { status } ; /:sid/read
// Reading takes the ticket; writing takes « Répondre ».
const express = require('express');
const router = express.Router();
const side = require('../../../utils/sideConversations');
const FA = require('../../../utils/fieldAccess');
const { dashboardActor } = require('../../../utils/audit');
const { loadTicket, traceConfidential } = require('./common');

const context = async (req, ticket) => ({
  db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket, actor: dashboardActor(req), viewer: await FA.viewerOfReq(req),
});
const answer = (res, r) => (r.error ? res.status(r.status || 400).json({ error: r.error }) : res.json(r));
const route = handler => async (req, res) => {
  try { await handler(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'Erreur serveur' }); }
};
async function conversation(req, res, ticket) {
  const conv = await side.find(req.guildDb, ticket.id, req.params.sid);
  if (!conv) res.status(404).json({ error: 'Conversation introuvable' });
  return conv;
}
// A secret in the message: the person chooses first (utils/ticketSecrets.js) → input, or null (already answered)
async function guarded(req, res, ticket) {
  const input = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof input.message !== 'string' || input.message.length > side.MESSAGE_MAX) return input; // refused further on
  const safe = await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, input.message);
  return safe && { ...input, message: safe.content };
}

router.get('/:id/side', route(async (req, res) => {
  const ticket = await loadTicket(req, res);
  if (!ticket) return;
  await traceConfidential(req, ticket, 'view');
  res.json(await side.list(req.guildDb, ticket, { userId: req.session.user.id, viewer: await FA.viewerOfReq(req) }));
}));

router.post('/:id/side', route(async (req, res) => {
  const ticket = await loadTicket(req, res, 'reply_ticket');
  if (!ticket) return;
  const input = await guarded(req, res, ticket);
  if (input) answer(res, await side.start({ ...(await context(req, ticket)), input }));
}));

router.post('/:id/side/:sid/messages', route(async (req, res) => {
  const ticket = await loadTicket(req, res, 'reply_ticket');
  if (!ticket) return;
  const conv = await conversation(req, res, ticket);
  if (!conv) return;
  const input = await guarded(req, res, ticket);
  if (input) answer(res, await side.reply({ ...(await context(req, ticket)), conv, input }));
}));

router.post('/:id/side/:sid/status', route(async (req, res) => {
  const ticket = await loadTicket(req, res, 'reply_ticket');
  if (!ticket) return;
  const conv = await conversation(req, res, ticket);
  if (conv) answer(res, await side.setStatus({ ...(await context(req, ticket)), conv, status: req.body?.status }));
}));

router.post('/:id/side/:sid/read', route(async (req, res) => {
  const ticket = await loadTicket(req, res, 'reply_ticket');
  if (!ticket) return;
  const conv = await conversation(req, res, ticket);
  if (conv) answer(res, await side.markRead({ db: req.guildDb, guildId: req.guildId, conv }));
}));

module.exports = router;
