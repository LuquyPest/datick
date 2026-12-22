// The tickets behind a figure of the reports (v14.5): GET /api/analytics/tickets. A figure and its list are
// computed on the same tickets, through the visibility of whoever looks (`vis`, on tickets aliased t).
//   kind=cell     rows, row, cols, col, measure      a cell of the builder or of the reports by group
//   kind=day      day, event=opened|closed           a day of the volume chart
//   kind=hour     hour         kind=subject  key     the tickets opened at that hour, with that subject
//   kind=compare  period, event=opened|closed|reopened   the current period of the comparison
//   kind=reopens  by=subject|agent, key, event=closures|reopened
const builder = require('./reportBuilder');
const teamStats = require('./teamStats');

const MAX = 200;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const text = v => (typeof v === 'string' ? v.slice(0, 300) : null);

async function ticketsBehind(db, vis, q, { period, days, me, full }) {
  const where = (sql, params) => db(`SELECT t.id FROM tickets t WHERE ${sql} AND ${vis.sql}`, [...params, ...vis.params]).then(rows => rows.map(r => r.id));
  let ids;
  switch (q.kind) {
    case 'cell': {
      if (!builder.DIMENSIONS.includes(q.rows) || !has(builder.MEASURES, String(q.measure)) || (q.cols && !builder.DIMENSIONS.includes(q.cols))) return { error: 'Chiffre inconnu' };
      ids = await builder.idsBehind(db, vis, { rows: q.rows, cols: q.cols || null, measure: q.measure, row: text(q.row), col: text(q.col) }, period);
      break;
    }
    case 'day': {
      if (!/^\d{4}-\d\d-\d\d$/.test(q.day || '') || isNaN(new Date(q.day)) || !['opened', 'closed'].includes(q.event)) return { error: 'Jour invalide' };
      const col = q.event === 'closed' ? 't.closed_at' : 't.created_at';
      ids = await where(`${col} >= ? AND ${col} < DATE_ADD(?, INTERVAL 1 DAY)`, [q.day, q.day]);
      break;
    }
    case 'hour': {
      const hour = Number(q.hour);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { error: 'Heure invalide' };
      ids = await where('t.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) AND HOUR(t.created_at) = ?', [Math.min(days, 180), hour]);
      break;
    }
    case 'subject':
      ids = await where("t.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) AND COALESCE(t.subject, '(sans sujet)') = ?", [Math.min(days, 180), text(q.key) ?? '']);
      break;
    case 'compare': {
      const { from, to } = teamStats.periodRanges(['month', 'week', '30d', '90d'].includes(q.period) ? q.period : 'month').current;
      if (q.event === 'opened') ids = await where('t.created_at >= ? AND t.created_at < ?', [from, to]);
      else if (q.event === 'closed') ids = await where('t.closed_at >= ? AND t.closed_at < ? AND t.merged_into IS NULL', [from, to]);
      else if (q.event === 'reopened') ids = await where("EXISTS (SELECT 1 FROM audit_log a WHERE a.ticket_id = t.id AND a.action = 'ticket_reopen' AND a.created_at >= ? AND a.created_at < ?)", [from, to]);
      else return { error: 'Chiffre inconnu' };
      break;
    }
    case 'reopens': {
      if (!['subject', 'agent'].includes(q.by) || !['closures', 'reopened'].includes(q.event)) return { error: 'Chiffre inconnu' };
      // The closures of the others: like the table itself (web/routes/analytics.js)
      if (q.by === 'agent' && !full && q.key !== me) return { error: 'Permission insuffisante', status: 403 };
      const found = new Set();
      await teamStats.reopenRates(db, vis, days, c => { if (c[q.by] === q.key && (q.event === 'closures' || c.reopened)) found.add(c.ticketId); });
      ids = [...found];
      break;
    }
    default: return { error: 'Chiffre inconnu' };
  }
  if (!ids.length) return { total: 0, tickets: [] };
  const last = ids.sort((a, b) => b - a).slice(0, MAX);
  const tickets = await db(`SELECT t.id, t.subject, t.status, t.priority, t.owner_tag, t.created_at, t.closed_at,
      (SELECT GROUP_CONCAT(u.username ORDER BY a.assigned_at SEPARATOR ', ') FROM ticket_assignees a JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = t.id) AS assignees
    FROM tickets t WHERE t.id IN (?) AND ${vis.sql} ORDER BY t.id DESC`, [last, ...vis.params]);
  return { total: ids.length, tickets };
}

module.exports = { ticketsBehind, MAX };
