// Order of the ticket list (v12.3): « priority:desc,created:asc », three columns at most. Fixed list of
// expressions, nothing from the request reaches the SQL. The number breaks ties, so that a ticket never
// shows on two pages.
const COLUMNS = {
  id: 'id',
  user: 'owner_tag',
  subject: 'subject',
  type: 'ticket_type',
  status: "FIELD(status, 'open', 'closed')",
  priority: "FIELD(priority, 'low', 'normal', 'urgent')",
  assignee: '(SELECT u.username FROM dashboard_users u WHERE u.user_id = tickets.claimed_by)',
  team: '(SELECT tm.name FROM teams tm WHERE tm.id = tickets.team_id)',
  organization: '(SELECT o.name FROM organizations o WHERE o.id = tickets.organization_id)',
  created: 'created_at',
  last: 'last_message_at',
  closedBy: 'closed_by_tag',
};
const MAX = 3;

function parse(input) {
  const keys = [];
  for (const part of String(input || '').split(',').filter(Boolean)) {
    const [col, dir = 'asc', extra] = part.split(':');
    if (!Object.hasOwn(COLUMNS, col) || !['asc', 'desc'].includes(dir) || extra !== undefined || keys.some(k => k.col === col)) return { error: 'Tri inconnu' };
    keys.push({ col, dir });
  }
  return keys.length > MAX ? { error: `Tri : ${MAX} colonnes au plus` } : { keys };
}

// → the ORDER BY of the list (without the words); empty values last, whatever the direction
function orderBy(keys) {
  if (!keys.length) return 'created_at DESC';
  const parts = [];
  for (const { col, dir } of keys) {
    const d = dir.toUpperCase();
    if (['id', 'created'].includes(col)) parts.push(`${COLUMNS[col]} ${d}`);
    else if (col === 'status') parts.push(`${COLUMNS.status} ${d}`, `stage ${d}`);
    else if (col === 'priority') parts.push(`${COLUMNS.priority} ${d}`, `priority_level ${d}`); // the level of the matrix, when used
    else parts.push(`${COLUMNS[col]} IS NULL`, `${COLUMNS[col]} ${d}`);
  }
  if (!keys.some(k => k.col === 'id')) parts.push('id DESC');
  return parts.join(', ');
}

module.exports = { parse, orderBy, COLUMNS: Object.keys(COLUMNS), MAX };
