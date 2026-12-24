// The team and its access (v20.2, conception/v20-equipe.md): what waits for someone, what a change of
// rights would do before it is made, why a person sees or does not see a ticket, and what was changed.
// Nothing here gives or takes a right: it reads the same tables as utils/gradePermissions.js, and
// tests/integration/teamCare.js checks that both say the same thing.
const { CONFIDENTIAL, PERMISSIONS } = require('./gradePermissions');
const { globalQuery } = require('./globalDb');
const { below } = require('./teamInsight');
const { parseJsonField } = require('./jsonField');

const SOON_DAYS = 14, IDLE_DAYS = 90, INVITE_SOON_DAYS = 2;

// ── The rights of everyone, held in memory so that a change can be tried on a copy ──
async function loadModel(db, { tickets = true } = {}) {
  const [people, grades, perms, held, groups, members, tags, open, worn] = await Promise.all([
    db('SELECT user_id, username, role FROM dashboard_users ORDER BY username'),
    db('SELECT id, name, color, parent_id FROM grades ORDER BY position, id'),
    db('SELECT grade_id, permission FROM grade_permissions'),
    db('SELECT user_id, grade_id FROM user_grades'),
    db('SELECT id, name, color FROM access_roles ORDER BY position, id'),
    db('SELECT role_id, user_id FROM access_role_members'),
    db('SELECT role_id, tag_id FROM access_role_tags'),
    tickets ? db("SELECT id, visibility_grade_id FROM tickets WHERE status = 'open' AND deleted_at IS NULL") : [],
    // Only the tags that limit something, today or after the change
    tickets ? db("SELECT a.ticket_id, a.tag_id FROM ticket_tag_assignments a JOIN tickets t ON t.id = a.ticket_id WHERE t.status = 'open' AND t.deleted_at IS NULL") : [],
  ]);
  const byTicket = new Map();
  for (const w of worn) byTicket.set(w.ticket_id, [...(byTicket.get(w.ticket_id) || []), w.tag_id]);
  return {
    people: people.map(p => ({ id: p.user_id, name: p.username, role: p.role, grades: held.filter(h => h.user_id === p.user_id).map(h => h.grade_id) })),
    grades: grades.map(g => ({ ...g, permissions: perms.filter(p => p.grade_id === g.id).map(p => p.permission) })),
    groups: groups.map(g => ({ ...g, members: members.filter(m => m.role_id === g.id).map(m => m.user_id), tags: tags.filter(t => t.role_id === g.id).map(t => t.tag_id) })),
    tickets: open.map(t => ({ id: t.id, grade: t.visibility_grade_id || null, tags: byTicket.get(t.id) || [] })),
  };
}

const permsOf = (m, p) => {
  if (p.role === 'fondateur') return new Set(PERMISSIONS);
  if (p.role !== 'support') return new Set();
  return new Set(m.grades.filter(g => p.grades.includes(g.id)).flatMap(g => g.permissions));
};

// Each condition a ticket sets, and whether this person meets it (same rules as canUserSeeTicket)
// « who »: what is the same for every ticket, worked out once
const viewer = (m, p) => ({ reads: permsOf(m, p).has('view_tickets'), grades: below(p.grades, m.grades) });
function conditions(m, p, t, who = viewer(m, p)) {
  if (p.role === 'fondateur') return [{ id: 'founder', ok: true }];
  if (p.role !== 'support') return [{ id: 'pending', ok: false }];
  const out = [{ id: 'permission', ok: who.reads }];
  if (t.grade === CONFIDENTIAL) out.push({ id: 'confidential', ok: false });
  else if (t.grade) out.push({ id: 'grade', ok: who.grades.has(t.grade), grade: m.grades.find(g => g.id === t.grade)?.name || null });
  const limiting = m.groups.filter(g => g.tags.some(id => t.tags.includes(id)));
  if (limiting.length) out.push({ id: 'group', ok: limiting.some(g => g.members.includes(p.id)), groups: limiting.map(g => g.name) });
  return out;
}
function seenIds(m, p) {
  if (p.role === 'fondateur') return new Set(m.tickets.map(t => t.id));
  const who = viewer(m, p);
  return new Set(p.role === 'support' && who.reads ? m.tickets.filter(t => conditions(m, p, t, who).every(c => c.ok)).map(t => t.id) : []);
}

// Who gains or loses what between two states; people whose rights stay the same are left out
function compare(before, after) {
  return after.people.map(p => {
    const old = before.people.find(x => x.id === p.id);
    const had = permsOf(before, old), has = permsOf(after, p), saw = seenIds(before, old), now = seenIds(after, p);
    return {
      userId: p.id, username: p.name,
      gains: PERMISSIONS.filter(x => has.has(x) && !had.has(x)), losses: PERMISSIONS.filter(x => had.has(x) && !has.has(x)),
      ticketsMore: [...now].filter(id => !saw.has(id)).length, ticketsLess: [...saw].filter(id => !now.has(id)).length,
    };
  }).filter(p => p.gains.length + p.losses.length + p.ticketsMore + p.ticketsLess);
}

// One person with other grades or another role: { grades?: [ids], role? } → { before, after, change }
async function personPreview(db, userId, { grades, role } = {}) {
  const before = await loadModel(db), me = before.people.find(p => p.id === userId);
  if (!me) return null;
  const next = { ...me, grades: grades ? before.grades.filter(g => grades.includes(g.id)).map(g => g.id) : me.grades, role: role || me.role };
  // Giving a grade to someone who waits lets them in (web/routes/users.js)
  if (!role && me.role === 'nouveau' && next.grades.some(id => !me.grades.includes(id))) next.role = 'support';
  const after = { ...before, people: before.people.map(p => (p.id === userId ? next : p)) };
  const [change] = compare({ ...before, people: [me] }, { ...after, people: [next] });
  return {
    role: { from: me.role, to: next.role }, openBefore: seenIds(before, me).size, openAfter: seenIds(after, next).size,
    gains: change?.gains || [], losses: change?.losses || [], ticketsMore: change?.ticketsMore || 0, ticketsLess: change?.ticketsLess || 0,
  };
}

// A group of « Accès par tag » with other people or other tags; id null: a new group; remove: without it
async function groupPreview(db, id, { userIds, tagIds, remove = false } = {}) {
  const before = await loadModel(db), found = id ? before.groups.find(g => g.id === id) : { id: 0, name: '', members: [], tags: [] };
  if (!found) return null;
  const staff = new Set(before.people.filter(p => p.role !== 'nouveau').map(p => p.id));
  const next = { ...found, members: userIds ? userIds.filter(u => staff.has(u)) : found.members, tags: tagIds || found.tags };
  const after = { ...before, groups: [...before.groups.filter(g => g !== found), ...(remove ? [] : [next])] };
  // Only the tickets with one of its tags, before or after, can change hands
  const touched = before.tickets.filter(t => t.tags.some(x => found.tags.includes(x) || next.tags.includes(x))), only = m => ({ ...m, tickets: touched });
  const covered = before.tickets.filter(t => t.tags.some(x => next.tags.includes(x)));
  return {
    people: compare(only(before), only(after)), tickets: remove ? 0 : covered.length,
    // Nobody but the founders would see these tickets
    alone: !remove && next.tags.length > 0 && !next.members.some(u => before.people.find(p => p.id === u)?.role === 'support'),
  };
}

// Why this person sees this ticket, or does not
async function explainTicket(db, userId, ticketId) {
  const [t] = await db('SELECT id, subject, visibility_grade_id FROM tickets WHERE id = ? AND deleted_at IS NULL', [ticketId]);
  if (!t) return null;
  const m = await loadModel(db, { tickets: false }), p = m.people.find(x => x.id === userId);
  if (!p) return null;
  const tags = (await db('SELECT tag_id FROM ticket_tag_assignments WHERE ticket_id = ?', [t.id])).map(x => x.tag_id);
  const why = conditions(m, p, { id: t.id, grade: t.visibility_grade_id || null, tags });
  return { ticket: { id: t.id, subject: t.subject }, sees: why.every(c => c.ok), why };
}

// ── What waits for someone ──
// Who has a second factor (application or access key), among these accounts
async function secondFactor(ids) {
  if (!ids.length) return new Set();
  const [totp, keys] = await Promise.all([
    globalQuery('SELECT user_id FROM user_totp WHERE totp_enabled = 1 AND user_id IN (?)', [ids]),
    globalQuery('SELECT DISTINCT user_id FROM webauthn_credentials WHERE user_id IN (?)', [ids])]);
  return new Set([...totp, ...keys].map(r => String(r.user_id)));
}

// founder: also what only founders manage (second factor, groups, guests, teams)
async function overview(db, { founder = false, seen = { sql: 'TRUE', params: [] } } = {}) {
  const { guildPolicy, requiredFor } = require('./twoFactorPolicy');
  const [people, held, grades, absences, teams, members, invitations, load] = await Promise.all([
    db('SELECT user_id, username, role, discord_has_role, vacation_mode, first_login, last_login FROM dashboard_users ORDER BY username'),
    db('SELECT DISTINCT user_id FROM user_grades'), db('SELECT COUNT(*) AS n FROM grades'),
    db(`SELECT a.id, a.user_id, a.starts_at, a.ends_at, a.reason, a.state, u.username FROM staff_absences a JOIN dashboard_users u ON u.user_id = a.user_id
        WHERE a.state <> 'done' AND a.starts_at < NOW() + INTERVAL ? DAY ORDER BY a.starts_at, a.id`, [SOON_DAYS]),
    db('SELECT id, name FROM teams ORDER BY name'), db('SELECT DISTINCT team_id, user_id FROM team_members'),
    require('./invitations').listInvitations(db),
    db(`SELECT a.user_id, COUNT(*) AS n FROM ticket_assignees a JOIN tickets t ON t.id = a.ticket_id WHERE t.status = 'open' AND ${seen.sql} GROUP BY a.user_id`, seen.params),
  ]);
  const staff = people.filter(p => p.role !== 'nouveau'), has = list => id => list.some(x => x.user_id === id);
  const graded = has(held), teamed = has(members), openOf = id => Number(load.find(x => x.user_id === id)?.n || 0);
  const short = p => ({ id: p.user_id, name: p.username, role: p.role });
  const old = d => d && Date.now() - new Date(d).getTime() > IDLE_DAYS * 864e5;
  const pending = invitations.filter(i => i.status === 'pending'), answered = new Set(invitations.filter(i => ['pending', 'accepted'].includes(i.status)).map(i => i.email));
  const line = i => ({ id: i.id, email: i.email, role: i.role, grade: i.grade_name, by: i.invited_by_tag, at: i.created_at, until: i.expires_at, soon: new Date(i.expires_at) - Date.now() < INVITE_SOON_DAYS * 864e5 });
  const lapsed = invitations.filter((i, n) => i.status === 'expired' && !answered.has(i.email) && invitations.findIndex(x => x.email === i.email && x.status === 'expired') === n);
  const out = {
    counts: { people: staff.length, founders: staff.filter(p => p.role === 'fondateur').length, grades: Number(grades[0].n), teams: teams.length, away: staff.filter(p => p.vacation_mode).length },
    waiting: people.filter(p => p.role === 'nouveau').map(p => ({ ...short(p), since: p.first_login, discord: !!p.discord_has_role })),
    invitations: { pending: pending.map(line), expired: lapsed.map(line) },
    absences: absences.map(a => ({ id: a.id, userId: a.user_id, name: a.username, from: a.starts_at, to: a.ends_at, reason: a.reason, active: a.state === 'active', open: openOf(a.user_id) })),
    // In the space without any right: the first thing they would report
    noGrade: staff.filter(p => p.role === 'support' && !graded(p.user_id)).map(short),
    noTeam: teams.length ? staff.filter(p => !teamed(p.user_id)).map(short) : [],
    idle: staff.filter(p => old(p.last_login)).map(p => ({ ...short(p), last: p.last_login, open: openOf(p.user_id) })),
  };
  if (!founder) return out;
  const [policy, safe, groups, guests] = await Promise.all([
    guildPolicy(db), secondFactor(staff.map(p => p.user_id)),
    db(`SELECT r.id, r.name, (SELECT COUNT(*) FROM access_role_members m JOIN dashboard_users u ON u.user_id = m.user_id AND u.role = 'support' WHERE m.role_id = r.id) AS members,
               (SELECT COUNT(*) FROM access_role_tags t WHERE t.role_id = r.id) AS tags FROM access_roles r ORDER BY r.position, r.id`),
    db('SELECT id, label, expires_at, last_used_at, uses FROM guest_invites WHERE revoked_at IS NULL AND expires_at > NOW() ORDER BY expires_at'),
  ]);
  return {
    ...out, policy,
    unsafe: staff.filter(p => !safe.has(p.user_id)).map(p => ({ ...short(p), blocked: requiredFor(policy, p.role) })),
    groups: groups.filter(g => !Number(g.members) || !Number(g.tags)).map(g => ({ id: g.id, name: g.name, problem: Number(g.tags) ? 'people' : 'tags' })),
    emptyTeams: teams.filter(t => !members.some(m => m.team_id === t.id)),
    guests: guests.map(g => ({ id: g.id, label: g.label, until: g.expires_at, uses: g.uses, last: g.last_used_at })),
  };
}

// ── What was changed in the rights, read from the journal ──
const KINDS = {
  droits: ['user_role_change', 'grade_assign', 'grade_remove', 'founder_add', 'founder_remove', 'staff_access_granted', 'staff_access_revoked'],
  grades: ['grade_create', 'grade_update', 'grade_permissions_update', 'grade_delete'],
  groupes: ['access_role_create', 'access_role_update', 'access_role_members', 'access_role_tags', 'access_role_delete'],
  invitations: ['invitation_sent', 'invitation_revoked', 'invitation_accepted', 'guest_invite_create', 'guest_invite_revoke'],
  equipes: ['team_create', 'team_update', 'team_delete'],
  absences: ['absence_create', 'absence_delete', 'absence_start', 'absence_end'],
};
const PAGE = 30;

// userId: what concerns one person (their rights, their absences, the groups they entered or left)
async function history(db, { kind, userId, before } = {}) {
  const actions = KINDS[kind] || Object.values(KINDS).flat();
  const where = ['l.action IN (?)'], params = [actions];
  if (userId) {
    where.push("((l.target_type = 'user' AND l.target_id = ?) OR (l.action = 'access_role_members' AND (JSON_CONTAINS(l.details, JSON_QUOTE(?), '$.addedIds') OR JSON_CONTAINS(l.details, JSON_QUOTE(?), '$.removedIds'))))");
    params.push(userId, userId, userId);
  }
  if (Number(before) > 0) { where.push('l.id < ?'); params.push(Number(before)); }
  const rows = await db(`SELECT l.id, l.action, l.actor_id, l.actor_tag, l.source, l.target_type, l.target_id, l.details, l.created_at, u.username FROM audit_log l
    LEFT JOIN dashboard_users u ON l.target_type = 'user' AND u.user_id = l.target_id WHERE ${where.join(' AND ')} ORDER BY l.id DESC LIMIT ?`, [...params, PAGE + 1]);
  const grades = new Map((await db('SELECT id, name FROM grades')).map(g => [String(g.id), g.name]));
  return {
    entries: rows.slice(0, PAGE).map(r => {
      const d = parseJsonField(r.details, {}) || {};
      return {
        id: r.id, action: r.action, by: r.actor_tag, auto: r.actor_id === 'system', at: r.created_at,
        who: r.target_type === 'user' ? { id: r.username ? r.target_id : null, name: r.username || d.username || d.user || r.target_id } : null,
        // The name written at the time, else the one of today
        name: d.grade_name || d.name || d.label || d.email || (/^grade_/.test(r.action) ? grades.get(String(r.target_id)) : null) || null,
        from: d.from ?? null, to: d.role ?? d.to ?? null,
        added: Array.isArray(d.added) ? d.added : [], removed: Array.isArray(d.removed) ? d.removed : [],
      };
    }),
    more: rows.length > PAGE,
  };
}

module.exports = { personPreview, groupPreview, explainTicket, overview, history, KINDS };
