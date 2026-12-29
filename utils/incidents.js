// Incident announcements: while an incident is open, every new ticket (all, or the chosen
// subjects) gets its message by DM right after the welcome, and is counted as affected. When the
// incident is resolved, the affected members can be told.
//
// v12 (ROADMAP 3.2, conception/v12.md §3.22) — the major incident:
// - a state (investigating → identified → monitoring, then resolved) and a timeline
//   (incident_updates): opened, edited, state, update, tickets linked / unlinked, resolved;
// - a scope: subjects (v4), organisations (and their sub-organisations), catalogue services, and
//   the status page components it touches (shown on the public page);
// - linked tickets: automatically when a matching ticket opens, by hand, or « link the open
//   tickets concerned » at once;
// - an update is propagated: a reply on each open linked ticket, sent to its requesters on their
//   channel (once per person and update), and, for a published incident, the status page and its
//   subscribers.
const { EmbedBuilder } = require('discord.js');
const { matchesSubject } = require('./subjectMatch');
const { parseJsonField } = require('./jsonField');
const { t, sendToMember } = require('./i18n');
const { broadcast } = require('./sse');
const logger = require('./logger');

const STATES = ['investigating', 'identified', 'monitoring'];
// v15.4: who does what during the incident
const ROLES = { lead: 'Pilote', tech: 'Technique', comms: 'Communication', scribe: 'Suivi écrit' };
const MAX_SCOPE = 50, MAX_UPDATE = 1500, MAX_MATCH = 500;
const ids = v => { const a = parseJsonField(v, null); return Array.isArray(a) ? a.map(Number).filter(n => Number.isInteger(n) && n > 0) : []; };

// The ticket is in the incident's scope: every criterion set must match (none = every ticket).
// ticket: { subject, organization_id, catalog_service_id }; orgParent: the parent of the ticket's organisation
function inScope(incident, ticket, orgParent = null) {
  const subjects = parseJsonField(incident.subjects, null);
  if (subjects?.length && !(ticket.subject && subjects.some(s => matchesSubject(s, ticket.subject)))) return false;
  const orgs = ids(incident.organization_ids);
  if (orgs.length && !(orgs.includes(Number(ticket.organization_id)) || (orgParent && orgs.includes(Number(orgParent))))) return false;
  const services = ids(incident.service_ids);
  if (services.length && !services.includes(Number(ticket.catalog_service_id))) return false;
  return true;
}
// Kept for the callers of v4 (subject only)
const applies = (incident, subject) => inScope({ subjects: incident.subjects }, { subject });
const hasScope = inc => !!(parseJsonField(inc.subjects, null)?.length || ids(inc.organization_ids).length || ids(inc.service_ids).length);

async function activeIncidents(db) {
  return db('SELECT * FROM incidents WHERE resolved_at IS NULL ORDER BY id');
}

// One line of the timeline
async function addEvent(db, incidentId, { kind, state = null, message = null, isPublic = false, ticketId = null, propagated = null, actor = null }) {
  await db(`INSERT INTO incident_updates (incident_id, kind, state, message, public, ticket_id, propagated, author_id, author_tag)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [incidentId, kind, state, message, isPublic ? 1 : 0, ticketId, propagated == null ? null : JSON.stringify(propagated),
    actor?.id ? String(actor.id) : null, actor ? String(actor.username || actor.tag || 'Système').slice(0, 100) : 'Système']).catch(err => logger.error('Chronologie d\'incident', { incidentId, err: err.message }));
}

const orgParentOf = async (db, orgId) => (orgId ? (await db('SELECT parent_id FROM organizations WHERE id = ?', [orgId]).catch(() => []))[0]?.parent_id || null : null);
const systemNote = async (db, guildId, ticketId, content) => {
  const nr = await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '0', 'Système', ?, 'system')", [ticketId, content]);
  broadcast('note', { ticketId, note: { id: nr.insertId, ticket_id: ticketId, author_id: '0', author_tag: 'Système', content, source: 'system', created_at: new Date() } }, guildId);
};

// Called once a ticket is created (after the welcome DM)
async function notifyNewTicket({ db, client, guildId, ticketId, ownerId, subject }) {
  const [tk] = await db('SELECT subject, organization_id, catalog_service_id FROM tickets WHERE id = ?', [ticketId]).catch(() => []);
  const ticket = tk || { subject };
  const parent = await orgParentOf(db, ticket.organization_id);
  const list = (await activeIncidents(db).catch(() => [])).filter(i => inScope(i, ticket, parent));
  for (const inc of list) {
    try {
      const { affectedRows } = await db("INSERT IGNORE INTO incident_tickets (incident_id, ticket_id, owner_id, source) VALUES (?, ?, ?, 'auto')", [inc.id, ticketId, ownerId]);
      if (!affectedRows) continue;
      await sendToMember(client, ownerId, guildId, () => ({
        embeds: [(e => new EmbedBuilder().setColor(0xf59e0b).setTitle(e.title).setDescription(e.description).setFooter({ text: e.footer }))(announced(inc))],
      }), { ticketId: ticketId });
      await systemNote(db, guildId, ticketId, `📢 Incident « ${inc.title} » communiqué au membre`);
    } catch (err) {
      logger.error('Annonce d\'incident', { guildId, ticketId, incident: inc.id, err: err.message });
    }
  }
  return list.map(i => i.id);
}

const shape = r => ({
  ...r, subjects: parseJsonField(r.subjects, null), members: Number(r.members || 0), tickets: Number(r.tickets || 0), openTickets: Number(r.open_tickets || 0),
  notify_on_resolve: !!r.notify_on_resolve, public: !!Number(r.public), state: r.state || 'investigating',
  organization_ids: ids(r.organization_ids), service_ids: ids(r.service_ids), component_ids: ids(r.component_ids),
});
const COUNTS = `(SELECT COUNT(DISTINCT owner_id) FROM incident_tickets it WHERE it.incident_id = i.id) AS members,
  (SELECT COUNT(*) FROM incident_tickets it WHERE it.incident_id = i.id) AS tickets,
  (SELECT COUNT(*) FROM incident_tickets it JOIN tickets t ON t.id = it.ticket_id WHERE it.incident_id = i.id AND t.status = 'open' AND t.deleted_at IS NULL) AS open_tickets`;

async function listIncidents(db) {
  // v15.4: the last update given, whether the review is published, and who leads it
  const rows = await db(`SELECT i.*, ${COUNTS}, (SELECT r.published_at FROM incident_reviews r WHERE r.incident_id = i.id) AS review_at,
    (SELECT MAX(u.id) FROM incident_updates u WHERE u.incident_id = i.id AND u.kind = 'update') AS last_id
    FROM incidents i ORDER BY i.resolved_at IS NULL DESC, i.id DESC LIMIT 100`);
  if (!rows.length) return [];
  const last = await db('SELECT id, message, created_at FROM incident_updates WHERE id IN (?)', [rows.map(r => r.last_id || 0)]);
  const roles = await rolesOf(db, rows.map(r => r.id));
  return rows.map(({ last_id, review_at, ...r }) => {
    const u = last.find(x => x.id === last_id);
    return { ...shape(r), roles: roles[r.id] || {}, reviewed: !!review_at, lastUpdate: u ? { message: u.message, at: u.created_at } : null };
  });
}

// ── Named roles (v15.4) ── { lead: { userId, name }, … } of each incident
async function rolesOf(db, idList) {
  const out = {};
  for (const r of await db('SELECT r.incident_id, r.role, r.user_id, u.username FROM incident_roles r LEFT JOIN dashboard_users u ON u.user_id = r.user_id WHERE r.incident_id IN (?)', [idList])) (out[r.incident_id] ||= {})[r.role] = { userId: r.user_id, name: r.username || r.user_id };
  return out;
}
async function setRole(db, guildId, incident, role, userId, actor) {
  if (!Object.prototype.hasOwnProperty.call(ROLES, role)) return { error: 'Rôle inconnu' };
  const [cur] = await db('SELECT user_id FROM incident_roles WHERE incident_id = ? AND role = ?', [incident.id, role]);
  const next = userId ? String(userId) : null;
  if ((cur?.user_id || null) === next) return { ok: true };
  const [person] = next ? await db("SELECT username FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [next]) : [];
  if (next && !person) return { error: 'Seul le staff peut avoir un rôle' };
  if (next) await db('INSERT INTO incident_roles (incident_id, role, user_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)', [incident.id, role, next]);
  else await db('DELETE FROM incident_roles WHERE incident_id = ? AND role = ?', [incident.id, role]);
  await addEvent(db, incident.id, { kind: 'role', propagated: { role, name: person ? String(person.username).slice(0, 100) : null }, actor });
  if (next && next !== String(actor.id)) require('./sse').sendToUser(guildId, next, 'followed', { ticketId: null, kind: 'incident', title: `Incident : ${incident.title}`.slice(0, 120), body: `Ton rôle : ${ROLES[role]}` });
  return { ok: true };
}
// The names of its scope, for those who read it
async function scopeNames(db, inc) {
  const of = async (table, list) => (list.length ? (await db(`SELECT id, name FROM ${table} WHERE id IN (?) ORDER BY name`, [list])).map(x => x.name) : []);
  return { organizations: await of('organizations', ids(inc.organization_ids)), services: await of('catalog_services', ids(inc.service_ids)), components: await of('status_components', ids(inc.component_ids)) };
}
// The actions decided in its review, on the same timeline as the rest
async function actionEvents(db, id) {
  const list = await db('SELECT a.id, a.title, a.created_at, a.done_at, u.username FROM incident_actions a LEFT JOIN dashboard_users u ON u.user_id = a.owner_id WHERE a.incident_id = ?', [id]);
  const line = (a, kind, at) => ({ id: `${kind}-${a.id}`, kind, state: null, message: a.title, public: false, ticketId: null, propagated: { name: a.username || null }, authorTag: null, createdAt: at });
  return list.flatMap(a => [line(a, 'action', a.created_at), ...(a.done_at ? [line(a, 'action_done', a.done_at)] : [])]);
}

// One incident: its timeline, and the linked tickets the reader sees (vis: gradePermissions.visibilityFilter on « t »)
// actions: false hides those of a review not published yet
async function getIncident(db, id, vis, { canManage = false } = {}) {
  const [r] = await db(`SELECT i.*, ${COUNTS} FROM incidents i WHERE i.id = ?`, [id]);
  if (!r) return null;
  const updates = (await db('SELECT * FROM incident_updates WHERE incident_id = ? ORDER BY id DESC LIMIT 500', [id])).map(u => ({
    id: u.id, kind: u.kind, state: u.state, message: u.message, public: !!Number(u.public), ticketId: u.ticket_id,
    propagated: parseJsonField(u.propagated, null), authorTag: u.author_tag, createdAt: u.created_at,
  }));
  const tickets = await db(`SELECT t.id, t.subject, t.status, t.owner_tag, t.organization_id, it.source, it.notified_at AS linked_at
    FROM incident_tickets it JOIN tickets t ON t.id = it.ticket_id WHERE it.incident_id = ? AND ${vis.sql} ORDER BY t.status = 'open' DESC, t.id DESC LIMIT 1000`, [id, ...vis.params]);
  const [rev] = await db('SELECT published_at FROM incident_reviews WHERE incident_id = ?', [id]);
  if (canManage || rev?.published_at) updates.push(...await actionEvents(db, id));
  updates.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); // stable: same second, last written first
  return { ...shape(r), roles: (await rolesOf(db, [id]))[id] || {}, scope: await scopeNames(db, r), updates, linked: tickets, hidden: Math.max(0, Number(r.tickets || 0) - tickets.length) };
}

// The incidents of a ticket (ticket view), with their last propagated update
async function ofTicket(db, ticketId) {
  const rows = await db(`SELECT i.id, i.title, i.state, i.resolved_at, i.public, (SELECT u.message FROM incident_updates u WHERE u.incident_id = i.id AND u.kind = 'update' ORDER BY u.id DESC LIMIT 1) AS last_update,
      (SELECT u.created_at FROM incident_updates u WHERE u.incident_id = i.id AND u.kind = 'update' ORDER BY u.id DESC LIMIT 1) AS last_update_at
    FROM incident_tickets it JOIN incidents i ON i.id = it.incident_id WHERE it.ticket_id = ? ORDER BY i.resolved_at IS NULL DESC, i.id DESC`, [ticketId]).catch(() => []);
  return rows.map(r => ({ id: r.id, title: r.title, state: r.resolved_at ? 'resolved' : (r.state || 'investigating'), resolvedAt: r.resolved_at, lastUpdate: r.last_update || null, lastUpdateAt: r.last_update_at || null }));
}

// ── Links ──
async function linkTicket(db, incident, ticketId, actor) {
  const [tk] = await db('SELECT id, owner_id FROM tickets WHERE id = ? AND deleted_at IS NULL', [ticketId]);
  if (!tk) return { error: 'Ticket introuvable', status: 404 };
  const r = await db("INSERT IGNORE INTO incident_tickets (incident_id, ticket_id, owner_id, source, linked_by_tag) VALUES (?, ?, ?, 'manual', ?)",
    [incident.id, tk.id, String(tk.owner_id), String(actor.username || '').slice(0, 100) || null]);
  if (!r.affectedRows) return { error: 'Ce ticket est déjà lié à l\'incident', status: 409 };
  await addEvent(db, incident.id, { kind: 'linked', ticketId: tk.id, actor });
  return { ok: true };
}
async function unlinkTicket(db, incident, ticketId, actor) {
  const r = await db('DELETE FROM incident_tickets WHERE incident_id = ? AND ticket_id = ?', [incident.id, ticketId]);
  if (!r.affectedRows) return { error: 'Ce ticket n\'est pas lié à l\'incident', status: 404 };
  await addEvent(db, incident.id, { kind: 'unlinked', ticketId, actor });
  return { ok: true };
}
// The open tickets of the scope (that the person sees), linked at once; without a scope, refused
async function linkMatching(db, incident, vis, actor) {
  if (!hasScope(incident)) return { error: 'Choisis d\'abord un sujet, une organisation ou un service : sans périmètre, l\'incident toucherait tous les tickets' };
  const rows = await db(`SELECT t.id, t.owner_id, t.subject, t.organization_id, t.catalog_service_id, o.parent_id AS org_parent FROM tickets t LEFT JOIN organizations o ON o.id = t.organization_id
    WHERE t.status = 'open' AND t.spam_at IS NULL AND ${vis.sql} AND NOT EXISTS (SELECT 1 FROM incident_tickets it WHERE it.incident_id = ? AND it.ticket_id = t.id)
    ORDER BY t.id DESC LIMIT 5000`, [...vis.params, incident.id]);
  const match = rows.filter(r => inScope(incident, r, r.org_parent)).slice(0, MAX_MATCH);
  for (const r of match) await db("INSERT IGNORE INTO incident_tickets (incident_id, ticket_id, owner_id, source, linked_by_tag) VALUES (?, ?, ?, 'manual', ?)", [incident.id, r.id, String(r.owner_id), String(actor.username || '').slice(0, 100) || null]);
  if (match.length) await addEvent(db, incident.id, { kind: 'linked', message: String(match.length), actor });
  return { ok: true, linked: match.length };
}

// ── What people read, built once for the sending and for its preview (v19.5) ──
const announced = inc => ({ title: t('incident.title'), description: `**${inc.title}**\n${inc.message}`, footer: t('incident.footer') });
const updateReply = (inc, state, text) => `📢 ${inc.title} — ${t(`incident.state.${state}`)}\n${text}`;
const updateNotice = (inc, state, text) => ({ title: t('incident.update'), description: `**${inc.title}** — ${t(`incident.state.${state}`)}\n\n${text}` });
const resolvedNotice = (inc, message) => ({ title: t('incident.resolved'), description: `**${inc.title}**${message ? `\n${message}` : ''}` });
// The open linked tickets, each with the people it tells: a person on several of them is told once
async function recipients({ db, client, guildId, incident }) {
  const open = await db("SELECT t.* FROM incident_tickets it JOIN tickets t ON t.id = it.ticket_id WHERE it.incident_id = ? AND t.status = 'open' AND t.deleted_at IS NULL ORDER BY t.id", [incident.id]);
  const tm = require('./ticketManager').createManager(db, client, guildId), told = new Set(), out = [];
  for (const ticket of open) {
    const all = await tm.getAllLinkedUserIds(ticket.id).catch(() => [String(ticket.owner_id)]);
    out.push({ ticket, people: [...new Set(all.map(String))].filter(u => !told.has(u) && told.add(u)) });
  }
  return out;
}

// What would be sent, and to how many people: nothing is written nor sent. kind: open (incident: what is
// being typed) | update | resolve
const PREVIEWS = ['open', 'update', 'resolve'];
async function preview({ db, client, guildId, incident, kind, message, state, toTickets, toStatusPage, vis, componentStates }) {
  if (!PREVIEWS.includes(kind)) return { error: 'Aperçu inconnu' };
  const text = typeof message === 'string' ? message.trim() : '';
  if (kind !== 'resolve' && !text) return { error: 'Écris d\'abord le message' };
  if (text.length > MAX_UPDATE) return { error: `${MAX_UPDATE} caractères au plus` };
  if (state != null && !STATES.includes(state)) return { error: 'État invalide' };
  const S = require('./statusPage'), i18n = require('./i18n');
  const given = S.holdsOf(componentStates, ids(incident.component_ids));
  if (given.error) return { error: given.error };
  const st = kind === 'resolve' ? 'resolved' : state || incident.state || 'investigating', onPage = !!Number(incident.public) && (kind !== 'update' || !!toStatusPage);
  // In the language of the space, with its own texts; each person then receives it in theirs
  return i18n.inMemberLang(null, guildId, client, async () => {
    const out = { kind, state: st, tickets: 0, people: 0, notice: null, page: null };
    if (kind === 'open') {
      out.notice = announced({ ...incident, message: text });
      // Nothing goes to the tickets already open: they are counted, to link them right after
      const rows = await db(`SELECT t.subject, t.organization_id, t.catalog_service_id, o.parent_id AS org_parent FROM tickets t LEFT JOIN organizations o ON o.id = t.organization_id WHERE t.status = 'open' AND t.spam_at IS NULL AND ${vis.sql} ORDER BY t.id DESC LIMIT 5000`, vis.params);
      out.matching = hasScope(incident) ? rows.filter(r => inScope(incident, r, r.org_parent)).length : null;
    } else if (kind === 'update' && toTickets) {
      const list = await recipients({ db, client, guildId, incident });
      Object.assign(out, { tickets: list.length, people: list.reduce((n, x) => n + x.people.length, 0), notice: updateNotice(incident, st, text) });
    } else if (kind === 'resolve' && Number(incident.notify_on_resolve)) {
      const [n] = await db('SELECT COUNT(DISTINCT owner_id) AS n FROM incident_tickets WHERE incident_id = ?', [incident.id]);
      Object.assign(out, { people: Number(n.n), notice: resolvedNotice(incident, text) });
    }
    if (onPage) {
      const on = (await S.settings(db)).enabled;
      // v23.3: only those who follow a component it touches; the state each component will have
      const mail = on ? await S.mailOf(db, guildId, { title: incident.title, component_ids: incident.component_ids, message: kind === 'resolve' ? incident.message : text, resolved_message: text }, { open: 'opened', update: 'updated', resolve: 'resolved' }[kind], i18n.lang()) : null;
      out.page = { online: on, title: incident.title, stateLabel: t(`incident.state.${st}`), message: text, subscribers: on ? await require('./statusNotices').countFor(db, ids(incident.component_ids)) : 0, mail, components: await S.foreseen(db, incident, given.value, kind === 'resolve') };
    }
    return out;
  });
}

// ── An update, propagated ──
// toTickets: a reply on each open linked ticket, sent to its requesters (once per person);
// toStatusPage: on the public page and to its subscribers (a published incident only)
async function postUpdate({ db, client, guildId, incident, message, state, toTickets, toStatusPage, componentStates, actor }) {
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text || text.length > MAX_UPDATE) return { error: `Écris la mise à jour (${MAX_UPDATE} caractères au plus)` };
  if (state != null && !STATES.includes(state)) return { error: 'État invalide' };
  const isPublic = !!toStatusPage && !!Number(incident.public);
  if (toStatusPage && !isPublic) return { error: 'Cet incident n\'est pas publié sur la page de statut' };
  const S = require('./statusPage'), given = S.holdsOf(componentStates, ids(incident.component_ids));
  if (given.error) return { error: given.error };
  if (given.value) await S.applyIncident(db, incident, { holds: given.value, actor });
  const newState = state && state !== incident.state ? state : null;
  if (newState) await db('UPDATE incidents SET state = ? WHERE id = ?', [newState, incident.id]);
  const st = newState || incident.state || 'investigating';
  let tickets = 0, members = 0, subscribers = 0;
  if (toTickets) {
    const { ticketNoticeDmEmbed } = require('./dmEmbeds');
    const by = String(actor.username || 'Le staff').slice(0, 100), content = updateReply(incident, st, text);
    for (const { ticket: tk, people } of await recipients({ db, client, guildId, incident })) {
      const nr = await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, 'reply')", [tk.id, String(actor.id), by, content]);
      broadcast('note', { ticketId: tk.id, note: { id: nr.insertId, ticket_id: tk.id, author_id: String(actor.id), author_tag: by, content, source: 'reply', created_at: new Date() } }, guildId);
      tickets++;
      for (const uid of people) {
        const ok = await sendToMember(client, uid, guildId, () => ({ embeds: [ticketNoticeDmEmbed(client, guildId, tk, { color: 'warning', ...updateNotice(incident, st, text) })] }), { ticketId: tk.id, sender: { id: actor.id } }).catch(() => null);
        if (ok) members++;
      }
    }
  }
  if (isPublic) subscribers = await S.notify(db, guildId, { id: incident.id, component_ids: incident.component_ids, title: incident.title, message: text }, 'updated', actor).catch(() => 0);
  const propagated = { tickets, members, subscribers };
  await addEvent(db, incident.id, { kind: 'update', state: st, message: text, isPublic, propagated, actor });
  return { ok: true, state: st, ...propagated };
}

// Resolves and tells every affected member (once each); returns the number of DMs sent, null when someone
// else has just resolved it. holds: the state left to its components (v23.3)
async function resolveIncident({ db, client, guildId, incident, message, actor, holds = null }) {
  const won = await db('UPDATE incidents SET resolved_at = NOW(), resolved_by_tag = ?, resolved_message = ? WHERE id = ? AND resolved_at IS NULL', [actor.username, message || null, incident.id]);
  if (!won.affectedRows) return null;
  await require('./statusPage').applyIncident(db, incident, { holds, resolved: true, actor }).catch(err => logger.error('États des composants', { guildId, incident: incident.id, err: err.message }));
  let sent = 0;
  if (incident.notify_on_resolve) {
    const owners = await db('SELECT DISTINCT owner_id FROM incident_tickets WHERE incident_id = ?', [incident.id]);
    for (const { owner_id } of owners) {
      const ok = await sendToMember(client, owner_id, guildId, () => ({
        embeds: [(e => new EmbedBuilder().setColor(0x10b981).setTitle(e.title).setDescription(e.description))(resolvedNotice(incident, message))],
      }));
      if (ok) sent++;
    }
  }
  // v12: the open linked tickets say it in their history; the timeline keeps it
  const open = await db("SELECT t.id FROM incident_tickets it JOIN tickets t ON t.id = it.ticket_id WHERE it.incident_id = ? AND t.status = 'open' AND t.deleted_at IS NULL", [incident.id]).catch(() => []);
  for (const { id } of open) await systemNote(db, guildId, id, `✅ Incident « ${incident.title} » résolu${message ? ` : ${message}` : ''}`).catch(() => null);
  await addEvent(db, incident.id, { kind: 'resolved', message: message || null, isPublic: !!Number(incident.public), propagated: { members: sent, tickets: open.length }, actor });
  return sent;
}

module.exports = { STATES, ROLES, setRole, MAX_SCOPE, notifyNewTicket, listIncidents, getIncident, ofTicket, resolveIncident, applies, inScope, hasScope, addEvent, linkTicket, unlinkTicket, linkMatching, postUpdate, preview };
