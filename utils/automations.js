// v18.0 (conception/v18.md): everything the space does on its own, in one list. Nothing is run or
// changed here: each mechanism keeps its table, its engine and its settings page (href). An item:
//   { id, kind, moment, name, active, draft, failures, week, lastAt, nextAt, href, … }
//   moment  open | during | time | closed | date — when it acts
//   week    tickets it acted on in the last 7 days; null when the mechanism does not count them
// name is what a person typed (never translated), or null: the dashboard then names the kind.
const engine = require('./ruleEngine');

const rows = (db, sql, params) => db(sql, params).catch(() => []);
const momentOf = r => (r.triggers.includes('time') ? 'time' : r.triggers.includes('created') ? 'open' : 'during');
const latest = l => l.filter(Boolean).reduce((a, b) => (!a || new Date(b) > new Date(a) ? b : a), null);

async function rules(db) {
  const all = await engine.listRules(db), stats = await engine.runStats(db);
  const week = new Map((await rows(db, 'SELECT rule_id, COUNT(*) AS n FROM ticket_rule_runs WHERE last_run_at > NOW() - INTERVAL 7 DAY GROUP BY rule_id')).map(r => [Number(r.rule_id), Number(r.n)]));
  const out = all.filter(r => r.origin !== 'subject').map(({ hookSecret, legacy, ...r }) => ({
    id: `rule:${r.id}`, kind: 'rule', moment: momentOf(r), name: r.name, active: r.active, draft: !!r.draft, failures: r.failures || 0, lastFailure: r.lastFailure || null,
    week: week.get(r.id) || 0, lastAt: stats.get(r.id)?.lastRunAt || null, href: `/reglages/regles/${r.id}`, rule: r,
  }));
  // The simple rules by subject or keywords are set together, on one page: one line
  const simple = all.filter(r => r.origin === 'subject');
  if (simple.length) out.push({ id: 'subjects', kind: 'subjects', moment: 'open', active: simple.some(r => r.active), count: simple.length, week: simple.reduce((n, r) => n + (week.get(r.id) || 0), 0),
    lastAt: latest(simple.map(r => stats.get(r.id)?.lastRunAt)), href: '/reglages/sujets?partie=classement' });
  return out;
}

// Levels of an SLA objective or of a team (internal objective)
async function escalations(db) {
  const fired = `COUNT(DISTINCT CASE WHEN f.fired_at > NOW() - INTERVAL 7 DAY THEN f.ticket_id END) AS week, MAX(f.fired_at) AS last_at, COUNT(DISTINCT e.id) AS levels`;
  const sla = await rows(db, `SELECT p.id, p.name, p.active, ${fired} FROM sla_policies p JOIN sla_escalations e ON e.policy_id = p.id LEFT JOIN sla_escalation_fired f ON f.escalation_id = e.id GROUP BY p.id, p.name, p.active ORDER BY p.name`);
  const teams = await rows(db, `SELECT t.id, t.name, 1 AS active, ${fired} FROM teams t JOIN sla_escalations e ON e.team_id = t.id LEFT JOIN sla_escalation_fired f ON f.escalation_id = e.id GROUP BY t.id, t.name ORDER BY t.name`);
  const item = (kind, href) => r => ({ id: `${kind}:${r.id}`, kind, moment: 'during', name: r.name, active: !!Number(r.active), levels: Number(r.levels), week: Number(r.week), lastAt: r.last_at || null, href: href(r.id) });
  return [...sla.map(item('sla', id => `/reglages/objectifs-sla/${id}`)), ...teams.map(item('ola', id => `/reglages/objectifs-sla/equipe-${id}`))];
}

// What the settings of the space do (guild_config)
async function settings(db) {
  const [c] = await rows(db, `SELECT timers_in_rules, inactive_warning_hours, inactive_hours, escalation_alert_hours, escalation_close_hours, staff_reminder_enabled, staff_reminder_hours,
    user_inactive_enabled, user_inactive_warn_hours, user_inactive_close_hours FROM guild_config WHERE id = 1`);
  if (!c) return [];
  const out = [];
  // Since v6 these two are rules; a space where the change was not made keeps the old settings
  if (Number(c.timers_in_rules) !== 1) out.push(
    { id: 'inactivity', kind: 'inactivity', moment: 'time', active: true, warn: c.inactive_warning_hours ?? 48, close: c.inactive_hours ?? 72, week: null, lastAt: null, href: '/reglages/tickets?partie=inactivite' },
    { id: 'urgent', kind: 'urgent', moment: 'time', active: true, warn: c.escalation_alert_hours ?? 24, close: c.escalation_close_hours ?? 72, week: null, lastAt: null, href: '/reglages/tickets?partie=escalade' });
  out.push({ id: 'silence', kind: 'silence', moment: 'time', active: !!Number(c.user_inactive_enabled), warn: c.user_inactive_warn_hours ?? 24, close: c.user_inactive_close_hours ?? 72, week: null, lastAt: null, href: '/reglages/fonctions?partie=relances' },
    { id: 'reminder', kind: 'reminder', moment: 'time', active: !!Number(c.staff_reminder_enabled), hours: c.staff_reminder_hours ?? 4, week: null, lastAt: null, href: '/reglages/fonctions?partie=relances' });
  const { resolutionSettings, AUTO_CLOSER } = require('./resolution'), s = await resolutionSettings(db);
  const [closed] = await rows(db, 'SELECT SUM(closed_at > NOW() - INTERVAL 7 DAY) AS week, MAX(closed_at) AS last_at FROM tickets WHERE closed_by_tag = ?', [AUTO_CLOSER.tag]);
  out.push({ id: 'resolved', kind: 'resolved', moment: 'time', active: s.enabled && s.autoCloseDays > 0, days: s.autoCloseDays, week: Number(closed?.week) || 0, lastAt: closed?.last_at || null, href: '/reglages/cloture?partie=cloture' });
  const survey = await require('./surveys').settings(db), keep = await require('./ticketRetention').settings(db);
  out.push({ id: 'survey', kind: 'survey', moment: 'closed', active: true, minutes: survey.delayMinutes, week: null, lastAt: null, href: '/satisfaction/enquete' },
    { id: 'retention', kind: 'retention', moment: 'closed', active: keep.mode !== 'off', mode: keep.mode, months: keep.months, week: null, lastAt: null, href: '/reglages/donnees-personnelles?partie=conservation' });
  return out;
}

// Tickets opened by a schedule or by a monitoring tool: their requester is an identity of their own
async function opened(db, guildId) {
  const recurring = require('./recurring'), monitoring = require('./monitoringAlerts');
  const list = [...(await recurring.list(db)).map(r => ({ id: `recurring:${r.id}`, kind: 'recurring', moment: 'date', name: r.name, active: r.active, frequency: r.frequency, weekday: r.weekday, monthday: r.monthday, time: r.time,
    lastAt: r.lastRunAt || null, nextAt: r.active ? r.nextRunAt : null, href: `/reglages/recurrents/${r.id}`, owner: recurring.ownerOf(guildId, r.id) })),
  // Its secret address stays on its page
  ...(await monitoring.listSources(db, guildId)).map(m => ({ id: `monitoring:${m.id}`, kind: 'monitoring', moment: 'open', name: m.name, active: m.active, lastAt: m.lastAt, href: '/reglages/supervision', owner: monitoring.ownerOf(guildId, m.id) }))];
  const week = list.length ? new Map((await rows(db, 'SELECT owner_id, COUNT(*) AS n FROM tickets WHERE owner_id IN (?) AND created_at > NOW() - INTERVAL 7 DAY GROUP BY owner_id', [list.map(x => x.owner)])).map(r => [r.owner_id, Number(r.n)])) : new Map();
  return list.map(({ owner, ...x }) => ({ ...x, week: week.get(owner) || 0 }));
}
async function reports(db) {
  return (await require('./scheduledReports').list(db)).map(r => ({ id: `report:${r.id}`, kind: 'report', moment: 'date', name: r.name, active: r.active, frequency: r.frequency, weekday: r.weekday, monthday: r.monthday, time: r.time,
    week: null, lastAt: r.lastSentAt || null, nextAt: r.active ? r.nextRunAt : null, href: `/analytics/programmes/${r.id}` }));
}

async function overview(db, guildId) {
  return (await Promise.all([rules(db), escalations(db), settings(db), opened(db, guildId), reports(db)])).flat();
}

module.exports = { overview };
