// One ticket: its page, its history, its SLA, its PDF
const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../../utils/gradePermissions');
const { slaStatus } = require('../../../utils/sla');
const { fieldsForTicket } = require('../../../utils/ticketFields');
const FA = require('../../../utils/fieldAccess');
const { dashboardActor } = require('../../../utils/audit');
const { escapeHtml } = require('../../../utils/transcript');
const TL = require('../../../utils/ticketLinks');
const { getManager, hasPerm, linkedTickets, loadTicket, traceConfidential } = require('./common');

router.get('/:id', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    await traceConfidential(req, ticket, 'view');

    const [participantRows, transcript, rating] = await Promise.all([
      req.guildDb('SELECT user_id FROM ticket_participants WHERE ticket_id = ?', [ticket.id]),
      req.guildDb('SELECT id, created_by_tag, created_at, message_count FROM transcript_snapshots WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 1', [ticket.id]),
      req.guildDb('SELECT id, rating, comment, rated_at FROM ticket_ratings WHERE ticket_id = ? LIMIT 1', [ticket.id])
    ]);

    const client = req.app.locals.client;
    const participants = await Promise.all(
      participantRows.map(async p => {
        const u = await client?.users.fetch(p.user_id).catch(() => null);
        return { id: p.user_id, tag: u?.username || p.user_id };
      })
    );

    const [cfgRow] = await req.guildDb('SELECT ticket_category_id, waiting_category_id, in_progress_category_id, sla_open_hours, sla_waiting_hours, sla_in_progress_hours, low_rating_threshold, ticket_mode FROM guild_config WHERE id = 1');
    const cfg = await require('../../../utils/stages').withStageSla(req.guildDb, cfgRow);
    const thread = cfg?.ticket_mode === 'thread';
    const NEXT = require('../../../utils/ticketNext'); // v20: what is expected on this ticket
    const stageList = await require('../../../utils/stages').listStages(req.guildDb, cfgRow);
    res.json({
      ...ticket,
      pinned: await require('../../../utils/ticketPins').isPinned(req.guildDb, req.session.user.id, ticket.id).catch(() => false), // v12
      participants,
      assignees: await getManager(req).getAssignees(ticket.id),
      // Stages whose Discord category is configured (Paramètres)
      // Threads: every stage is available (no category involved)
      stages: Object.fromEntries(stageList.map(s => [s.key, thread || !!s.categoryId])),
      voiceUrl: ticket.voice_channel_id ? `https://discord.com/channels/${req.guildId}/${ticket.voice_channel_id}` : null,
      following: await require('../../../utils/followers').isFollowing(req.guildDb, ticket.id, req.session.user.id),
      sla: slaStatus(ticket, cfg),
      next: NEXT.nextStep((await NEXT.withLastMessages(req.guildDb, [ticket]))[0]),
      // SLA objectives: time to first response and to resolution (utils/slaPolicies.js)
      // v12 (ROADMAP 2.4): with the objective's name and the contract that gave it
      objectives: await (async () => {
        const S = require('../../../utils/slaPolicies'), o = S.objectives(ticket);
        return o && { ...o, ...(await S.objectiveSource(req.guildDb, ticket).catch(() => null)) };
      })(),
      organization: ticket.organization_id ? ((await req.guildDb('SELECT id, name FROM organizations WHERE id = ?', [ticket.organization_id]).catch(() => []))[0] || null) : null,
      // The organisation's contract in force (v7): its balance, next to the time spent
      contract: await (async () => { const c = await require('../../../utils/contracts').activeFor(req.guildDb, ticket.organization_id).catch(() => null); return c && { id: c.id, name: c.name, kind: c.kind, quota: c.quota, used: c.used, remaining: c.remaining, percent: c.percent, endsOn: c.endsOn }; })(),
      lowRatingThreshold: Number(cfg?.low_rating_threshold ?? 2),
      links: await linkedTickets(req, ticket.id),
      children: await TL.progress(req.guildDb, ticket.id),
      skills: await require('../../../utils/skills').ofTicket(req.guildDb, ticket),
      nextLevel: ticket.status === 'open' ? await require('../../../utils/supportLevels').nextTeam(req.guildDb, ticket) : null,
      liveChat: await require('../../../utils/liveChat').stateOf(req.guildDb, ticket.id),
      closeChildrenWithParent: Number((await req.guildDb('SELECT close_children_with_parent FROM guild_config WHERE id = 1').catch(() => []))[0]?.close_children_with_parent) === 1,
      fields: await fieldsForTicket(req.guildDb, ticket.id, await FA.viewerOfReq(req)),
      // v12: template variables of the fields this person may not see (they become empty, never their value)
      masked_vars: (await FA.fieldRights(req.guildDb, await FA.viewerOfReq(req))).hiddenVars,
      transcript: transcript[0] || null,
      rating: rating[0] || null,
      // Incident or request (utils/ticketTypes.js): shown only when the space uses types
      types: await (async () => { const t = await require('../../../utils/ticketTypes').typeSettings(req.guildDb); return { enabled: t.enabled, labels: t.labels }; })(),
      resolutionSettings: await require('../../../utils/resolution').resolutionSettings(req.guildDb),
      priorityMatrix: await require('../../../utils/priorityMatrix').matrixSettings(req.guildDb),
      // v12.1: the colours of the messages imposed by the space (null: each person's own)
      messageColors: await require('../../../utils/messageColors').spaceColors(req.guildDb),
      // v12.3: the last e-mail to the requester did not arrive (utils/emailBounces.js)
      emailProblem: await require('../../../utils/emailBounces').forTicket(req.guildDb, ticket.id),
      // v14.3: conversations with third parties (utils/sideConversations.js), for the mark on their tab
      side: await require('../../../utils/sideConversations').counts(req.guildDb, ticket.id),
      // v12.4: WhatsApp refuses a free answer 24 h after the person's last message (utils/messaging.js)
      followLink: !!Number(ticket.follow_version) && !!(await require('../../../utils/followLinks').active(req.guildId, ticket.id).catch(() => null)), // v14.9
      messaging: await require('../../../utils/messaging').stateOf(req.guildDb, ticket.owner_id),
      // v13: opened by phone, an answer written here reaches nobody (utils/telephony.js)
      phoneCall: await require('../../../utils/telephony').stateOf(req.guildDb, ticket.owner_id),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/kb-suggestions — knowledge base articles matching the ticket (v11, utils/kbSuggest.js)
router.get('/:id/kb-suggestions', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    // v12 (ROADMAP 3.1): only the articles this person reads (a team's, a grades' article)
    res.json(await require('../../../utils/kbSuggest').suggest(req.guildDb, req.guildId, ticket, { filter: await require('../../../utils/kbAccess').staffFilter(req) }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/kb-search?q=&mode=reply|note — the articles offered by « ?? » in the reply box (v15.2)
router.get('/:id/kb-search', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json(await require('../../../utils/kbSuggest').forComposer(req.guildDb, req.guildId, ticket, { q, reply: req.query.mode !== 'note', filter: await require('../../../utils/kbAccess').staffFilter(req) }));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/:id/requester — the contact and their other tickets, read from the ticket (v15.2)
router.get('/:id/requester', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/requesterContext').of(req.guildDb, ticket, await visibilityFilter(req)));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.get('/:id/history', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;

    // v15.2: only the tickets the reader may see, whatever the address the person wrote from
    const vis = await visibilityFilter(req);
    const owners = ticket.anonymized_at ? [ticket.owner_id] : (await require('../../../utils/contacts').resolve(req.guildDb, ticket.owner_id)).identities.map(i => i.value);
    const history = await req.guildDb(
      `SELECT id, status, subject, priority, claimed_by, created_at, closed_at, closed_by_tag
       FROM tickets WHERE owner_id IN (?) AND ${vis.sql} ORDER BY created_at DESC`,
      [owners, ...vis.params]
    );
    res.json(history);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /:id/journal?kind=&before= — what happened on this ticket, before and after (v20, utils/ticketJournal.js)
router.get('/:id/journal', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const kind = Object.hasOwn(require('../../../utils/ticketJournal').KINDS, String(req.query.kind)) ? String(req.query.kind) : null;
    res.json(await require('../../../utils/ticketJournal').journal(req.guildDb, ticket, { viewer: await FA.viewerOfReq(req), vis: await visibilityFilter(req), kind, before: parseInt(req.query.before) || null }));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// ── SLA history (v12, ROADMAP 2.3, utils/slaEvents.js) ──
// GET /:id/sla — pauses, resumptions, breaches and next responses in time; canJustify: the reader
// may mark a breach as justified (permission « Paramètres »).
// PUT /:id/sla/events/:eventId/justification { reason } ; DELETE — the same, withdrawn
router.get('/:id/sla', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json({ events: await require('../../../utils/slaEvents').listForTicket(req.guildDb, ticket), canJustify: hasPerm(req, 'manage_settings') });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
const justifyRoute = withdraw => async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'manage_settings');
    if (!ticket) return;
    const r = await require('../../../utils/slaEvents').justify(req.guildDb, { ticketId: ticket.id, eventId: parseInt(req.params.eventId) || 0, reason: withdraw ? null : req.body?.reason, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ events: await require('../../../utils/slaEvents').listForTicket(req.guildDb, ticket), canJustify: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
};
router.put('/:id/sla/events/:eventId/justification', justifyRoute(false));
router.delete('/:id/sla/events/:eventId/justification', justifyRoute(true));

// GET /api/tickets/:id/similar — closed tickets about the same problem, with the reply that closed them
router.get('/:id/similar', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    res.json(await require('../../../utils/similarTickets').findSimilarTickets(req.guildDb, ticket, vis));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/access-log — who opened this confidential ticket, and when (founders only)
router.get('/:id/access-log', async (req, res) => {
  try {
    if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const rows = await req.guildDb('SELECT user_id, user_tag, kind, ip, created_at FROM ticket_access_log WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 200', [ticket.id]);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/:id/pdf', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    await traceConfidential(req, ticket, 'pdf');

    const notes = await req.guildDb(
      'SELECT author_tag, content, source, created_at FROM ticket_notes WHERE ticket_id = ? ORDER BY created_at ASC',
      [ticket.id]
    );

    const nonce = require('crypto').randomBytes(16).toString('base64');
    const SOURCE_LABEL = { reply: 'Réponse Staff', user: 'Utilisateur', discord: 'Discord', web: 'Note interne' };
    const SOURCE_COLOR = { reply: '#4f46e5', user: '#7c3aed', discord: '#1e3a5f', web: '#374151' };

    const esc = s => escapeHtml(s || '');

    const notesHtml = notes.map(n => `
      <div class="message" style="border-left:3px solid ${SOURCE_COLOR[n.source] || '#374151'};padding:10px 14px;margin:10px 0;background:#f9fafb;border-radius:4px">
        <div class="meta" style="font-size:11px;color:#6b7280;margin-bottom:4px">
          <strong>${esc(n.author_tag)}</strong> · ${esc(SOURCE_LABEL[n.source] || n.source)} · ${new Date(n.created_at).toLocaleString('fr-FR')}
        </div>
        <div style="font-size:13px;white-space:pre-wrap;word-break:break-word">${esc(n.content)}</div>
      </div>`).join('');
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Ticket #${ticket.id} — ${esc(ticket.subject || 'Sans sujet')}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,sans-serif;color:#111827;background:#fff;max-width:800px;margin:0 auto;padding:24px}
  h1{font-size:20px;margin:0 0 4px}
  .meta-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:#f3f4f6;padding:14px;border-radius:8px;margin:16px 0}
  .meta-cell{font-size:12px;color:#6b7280}.meta-cell strong{display:block;font-size:13px;color:#111827;margin-top:2px}
  hr{border:0;border-top:1px solid #e5e7eb;margin:20px 0}
  @media print{body{padding:0}button{display:none}}
</style></head><body>
<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
  <h1>Ticket #${ticket.id} — ${esc(ticket.subject || 'Sans sujet')}</h1>
  <button id="print" style="padding:8px 14px;background:#4f46e5;color:#fff;border:0;border-radius:6px;cursor:pointer;font-size:13px">Imprimer / PDF</button>
</div>
<div class="meta-grid">
  <div class="meta-cell">Utilisateur<strong>${esc(ticket.owner_tag) || '—'}</strong></div>
  <div class="meta-cell">Statut<strong>${ticket.status === 'open' ? 'Ouvert' : 'Fermé'}</strong></div>
  <div class="meta-cell">Priorité<strong>${ticket.priority}</strong></div>
  <div class="meta-cell">Pris en charge<strong>${esc(ticket.claimed_by) || '—'}</strong></div>
  <div class="meta-cell">Créé le<strong>${ticket.created_at ? new Date(ticket.created_at).toLocaleString('fr-FR') : '—'}</strong></div>
  <div class="meta-cell">Fermé le<strong>${ticket.closed_at ? new Date(ticket.closed_at).toLocaleString('fr-FR') : '—'}</strong></div>
</div>
<hr>
<h2 style="font-size:14px;color:#374151;margin:0 0 12px">Historique des messages (${notes.length})</h2>
${notesHtml || '<p style="color:#6b7280;font-size:13px;text-align:center;padding:20px">Aucun message</p>'}
<div style="margin-top:24px;font-size:11px;color:#9ca3af;text-align:center">
  Exporté le ${new Date().toLocaleString('fr-FR')} — ${escapeHtml(require('../../../utils/instance').instanceName(req.app.locals.client))}
</div>
<script nonce="${nonce}">document.getElementById('print').addEventListener('click', () => window.print());</script>
</body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'`);
    res.send(html);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
