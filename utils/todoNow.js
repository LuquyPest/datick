// v15.2: « À faire maintenant », at the top of the home page: what waits for this person, by kind, the
// most pressing first. A ticket shows once, in its most pressing group. Everything about a ticket goes
// through the reader's visibility; a module turned off gives nothing.
const { workQueue, MINE, NOBODY } = require('./ticketQueue');

const SHOWN = 20; // of each kind
const QUIET_HOURS = 4;
const has = (req, p) => req.userIsFondateur || !!req.userPermissions?.has(p);
const group = (key, list, extra = {}) => ({ key, total: list.length, items: list.slice(0, SHOWN), ...extra });
const ticketItem = t => ({ id: t.id, subject: t.subject, owner: t.owner_tag, reasons: t.reasons });

async function approvals(req, vis) {
  const db = req.guildDb, me = String(req.session.user.id), out = [];
  if (has(req, 'view_tickets')) {
    for (const a of await db(`SELECT ap.id, ap.ticket_id, ap.reason, ap.requested_by_tag, ap.created_at, tickets.subject FROM ticket_approvals ap JOIN tickets ON tickets.id = ap.ticket_id
      WHERE ap.status = 'pending' AND ap.approver_id = ? AND tickets.status = 'open' AND ${vis.sql} ORDER BY ap.id LIMIT 50`, [me, ...vis.params])) {
      out.push({ id: `ticket-${a.id}`, kind: 'ticket', title: a.reason, by: a.requested_by_tag, at: a.created_at, path: `/tickets/${a.ticket_id}?onglet=travail` });
    }
  }
  if (await require('./changes').enabled(db).catch(() => false)) {
    for (const c of await db("SELECT c.id, c.title, c.created_at FROM change_approvals a JOIN changes c ON c.id = a.change_id WHERE a.approver_id = ? AND a.decision = 'pending' AND c.status = 'pending' ORDER BY c.id LIMIT 50", [me])) {
      out.push({ id: `change-${c.id}`, kind: 'change', title: c.title, by: null, at: c.created_at, path: `/changements/${c.id}` });
    }
    // The board: a planned meeting where my opinion is missing
    for (const m of await db(`SELECT m.id, m.title, m.starts_at, COUNT(*) AS n FROM cab_meetings m JOIN cab_agenda a ON a.meeting_id = m.id JOIN cab_members cm ON cm.user_id = ?
      LEFT JOIN cab_votes v ON v.meeting_id = a.meeting_id AND v.change_id = a.change_id AND v.user_id = cm.user_id
      WHERE m.status = 'planned' AND a.decision IS NULL AND v.user_id IS NULL GROUP BY m.id, m.title, m.starts_at ORDER BY m.starts_at LIMIT 20`, [me])) {
      out.push({ id: `cab-${m.id}`, kind: 'cab', title: m.title, by: null, at: m.starts_at, count: Number(m.n), path: `/comite/${m.id}` });
    }
  }
  const KA = require('./kbAccess');
  if (KA.canApprove(req) && await KA.approvalOn(db)) {
    const f = await KA.staffFilter(req);
    for (const a of await db(`SELECT id, question, updated_at FROM faq_entries WHERE (status = 'review' OR pending_changes IS NOT NULL) AND ${f.sql} ORDER BY id LIMIT 50`, f.params)) {
      out.push({ id: `article-${a.id}`, kind: 'article', title: a.question, by: null, at: a.updated_at, path: `/faq?article=${a.id}` });
    }
  }
  return out;
}

async function todo(req, vis) {
  const db = req.guildDb, me = String(req.session.user.id), groups = [];
  if (has(req, 'view_tickets')) {
    const mine = await workQueue(db, { sql: MINE, params: [me] }, vis);
    const late = mine.filter(t => ['breached', 'warning'].includes(t.sla?.state));
    const waiting = mine.filter(t => !late.includes(t) && t.waitingSince);
    groups.push(group('late', late.map(ticketItem), { ids: late.map(t => t.id) }), group('waiting', waiting.map(ticketItem), { ids: waiting.map(t => t.id) }));
    // In no team: every ticket nobody has
    const teams = await require('./teams').teamIdsOf(db, me);
    const free = await workQueue(db, teams.length ? { sql: `${NOBODY} AND team_id IN (?)`, params: [teams] } : { sql: NOBODY, params: [] }, vis);
    groups.push(group('unassigned', free.map(ticketItem), { ids: free.map(t => t.id), teams: teams.length > 0 }));
    // v21: a support member's tickets without any new message for 4 h (they were in a block of their own)
    if (!req.userIsFondateur) {
      const known = new Set([...late, ...waiting].map(t => t.id));
      const quiet = (await db(`SELECT id, subject, owner_tag, COALESCE(last_message_at, created_at) AS since FROM tickets WHERE status = 'open' AND claimed_by = ?
        AND (last_message_at IS NULL OR last_message_at < NOW() - INTERVAL ${QUIET_HOURS} HOUR) AND ${vis.sql} ORDER BY since LIMIT 200`, [me, ...vis.params])).filter(t => !known.has(t.id));
      groups.push(group('quiet', quiet.map(t => ({ id: t.id, subject: t.subject, owner: t.owner_tag, since: t.since, reasons: [] })), { ids: quiet.map(t => t.id) }));
    }
  }
  groups.push(group('approvals', await approvals(req, vis)));
  if (has(req, 'view_tickets')) {
    // v21: whose time has come; the rest of the day is under « Prévu aujourd'hui » (utils/myDay.js)
    const tasks = await db(`SELECT k.id, k.title, k.due_at, k.due_at < NOW() AS late, k.ticket_id, tickets.subject FROM ticket_tasks k JOIN tickets ON tickets.id = k.ticket_id
      WHERE k.assignee_id = ? AND k.state = 'todo' AND k.due_at <= NOW() AND tickets.status = 'open' AND ${vis.sql} ORDER BY k.due_at LIMIT 100`, [me, ...vis.params]);
    groups.push(group('tasks', tasks.map(k => ({ id: k.id, title: k.title, dueAt: k.due_at, late: !!Number(k.late), ticketId: k.ticket_id, subject: k.subject }))));
    const reminders = await db(`SELECT r.id, r.note, r.remind_at, r.ticket_id, tickets.subject FROM ticket_reminders r JOIN tickets ON tickets.id = r.ticket_id
      WHERE r.user_id = ? AND r.sent_at IS NULL AND r.remind_at <= NOW() AND ${vis.sql} ORDER BY r.remind_at LIMIT 100`, [me, ...vis.params]);
    groups.push(group('reminders', reminders.map(r => ({ id: r.id, title: r.note, dueAt: r.remind_at, ticketId: r.ticket_id, subject: r.subject }))));
  }
  return { groups };
}

module.exports = { todo };
