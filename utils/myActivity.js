// "My activity": a staff member's own figures over a period (replies, tickets closed, first
// response time, ratings received) next to the team's, and their weekly evolution.
const { median } = require('./stageStats');

const STAFF_SOURCES = ['reply', 'scheduled'];
const WEEKS = 12;

// Monday 00:00 (local server time) of the week containing d
function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Minutes between ticket creation and the first staff reply, with who sent it
async function firstResponses(db, since) {
  return db(
    `SELECT t.id, TIMESTAMPDIFF(MINUTE, t.created_at, f.first_at) AS mins,
            (SELECT n.author_id FROM ticket_notes n WHERE n.ticket_id = t.id AND n.source IN (?) ORDER BY n.created_at ASC, n.id ASC LIMIT 1) AS author_id
     FROM tickets t
     JOIN (SELECT ticket_id, MIN(created_at) AS first_at FROM ticket_notes WHERE source IN (?) GROUP BY ticket_id) f ON f.ticket_id = t.id
     WHERE t.created_at >= ?`,
    [STAFF_SOURCES, STAFF_SOURCES, since]
  );
}

// Weekly evolution over the last 12 weeks
async function weekly(db, userId) {
  const from = weekStart(new Date(Date.now() - (WEEKS - 1) * 7 * 86400000));
  const [wReplies, wClosed, wRatings] = await Promise.all([
    db('SELECT created_at AS at FROM ticket_notes WHERE author_id = ? AND source IN (?) AND created_at >= ?', [userId, STAFF_SOURCES, from]),
    db('SELECT closed_at AS at FROM tickets WHERE closed_by_id = ? AND closed_at >= ?', [userId, from]),
    db('SELECT rated_at AS at, rating FROM ticket_ratings WHERE closed_by_id = ? AND rated_at >= ?', [userId, from]),
  ]);
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const start = new Date(from); start.setDate(start.getDate() + i * 7);
    return { week: isoDay(start), replies: 0, closed: 0, ratingSum: 0, ratingCount: 0 };
  });
  const slot = at => weeks[Math.floor((weekStart(at) - from) / (7 * 86400000))];
  for (const r of wReplies) { const w = slot(r.at); if (w) w.replies++; }
  for (const r of wClosed) { const w = slot(r.at); if (w) w.closed++; }
  for (const r of wRatings) { const w = slot(r.at); if (w) { w.ratingSum += Number(r.rating); w.ratingCount++; } }
  return weeks.map(({ ratingSum, ratingCount, ...w }) => ({ ...w, rating: ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : null }));
}

async function myActivity(db, userId, days = 30) {
  const since = new Date(Date.now() - days * 86400000);
  const [[counts], [team], fr, ratings, comments, openAssigned] = await Promise.all([
    db(`SELECT
          (SELECT COUNT(*) FROM tickets WHERE closed_by_id = ? AND closed_at >= ?) AS closed,
          (SELECT COUNT(*) FROM ticket_notes WHERE author_id = ? AND source IN (?) AND created_at >= ?) AS replies,
          (SELECT COUNT(DISTINCT ticket_id) FROM ticket_notes WHERE author_id = ? AND source IN (?) AND created_at >= ?) AS tickets,
          (SELECT COUNT(*) FROM ticket_notes WHERE author_id = ? AND source = 'web' AND created_at >= ?) AS notes`,
      [userId, since, userId, STAFF_SOURCES, since, userId, STAFF_SOURCES, since, userId, since]),
    db(`SELECT COUNT(*) AS closed, COUNT(DISTINCT closed_by_id) AS closers FROM tickets WHERE closed_at >= ? AND closed_by_id IS NOT NULL`, [since]),
    firstResponses(db, since),
    db('SELECT rating, closed_by_id FROM ticket_ratings WHERE rated_at >= ?', [since]),
    db(`SELECT r.ticket_id, r.rating, r.comment, r.rated_at FROM ticket_ratings r
        WHERE r.closed_by_id = ? AND r.comment IS NOT NULL AND r.comment <> '' ORDER BY r.rated_at DESC LIMIT 5`, [userId]),
    db('SELECT COUNT(*) AS n FROM ticket_assignees a JOIN tickets t ON t.id = a.ticket_id WHERE a.user_id = ? AND t.status = \'open\'', [userId]),
  ]);
  const [{ s: timeSeconds }] = await db('SELECT COALESCE(SUM(COALESCE(seconds, LEAST(TIMESTAMPDIFF(SECOND, started_at, NOW()), 28800))), 0) AS s FROM ticket_time WHERE user_id = ? AND started_at >= ?', [userId, since]).catch(() => [{ s: 0 }]);

  const mineFr = fr.filter(r => r.author_id === userId).map(r => Number(r.mins));
  const allFr = fr.map(r => Number(r.mins));
  const mineRatings = ratings.filter(r => r.closed_by_id === userId).map(r => Number(r.rating));
  const avg = a => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 100) / 100 : null);
  const distribution = [1, 2, 3, 4, 5].map(n => ({ rating: n, count: mineRatings.filter(r => r === n).length }));

  return {
    days,
    closed: Number(counts.closed), replies: Number(counts.replies), tickets: Number(counts.tickets), notes: Number(counts.notes),
    openAssigned: Number(openAssigned[0].n),
    timeSeconds: Number(timeSeconds),
    firstResponse: { medianMinutes: median(mineFr), count: mineFr.length, teamMedianMinutes: median(allFr) },
    rating: { average: avg(mineRatings), count: mineRatings.length, teamAverage: avg(ratings.map(r => Number(r.rating))), distribution },
    team: { closedPerMember: Number(team.closers) ? Math.round(Number(team.closed) / Number(team.closers)) : null },
    comments,
    weekly: await weekly(db, userId),
  };
}

// ── v21: one page for one's own figures (« Mon activité »): a period, the one before it, the team ──
const PERIODS = ['7', '30', '90', 'month', 'last', 'all'];
const HEAT_DAYS = 56;
const round2 = v => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100);

// The months are those of the statistics of the team (utils/teamInsight.js): the same figures on both pages
function bounds(period, now = new Date()) {
  if (period === 'month' || period === 'last') return require('./teamInsight').monthBounds(period, now);
  const span = Number(period) * 86400000;
  return { from: new Date(now - span), to: now, prevFrom: new Date(now - 2 * span), prevTo: new Date(now - span) };
}

const answered = (db, from, to) => db(`SELECT TIMESTAMPDIFF(SECOND, t.created_at, t.first_response_at) AS secs,
    (SELECT n.author_id FROM ticket_notes n WHERE n.ticket_id = t.id AND n.source IN (?) ORDER BY n.created_at, n.id LIMIT 1) AS author
  FROM tickets t WHERE t.first_response_at >= ? AND t.first_response_at < ?`, [STAFF_SOURCES, from, to]);

async function figuresOf(db, userId, from, to) {
  const span = [from, to];
  const [[c], [t], [h], ratings, answers, [team]] = await Promise.all([
    db(`SELECT (SELECT COUNT(*) FROM tickets WHERE status = 'closed' AND closed_by_id = ? AND closed_at >= ? AND closed_at < ?) AS closed,
          (SELECT COUNT(*) FROM ticket_assignees WHERE user_id = ? AND assigned_at >= ? AND assigned_at < ?) AS claimed`, [userId, ...span, userId, ...span]),
    db("SELECT COUNT(DISTINCT CASE WHEN source IN (?) THEN ticket_id END) AS tickets, SUM(source IN (?)) AS replies, SUM(source = 'web') AS notes FROM ticket_notes WHERE author_id = ? AND created_at >= ? AND created_at < ?", [STAFF_SOURCES, STAFF_SOURCES, userId, ...span]),
    db('SELECT COALESCE(SUM(COALESCE(seconds, LEAST(TIMESTAMPDIFF(SECOND, started_at, NOW()), 28800))), 0) AS s FROM ticket_time WHERE user_id = ? AND started_at >= ? AND started_at < ?', [userId, ...span]),
    db('SELECT rating, closed_by_id FROM ticket_ratings WHERE rated_at >= ? AND rated_at < ?', span),
    answered(db, from, to),
    db("SELECT COUNT(*) AS closed, COUNT(DISTINCT closed_by_id) AS closers FROM tickets WHERE status = 'closed' AND closed_by_id IS NOT NULL AND closed_at >= ? AND closed_at < ?", span),
  ]);
  const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const known = answers.filter(a => a.author), mine = known.filter(a => a.author === userId).map(a => Number(a.secs)), stars = ratings.filter(r => r.closed_by_id === userId).map(r => Number(r.rating));
  return {
    figures: { closed: Number(c.closed), claimed: Number(c.claimed), replies: Number(t.replies || 0), tickets: Number(t.tickets || 0), notes: Number(t.notes || 0), timeSeconds: Number(h.s),
      responseMedian: median(mine), responseMean: mine.length ? Math.round(mean(mine)) : null, responses: mine.length, rating: round2(mean(stars)), ratings: stars.length },
    team: { closedPerMember: Number(team.closers) ? Math.round(Number(team.closed) / Number(team.closers)) : null, responseMedian: median(known.map(a => Number(a.secs))), rating: round2(mean(ratings.map(r => Number(r.rating)))) },
    distribution: [1, 2, 3, 4, 5].map(n => ({ rating: n, count: stars.filter(r => r === n).length })),
  };
}

// Since the beginning: the counters of the space (admin_stats), as in the statistics of the team
async function sinceStart(db, userId) {
  const [[s], [t], [h], stars] = await Promise.all([
    db('SELECT * FROM admin_stats WHERE admin_id = ?', [userId]),
    db("SELECT COUNT(DISTINCT CASE WHEN source IN (?) THEN ticket_id END) AS tickets, SUM(source IN (?)) AS replies, SUM(source = 'web') AS notes FROM ticket_notes WHERE author_id = ?", [STAFF_SOURCES, STAFF_SOURCES, userId]),
    db('SELECT COALESCE(SUM(COALESCE(seconds, LEAST(TIMESTAMPDIFF(SECOND, started_at, NOW()), 28800))), 0) AS s FROM ticket_time WHERE user_id = ?', [userId]),
    db('SELECT rating, COUNT(*) AS n FROM ticket_ratings WHERE closed_by_id = ? GROUP BY rating', [userId]),
  ]);
  return {
    figures: { closed: Number(s?.tickets_closed || 0), claimed: Number(s?.tickets_claimed || 0), replies: Number(t.replies || 0), tickets: Number(t.tickets || 0), notes: Number(t.notes || 0), timeSeconds: Number(h.s), responseMedian: null,
      responseMean: s?.total_response_count > 0 ? Math.floor(s.total_response_seconds / s.total_response_count) : null, responses: Number(s?.total_response_count || 0),
      rating: s?.total_ratings > 0 ? round2(s.total_rating_score / s.total_ratings) : null, ratings: Number(s?.total_ratings || 0) },
    team: { closedPerMember: null, responseMedian: null, rating: null },
    distribution: [1, 2, 3, 4, 5].map(n => ({ rating: n, count: Number(stars.find(r => Number(r.rating) === n)?.n || 0) })),
  };
}

// My place this month: tickets where each person of the staff wrote
async function rankOf(db, userId) {
  const rows = await db(`SELECT u.user_id, (SELECT COUNT(DISTINCT n.ticket_id) FROM ticket_notes n WHERE n.author_id = u.user_id AND n.source <> 'user' AND n.created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')) AS n
    FROM dashboard_users u WHERE u.role IN ('support', 'fondateur')`);
  const mine = Number(rows.find(r => r.user_id === userId)?.n || 0);
  return { rank: mine > 0 ? 1 + rows.filter(r => Number(r.n) > mine).length : null, of: rows.length, handled: mine };
}

// vis: visibilityFilter on « t »; a ticket I can no longer open is neither named nor linked
async function overview(db, userId, period, vis, now = new Date()) {
  const b = period === 'all' ? null : bounds(period, now);
  const [current, before, weeks, rank, heat, recent, comments, [first]] = await Promise.all([
    b ? figuresOf(db, userId, b.from, b.to) : sinceStart(db, userId),
    b ? figuresOf(db, userId, b.prevFrom, b.prevTo) : null,
    weekly(db, userId),
    rankOf(db, userId),
    db(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS n FROM ticket_notes WHERE author_id = ? AND source <> 'user' AND created_at >= DATE_SUB(CURDATE(), INTERVAL ${HEAT_DAYS - 1} DAY) GROUP BY day`, [userId]),
    db(`SELECT t.id, t.subject, t.owner_tag, t.status, t.priority, w.at FROM (SELECT ticket_id, MAX(created_at) AS at FROM ticket_notes WHERE author_id = ? AND source <> 'user' GROUP BY ticket_id) w
      JOIN tickets t ON t.id = w.ticket_id WHERE ${vis.sql} ORDER BY w.at DESC LIMIT 10`, [userId, ...vis.params]),
    db(`SELECT r.ticket_id, r.rating, r.comment, r.rated_at, EXISTS (SELECT 1 FROM tickets t WHERE t.id = r.ticket_id AND ${vis.sql}) AS readable FROM ticket_ratings r
      WHERE r.closed_by_id = ? AND r.comment IS NOT NULL AND r.comment <> '' ORDER BY r.rated_at DESC LIMIT 10`, [...vis.params, userId]),
    db("SELECT COUNT(*) AS n FROM ticket_assignees a JOIN tickets t ON t.id = a.ticket_id WHERE a.user_id = ? AND t.status = 'open'", [userId]),
  ]);
  const counts = new Map(heat.map(h => [h.day, Number(h.n)]));
  return {
    period, from: b?.from || null, to: b?.to || null, prevFrom: b?.prevFrom || null, prevTo: b?.prevTo || null,
    ...current, previous: before?.figures || null, openAssigned: Number(first.n), rank, weekly: weeks,
    days: Array.from({ length: HEAT_DAYS }, (_, i) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (HEAT_DAYS - 1 - i)); const day = isoDay(d); return { day, count: counts.get(day) || 0 }; }),
    recent: recent.map(t => ({ id: t.id, subject: t.subject, owner: t.owner_tag, status: t.status, priority: t.priority, at: t.at })),
    comments: comments.map(c => ({ ticketId: c.ticket_id, rating: Number(c.rating), comment: c.comment, at: c.rated_at, readable: !!Number(c.readable) })),
  };
}

module.exports = { myActivity, overview, PERIODS, STAFF_SOURCES };
