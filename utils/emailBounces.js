// Replies that did not arrive (v12.3): the mail server of the requester — or ours — sends back a
// delivery report (RFC 3464) hours after our server took the message, so the outbox said « sent ».
// The report is recognised, the message it speaks about is found by its Message-ID in email_outbox
// (written by us only, with the ticket's token: a made-up report finds nothing), the row becomes
// « bounced », the ticket says so and the people in charge are told. Only definite failures count:
// « delayed » reports are ignored, the server is still trying.
const { broadcast } = require('./sse');
const { recordEvent, SYSTEM } = require('./audit');

const head = (mail, name) => {
  const v = mail.headers?.get?.(name);
  return typeof v === 'string' ? v : v?.value ? `${v.value} ${Object.entries(v.params || {}).map(([k, x]) => `${k}=${x}`).join('; ')}` : '';
};
const fromOf = mail => String(mail.from?.value?.[0]?.address || '').toLowerCase();

// Is it a report from a mail server? (an out-of-office reply is not one)
function isReport(mail) {
  if (/multipart\/report/i.test(head(mail, 'content-type')) && /delivery-status/i.test(head(mail, 'content-type'))) return true;
  if ((mail.attachments || []).some(a => /^message\/delivery-status$/i.test(a.contentType || ''))) return true;
  return /^(mailer-daemon|postmaster)@/.test(fromOf(mail)) || !!mail.headers?.get?.('x-failed-recipients');
}

// Everything readable in the report: its text, the status part and the headers of the original message
function reportText(mail) {
  const parts = [mail.text || '', typeof mail.html === 'string' ? mail.html.replace(/<[^>]+>/g, ' ') : ''];
  for (const a of mail.attachments || []) {
    if (/^(message\/|text\/)/i.test(a.contentType || '') && Buffer.isBuffer(a.content)) parts.push(a.content.toString('utf8', 0, 64 * 1024));
  }
  return parts.join('\n').slice(0, 256 * 1024);
}

// → { ids: [Message-ID…], failed, reason, recipient }
function parseReport(mail) {
  const text = reportText(mail);
  const refs = [mail.inReplyTo, ...(Array.isArray(mail.references) ? mail.references : [mail.references])].filter(Boolean).join(' ');
  const ids = [...new Set(`${refs}\n${text}`.match(/<(?:ticket|side)-\d{1,9}\.[0-9a-fx]{1,12}\.\d{10,16}\.[0-9a-f]{8}@[^\s<>]{1,255}>/g) || [])].slice(0, 10);
  const action = /^\s*Action:\s*(\w+)/im.exec(text)?.[1]?.toLowerCase() || null;
  const status = /^\s*Status:\s*([245])\.(\d{1,3})\.(\d{1,3})/im.exec(text);
  // Without a status part (old servers), a 5xx answer in the text
  const failed = action ? action === 'failed' : status ? status[1] === '5' : /\b5\d\d[ -]\d?\.?\d?\.?\d?/.test(text) || /x-failed-recipients/i.test([...(mail.headers?.keys?.() || [])].join(' '));
  const diag = /^\s*Diagnostic-Code:\s*(?:[\w-]+;\s*)?([^\n]+(?:\n[ \t]+[^\n]+)*)/im.exec(text)?.[1] || status?.[0]?.trim() || '';
  const recipient = /^\s*(?:Final|Original)-Recipient:\s*(?:[\w-]+;\s*)?<?([^\s<>;]+@[^\s<>;]+)>?/im.exec(text)?.[1] || null;
  return { ids, failed, reason: diag.replace(/\s+/g, ' ').trim().slice(0, 300) || null, recipient };
}

// → null when the message is not a report about one of ours (the usual filters then apply)
async function handle(client, db, guildId, mail) {
  if (!isReport(mail)) return null;
  const r = parseReport(mail);
  if (!r.ids.length || !r.failed) return null;
  const [row] = await db('SELECT id, ticket_id, to_address, status, message_id FROM email_outbox WHERE message_id IN (?) ORDER BY id DESC LIMIT 1', [r.ids]);
  if (!row) return null;
  // One report per message is enough (some servers send one per attempt, or one per person in copy)
  const up = await db("UPDATE email_outbox SET status = 'bounced', bounced_at = NOW(), last_error = ? WHERE id = ? AND status <> 'bounced'", [r.reason || 'Refusé par le serveur du destinataire', row.id]);
  if (!up.affectedRows) return { skipped: 'non remis (déjà signalé)' };
  const address = r.recipient || row.to_address;
  if (!row.ticket_id) return { skipped: 'non remis', bounced: row.id };
  const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [row.ticket_id]);
  if (!ticket) return { skipped: 'non remis', bounced: row.id };
  const content = `📭 E-mail non remis à ${address}${r.reason ? `\n${r.reason}` : ''}`;
  const ins = await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', 'E-mail', ?, 'system')", [ticket.id, content]);
  await recordEvent(db, { actor: SYSTEM, action: 'email_bounced', ticketId: ticket.id, details: { address, reason: r.reason } }).catch(() => null);
  broadcast('note', { ticketId: ticket.id, note: { id: ins.insertId, author_id: 'system', author_tag: 'E-mail', content, source: 'system', created_at: new Date() } }, guildId);
  if (row.message_id.startsWith('<side-')) broadcast('side', { ticketId: ticket.id }, guildId); // v14.3
  await require('./followers').notifyFollowers(db, guildId, ticket, { kind: 'note', by: 'E-mail', byId: null, excerpt: content.slice(0, 160) }).catch(() => null);
  for (const a of await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [ticket.id])) {
    require('./sse').sendToUser(guildId, a.user_id, 'reminder', { ticketId: ticket.id, subject: ticket.subject, note: content.split('\n')[0] });
  }
  return { skipped: 'non remis', bounced: row.id, ticketId: ticket.id };
}

// What the ticket shows until a later message to the same address goes through (what was sent to a third
// party, utils/sideConversations.js, shows it in its own thread)
async function forTicket(db, ticketId) {
  const [last] = await db("SELECT id, to_address, status, last_error, bounced_at FROM email_outbox WHERE ticket_id = ? AND message_id NOT LIKE '<side-%' AND status IN ('sent', 'bounced', 'failed', 'pending') ORDER BY id DESC LIMIT 1", [ticketId]).catch(() => []);
  if (!last || last.status === 'sent') return null;
  return { status: last.status, address: last.to_address, reason: last.last_error || null, at: last.bounced_at || null };
}

module.exports = { isReport, parseReport, handle, forTicket };
