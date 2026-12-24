// v21: the rest of the home page, after « À faire maintenant » (utils/todoNow.js): what the day still
// holds, by the hour, and what the others changed on my tickets. Everything about a ticket goes
// through the reader's visibility; a module turned off gives nothing.
const planning = require('./planning');

const DAY = 864e5;
const AHEAD = 7; // days searched for what comes next when the day is empty
const MOVES_DAYS = 3, MOVES_SHOWN = 20, MOVES_TICKETS = 2000;
const has = (req, p) => req.userIsFondateur || !!req.userPermissions?.has(p);

// until: the end of the day where the person is (their page says it), 26 h ahead at most
function endOfDay(raw, now) {
  const asked = new Date(raw || NaN).getTime();
  if (asked > now.getTime() && asked <= now.getTime() + 26 * 36e5) return new Date(asked);
  const d = new Date(now); d.setHours(24, 0, 0, 0); return d;
}

// → { items: [{ key, kind, title, at, endsAt?, ticketId?, subject?, detail?, path }], next, away }
async function day(req, vis, until) {
  const db = req.guildDb, me = String(req.session.user.id), now = new Date(), end = endOfDay(until, now), far = new Date(now.getTime() + AHEAD * DAY);
  const tickets = has(req, 'view_tickets');
  const items = [], add = (kind, id, o) => items.push({ key: `${kind}-${id}`, kind, ...o });
  const ev = await planning.events(db, { userIds: [me], from: now, to: far, vis });
  if (tickets) {
    for (const k of await db(`SELECT k.id, k.title, k.due_at, k.ticket_id, t.subject FROM ticket_tasks k JOIN tickets t ON t.id = k.ticket_id
      WHERE k.assignee_id = ? AND k.state = 'todo' AND k.due_at > ? AND k.due_at < ? AND t.status = 'open' AND ${vis.sql} ORDER BY k.due_at LIMIT 100`, [me, now, far, ...vis.params])) {
      add('task', k.id, { title: k.title, at: k.due_at, ticketId: k.ticket_id, subject: k.subject, path: `/tickets/${k.ticket_id}?onglet=travail` });
    }
    for (const d of ev.deadlines) add('deadline', d.ticketId, { title: d.subject, at: d.dueAt, ticketId: d.ticketId, path: `/tickets/${d.ticketId}` });
    for (const r of await db(`SELECT r.id, r.note, r.remind_at, r.ticket_id, t.subject FROM ticket_reminders r JOIN tickets t ON t.id = r.ticket_id
      WHERE r.user_id = ? AND r.sent_at IS NULL AND r.remind_at > ? AND r.remind_at < ? AND ${vis.sql} ORDER BY r.remind_at LIMIT 100`, [me, now, far, ...vis.params])) {
      add('reminder', r.id, { title: r.note, at: r.remind_at, ticketId: r.ticket_id, subject: r.subject, path: `/tickets/${r.ticket_id}` });
    }
    // Never the text of the message: only the ticket it goes to
    for (const m of await db(`SELECT m.id, m.send_at, m.ticket_id, t.subject FROM scheduled_messages m JOIN tickets t ON t.id = m.ticket_id
      WHERE m.sender_id = ? AND m.sent = 0 AND m.send_at > ? AND m.send_at < ? AND ${vis.sql} ORDER BY m.send_at LIMIT 100`, [me, now, far, ...vis.params])) {
      add('message', m.id, { title: m.subject, at: m.send_at, ticketId: m.ticket_id, path: `/tickets/${m.ticket_id}` });
    }
  }
  for (const c of ev.changes) add('change', c.id, { title: c.title, at: c.startsAt, endsAt: c.endsAt, path: `/changements/${c.id}` });
  for (const s of await require('./sharedPlanning').slots(db, { userIds: [me], from: now, to: far })) add('slot', s.key, { title: s.title, detail: s.planning, at: s.startsAt, endsAt: s.endsAt, path: '/planning' });
  if (await require('./changes').enabled(db).catch(() => false)) {
    for (const m of await db(`SELECT m.id, m.title, m.starts_at FROM cab_meetings m JOIN cab_members c ON c.user_id = ?
      WHERE m.status = 'planned' AND m.starts_at > ? AND m.starts_at < ? ORDER BY m.starts_at LIMIT 20`, [me, now, far])) add('meeting', m.id, { title: m.title, at: m.starts_at, path: `/comite/${m.id}` });
  }
  items.sort((a, b) => new Date(a.at) - new Date(b.at));
  const today = items.filter(i => new Date(i.at) < end);
  // Who is away today among the people of my teams (never why)
  const teams = await require('./teams').teamIdsOf(db, me);
  const away = teams.length ? await db(`SELECT a.user_id AS userId, MAX(u.username) AS username, MAX(a.ends_at) AS until FROM staff_absences a JOIN dashboard_users u ON u.user_id = a.user_id
    WHERE a.user_id IN (SELECT user_id FROM team_members WHERE team_id IN (?)) AND a.user_id <> ? AND a.starts_at < ? AND a.ends_at > ? GROUP BY a.user_id ORDER BY username LIMIT 50`, [teams, me, end, now]) : [];
  return { items: today, next: today.length ? null : items[0] || null, away };
}

// What the others did on the tickets I have or follow, the last one first. The actions are those of the
// « Historique » tab of a ticket (utils/ticketJournal.js), without their values; never the text of a message.
async function moves(req, vis) {
  if (!has(req, 'view_tickets')) return { days: MOVES_DAYS, total: 0, items: [] };
  const db = req.guildDb, me = String(req.session.user.id), since = new Date(Date.now() - MOVES_DAYS * DAY);
  const mine = await db(`SELECT tickets.id, tickets.subject, tickets.owner_tag, tickets.status FROM
    (SELECT ticket_id FROM ticket_assignees WHERE user_id = ? UNION SELECT ticket_id FROM ticket_followers WHERE user_id = ?) m JOIN tickets ON tickets.id = m.ticket_id
    WHERE (tickets.status = 'open' OR tickets.closed_at >= ?) AND ${vis.sql} ORDER BY tickets.id DESC LIMIT ${MOVES_TICKETS}`, [me, me, since, ...vis.params]);
  if (!mine.length) return { days: MOVES_DAYS, total: 0, items: [] };
  const ids = mine.map(t => t.id), { KINDS } = require('./ticketJournal'), { ACTIONS } = require('./audit');
  // A message is counted from the messages themselves, not a second time from the journal
  const actions = [...KINDS.change, ...KINDS.people, 'ticket_rating', 'ticket_escalation', 'ticket_sla_escalation'];
  const [notes, events] = await Promise.all([
    db(`SELECT ticket_id, CASE WHEN source = 'user' THEN 'message' WHEN source = 'web' THEN 'note' ELSE 'reply' END AS kind, COUNT(*) AS n, MAX(created_at) AS at,
        GROUP_CONCAT(author_tag ORDER BY id DESC LIMIT 1) AS actor FROM ticket_notes
      WHERE ticket_id IN (?) AND created_at >= ? AND author_id <> ? AND source <> 'system' AND deleted_at IS NULL GROUP BY ticket_id, kind`, [ids, since, me]),
    db(`SELECT ticket_id, action, actor_tag AS actor, source, created_at AS at FROM audit_log WHERE ticket_id IN (?) AND created_at >= ? AND actor_id <> ? AND action IN (?) ORDER BY id DESC LIMIT 2000`, [ids, since, me, actions]),
  ]);
  const by = new Map();
  const push = (id, what) => { const list = by.get(id) || []; list.push(what); by.set(id, list); };
  for (const n of notes) push(n.ticket_id, { kind: n.kind, n: Number(n.n), actor: n.actor, at: n.at });
  for (const e of events) {
    const seen = (by.get(e.ticket_id) || []).find(w => w.action === e.action);
    if (seen) seen.n++; else push(e.ticket_id, { kind: 'event', action: e.action, label: ACTIONS[e.action]?.[0] || e.action, n: 1, actor: e.actor, auto: ['system', 'rule'].includes(e.source), at: e.at });
  }
  const items = mine.filter(t => by.has(t.id)).map(t => {
    const what = by.get(t.id).sort((a, b) => new Date(b.at) - new Date(a.at));
    return { id: t.id, subject: t.subject, owner: t.owner_tag, status: t.status, at: what[0].at, what: what.slice(0, 4), more: Math.max(0, what.length - 4) };
  }).sort((a, b) => new Date(b.at) - new Date(a.at));
  return { days: MOVES_DAYS, total: items.length, items: items.slice(0, MOVES_SHOWN) };
}

module.exports = { day, moves, endOfDay };
