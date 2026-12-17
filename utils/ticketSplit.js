// Splitting a ticket (v9, conception/v9.md §3.1): the reverse of the merge. Some messages of an open
// ticket become a new ticket of the same requester, opened as if they had opened it (channel or
// thread, or a ticket without Discord; type, organisation, rules, team, SLA). The messages are
// copied with their author and date and stay in the original ticket, whose history loses nothing;
// their kept files are copied too. Both tickets are linked (« related ») and get a system note.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EmbedBuilder } = require('discord.js');
const { recordEvent } = require('./audit');
const { broadcast } = require('./sse');
const { t, sendToMember } = require('./i18n');

const MAX_NOTES = 50;
const SUBJECT_MAX = 100;
const COPIED = ['user', 'reply', 'discord', 'web', 'scheduled']; // never the system lines

const cleanSubject = s => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, SUBJECT_MAX) : '');

// The kept files of the copied notes, copied under new names (each ticket's retention removes its own)
async function copyFiles(db, guildId, fromTicketId, toTicketId, noteMap) {
  const rows = await db('SELECT * FROM email_attachments WHERE ticket_id = ? AND note_id IN (?)', [fromTicketId, [...noteMap.keys()]]).catch(() => []);
  if (!rows.length) return { copied: 0, skipped: 0 };
  const fileStore = require('./fileStore');
  const dir = fileStore.dirs(guildId).files;
  // v12 (ROADMAP 4.9): the copies take room too; without any left, the files stay in the first ticket
  const own = require('./emailAttachments').attachSettings((await db('SELECT * FROM email_settings WHERE id = 1').catch(() => []))[0]);
  let n = 0, skipped = 0;
  for (const r of rows) {
    const place = await fileStore.reserve(db, guildId, Number(r.size) || 0, { ownMb: own.quotaMb });
    if (!place.ok) { skipped++; continue; }
    try { if (await fileStore.withLock(guildId, () => copyOne(db, dir, r, toTicketId, noteMap))) n++; } finally { await fileStore.release(guildId, [place.id]); }
  }
  return { copied: n, skipped };
}
async function copyOne(db, dir, r, toTicketId, noteMap) {
  const stored = crypto.randomBytes(16).toString('hex');
  try { fs.copyFileSync(path.join(dir, r.stored_name), path.join(dir, stored)); } catch { return false; } // file already purged
  // v12 (ROADMAP 2.6): the copy keeps who may open it
  await db('INSERT INTO email_attachments (ticket_id, note_id, filename, content_type, size, sha256, stored_name, access, access_grade_ids, access_by, type_checked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [toTicketId, noteMap.get(r.note_id), r.filename, r.content_type, r.size, r.sha256, stored, r.access || 'all', r.access_grade_ids ?? null, r.access_by ?? null, r.type_checked ? 1 : 0]);
  return true;
}

// Summary posted in the new ticket's channel: who wrote what, when, from which ticket
function summaryEmbed(L, sourceId, notes) {
  let text = '';
  for (const [i, n] of notes.entries()) {
    const when = new Date(n.created_at).toISOString().slice(0, 16).replace('T', ' ');
    const line = `**${n.author_tag}** · ${when} UTC\n${String(n.content).slice(0, 600)}\n\n`;
    if ((text + line).length > 3900) { text += `… +${notes.length - i}`; break; }
    text += line;
  }
  return new EmbedBuilder().setColor(0x4e5058).setAuthor({ name: L('split.from', { id: sourceId }) }).setDescription(text.trim() || '—');
}

// → { ok: true, ticket, copied, files } or { ok: false, error, status }
async function splitTicket({ db, client, guildId, tm, source, subject, noteIds, byUser, staffL }) {
  if (source.status !== 'open') return { ok: false, status: 400, error: 'Seul un ticket ouvert peut être découpé' };
  if (Number(source.visibility_grade_id) === Number(require('./gradePermissions').CONFIDENTIAL)) {
    return { ok: false, status: 400, error: 'Un ticket confidentiel ne se découpe pas' };
  }
  const title = cleanSubject(subject);
  if (!title) return { ok: false, status: 400, error: 'Sujet du nouveau ticket requis' };
  const ids = [...new Set((Array.isArray(noteIds) ? noteIds : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) return { ok: false, status: 400, error: 'Choisis au moins un message' };
  if (ids.length > MAX_NOTES) return { ok: false, status: 400, error: `${MAX_NOTES} messages au plus par découpage` };
  // Only messages of this very ticket, still there
  const notes = await db(`SELECT * FROM ticket_notes WHERE ticket_id = ? AND id IN (?) AND deleted_at IS NULL AND source IN (?) ORDER BY created_at, id`,
    [source.id, ids, COPIED]);
  if (notes.length !== ids.length) return { ok: false, status: 400, error: 'Un des messages choisis n\'appartient pas à ce ticket' };

  const owner = { id: source.owner_id, tag: source.owner_tag, username: source.owner_tag };
  const { ticket, channel } = await tm.createTicket(owner, '', [], title, { forceNew: true });
  const actorTag = byUser.username || byUser.tag || byUser.id;
  await db('UPDATE tickets SET opened_by_id = ? WHERE id = ?', [String(byUser.id), ticket.id]).catch(() => null);

  // The copies keep their author, kind and date; a note keeps its pinning only in its own ticket
  const noteMap = new Map();
  for (const n of notes) {
    const r = await db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [ticket.id, n.author_id, n.author_tag, n.content, n.source, n.created_at]);
    noteMap.set(n.id, Number(r.insertId));
    // v12: what was masked in the message is read from the copy too
    await db("INSERT INTO ticket_secrets (ticket_id, note_id, kind, type, value_enc, created_by, created_by_tag, created_at) SELECT ?, ?, kind, type, value_enc, created_by, created_by_tag, created_at FROM ticket_secrets WHERE note_id = ? AND kind = 'masked'",
      [ticket.id, Number(r.insertId), n.id]);
  }
  const { copied: files, skipped } = await copyFiles(db, guildId, source.id, ticket.id, noteMap);
  await db('INSERT IGNORE INTO ticket_participants (ticket_id, user_id) SELECT ?, user_id FROM ticket_participants WHERE ticket_id = ?', [ticket.id, source.id]);
  await require('./ticketLinks').setLink(db, ticket.id, source.id, 'related', byUser).catch(() => null);

  const system = (id, content) => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, 'system')", [id, String(byUser.id), actorTag, content]);
  await system(ticket.id, `✂️ Découpé du ticket #${source.id}${source.subject ? ` « ${source.subject} »` : ''} par ${actorTag} : ${notes.length} message${notes.length > 1 ? 's' : ''} repris.`);
  if (skipped) await system(ticket.id, `📎 ${skipped} pièce(s) jointe(s) restée(s) dans le ticket d'origine : espace des fichiers plein.`);
  await system(source.id, `✂️ Ticket #${ticket.id} « ${title} » créé à partir de ${notes.length} message${notes.length > 1 ? 's' : ''} de ce ticket par ${actorTag}.`);
  const details = { from: source.id, into: ticket.id, notes: notes.length, files };
  await recordEvent(db, { actor: byUser, action: 'ticket_split', ticketId: source.id, details });
  await recordEvent(db, { actor: byUser, action: 'ticket_split', ticketId: ticket.id, details });

  const L = await staffL();
  await channel?.send({ embeds: [summaryEmbed(L, source.id, notes)], allowedMentions: { parse: [] } }).catch(() => null);
  const sourceChannel = await tm.channelOf(source).catch(() => null);
  await sourceChannel?.send({ content: L('split.done', { id: ticket.id, subject: title, by: actorTag }), allowedMentions: { parse: [] } }).catch(() => null);

  // The requester is told on their own channel, in their language
  const { ticketNoticeDmEmbed } = require('./dmEmbeds');
  await sendToMember(client, source.owner_id, guildId, () => ({ embeds: [ticketNoticeDmEmbed(client, guildId, ticket, {
    title: t('split.title'), description: t('split.body', { id: ticket.id, from: source.id, subject: title }),
  })] }), { ticketId: ticket.id }).catch(() => null);

  broadcast('new_ticket', { id: ticket.id, ownerTag: source.owner_tag, subject: title }, guildId);
  broadcast('ticket', { id: source.id }, guildId);
  return { ok: true, ticket, copied: notes.length, files };
}

module.exports = { MAX_NOTES, splitTicket };
