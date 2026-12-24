// What a person of the staff may do and see, and where it comes from; who a change of a grade affects;
// the figures of the team over a month next to the month before (v16.3, conception/v17.md).
// Nothing here decides a right: it explains those of utils/gradePermissions.js.
const { PERMISSIONS } = require('./gradePermissions');
const { STAFF_SOURCES } = require('./myActivity');

// The grades below the given ones, themselves included (same walk as getVisibleGradeIds)
function below(ids, grades) {
  const seen = new Set(ids);
  for (let queue = [...ids]; queue.length;) {
    queue = grades.filter(g => queue.includes(g.parent_id) && !seen.has(g.id)).map(g => g.id);
    queue.forEach(id => seen.add(id));
  }
  return seen;
}

async function gradesWithPerms(db) {
  const [grades, perms] = await Promise.all([db('SELECT id, name, color, parent_id FROM grades ORDER BY position, id'), db('SELECT grade_id, permission FROM grade_permissions')]);
  return grades.map(g => ({ ...g, permissions: perms.filter(p => p.grade_id === g.id).map(p => p.permission) }));
}

// GET /api/users/:id — null when the person is not in the space
async function personOf(db, userId) {
  const [user] = await db('SELECT user_id, username, avatar, role, vacation_mode, first_login, last_login FROM dashboard_users WHERE user_id = ?', [userId]);
  if (!user) return null;
  const [grades, held, groups, teams, absences, skills, staff] = await Promise.all([
    gradesWithPerms(db),
    db('SELECT grade_id, assigned_by_tag, assigned_at FROM user_grades WHERE user_id = ?', [userId]),
    db('SELECT r.id, r.name, r.color, t.name AS tag, EXISTS (SELECT 1 FROM access_role_members m WHERE m.role_id = r.id AND m.user_id = ?) AS member FROM access_roles r JOIN access_role_tags rt ON rt.role_id = r.id JOIN ticket_tags t ON t.id = rt.tag_id ORDER BY r.position, r.id, t.name', [userId]),
    db('SELECT t.id, t.name, t.color FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = ? ORDER BY t.name', [userId]),
    db("SELECT id, user_id, starts_at, ends_at, reason, state FROM staff_absences WHERE user_id = ? AND state <> 'done' ORDER BY starts_at", [userId]),
    require('./skills').listSkills(db), require('./skills').staffList(db),
  ]);
  const mine = grades.filter(g => held.some(h => h.grade_id === g.id)), founder = user.role === 'fondateur', inside = founder || user.role === 'support';
  const seen = below(mine.map(g => g.id), grades), me = staff.find(s => s.userId === userId);
  const groupMap = new Map();
  for (const g of groups) { const x = groupMap.get(g.id) || { id: g.id, name: g.name, color: g.color, member: !!g.member, tags: [] }; x.tags.push(g.tag); groupMap.set(g.id, x); }
  return {
    ...user, vacation_mode: !!user.vacation_mode,
    grades: mine.map(({ id, name, color }) => { const h = held.find(x => x.grade_id === id); return { id, name, color, by: h.assigned_by_tag, at: h.assigned_at }; }),
    teams, absences, languages: me?.languages || [], skills: skills.filter(s => me?.skills.includes(s.id)).map(({ id, name }) => ({ id, name })),
    rights: {
      reason: founder ? 'founder' : inside ? 'grades' : 'pending',
      permissions: PERMISSIONS.map(id => ({ id, has: founder || (inside && mine.some(g => g.permissions.includes(id))), from: inside && !founder ? mine.filter(g => g.permissions.includes(id)).map(({ id: gid, name, color }) => ({ id: gid, name, color })) : [] })),
      // Tickets limited to a grade: those of one's grades and of the grades below; to a tag: the groups one is in
      grades: grades.map(({ id, name, color }) => ({ id, name, color, sees: founder || (inside && seen.has(id)), own: mine.some(g => g.id === id) })),
      groups: [...groupMap.values()].map(g => ({ ...g, sees: founder || (inside && g.member) })),
    },
  };
}

// Who would gain or lose what if this grade became { permissions?, parentId? }, or went away ({ remove: true }).
// A right another grade of the same person gives is neither lost nor gained. Founders have everything.
async function gradeImpact(db, gradeId, { permissions, parentId, remove = false } = {}) {
  const before = await gradesWithPerms(db), grade = before.find(g => g.id === gradeId);
  if (!grade) return null;
  const after = before.filter(g => !remove || g.id !== gradeId).map(g => (g.id === gradeId
    ? { ...g, permissions: permissions || g.permissions, parent_id: parentId === undefined ? g.parent_id : parentId }
    : remove && g.parent_id === gradeId ? { ...g, parent_id: grade.parent_id } : g));
  const rows = await db("SELECT ug.user_id, ug.grade_id, u.username FROM user_grades ug JOIN dashboard_users u ON u.user_id = ug.user_id WHERE u.role = 'support' ORDER BY u.username");
  const people = new Map();
  for (const r of rows) people.set(r.user_id, { userId: r.user_id, username: r.username, held: [...(people.get(r.user_id)?.held || []), r.grade_id] });
  const permsOf = (list, held) => new Set(list.filter(g => held.includes(g.id)).flatMap(g => g.permissions));
  const seenBy = (list, held) => below(held.filter(id => list.some(g => g.id === id)), list);
  return [...people.values()].map(({ held, ...p }) => {
    const was = permsOf(before, held), now = permsOf(after, held), saw = seenBy(before, held), sees = seenBy(after, held);
    const names = ids => before.filter(g => ids(g.id)).map(g => g.name);
    return { ...p, gains: PERMISSIONS.filter(x => now.has(x) && !was.has(x)), losses: PERMISSIONS.filter(x => was.has(x) && !now.has(x)),
      seesMore: names(id => sees.has(id) && !saw.has(id)), seesLess: names(id => saw.has(id) && !sees.has(id) && !(remove && id === gradeId)) };
  }).filter(p => p.gains.length + p.losses.length + p.seesMore.length + p.seesLess.length);
}

// ── Figures of the team ──
// « month »: since the 1st, next to the same days of the month before; « last »: the whole month before,
// next to the one before it
function monthBounds(period, now = new Date()) {
  const first = d => new Date(now.getFullYear(), now.getMonth() + d, 1);
  if (period === 'last') return { from: first(-1), to: first(0), prevFrom: first(-2), prevTo: first(-1) };
  const prevTo = new Date(Math.min(first(-1).getTime() + (now - first(0)), first(0).getTime()));
  return { from: first(0), to: now, prevFrom: first(-1), prevTo };
}

async function figures(db, from, to) {
  const span = [from, to];
  const [closed, taken, ratings, answers] = await Promise.all([
    db('SELECT closed_by_id AS id, COUNT(*) AS n FROM tickets WHERE status = \'closed\' AND closed_by_id IS NOT NULL AND closed_at >= ? AND closed_at < ? GROUP BY closed_by_id', span),
    db('SELECT user_id AS id, COUNT(*) AS n FROM ticket_assignees WHERE assigned_at >= ? AND assigned_at < ? GROUP BY user_id', span),
    db('SELECT closed_by_id AS id, AVG(rating) AS avg, COUNT(*) AS n FROM ticket_ratings WHERE closed_by_id IS NOT NULL AND rated_at >= ? AND rated_at < ? GROUP BY closed_by_id', span),
    db(`SELECT x.author AS id, AVG(x.secs) AS avg FROM (SELECT TIMESTAMPDIFF(SECOND, t.created_at, t.first_response_at) AS secs,
          (SELECT n.author_id FROM ticket_notes n WHERE n.ticket_id = t.id AND n.source IN (?) ORDER BY n.created_at, n.id LIMIT 1) AS author
        FROM tickets t WHERE t.first_response_at >= ? AND t.first_response_at < ?) x WHERE x.author IS NOT NULL GROUP BY x.author`, [STAFF_SOURCES, ...span]),
  ]);
  const at = (rows, id) => rows.find(r => r.id === id);
  return id => ({
    tickets_closed: Number(at(closed, id)?.n || 0), tickets_claimed: Number(at(taken, id)?.n || 0),
    avgRating: at(ratings, id) ? Number(at(ratings, id).avg).toFixed(1) : null, total_ratings: Number(at(ratings, id)?.n || 0),
    avgResponseSeconds: at(answers, id) ? Math.round(Number(at(answers, id).avg)) : null,
  });
}

// One line per person of the staff who did something in one of the two periods
async function teamFigures(db, period, now = new Date()) {
  const { from, to, prevFrom, prevTo } = monthBounds(period, now);
  const [people, current, previous] = await Promise.all([
    db("SELECT user_id, username FROM dashboard_users WHERE role IN ('support', 'fondateur') ORDER BY username"), figures(db, from, to), figures(db, prevFrom, prevTo)]);
  const did = f => f.tickets_closed + f.tickets_claimed + f.total_ratings > 0 || f.avgResponseSeconds !== null;
  return people.map(p => ({ admin_id: p.user_id, admin_tag: p.username, ...current(p.user_id), previous: previous(p.user_id) }))
    .filter(r => did(r) || did(r.previous)).sort((a, b) => b.tickets_closed - a.tickets_closed);
}

module.exports = { below, personOf, gradeImpact, teamFigures, monthBounds };
