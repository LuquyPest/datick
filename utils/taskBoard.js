// The tasks of every ticket, on one page (v23.4): mine, those of my teams, late, blocked, nobody's. Only on
// open tickets that the reader may see (vis: visibilityFilter(…, 't.visibility_grade_id')). They are changed
// through the routes of their ticket (web/routes/tickets/work.js), with the rights asked there.
const BLOCKED = "(k.state = 'todo' AND p.state = 'todo')";
const TODO = "k.state = 'todo'";
const VIEWS = {
  mine: { sql: `${TODO} AND k.assignee_id = ?`, params: c => [c.me] },
  // Given to one of my teams, or to somebody of my teams
  team: { sql: `${TODO} AND (k.team_id IN (?) OR k.assignee_id IN (SELECT m.user_id FROM team_members m WHERE m.team_id IN (?)))`, params: c => [c.teams, c.teams] },
  late: { sql: `${TODO} AND k.due_at < NOW()`, params: () => [] },
  blocked: { sql: BLOCKED, params: () => [] },
  nobody: { sql: `${TODO} AND k.assignee_id IS NULL`, params: () => [] },
  all: { sql: '1 = 1', params: () => [] },
};
const DUE = {
  today: 'k.due_at < CURDATE() + INTERVAL 1 DAY', week: 'k.due_at < CURDATE() + INTERVAL 7 DAY', none: 'k.due_at IS NULL',
};
const STATES = ['todo', 'done', 'na'];
const SORTS = { due: 'k.due_at IS NULL, k.due_at', title: 'k.title', ticket: 't.id', person: 'u.username IS NULL, u.username', team: 'g.name IS NULL, g.name', created: 'k.created_at' };
const FROM = `FROM ticket_tasks k JOIN tickets t ON t.id = k.ticket_id LEFT JOIN ticket_tasks p ON p.id = k.after_id
  LEFT JOIN dashboard_users u ON u.user_id = k.assignee_id LEFT JOIN teams g ON g.id = k.team_id`;
const MAX = 500;

const shape = k => ({
  id: k.id, ticketId: k.ticket_id, subject: k.subject || '', title: k.title, state: k.state, assigneeId: k.assignee_id || null, assigneeName: k.assignee_name || null, teamId: k.team_id || null, teamName: k.team_name || null,
  dueAt: k.due_at || null, late: k.state === 'todo' && !!k.due_at && new Date(k.due_at) < new Date(), plannedMinutes: k.planned_minutes || null,
  blocked: !!Number(k.blocked), afterTitle: k.after_title || null, afterDays: k.after_days ?? null, doneAt: k.done_at || null, doneBy: k.done_by_tag || null, version: Number(k.version || 1),
});

async function board(db, { me, vis, view = 'mine', q = '', person = '', team = '', due = '', state = '', sort = 'due', dir = 'asc', limit = 50, offset = 0 }) {
  const teams = await require('./teams').teamIdsOf(db, me), c = { me: String(me), teams: teams.length ? teams : [0] };
  const where = [`t.status = 'open' AND ${vis.sql}`], params = [...vis.params];
  if (STATES.includes(state)) { where.push('k.state = ?'); params.push(state); } else where.push(TODO);
  if (person) { where.push(person === 'none' ? 'k.assignee_id IS NULL' : 'k.assignee_id = ?'); if (person !== 'none') params.push(String(person)); }
  if (team) { where.push(team === 'none' ? 'k.team_id IS NULL' : 'k.team_id = ?'); if (team !== 'none') params.push(Number(team) || 0); }
  if (Object.hasOwn(DUE, due)) where.push(DUE[due]);
  for (const word of String(q).trim().split(/\s+/).filter(Boolean).slice(0, 6)) {
    const like = `%${word.replace(/^#(?=\d)/, '').replace(/[\\%_]/g, '\\$&')}%`;
    where.push('(k.title LIKE ? OR t.subject LIKE ? OR u.username LIKE ? OR CAST(t.id AS CHAR) LIKE ?)'); params.push(like, like, like, like);
  }
  // Done or not needed: the five views ask for what is still to do, the filter then only makes sense on « all »
  const v = Object.hasOwn(VIEWS, view) ? VIEWS[view] : VIEWS.mine, here = [...where, v.sql].join(' AND '), hp = [...params, ...v.params(c)];
  const order = (Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.due).split(', ').map(x => (/IS NULL$/.test(x) ? x : `${x} ${dir === 'desc' ? 'DESC' : 'ASC'}`)).join(', ');
  const [[n], rows, [totals]] = await Promise.all([
    db(`SELECT COUNT(*) AS n ${FROM} WHERE ${here}`, hp),
    db(`SELECT k.*, t.subject, u.username AS assignee_name, g.name AS team_name, p.title AS after_title, ${BLOCKED} AS blocked ${FROM} WHERE ${here} ORDER BY ${order}, k.ticket_id, k.position, k.id LIMIT ? OFFSET ?`,
      [...hp, Math.min(MAX, Math.max(1, Number(limit) || 50)), Math.max(0, Number(offset) || 0)]),
    // The five figures do not follow the filters: they say what waits
    db(`SELECT ${Object.entries(VIEWS).filter(([k]) => k !== 'all').map(([k, x]) => `COALESCE(SUM(${x.sql}), 0) AS ${k}`).join(', ')}, COALESCE(SUM(${TODO}), 0) AS \`all\` ${FROM} WHERE t.status = 'open' AND ${vis.sql}`,
      [...Object.values(VIEWS).flatMap(x => x.params(c)), ...vis.params]),
  ]);
  return { total: Number(n.n), tasks: rows.map(shape), counts: Object.fromEntries(Object.entries(totals).map(([k, x]) => [k, Number(x)])), hasTeam: teams.length > 0 };
}

module.exports = { board, VIEWS };
