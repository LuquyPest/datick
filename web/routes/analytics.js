const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { visibilityFilter } = require('../../utils/gradePermissions');

// v16: the period chosen at the top of the page, the same for every report: `days` (1 to 365), or
// `from` / `to` (YYYY-MM-DD, `to` included, 400 days at most)
const clampDays = v => Math.min(Math.max(parseInt(v) || 30, 1), 365);
function freePeriod(q) {
  const day = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? new Date(`${s}T00:00:00Z`) : null);
  let from = day(q.from), to = day(q.to);
  if (from && to) { to = new Date(to.getTime() + 864e5); if (to <= from || to - from > 400 * 864e5) return null; return { from, to }; }
  return null;
}
// What the statistics take: a number of days, or { from, to }
const spanOf = q => freePeriod(q) || clampDays(q.days);
// SQL condition on a column. byDay: whole days, for the charts with a point per day
function within(q, col, byDay = false) {
  if (freePeriod(q)) return { sql: `${col} >= ? AND ${col} < DATE_ADD(?, INTERVAL 1 DAY)`, params: [q.from, q.to] };
  return { sql: `${col} >= DATE_SUB(${byDay ? 'CURDATE()' : 'NOW()'}, INTERVAL ? DAY)`, params: [clampDays(q.days)] };
}

// ── Volume chart: tickets opened/closed per day ───────────────────────────────
router.get('/volume', async (req, res) => {
  try {
    const o = within(req.query, 'created_at', true), c = within(req.query, 'closed_at', true);
    const [opened, closed] = await Promise.all([
      req.guildDb(
        `SELECT DATE_FORMAT(created_at,'%Y-%m-%d') as date, COUNT(*) as count
         FROM tickets WHERE ${o.sql}
         GROUP BY DATE(created_at) ORDER BY date ASC`,
        o.params
      ),
      req.guildDb(
        `SELECT DATE_FORMAT(closed_at,'%Y-%m-%d') as date, COUNT(*) as count
         FROM tickets WHERE ${c.sql}
         GROUP BY DATE(closed_at) ORDER BY date ASC`,
        c.params
      ),
    ]);
    res.json({ opened, closed });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Hourly heatmap: tickets by hour of day ────────────────────────────────────
router.get('/hourly', async (req, res) => {
  try {
    const p = within(req.query, 'created_at');
    const rows = await req.guildDb(
      `SELECT HOUR(created_at) as hour, COUNT(*) as count
       FROM tickets WHERE ${p.sql}
       GROUP BY HOUR(created_at) ORDER BY hour ASC`,
      p.params
    );
    const map = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }));
    rows.forEach(r => { map[r.hour].count = r.count; });
    res.json(map);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Ticket distribution by subject ───────────────────────────────────────────
router.get('/subjects', async (req, res) => {
  try {
    const p = within(req.query, 'created_at');
    const vis = await visibilityFilter(req); // a ticket's title is free text: restricted ones stay out
    const rows = await req.guildDb(
      `SELECT COALESCE(subject, '(sans sujet)') as subject, COUNT(*) as count
       FROM tickets WHERE ${p.sql} AND ${vis.sql}
       GROUP BY subject ORDER BY count DESC LIMIT 20`,
      [...p.params, ...vis.params]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Response time trend: avg first response per day ───────────────────────────
router.get('/response-trend', async (req, res) => {
  try {
    const p = within(req.query, 'created_at', true);
    const rows = await req.guildDb(
      `SELECT DATE_FORMAT(created_at,'%Y-%m-%d') as date,
              ROUND(AVG(TIMESTAMPDIFF(SECOND, created_at, first_response_at)) / 60) as avgMinutes
       FROM tickets
       WHERE first_response_at IS NOT NULL
         AND ${p.sql}
       GROUP BY DATE(created_at) ORDER BY date ASC`,
      p.params
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── SLA view: open tickets with age buckets ───────────────────────────────────
router.get('/sla', async (req, res) => {
  try {
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const rows = await req.guildDb(
      `SELECT t.id, t.owner_tag, t.subject, t.priority, t.claimed_by,
              t.created_at, t.first_response_at,
              TIMESTAMPDIFF(MINUTE, t.created_at, NOW()) as age_minutes,
              TIMESTAMPDIFF(MINUTE, t.created_at, t.first_response_at) as first_response_minutes,
              u.username as claimer_name
       FROM tickets t
       LEFT JOIN dashboard_users u ON u.user_id = t.claimed_by
       WHERE t.status = 'open' AND ${vis.sql}
       ORDER BY t.created_at ASC`,
      vis.params
    );

    const slaThresholds = { low: 60 * 24, normal: 60 * 8, urgent: 60 * 2 };

    const tickets = rows.map(t => {
      const thresh = slaThresholds[t.priority] ?? slaThresholds.normal;
      let slaStatus = 'ok';
      if (t.age_minutes > thresh * 2) slaStatus = 'critical';
      else if (t.age_minutes > thresh) slaStatus = 'warning';
      else if (t.age_minutes > thresh * 0.75) slaStatus = 'approaching';
      return { ...t, slaStatus };
    });

    res.json(tickets);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── SLA compliance (v12, ROADMAP 2.3, utils/slaEvents.js) ──
// GET /api/analytics/sla-compliance?from=YYYY-MM-DD&to=YYYY-MM-DD&policy=&team=&contract= — over the tickets
// opened in the period that the reader can see: objectives met, missed, justified, and the rate
router.get('/sla-compliance', async (req, res) => {
  try {
    if (!req.userIsFondateur && !req.userPermissions?.has('view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
    const SE = require('../../utils/slaEvents');
    const p = SE.period(req.query);
    if (p.error) return res.status(400).json({ error: p.error });
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const report = await SE.compliance(req.guildDb, { ...p, policyId: parseInt(req.query.policy) || null, teamId: parseInt(req.query.team) || null, contractId: parseInt(req.query.contract) || null, vis });
    // v12 (ROADMAP 2.4): the contracts that carry an objective, or that gave one to a ticket of the report, for the filter
    const seen = new Set(report.byContract.map(r => r.id).filter(Boolean));
    const contracts = (await require('../../utils/contracts').listAll(req.guildDb)).filter(c => c.slaPolicyId || seen.has(c.id))
      .map(c => ({ id: c.id, name: c.name, organization: c.organization, startsOn: c.startsOn, endsOn: c.endsOn }));
    res.json({ ...report, contracts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Quality: first response time, per-stage SLA compliance, satisfaction comments ──
// Stage durations are rebuilt from the journal (ticket_stage events): each ticket starts in
// "open" at creation, then follows its stage changes until closing (or now when still open).
const { stageCompliance, median, percentile, avg } = require('../../utils/stageStats');

// GET /api/analytics/time?days= — time spent per member, per subject, longest tickets. The
// per-member figures of others need fondateur or view_audit; otherwise only one's own time.
router.get('/time', async (req, res) => {
  try {
    const full = req.userIsFondateur || req.userPermissions?.has('view_audit');
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const stats = await require('../../utils/ticketTime').timeStats(req.guildDb, spanOf(req.query), { userId: full ? null : req.session.user.id, vis });
    res.json({ ...stats, scope: full ? 'team' : 'mine' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/quality', async (req, res) => {
  try {
    const free = freePeriod(req.query), days = free ? null : clampDays(req.query.days);
    const openedIn = within(req.query, 't.created_at'), ratedIn = within(req.query, 'r.rated_at');
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const db = req.guildDb;
    // Every stage of the space, custom statuses included
    const stageList = await require('../../utils/stages').listStages(db);
    const slaMin = Object.fromEntries(stageList.map(s => [s.key, s.slaHours * 60]));
    const stageLabels = Object.fromEntries(stageList.map(s => [s.key, s.label]));

    // First response
    const fr = await db(
      `SELECT TIMESTAMPDIFF(MINUTE, t.created_at, t.first_response_at) AS m FROM tickets t
       WHERE ${openedIn.sql} AND ${vis.sql}`, [...openedIn.params, ...vis.params]);
    const answered = fr.filter(r => r.m !== null).map(r => Math.max(0, Number(r.m)));
    const share = h => (answered.length ? Math.round((answered.filter(m => m <= h * 60).length / answered.length) * 100) : null);
    const firstResponse = {
      tickets: fr.length, answered: answered.length, unanswered: fr.length - answered.length,
      avgMinutes: avg(answered), medianMinutes: median(answered), p90Minutes: percentile(answered, 90),
      within1h: share(1), within4h: share(4), within24h: share(24),
    };

    // Stage durations
    const tickets = await db(
      `SELECT t.id, t.created_at, t.closed_at FROM tickets t
       WHERE (t.closed_at IS NULL OR t.closed_at >= ?) AND t.created_at < ? AND ${vis.sql}
       ORDER BY t.id DESC LIMIT 3000`, [free ? free.from : new Date(Date.now() - days * 864e5), free ? free.to : new Date(Date.now() + 1000), ...vis.params]);
    const stages = await stageCompliance(db, tickets, slaMin, Date.now(), stageLabels);

    // Satisfaction
    const [ratingRows, comments] = await Promise.all([
      db(`SELECT r.rating, COUNT(*) AS n FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id
          WHERE ${ratedIn.sql} AND ${vis.sql} GROUP BY r.rating`, [...ratedIn.params, ...vis.params]),
      db(`SELECT r.rating, r.comment, r.rated_at, t.id AS ticket_id, t.subject, t.owner_tag FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id
          WHERE r.comment IS NOT NULL AND ${ratedIn.sql} AND ${vis.sql}
          ORDER BY r.rated_at DESC LIMIT 50`, [...ratedIn.params, ...vis.params]),
    ]);
    const distribution = [1, 2, 3, 4, 5].map(rating => ({ rating, n: Number(ratingRows.find(r => r.rating === rating)?.n || 0) }));
    const totalRatings = distribution.reduce((a, d) => a + d.n, 0);
    res.json({
      days, firstResponse, stages,
      satisfaction: {
        total: totalRatings,
        average: totalRatings ? Math.round((distribution.reduce((a, d) => a + d.rating * d.n, 0) / totalRatings) * 10) / 10 : null,
        distribution, comments,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Staff comparison table ────────────────────────────────────────────────────
router.get('/staff-compare', async (req, res) => {
  try {
    // INTERVAL unit must be a SQL keyword — cannot be parameterized.
    // The frozen map is the authoritative allowlist; any value not present falls back to 'month'.
    // Never interpolate req.query.period directly.
    // Whole intervals (« INTERVAL 1 7 DAY » was invalid: the « 7 days » view always failed)
    const PERIOD_MAP = Object.freeze({ today: 'INTERVAL 1 DAY', week: 'INTERVAL 7 DAY', month: 'INTERVAL 1 MONTH', all: null });
    const period = Object.prototype.hasOwnProperty.call(PERIOD_MAP, req.query.period) ? req.query.period : 'month';
    const interval = PERIOD_MAP[period];

    // v16: the period of the page (days, or from / to); the named periods stay
    const shared = !req.query.period && (req.query.days || freePeriod(req.query));
    const on = col => {
      const p = shared ? within(req.query, col) : null;
      return p ? { sql: `AND ${p.sql}`, params: p.params } : { sql: interval ? `AND ${col} >= DATE_SUB(NOW(), ${interval})` : '', params: [] };
    };
    const [whereDate, whereRating, whereClose] = [on('n.created_at'), on('tr.rated_at'), on('t.closed_at')];

    const [notes, ratings, closures] = await Promise.all([
      req.guildDb(`
        SELECT n.author_id, n.author_tag,
               COUNT(DISTINCT n.ticket_id) as tickets_handled,
               COUNT(*) as total_notes,
               ROUND(AVG(TIMESTAMPDIFF(SECOND, t.created_at, t.first_response_at)) / 60) as avg_first_response_min
        FROM ticket_notes n
        JOIN tickets t ON t.id = n.ticket_id
        JOIN dashboard_users u ON u.user_id = n.author_id AND u.role IN ('support', 'fondateur')
        WHERE n.source NOT IN ('user', 'scheduled', 'system') ${whereDate.sql}
        GROUP BY n.author_id, n.author_tag
      `, whereDate.params),
      req.guildDb(`
        SELECT closed_by_id as author_id,
               ROUND(AVG(rating), 2) as avg_rating,
               COUNT(*) as rating_count
        FROM ticket_ratings tr WHERE 1=1 ${whereRating.sql}
        GROUP BY closed_by_id
      `, whereRating.params),
      req.guildDb(`
        SELECT claimed_by as author_id, COUNT(*) as closures
        FROM tickets t
        WHERE status = 'closed' AND claimed_by IS NOT NULL ${whereClose.sql}
        GROUP BY claimed_by
      `, whereClose.params),
    ]);

    const ratingMap = {};
    ratings.forEach(r => { ratingMap[r.author_id] = { avg: r.avg_rating, count: r.rating_count }; });
    const closureMap = {};
    closures.forEach(c => { closureMap[c.author_id] = c.closures; });

    const staffList = notes.map((n, idx) => ({
      rank: idx + 1,
      userId: n.author_id,
      username: n.author_tag,
      ticketsHandled: n.tickets_handled,
      totalNotes: n.total_notes,
      closures: closureMap[n.author_id] || 0,
      avgRating: ratingMap[n.author_id]?.avg || null,
      ratingCount: ratingMap[n.author_id]?.count || 0,
      avgFirstResponseMin: n.avg_first_response_min,
    })).sort((a, b) => b.ticketsHandled - a.ticketsHandled)
      .map((s, i) => ({ ...s, rank: i + 1 }));

    res.json(staffList);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

const teamStats = require('../../utils/teamStats');
const { csvCell } = require('../../utils/csv');
const fullAccess = req => req.userIsFondateur || req.userPermissions?.has('view_audit');

// GET /api/analytics/compare?period=month|week|30d|90d (v16: or days= / from=&to=) — this period so far vs
// the same length of the previous one
router.get('/compare', async (req, res) => {
  try {
    const period = teamStats.comparedPeriod(req.query, spanOf);
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    res.json(await teamStats.comparePeriods(req.guildDb, vis, period));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/analytics/reopens?days= — share of closures followed by a reopening, per subject and per agent
// (the per-agent detail of others needs fondateur or view_audit, like the time spent)
router.get('/reopens', async (req, res) => {
  try {
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const data = await teamStats.reopenRates(req.guildDb, vis, spanOf(req.query));
    if (!fullAccess(req)) data.byAgent = data.byAgent.filter(a => a.userId === req.session.user.id);
    res.json({ ...data, scope: fullAccess(req) ? 'team' : 'mine' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

function sendCsv(res, name, header, rows) {
  const body = [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('﻿' + body); // BOM: accents shown correctly by spreadsheet software
}
const stamp = () => new Date().toISOString().slice(0, 10);

// GET /api/analytics/export/time.csv?days= — every time entry (one's own without fondateur / view_audit)
router.get('/export/time.csv', async (req, res) => {
  try {
    const p = within(req.query, 'tt.started_at');
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const mine = !fullAccess(req);
    const rows = await req.guildDb(
      `SELECT tt.started_at, tt.ticket_id, t.subject, tt.user_tag, tt.source,
              COALESCE(tt.seconds, LEAST(TIMESTAMPDIFF(SECOND, tt.started_at, NOW()), 28800)) AS s, tt.note
       FROM ticket_time tt JOIN tickets t ON t.id = tt.ticket_id
       WHERE ${p.sql} ${mine ? 'AND tt.user_id = ?' : ''} AND ${vis.sql}
       ORDER BY tt.started_at`, [...p.params, ...(mine ? [req.session.user.id] : []), ...vis.params]);
    sendCsv(res, `temps-passe-${stamp()}.csv`, ['Début', 'Ticket', 'Sujet', 'Membre du staff', 'Type', 'Minutes', 'Note'],
      rows.map(r => [r.started_at, r.ticket_id, r.subject || '', r.user_tag, r.source === 'manual' ? 'ajout manuel' : 'chronomètre', Math.round(Number(r.s) / 60), r.note || '']));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/analytics/export/stats.csv?days= — one row per staff member (only one's own without fondateur / view_audit)
router.get('/export/stats.csv', async (req, res) => {
  try {
    const span = spanOf(req.query);
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const rows = await teamStats.agentStats(req.guildDb, vis, span, fullAccess(req) ? null : req.session.user.id);
    sendCsv(res, `statistiques-${typeof span === 'number' ? `${span}j` : `${req.query.from}-${req.query.to}`}-${stamp()}.csv`,
      ['Membre du staff', 'Réponses', 'Notes internes', 'Tickets traités', 'Fermetures', '1re réponse médiane (min)', 'Note moyenne', 'Notes reçues', 'Temps passé (h)', 'Taux de réouverture (%)'],
      rows.map(r => [r.username, r.replies, r.internalNotes, r.tickets, r.closures, r.firstResponseMedianMin ?? '', r.avgRating ?? '', r.ratings, r.timeHours, r.reopenRate ?? '']));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/analytics/breakdown?by=team|category|subject|channel&days= — one row per group
// GET /api/analytics/export/breakdown.csv?by=…&days= — the same, as CSV
const report = require('../../utils/breakdownReport');
const BY_LABEL = { team: 'equipe', category: 'categorie', subject: 'sujet', channel: 'canal', type: 'type', organization: 'organisation', assignee: 'personne', priority: 'priorite' };
async function breakdownOf(req) {
  const by = report.DIMENSIONS.includes(req.query.by) ? req.query.by : 'team';
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const free = freePeriod(req.query);
  return report.breakdown(req.guildDb, vis, { by, days: clampDays(req.query.days), from: free?.from || null, to: free?.to || null });
}
const periodName = r => (r.from ? `${r.from.toISOString().slice(0, 10)}-${new Date(r.to.getTime() - 864e5).toISOString().slice(0, 10)}` : `${r.days}j`);
router.get('/breakdown', async (req, res) => {
  try { res.json(await breakdownOf(req)); } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
router.get('/export/breakdown.csv', async (req, res) => {
  try {
    const r = await breakdownOf(req);
    sendCsv(res, `rapport-par-${BY_LABEL[r.by]}-${periodName(r)}-${stamp()}.csv`, report.CSV_HEADER, report.csvRows(r));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
// The same report as a spreadsheet or a PDF (v5.6)
router.get(['/export/breakdown.xlsx', '/export/breakdown.pdf'], async (req, res) => {
  try {
    req.params.fmt = req.path.endsWith('.pdf') ? 'pdf' : 'xlsx';
    const r = await breakdownOf(req);
    const name = `rapport-par-${BY_LABEL[r.by]}-${periodName(r)}-${stamp()}`;
    const out = await require('../../utils/scheduledReports').render(r, req.params.fmt);
    res.setHeader('Content-Type', out.type);
    res.setHeader('Content-Disposition', `attachment; filename="${name}.${req.params.fmt}"`);
    res.send(out.buffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Report builder (utils/reportBuilder.js, v12 3.7): rows × columns, measures, previous period ──
const builder = require('../../utils/reportBuilder');
async function builderOf(req) {
  const opts = builder.options(req.query);
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const free = freePeriod(req.query);
  const days = clampDays(req.query.days);
  const period = free || { from: new Date(Date.now() - days * 864e5), to: new Date() };
  return { ...(await builder.build(req.guildDb, vis, opts, period)), days: free ? null : days };
}
// GET /api/analytics/builder?rows=&cols=&measures=a,b&days=|from=&to=&compare=1
router.get('/builder', async (req, res) => {
  try { res.json(await builderOf(req)); } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
router.get('/export/builder.csv', async (req, res) => {
  try {
    const r = await builderOf(req);
    const [header, ...rows] = builder.csvRows(r);
    const name = `rapport-${r.rows}${r.cols ? `-${r.cols}` : ''}-${r.days ? `${r.days}j` : `${r.period.from.toISOString().slice(0, 10)}-${new Date(r.period.to.getTime() - 864e5).toISOString().slice(0, 10)}`}-${stamp()}.csv`;
    sendCsv(res, name, header, rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
// The same table as a spreadsheet or a PDF (v19.1)
router.get(['/export/builder.xlsx', '/export/builder.pdf'], async (req, res, next) => {
  try {
    const fmt = req.path.endsWith('.pdf') ? 'pdf' : 'xlsx', r = await builderOf(req), day = d => d.toISOString().slice(0, 10), last = new Date(r.period.to.getTime() - (r.days ? 0 : 864e5));
    const out = await sched().renderRows(builder.csvRows(r), fmt, { sheet: 'Rapport', title: `Rapport : ${builder.DIMENSION_LABEL[r.rows]}${r.cols ? ` × ${builder.DIMENSION_LABEL[r.cols]}` : ''}`, subtitle: `du ${day(r.period.from)} au ${day(last)} · ${r.total} ticket(s)` });
    res.setHeader('Content-Type', out.type);
    res.setHeader('Content-Disposition', `attachment; filename="rapport-${r.rows}${r.cols ? `-${r.cols}` : ''}-${stamp()}.${fmt}"`);
    res.send(out.buffer);
  } catch (err) { next(err); }
});

// ── Reports kept under a name (utils/savedReports.js, v19.1): one's own, and those shared ──
const saved = require('../../utils/savedReports');
const savedActor = req => ({ userId: String(req.session.user.id), isFounder: !!req.userIsFondateur, canShare: !!canSchedule(req) });
const savedAnswer = async (req, res, r) => (r.error ? res.status(r.status || 400).json({ error: r.error }) : res.json({ id: r.id, reports: await saved.list(req.guildDb, req.session.user.id) }));
router.get('/saved', async (req, res, next) => {
  try { res.json({ reports: await saved.list(req.guildDb, req.session.user.id) }); } catch (err) { next(err); }
});
router.post('/saved', async (req, res, next) => {
  try { await savedAnswer(req, res, await saved.save(req.guildDb, null, req.body || {}, savedActor(req))); } catch (err) { next(err); }
});
router.put('/saved/:id', async (req, res, next) => {
  try { await savedAnswer(req, res, await saved.save(req.guildDb, parseInt(req.params.id) || -1, req.body || {}, savedActor(req))); } catch (err) { next(err); }
});
router.delete('/saved/:id', async (req, res, next) => {
  try { await savedAnswer(req, res, await saved.remove(req.guildDb, parseInt(req.params.id) || -1, savedActor(req))); } catch (err) { next(err); }
});

// ── The tickets behind a figure (utils/drill.js, v14.5) ──
// GET /api/analytics/tickets?kind=cell|day|hour|subject|compare|reopens&… → { total, tickets }
router.get('/tickets', async (req, res) => {
  try {
    const free = freePeriod(req.query), days = clampDays(req.query.days);
    const r = await require('../../utils/drill').ticketsBehind(req.guildDb, await visibilityFilter(req, 't.visibility_grade_id'), req.query, {
      compared: teamStats.comparedPeriod(req.query, spanOf), period: free || { from: new Date(Date.now() - days * 864e5), to: new Date() }, span: free || days, within: col => within(req.query, col), me: req.session.user.id, full: fullAccess(req),
    });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Workload forecast (utils/forecast.js, v14.3) ──
// GET /api/analytics/forecast?days=14|28&team= ; the same as CSV
const forecasts = require('../../utils/forecast');
async function forecastOf(req, res) {
  let teamId = null;
  if (req.query.team) {
    const [team] = await req.guildDb('SELECT id FROM teams WHERE id = ?', [parseInt(req.query.team) || 0]);
    if (!team) { res.status(404).json({ error: 'Équipe introuvable' }); return null; }
    teamId = team.id;
  }
  return forecasts.forecast(req.guildDb, await visibilityFilter(req, 't.visibility_grade_id'), { days: req.query.days, teamId });
}
router.get('/forecast', async (req, res) => {
  try { const f = await forecastOf(req, res); if (f) res.json(f); } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
router.get('/export/forecast.csv', async (req, res) => {
  try {
    const f = await forecastOf(req, res);
    if (f) sendCsv(res, `prevision-${f.horizon}j-${stamp()}.csv`, forecasts.CSV_HEADER, forecasts.csvRows(f));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── NOC mode (utils/nocBoard.js, v12 3.7): the wall screen, read every 30 seconds ──
router.get('/noc', async (req, res) => {
  try {
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    res.json(await require('../../utils/nocBoard').board(req.guildDb, vis, { teamId: parseInt(req.query.team, 10) || null }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Scheduled reports (utils/scheduledReports.js): founders and view_audit ──
const sched = () => require('../../utils/scheduledReports');
const canSchedule = req => req.userIsFondateur || req.userPermissions?.has('view_audit');
const schedActor = req => ({ isFounder: !!req.userIsFondateur, userId: String(req.session.user.id) });
router.get('/scheduled', async (req, res) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  res.json(await sched().overview(req.guildDb, schedActor(req)));
});
// v19.1: what would leave now, its file, a try to oneself, a sending by hand, and what was sent
const answer = (res, r) => (r.error ? res.status(r.status || 400).json({ error: r.error }) : res.json(r));
router.post('/scheduled/preview', async (req, res, next) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try { answer(res, await sched().preview(req.guildDb, req.guildId, req.body || {}, schedActor(req))); } catch (err) { next(err); }
});
router.post('/scheduled/preview/file', async (req, res, next) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const r = await sched().previewFile(req.guildDb, req.guildId, req.body || {}, schedActor(req));
    if (r.error) return answer(res, r);
    res.setHeader('Content-Type', r.type);
    res.setHeader('Content-Disposition', `attachment; filename="${r.filename}"`);
    res.send(r.buffer);
  } catch (err) { next(err); }
});
router.post('/scheduled/test', async (req, res, next) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try { answer(res, await sched().test(req.guildDb, req.guildId, req.body || {}, schedActor(req))); } catch (err) { next(err); }
});
router.post('/scheduled/:id/send', async (req, res, next) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const r = await sched().sendSaved(req.guildDb, req.guildId, parseInt(req.params.id) || 0, schedActor(req));
    if (!r.error) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'report_schedule', details: { name: r.name, sentNow: r.sent } });
    answer(res, r);
  } catch (err) { next(err); }
});
router.get('/sendings', async (req, res, next) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const q = Object.fromEntries(['q', 'kind', 'mode', 'result', 'report', 'days', 'limit', 'offset'].map(k => [k, typeof req.query[k] === 'string' ? req.query[k] : '']));
    res.json(await require('../../utils/reportSendings').list(req.guildDb, { ...q, ownerId: req.userIsFondateur ? null : String(req.session.user.id) }));
  } catch (err) { next(err); }
});
router.post('/scheduled', async (req, res) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const r = await sched().save(req.guildDb, null, req.body || {}, schedActor(req));
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'report_schedule', details: { name: req.body?.name, recipients: (req.body?.recipients || []).length } });
  res.json({ id: r.id, ...(await sched().overview(req.guildDb, schedActor(req))) });
});
router.put('/scheduled/:id', async (req, res) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const r = await sched().save(req.guildDb, parseInt(req.params.id) || 0, req.body || {}, schedActor(req));
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'report_schedule', details: { name: req.body?.name } });
  res.json({ ...(await sched().overview(req.guildDb, schedActor(req))) });
});
router.delete('/scheduled/:id', async (req, res) => {
  if (!canSchedule(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const r = await sched().remove(req.guildDb, parseInt(req.params.id) || 0, schedActor(req));
  if (r.error) return res.status(r.status || 400).json({ error: r.error });
  res.json({ ...(await sched().overview(req.guildDb, schedActor(req))) });
});

module.exports = router;
module.exports.freePeriod = freePeriod; // web/routes/survey.js
