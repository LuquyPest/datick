// Secrets of a ticket (v12, utils/ticketSecrets.js).
// Staff side, on the router of the tickets (view_tickets + reply_ticket, visibility of the ticket):
//   GET    /api/tickets/:id/secrets                  → { mode, secrets } without any value
//   POST   /api/tickets/:id/secrets                  { value, label, hours } → a link that opens once
//   POST   /api/tickets/:id/secrets/request          { label, hours } → a link to give a value once
//   POST   /api/tickets/:id/secrets/:secretId/reveal → { value }, written to the journal
//   DELETE /api/tickets/:id/secrets/:secretId        → value erased, link closed
//   POST   /api/tickets/:id/notes/:noteId/mask       → secrets taken out of a message already there
// Public side, by the link (token in the body):
//   POST /api/secrets/link { token } → what the page shows, nothing is used yet
//   POST /api/secrets/open { token, attempt } → { value }, once (again to the same attempt for two minutes)
//   POST /api/secrets/give { token, value, attempt } → once
const express = require('express');
const S = require('../../utils/ticketSecrets');
const { dashboardActor } = require('../../utils/audit');

const PERM = 'reply_ticket';

function register(router, { loadTicket, traceConfidential }) {
  const route = (method, path, handler) => router[method](path, async (req, res, next) => {
    try {
      const ticket = await loadTicket(req, res, PERM);
      if (!ticket) return;
      const out = await handler(req, ticket);
      if (out.error) return res.status(out.status).json({ error: out.error });
      res.json(out);
    } catch (err) { next(err); }
  });
  const num = v => (/^\d{1,9}$/.test(String(v)) ? Number(v) : 0);

  route('get', '/:id/secrets', async (req, ticket) => ({ mode: await S.mode(req.guildDb), secrets: await S.list(req.guildDb, ticket.id) }));
  const link = kind => (req, ticket) => {
    // The demonstration is open to anyone: no link of its own carries someone's text
    if (req.session.user?.demo) return { error: 'Indisponible dans la démonstration', status: 403 };
    return S.createLink({ db: req.guildDb, guildId: req.guildId, ticket, kind, value: req.body?.value, label: req.body?.label, hours: req.body?.hours ?? 24, actor: dashboardActor(req) })
      .then(r => (r.error ? r : { id: r.id, url: r.url }));
  };
  route('post', '/:id/secrets', link('share'));
  route('post', '/:id/secrets/request', link('request'));
  route('post', '/:id/secrets/:secretId/reveal', async (req, ticket) => {
    await traceConfidential(req, ticket, 'secret');
    return S.reveal(req.guildDb, { ticket, id: num(req.params.secretId), actor: dashboardActor(req) });
  });
  route('delete', '/:id/secrets/:secretId', (req, ticket) => S.erase(req.guildDb, { guildId: req.guildId, ticket, id: num(req.params.secretId), actor: dashboardActor(req) }));
  route('post', '/:id/notes/:noteId/mask', async (req, ticket) => {
    const [note] = await req.guildDb('SELECT * FROM ticket_notes WHERE id = ? AND ticket_id = ?', [num(req.params.noteId), ticket.id]);
    if (!note) return { error: 'Message introuvable', status: 404 };
    return S.maskNote({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket, note, actor: dashboardActor(req) });
  });
}

const pub = express.Router();
const closed = require('../../utils/closedLinks');
const linkRoute = (path, handler, again) => pub.post(path, async (req, res, next) => {
  try {
    const found = await S.findByToken(req.body?.token);
    const out = found && await handler(found, req);
    if (!out) {
      const why = await S.whyGone(req.body?.token, req.body?.attempt), same = again && await again(req, why);
      return same ? res.json(same) : closed.gone(res, why);
    }
    if (out.error) return res.status(400).json({ error: out.error });
    res.json(out);
  } catch (err) { next(err); }
});
// Never the conversation, nor the subject: whoever holds the link sees which space it comes from
linkRoute('/link', async ({ db, space, row }) => ({ space: space || 'Support', kind: row.kind, label: row.label, expiresAt: row.expires_at, brand: await require('../../utils/clientBrand').clientBrand(db, space) }));
linkRoute('/open', (found, req) => S.openShare(found, req.ip, { token: req.body?.token, attempt: req.body?.attempt }), async (req, why) => {
  const value = why?.reason === 'used' ? await S.readAgain(req.body?.token, req.body?.attempt) : null;
  return value === null ? null : { value, again: true };
});
linkRoute('/give', (found, req) => {
  const value = req.body?.value;
  if (typeof value !== 'string' || !value.trim() || value.length > S.VALUE_MAX) return { error: `Valeur requise (${S.VALUE_MAX} caractères au plus)` };
  return S.give(found, value, { client: req.app.locals.client, ip: req.ip, attempt: req.body?.attempt });
}, (req, why) => (why?.again ? { ok: true, again: true } : null));

module.exports = { register, pub };
