// Data for the reporting tools (v14.5): Power BI, Excel, Metabase, Grafana… One description of the tables,
// read in two ways: the OData feed (web/routes/odata.js, an API key with « read_reports ») and the views of
// a database of their own (scripts/bi-views.js, for the tools that read SQL).
// Figures and names only: no message, no file, no address, no name of a requester. Never a confidential
// ticket, one in the trash or merged into another, nor a custom field that is not shown to all the staff.
const { CONFIDENTIAL } = require('./gradePermissions');
const { kindSql } = require('./requesterKinds');

const SEEN = `(t.visibility_grade_id IS NULL OR t.visibility_grade_id <> ${CONFIDENTIAL}) AND t.deleted_at IS NULL AND t.merged_into IS NULL`;
const RATING = '(SELECT ROUND(AVG(r.rating), 2) FROM ticket_ratings r WHERE r.ticket_id = t.id)';
const TIME = '(SELECT COALESCE(SUM(tt.seconds), 0) FROM ticket_time tt WHERE tt.ticket_id = t.id)';
const ASSIGNEE = '(SELECT a.user_id FROM ticket_assignees a WHERE a.ticket_id = t.id ORDER BY a.assigned_at LIMIT 1)';
const between = (a, b) => `IF(${b} IS NULL, NULL, GREATEST(0, TIMESTAMPDIFF(MINUTE, ${a}, ${b})))`;

// Columns: [name, type, SQL]. The first one is the key of the table: unique, never null.
const TABLES = {
  tickets: {
    from: 'tickets t', where: SEEN,
    columns: [
      ['id', 'int', 't.id'], ['status', 'text', 't.status'], ['stage', 'text', "COALESCE(t.stage, 'open')"], ['priority', 'text', "COALESCE(t.priority, 'normal')"],
      ['type', 'text', "COALESCE(t.ticket_type, 'request')"], ['subject', 'text', 't.subject'], ['category', 'text', "SUBSTRING_INDEX(t.subject, ' › ', 1)"], ['channel', 'text', kindSql('t.owner_id')],
      ['team_id', 'int', 't.team_id'], ['organization_id', 'int', 't.organization_id'], ['assignee_id', 'text', ASSIGNEE],
      ['created_at', 'date', 't.created_at'], ['first_response_at', 'date', 't.first_response_at'], ['resolved_at', 'date', 't.resolved_at'], ['closed_at', 'date', 't.closed_at'],
      ['first_response_due_at', 'date', 't.tto_due_at'], ['resolution_due_at', 'date', 't.ttr_due_at'],
      ['first_response_minutes', 'int', between('t.created_at', 't.first_response_at')], ['resolution_minutes', 'int', between('t.created_at', 't.closed_at')],
      ['rating', 'number', RATING], ['time_seconds', 'int', TIME],
    ],
  },
  ticket_tags: {
    from: 'ticket_tag_assignments a JOIN ticket_tags g ON g.id = a.tag_id JOIN tickets t ON t.id = a.ticket_id', where: SEEN,
    columns: [['key', 'text', "CONCAT(a.ticket_id, '-', a.tag_id)"], ['ticket_id', 'int', 'a.ticket_id'], ['tag', 'text', 'g.name']],
  },
  ticket_fields: {
    from: 'ticket_field_values v JOIN ticket_fields f ON f.id = v.field_id JOIN tickets t ON t.id = v.ticket_id', where: `f.view_access = 'all' AND ${SEEN}`,
    columns: [['key', 'text', "CONCAT(v.ticket_id, '-', v.field_id)"], ['ticket_id', 'int', 'v.ticket_id'], ['field', 'text', 'f.label'], ['value', 'text', 'v.value']],
  },
  ratings: {
    from: 'ticket_ratings r JOIN tickets t ON t.id = r.ticket_id', where: SEEN,
    columns: [['id', 'int', 'r.id'], ['ticket_id', 'int', 'r.ticket_id'], ['rating', 'int', 'r.rating'], ['staff_id', 'text', 'r.closed_by_id'], ['rated_at', 'date', 'r.rated_at']],
  },
  time_entries: {
    from: 'ticket_time tt JOIN tickets t ON t.id = tt.ticket_id', where: `tt.seconds IS NOT NULL AND ${SEEN}`,
    columns: [['id', 'int', 'tt.id'], ['ticket_id', 'int', 'tt.ticket_id'], ['staff_id', 'text', 'tt.user_id'], ['started_at', 'date', 'tt.started_at'], ['seconds', 'int', 'tt.seconds']],
  },
  staff: { from: 'dashboard_users u', where: "u.role IN ('support', 'fondateur')", columns: [['id', 'text', 'u.user_id'], ['name', 'text', 'u.username'], ['role', 'text', 'u.role']] },
  teams: { from: 'teams m', where: '1 = 1', columns: [['id', 'int', 'm.id'], ['name', 'text', 'm.name']] },
  organizations: { from: 'organizations o', where: '1 = 1', columns: [['id', 'int', 'o.id'], ['name', 'text', 'o.name'], ['parent_id', 'int', 'o.parent_id']] },
  problems: {
    from: 'problems p', where: '1 = 1',
    columns: [['id', 'int', 'p.id'], ['title', 'text', 'p.title'], ['status', 'text', 'p.status'], ['assignee_id', 'text', 'p.assignee_id'], ['team_id', 'int', 'p.team_id'], ['created_at', 'date', 'p.created_at'], ['resolved_at', 'date', 'p.resolved_at']],
  },
  changes: {
    from: 'changes c', where: '1 = 1',
    columns: [['id', 'int', 'c.id'], ['title', 'text', 'c.title'], ['status', 'text', 'c.status'], ['risk_level', 'text', 'c.risk_level'], ['assignee_id', 'text', 'c.assignee_id'], ['team_id', 'int', 'c.team_id'], ['starts_at', 'date', 'c.starts_at'], ['ends_at', 'date', 'c.ends_at']],
  },
};
const tableOf = name => (Object.prototype.hasOwnProperty.call(TABLES, name) ? TABLES[name] : null);
const columnOf = (table, name) => table.columns.find(c => c[0] === name) || null;

// ── Reading ──
const PAGE = 5000;
// { columns, filter: { sql, params }, orderBy: [[name, 'ASC'|'DESC']], limit, offset, after }
async function read(db, name, { columns = null, filter = null, orderBy = [], limit = PAGE, offset = 0, after = null } = {}) {
  const table = tableOf(name), key = table.columns[0];
  const cols = columns ? columns.map(c => columnOf(table, c)) : table.columns;
  const where = [`(${table.where})`], params = [];
  if (filter) { where.push(`(${filter.sql})`); params.push(...filter.params); }
  if (after !== null) { where.push(`${key[2]} > ?`); params.push(after); }
  const order = [...orderBy.map(([c, d]) => `${columnOf(table, c)[2]} ${d}`), ...(orderBy.some(o => o[0] === key[0]) ? [] : [`${key[2]} ASC`])];
  const rows = await db(`SELECT ${key[2]} AS __key, ${cols.map(c => `${c[2]} AS \`${c[0]}\``).join(', ')} FROM ${table.from} WHERE ${where.join(' AND ')} ORDER BY ${order.join(', ')} LIMIT ? OFFSET ?`, [...params, limit, offset]);
  return rows.map(({ __key, ...r }) => ({ key: __key, row: Object.fromEntries(cols.map(([c, type]) => [c, shape(r[c], type)])) }));
}
async function count(db, name, filter = null) {
  const table = tableOf(name);
  const [r] = await db(`SELECT COUNT(*) AS n FROM ${table.from} WHERE (${table.where})${filter ? ` AND (${filter.sql})` : ''}`, filter ? filter.params : []);
  return Number(r.n);
}
function shape(v, type) {
  if (v === null || v === undefined) return null;
  if (type === 'date') return new Date(v).toISOString();
  return type === 'text' ? String(v) : Number(v);
}

// ── The views of a database of their own (scripts/bi-views.js) ──
// The reader of these views has no right on the tables behind them
function viewsSql(source, target) {
  return Object.entries(TABLES).map(([name, t]) => {
    const from = t.from.replace(/(^|JOIN )(\w+)/g, (m, j, table) => `${j}\`${source}\`.\`${table}\``);
    const deep = sql => sql.replace(/FROM (\w+)/g, (m, table) => `FROM \`${source}\`.\`${table}\``);
    return `CREATE OR REPLACE SQL SECURITY DEFINER VIEW \`${target}\`.\`${name}\` AS SELECT ${t.columns.map(c => `${deep(c[2])} AS \`${c[0]}\``).join(', ')} FROM ${from} WHERE ${deep(t.where)};`;
  });
}

module.exports = { TABLES, PAGE, tableOf, columnOf, read, count, viewsSql };
