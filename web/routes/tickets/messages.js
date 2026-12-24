// Conversation of a ticket: replies, notes, attachments, templates
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const FA = require('../../../utils/fieldAccess');
const { sendPushToGuild } = require('../push');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { staffReplyDmEmbed } = require('../../../utils/dmEmbeds');
const { ticketDmComponents } = require('../../../utils/components');
const { t, sendToMember } = require('../../../utils/i18n');
const { parseJsonField } = require('../../../utils/jsonField');
const multer = require('multer');
const { getManager, hasPerm, loadTicket, traceConfidential } = require('./common');

router.get('/:id/notes', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    await traceConfidential(req, ticket, 'notes');

    const notes = await req.guildDb(
      `SELECT id, author_id, author_tag, content, source, created_at, pinned_at, pinned_by_tag, edited_at, edit_history, deleted_at,
              reply_refs IS NOT NULL AS has_refs, JSON_UNQUOTE(JSON_EXTRACT(reply_refs, '$.fileLine')) AS file_line
       FROM ticket_notes WHERE ticket_id = ? ORDER BY created_at ASC`,
      [ticket.id]
    );
    const { editable } = require('../../../utils/replyEdits');
    // v12: what was masked in each message, and what still looks like a secret (the page shows it)
    const secrets = require('../../../utils/ticketSecrets'), { typesOf } = require('../../../utils/secretScan');
    const hidden = await secrets.hiddenOf(req.guildDb, ticket.id);
    const watch = await secrets.mode(req.guildDb) !== 'off';
    res.json(notes.map(({ has_refs, file_line, ...n }) => {
      const canEdit = editable({ ...n, has_refs });
      // Text to correct: the reply without its file line (the file itself cannot be changed)
      const fileLine = file_line && file_line !== 'null' ? `\n${file_line}` : null;
      return { ...n, edit_history: parseJsonField(n.edit_history, null), editable: canEdit,
        hidden: hidden.filter(h => h.note_id === n.id), secret_types: watch ? typesOf(n.content) : [],
        ...(canEdit ? { edit_text: fileLine && n.content.endsWith(fileLine) ? n.content.slice(0, -fileLine.length) : n.content } : {}) };
    }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/attachments — files kept from the e-mails of the ticket (tickets by e-mail)
router.get('/:id/attachments', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    // v12 (ROADMAP 2.6): a restricted file the person may not open is only marked as such
    res.json(FA.shapeFiles(await require('../../../utils/emailAttachments').listForTicket(req.guildDb, ticket.id), await FA.viewerOfReq(req), { canRestrict: hasPerm(req, 'reply_ticket') }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/attachments/:fileId — download (plain images may be shown in the page)
router.get('/:id/attachments/:fileId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    await traceConfidential(req, ticket, 'attachment');
    const found = await require('../../../utils/emailAttachments').fileFor(req.guildDb, req.guildId, ticket.id, parseInt(req.params.fileId));
    if (!found) return res.status(404).json({ error: 'Fichier introuvable' });
    // v12: download and preview are both refused for a restricted file
    if (!FA.canSeeFile(found.row, await FA.viewerOfReq(req))) return res.status(403).json({ error: 'Pièce jointe restreinte' });
    const name = encodeURIComponent(found.row.filename);
    res.set({
      'Content-Type': found.type,
      'Content-Disposition': `${found.inline && req.query.inline === '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    res.sendFile(found.file);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PUT /api/tickets/:id/attachments/:fileId/access { access: all|staff|grades|founders, gradeIds } — v12
// (ROADMAP 2.6): who may open a kept file. Staff who can answer and open the file; the new rule must
// still let them open it (a founder can always undo it).
router.put('/:id/attachments/:fileId/access', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const [row] = await req.guildDb('SELECT * FROM email_attachments WHERE id = ? AND ticket_id = ?', [parseInt(req.params.fileId) || 0, ticket.id]);
    if (!row) return res.status(404).json({ error: 'Fichier introuvable' });
    const viewer = await FA.viewerOfReq(req);
    if (!FA.canSeeFile(row, viewer)) return res.status(403).json({ error: 'Pièce jointe restreinte' });
    const access = req.body?.access;
    if (!FA.FILE_ACCESS.includes(access)) return res.status(400).json({ error: 'Accès à la pièce jointe invalide' });
    const grades = access === 'grades' ? await FA.checkGrades(req.guildDb, req.body.gradeIds ?? []) : { value: [] };
    if (grades.error) return res.status(400).json({ error: grades.error });
    if (access === 'grades' && !grades.value.length) return res.status(400).json({ error: 'Choisis au moins un grade' });
    const next = { access, access_grade_ids: JSON.stringify(grades.value) };
    if (!FA.canSeeFile(next, viewer)) return res.status(403).json({ error: 'Tu ne peux pas donner à une pièce jointe un accès que tu n\'as pas toi-même' });
    await req.guildDb('UPDATE email_attachments SET access = ?, access_grade_ids = ?, access_by = ? WHERE id = ?',
      [access, grades.value.length ? next.access_grade_ids : null, access === 'all' ? null : String(req.session.user.username || '').slice(0, 100), row.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_attachment_access', ticketId: ticket.id, targetType: 'attachment', targetId: row.id, details: { file: row.filename, from: row.access || 'all', to: access, grades: grades.value } });
    const [fresh] = await req.guildDb('SELECT id, note_id, filename, content_type, size, created_at, access, access_grade_ids, access_by, in_body FROM email_attachments WHERE id = ?', [row.id]);
    res.json(FA.shapeFiles([fresh], viewer, { canRestrict: true })[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/:id/notes', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;

    const { content } = req.body;
    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Contenu requis' });
    }
    if (content.length > 2000) {
      return res.status(400).json({ error: 'Contenu trop long (max 2000 caractères)' });
    }

    const secrets = require('../../../utils/ticketSecrets');
    const safe = await secrets.guardOutgoing(req, res, ticket, content.trim(), { internal: true });
    if (!safe) return;
    const trimmed = safe.content;
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_note', ticketId: ticket.id, details: { excerpt: trimmed.slice(0, 120) } });
    const result = await req.guildDb(
      'INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, "web")',
      [ticket.id, req.session.user.id, req.session.user.username, trimmed]
    );
    await secrets.keep(req.guildDb, { ticketId: ticket.id, noteId: result.insertId, sealed: safe.sealed, author: dashboardActor(req) });
    await require('../../../utils/ticketDrafts').clear(req.guildDb, req.session.user.id, ticket.id, 'note');
    require('../../../utils/webhookEmitter').fireNoteWebhook(req.guildDb, { ticketId: ticket.id, noteId: result.insertId, author: req.session.user.username, via: 'dashboard' });

    const client = req.app.locals.client;
    if (client && ticket.channel_id && ticket.status === 'open') {
      const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
      if (channel) {
        const L = await require('../../../utils/staffI18n').staffT(req.guildId, { client });
        await channel.send(`${L('note.dashboard', { by: req.session.user.username })}\n${trimmed}`).catch(() => null);
      }
    }

    const note = {
      id: result.insertId,
      author_id: req.session.user.id,
      author_tag: req.session.user.username,
      content: trimmed,
      source: 'web',
      created_at: new Date(),
      ...(safe.sealed.length ? { hidden: await secrets.hiddenOf(req.guildDb, ticket.id, result.insertId) } : {}),
    };
    broadcast('note', { ticketId: ticket.id, note }, req.guildId);
    require('../../../utils/followers').notifyFollowers(req.guildDb, req.guildId, ticket, { kind: 'note', by: req.session.user.username, byId: req.session.user.id, excerpt: trimmed }).catch(() => null);
    const mentioned = await require('../../../utils/mentions').notifyMentions(req.guildDb, client, req.guildId, ticket, trimmed, req.session.user);
    res.json({ ...note, mentioned });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Sends a staff reply to the ticket owner/participants and the Discord channel, records it and notifies.
// upload: { buffer, name } — a real file sent from the dashboard (attached to the channel
// message and to the member's DM; the history keeps the channel attachment URL).
// actor: who replies — the signed-in staff member, or an API key (API v3: { id: 'api:<key>', username, source: 'api' })
// reached: a person who already has it (a WhatsApp template, v14.9)
async function sendStaffReply(req, ticket, { content, file_url, anonymous, upload = null, actor = null, reached = null }) {
  const who = actor || dashboardActor(req);
  const sender = anonymous ? 'Support' : who.username;
  let msg = `--- ${sender} : ${content || ''}`.trim();
  if (file_url) msg += `\nFichier : ${file_url}`;

  const tm = getManager(req);
  const client = req.app.locals.client;
  const linkedUserIds = await tm.getAllLinkedUserIds(ticket.id);

  const channel = client && ticket.channel_id ? await client.channels.fetch(ticket.channel_id).catch(() => null) : null;
  // Where each copy goes, so the reply can be corrected or withdrawn later (utils/replyEdits.js)
  const refs = require('../../../utils/replyEdits').refsBuilder({ sender, format: 'text' });
  if (upload) {
    const sent = await channel?.send({ content: msg.slice(0, 2000), files: [{ attachment: upload.buffer, name: upload.name }] }).catch(() => null);
    file_url = sent?.attachments?.first?.()?.url || null;
    refs.channel(sent);
  } else if (channel) {
    refs.channel(await channel.send(msg).catch(() => null), file_url);
  }

  // DM: embed naming the server and the ticket (a member can have tickets on several servers)
  // Each member receives the reply in their language
  for (const userId of linkedUserIds) {
    if (userId === reached) continue;
    const dm = await sendToMember(client, userId, req.guildId, async () => {
      const dmEmbed = staffReplyDmEmbed(client, req.guildId, ticket, { sender, content, fileUrl: upload ? null : file_url });
      if (upload) dmEmbed.addFields({ name: t('reply.fileAttached'), value: upload.name.slice(0, 1024) });
      return {
        embeds: [dmEmbed], components: await ticketDmComponents(ticket, req.guildId, userId),
        ...(upload ? { files: [{ attachment: upload.buffer, name: upload.name }] } : {}),
      };
    }, { ticketId: ticket.id, sender: { id: who.id, anonymous: !!anonymous } });
    refs.dm(userId, dm);
    // Without a Discord channel (ticket format « database »), the history keeps the file of the DM
    if (upload && !file_url) file_url = dm?.attachments?.first?.()?.url || null;
  }

  await tm.recordStaffResponse(ticket.id, who);
  await tm.updateLastMessage(ticket.id);

  await recordEvent(req.guildDb, {
    actor: who, action: 'ticket_reply', ticketId: ticket.id,
    details: { anonymous: !!anonymous, excerpt: (content || upload?.name || file_url || '').slice(0, 120), ...(upload ? { file: upload.name } : {}) },
  });
  const noteAuthorTag = anonymous ? `${who.username} (anonyme)` : who.username;
  const fileLine = upload ? `📎 ${upload.name}${file_url ? ` : ${file_url}` : ''}` : (file_url || null);
  const noteContent = [content, fileLine].filter(Boolean).join('\n');
  refs.file(fileLine);
  const result = await req.guildDb(
    'INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, reply_refs) VALUES (?, ?, ?, ?, "reply", ?)',
    [ticket.id, who.id, noteAuthorTag, noteContent, refs.json()]
  );

  const replyNote = {
    id: result.insertId,
    author_id: who.id,
    author_tag: noteAuthorTag,
    content: noteContent,
    source: 'reply',
    editable: true,
    created_at: new Date()
  };
  broadcast('note', { ticketId: ticket.id, note: replyNote }, req.guildId);
  require('../../../utils/followers').notifyFollowers(req.guildDb, req.guildId, ticket, { kind: 'reply', by: noteAuthorTag, byId: who.id, excerpt: noteContent }).catch(() => null);
  // Push notification to all subscribers of this guild when staff replies
  sendPushToGuild(req.guildId, {
    type: 'reply',
    title: `Réponse #${ticket.id}`,
    body: `${anonymous ? 'Support' : who.username} : ${(content || 'Fichier joint').slice(0, 100)}`,
    ticketId: ticket.id,
  }).catch(() => null);
  return replyNote;
}
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const uploadOne = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 6 } }).single('file');
const cleanFileName = n => (String(n || 'fichier').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'fichier').slice(0, 100);

router.post('/:id/reply-file', (req, res, next) => uploadOne(req, res, err => {
  if (!err) return next();
  res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux (8 Mo max)' : 'Envoi du fichier invalide' });
}), async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    if (!req.file?.buffer?.length) return res.status(400).json({ error: 'Fichier requis' });
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (content.length > 2000) return res.status(400).json({ error: 'Contenu trop long (max 2000)' });
    if (!req.app.locals.client) return res.status(503).json({ error: 'Bot Discord non disponible' });
    // v11: a file of the staff goes through the antivirus too; refused, nothing is sent
    const av = await require('../../../utils/antivirus').screenUpload(req.guildDb, req.file.buffer, req.file.originalname, dashboardActor(req));
    if (!av.ok) return res.status(av.status).json({ error: av.error });
    if (!(await require('../../../utils/ticketEditGuard').checkReply(req, res, ticket))) return;
    const safe = await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, content);
    if (!safe) return;
    const note = await sendStaffReply(req, ticket, {
      content: safe.content, anonymous: req.body.anonymous === 'true',
      upload: { buffer: req.file.buffer, name: cleanFileName(req.file.originalname) },
    });
    await require('../../../utils/ticketDrafts').clear(req.guildDb, req.session.user.id, ticket.id, 'reply');
    res.json({ ok: true, note });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/apply-template { templateId, content, anonymous } — macro: sends the
// (possibly edited) reply, then applies the template's actions. Each action needs its own
// permission; refused or impossible actions are reported, not fatal.
router.post('/:id/apply-template', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    const tpl = await require('../templates').visibleTemplate(req, req.body.templateId);
    if (!tpl) return res.status(404).json({ error: 'Modèle introuvable' });
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'Contenu requis' });
    if (content.length > 2000) return res.status(400).json({ error: 'Contenu trop long (max 2000)' });
    if (!(await require('../../../utils/ticketEditGuard').checkReply(req, res, ticket))) return;

    const safe = await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, content);
    if (!safe) return;
    await sendStaffReply(req, ticket, { content: safe.content, anonymous: !!req.body.anonymous });
    if (tpl.scope === 'instance') await require('../../../utils/instanceTemplates').countInstanceTemplateUse(tpl.id);
    else await req.guildDb('UPDATE reply_templates SET use_count = use_count + 1 WHERE id = ?', [tpl.id]);

    const tm = getManager(req);
    const { applied, warnings } = await require('../../../utils/macroActions').applyMacroActions({
      client: req.app.locals.client, db: req.guildDb, guildId: req.guildId, tm, ticket, actions: tpl.actions, actor: dashboardActor(req), can: p => hasPerm(req, p),
    });
    const [fresh] = await req.guildDb('SELECT status, stage, priority FROM tickets WHERE id = ?', [ticket.id]);
    broadcast('ticket', { id: ticket.id, ...fresh, assignees: await tm.getAssignees(ticket.id) }, req.guildId);
    res.json({ ok: true, applied, warnings, ticket: fresh });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/followup { content } — get back to the member of a closed ticket (after a
// low rating): DM with the reopen button when still allowed, history note, follow-up recorded.
router.post('/:id/followup', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'closed') return res.status(400).json({ error: 'Le ticket est encore ouvert : réponds-y normalement' });
    const written = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!written || written.length > 2000) return res.status(400).json({ error: 'Message requis (2000 caractères max)' });
    const client = req.app.locals.client;
    const [cfg] = await req.guildDb('SELECT member_reopen_days FROM guild_config WHERE id = 1');
    const days = Number(cfg?.member_reopen_days ?? 7);
    const canReopen = days > 0 && !ticket.merged_into && ticket.closed_at && (Date.now() - new Date(ticket.closed_at).getTime()) < days * 864e5;
    const { memberReopenButton } = require('../../../utils/components');
    const safe = await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, written);
    if (!safe) return;
    const { content } = safe;
    const sent = await sendToMember(client, ticket.owner_id, req.guildId, () => ({
      embeds: [staffReplyDmEmbed(client, req.guildId, ticket, { sender: req.session.user.username, content })],
      components: canReopen ? [memberReopenButton(ticket.id, req.guildId)] : [],
    }), { ticketId: ticket.id });
    if (!sent) return res.status(502).json({ error: 'Impossible d\'envoyer le MP au membre (MP fermés ?)' });
    await req.guildDb('UPDATE tickets SET followup_at = NOW(), followup_by_tag = ? WHERE id = ?', [req.session.user.username, ticket.id]);
    const r = await req.guildDb('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, "reply")',
      [ticket.id, req.session.user.id, req.session.user.username, content]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_followup', ticketId: ticket.id, details: { excerpt: content.slice(0, 120) } });
    broadcast('note', { ticketId: ticket.id, note: { id: r.insertId, ticket_id: ticket.id, author_id: req.session.user.id, author_tag: req.session.user.username, content, source: 'reply', created_at: new Date() } }, req.guildId);
    broadcast('ticket', { id: ticket.id, followup_at: new Date(), followup_by_tag: req.session.user.username }, req.guildId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/:id/reply', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });

    const { content, file_url, anonymous } = req.body;
    if (!content && !file_url) return res.status(400).json({ error: 'Contenu requis' });
    if (content && typeof content !== 'string') return res.status(400).json({ error: 'Contenu invalide' });
    if (content && content.length > 2000) return res.status(400).json({ error: 'Contenu trop long (max 2000)' });
    if (file_url !== undefined && file_url !== null) {
      if (typeof file_url !== 'string') return res.status(400).json({ error: 'file_url invalide' });
      let parsedUrl;
      try { parsedUrl = new URL(file_url); } catch { return res.status(400).json({ error: 'file_url invalide' }); }
      if (parsedUrl.protocol !== 'https:') return res.status(400).json({ error: 'file_url doit être HTTPS' });
      const ALLOWED_HOSTS = ['cdn.discordapp.com', 'media.discordapp.net', 'images-ext-1.discordapp.net', 'images-ext-2.discordapp.net'];
      if (!ALLOWED_HOSTS.includes(parsedUrl.hostname)) {
        return res.status(400).json({ error: 'file_url : hôte non autorisé (Discord CDN uniquement)' });
      }
    }

    if (!(await require('../../../utils/ticketEditGuard').checkReply(req, res, ticket))) return;
    const safe = await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, content || '');
    if (!safe) return;
    const replyNote = await sendStaffReply(req, ticket, { content: safe.content, file_url, anonymous });
    await require('../../../utils/ticketDrafts').clear(req.guildDb, req.session.user.id, ticket.id, 'reply');
    res.json(replyNote);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// v14.9: WhatsApp templates, when the 24 hours are over (utils/waTemplates.js)
router.get('/:id/whatsapp-templates', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/waTemplates').list(req.guildId, req.guildDb, { fresh: req.query.fresh === '1' });
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/whatsapp-template', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    if (!(await require('../../../utils/ticketEditGuard').checkReply(req, res, ticket))) return;
    const { name, language, values } = req.body || {};
    const given = values && typeof values === 'object' ? values : {};
    if (!(await require('../../../utils/ticketSecrets').guardOutgoing(req, res, ticket, Object.values(given).join(' ')))) return;
    const r = await require('../../../utils/waTemplates').send(req.guildId, req.guildDb, ticket, { name, language, values: given });
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(await sendStaffReply(req, ticket, { content: r.text, anonymous: false, reached: ticket.owner_id }));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
// POST /api/tickets/:id/follow-link/replace — the link of the requester stops, a new one leaves by e-mail
router.post('/:id/follow-link/replace', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/followLinks').replace(req.guildDb, req.guildId, ticket.id);
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'follow_link_replace', ticketId: ticket.id });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/tickets/:id/notes/:noteId/pin { pinned } — pin an internal note at the top of the ticket
const MAX_PINNED = 5;
router.post('/:id/notes/:noteId/pin', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const [note] = await req.guildDb('SELECT id, source, pinned_at FROM ticket_notes WHERE id = ? AND ticket_id = ?', [parseInt(req.params.noteId) || 0, ticket.id]);
    if (!note) return res.status(404).json({ error: 'Note introuvable' });
    if (note.source !== 'web') return res.status(400).json({ error: 'Seules les notes internes peuvent être épinglées' });
    const pinned = !!req.body?.pinned;
    if (pinned && !note.pinned_at) {
      const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ? AND pinned_at IS NOT NULL', [ticket.id]);
      if (Number(n) >= MAX_PINNED) return res.status(400).json({ error: `${MAX_PINNED} notes épinglées au maximum` });
    }
    await req.guildDb('UPDATE ticket_notes SET pinned_at = ?, pinned_by_tag = ? WHERE id = ?',
      [pinned ? new Date() : null, pinned ? req.session.user.username : null, note.id]);
    const [updated] = await req.guildDb('SELECT id, author_id, author_tag, content, source, created_at, pinned_at, pinned_by_tag FROM ticket_notes WHERE id = ?', [note.id]);
    broadcast('note_update', { ticketId: ticket.id, note: updated }, req.guildId);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: pinned ? 'note_pin' : 'note_unpin', ticketId: ticket.id, details: { excerpt: updated.content.slice(0, 120) } });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/tickets/:id/notes/:noteId { content } — corrects a staff reply already sent (the
// member's DMs and the channel copy are edited too) or an internal note. Author or founder only.
router.patch('/:id/notes/:noteId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const [note] = await req.guildDb('SELECT * FROM ticket_notes WHERE id = ? AND ticket_id = ?', [parseInt(req.params.noteId) || 0, ticket.id]);
    if (!note) return res.status(404).json({ error: 'Message introuvable' });
    if (!req.userIsFondateur && note.author_id !== req.session.user.id) return res.status(403).json({ error: 'Seul l\'auteur peut modifier ce message' });
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: 'Contenu requis' });
    if (content.length > 2000) return res.status(400).json({ error: 'Contenu trop long (max 2000 caractères)' });
    if (note.source === 'reply') {
      const r = await require('../../../utils/replyEdits').editReply({
        client: req.app.locals.client, db: req.guildDb, guildId: req.guildId, ticket, note, content, actor: dashboardActor(req),
      });
      if (r.error) return res.status(400).json({ error: r.error });
      return res.json(r);
    }
    if (note.source !== 'web') return res.status(400).json({ error: 'Seules tes réponses et tes notes internes peuvent être modifiées' });
    const history = [...(parseJsonField(note.edit_history, []) || []), { content: note.content, at: new Date().toISOString() }].slice(-10);
    await req.guildDb('UPDATE ticket_notes SET content = ?, edit_history = ?, edited_at = NOW() WHERE id = ?', [content, JSON.stringify(history), note.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'note_edit', ticketId: ticket.id, details: { before: String(note.content).slice(0, 120), after: content.slice(0, 120) } });
    const [updated] = await req.guildDb('SELECT id, author_id, author_tag, content, source, created_at, pinned_at, pinned_by_tag, edited_at, edit_history, deleted_at FROM ticket_notes WHERE id = ?', [note.id]);
    broadcast('note_update', { ticketId: ticket.id, note: { ...updated, edit_history: parseJsonField(updated.edit_history, null) } }, req.guildId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id/notes/:noteId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const [note] = await req.guildDb('SELECT * FROM ticket_notes WHERE id = ?', [req.params.noteId]);
    if (!note) return res.status(404).json({ error: 'Note introuvable' });
    if (note.ticket_id !== ticket.id) {
      return res.status(400).json({ error: 'Note invalide' });
    }
    if (!req.userIsFondateur && note.author_id !== req.session.user.id) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    // A reply sent with its refs is withdrawn (DMs deleted), not erased from the history
    if (note.source === 'reply' && note.reply_refs) {
      if (!hasPerm(req, 'reply_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
      const r = await require('../../../utils/replyEdits').retractReply({
        client: req.app.locals.client, db: req.guildDb, guildId: req.guildId, ticket, note, actor: dashboardActor(req),
      });
      if (r.error) return res.status(400).json({ error: r.error });
      return res.json({ ...r, retracted: true });
    }
    await req.guildDb('DELETE FROM ticket_notes WHERE id = ?', [note.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'note_delete', ticketId: ticket.id, details: { author: note.author_tag, excerpt: String(note.content || '').slice(0, 120) } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// v20: POST /api/tickets/:id/template-preview { templateId } or { content, actions } — a template tried on
// this ticket: its text filled in, and what each action would do. Nothing is written nor sent
router.post('/:id/template-preview', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const T = require('../templates');
    let template;
    if (req.body?.templateId !== undefined) template = await T.visibleTemplate(req, req.body.templateId);
    else {
      const actions = T.cleanActions(req.body?.actions), content = typeof req.body?.content === 'string' ? req.body.content : '';
      if (actions.error || content.length > 2000) return res.status(400).json({ error: actions.error || 'Contenu trop long (max 2000)' });
      template = { content, actions: actions.value };
    }
    if (!template) return res.status(404).json({ error: 'Modèle introuvable' });
    res.json(await require('../../../utils/macroPlan').planTemplate({
      db: req.guildDb, tm: getManager(req), client: req.app.locals.client, ticket, template, actor: dashboardActor(req),
      viewer: await require('../../../utils/fieldAccess').viewerOfReq(req), can: p => hasPerm(req, p),
    }));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

module.exports = router;
module.exports.sendStaffReply = sendStaffReply;
