// NOC mode (v12, ROADMAP 3.7, conception/v12.md §3.27): what a wall screen shows right now — open
// tickets, those waiting for a first answer, missed and soon missed objectives, the major
// incidents in progress, the load per team and today's delays. Read through
// GET /api/analytics/noc every 30 seconds by the dashboard page /noc. Only the tickets the
// person may see count (vis: visibilityFilter(req, 't.visibility_grade_id')).
const { median, percentile } = require('./stageStats');
const { OBJECTIVE_BREACHED_SQL } = require('./slaPolicies');

const SOON_MIN = 60; // an objective due within the hour is « at risk »
const OPEN = "t.status = 'open' AND t.merged_into IS NULL";
const UNASSIGNED = 'NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id)';
// The breach SQL names the columns without alias: it runs on `tickets t`, where they are unambiguous
const BREACHED = OBJECTIVE_BREACHED_SQL;
const AT_RISK = `(NOT ${BREACHED} AND ((t.first_response_at IS NULL AND t.tto_due_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL ${SOON_MIN} MINUTE))
  OR (t.resolved_at IS NULL AND t.sla_paused_at IS NULL AND t.ttr_due_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL ${SOON_MIN} MINUTE))))`;

// teamId (v21.4): the tickets of one team only; the incidents concern everybody
async function board(db, all, { teamId = null } = {}) {
  const vis = teamId ? { sql: `${all.sql} AND t.team_id = ?`, params: [...all.params, teamId] } : all;
  const since = new Date(); since.setHours(0, 0, 0, 0); // today, server time
  const p = vis.params;
  const [[counts], oldest, teams, answeredToday, [closedToday], [openedToday], incidents] = await Promise.all([
    db(`SELECT COUNT(*) AS open,
               COALESCE(SUM(${UNASSIGNED}), 0) AS unassigned,
               COALESCE(SUM(t.first_response_at IS NULL), 0) AS waiting,
               MIN(CASE WHEN t.first_response_at IS NULL THEN t.created_at END) AS oldest_waiting,
               COALESCE(SUM(${BREACHED}), 0) AS breached,
               COALESCE(SUM(${AT_RISK}), 0) AS at_risk,
               COALESCE(SUM(t.priority_level >= 5 OR t.priority = 'urgent'), 0) AS urgent
        FROM tickets t WHERE ${OPEN} AND ${vis.sql}`, p),
    db(`SELECT t.id, t.subject, t.created_at, t.team_id, tm.name AS team FROM tickets t LEFT JOIN teams tm ON tm.id = t.team_id
        WHERE ${OPEN} AND t.first_response_at IS NULL AND ${vis.sql} ORDER BY t.created_at, t.id LIMIT 5`, p),
    db(`SELECT t.team_id, tm.name, COUNT(*) AS open, COALESCE(SUM(${UNASSIGNED}), 0) AS unassigned, COALESCE(SUM(${BREACHED}), 0) AS breached
        FROM tickets t LEFT JOIN teams tm ON tm.id = t.team_id
        WHERE ${OPEN} AND ${vis.sql} GROUP BY t.team_id, tm.name ORDER BY open DESC LIMIT 12`, p),
    db(`SELECT TIMESTAMPDIFF(MINUTE, t.created_at, t.first_response_at) AS m FROM tickets t
        WHERE t.first_response_at >= ? AND t.merged_into IS NULL AND ${vis.sql}`, [since, ...p]),
    db(`SELECT COUNT(*) AS n FROM tickets t WHERE t.closed_at >= ? AND t.merged_into IS NULL AND ${vis.sql}`, [since, ...p]),
    db(`SELECT COUNT(*) AS n FROM tickets t WHERE t.created_at >= ? AND t.merged_into IS NULL AND ${vis.sql}`, [since, ...p]),
    db(`SELECT i.id, i.title, i.state, i.created_at, (SELECT COUNT(*) FROM incident_tickets it WHERE it.incident_id = i.id) AS tickets
        FROM incidents i WHERE i.resolved_at IS NULL ORDER BY i.created_at DESC LIMIT 6`).catch(() => []),
  ]);
  const firsts = answeredToday.map(r => Math.max(0, Number(r.m)));
  const n = v => Number(v || 0);
  return {
    generatedAt: new Date(), soonMinutes: SOON_MIN,
    open: n(counts.open), unassigned: n(counts.unassigned), waiting: n(counts.waiting), oldestWaitingAt: counts.oldest_waiting || null,
    breached: n(counts.breached), atRisk: n(counts.at_risk), urgent: n(counts.urgent),
    today: {
      opened: n(openedToday.n), closed: n(closedToday.n), answered: firsts.length,
      firstResponseMedianMin: median(firsts), firstResponseP90Min: percentile(firsts, 90),
    },
    oldest: oldest.map(t => ({ id: t.id, subject: t.subject, createdAt: t.created_at, team: t.team || null })),
    teams: teams.map(t => ({ id: t.team_id, name: t.name || null, open: n(t.open), unassigned: n(t.unassigned), breached: n(t.breached) })),
    incidents: incidents.map(i => ({ id: i.id, title: i.title, state: i.state, createdAt: i.created_at, tickets: n(i.tickets) })),
  };
}

module.exports = { board, SOON_MIN };
