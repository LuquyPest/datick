// Rules that take their time (v14.7): « Attendre » and « En parallèle » among the actions of a rule
// (utils/ruleEngine.js). A rule holding one of them does not run at once: it becomes a flow of the
// ticket, kept in rule_flows, that goes forward each time what it waits for has come.
//   wait      { for: 'delay' | 'reply' | 'tasks' | 'approval' | 'side', minutes, businessHours, then }
//             minutes: how long (delay), or how long at most (the others; none: no limit)
//             then: once that limit is reached, 'continue' or 'stop'
//   parallel  { branches: [{ name, actions }] }: every branch goes on by itself, and the rest of the
//             rule starts once all of them are done
// The steps are those of the rule when it started: changing the rule later does not change them;
// turning it off, deleting it or closing the ticket ends them. A step is marked as done BEFORE it is
// run: after a crash it is never run twice.
const { parseJsonField } = require('./jsonField');
const { recordEvent } = require('./audit');
const { broadcast } = require('./sse');
const logger = require('./logger');

const WAITS = ['delay', 'reply', 'tasks', 'approval', 'side'];
const MAX_BRANCHES = 5, MAX_WAIT = 365 * 24 * 60, BUSY_MIN = 5;
const isWaiting = a => a.type === 'wait' || a.type === 'parallel';
const hasSteps = list => (list || []).some(isWaiting);
// Every action of a list, those of its branches included
const flat = list => (list || []).flatMap(a => (a.type === 'parallel' ? [a, ...a.value.branches.flatMap(b => flat(b.actions))] : [a]));

function cleanWait(v) {
  const w = v && typeof v === 'object' ? v : {};
  if (!WAITS.includes(w.for)) return { error: 'Choisis ce que la règle attend' };
  const empty = w.minutes === undefined || w.minutes === null || w.minutes === '', minutes = empty ? null : Number(w.minutes);
  if (w.for === 'delay' ? empty || !Number.isInteger(minutes) || minutes < 1 || minutes > MAX_WAIT : !empty && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_WAIT)) return { error: 'Attente : de 1 minute à un an' };
  return { value: { for: w.for, minutes, businessHours: w.businessHours === true, then: w.then === 'stop' ? 'stop' : 'continue' } };
}

// ── State ── { steps, at, refs: { tasks, approvals, sides }, wait, branches }
const node = steps => ({ steps, at: 0, refs: { tasks: [], approvals: [], sides: [] }, wait: null, branches: null });
const merge = (into, from) => { for (const k of Object.keys(into)) into[k] = [...new Set([...into[k], ...from[k]])]; };

async function untilOf(db, ticket, w, now) {
  if (!w.minutes) return null;
  if (!w.businessHours) return now + w.minutes * 60000;
  const cal = require('./calendars'), k = await cal.calendarForTicket(db, ticket);
  return k ? cal.addBusinessMinutes(cal.asCal(k), now, w.minutes) : now + w.minutes * 60000;
}
const maxId = async (db, sql, params) => Number((await db(sql, params))[0]?.id || 0);
const SINCE = {
  reply: "SELECT MAX(id) AS id FROM ticket_notes WHERE ticket_id = ? AND source = 'user'",
  side: "SELECT MAX(m.id) AS id FROM side_messages m JOIN side_conversations c ON c.id = m.side_id WHERE c.ticket_id = ? AND m.direction = 'in'",
  approval: 'SELECT MAX(id) AS id FROM ticket_approvals WHERE ticket_id = ?',
};
// Has it come? 'yes', 'no', or 'refused' (an approval)
async function came(db, ticketId, w, refs, since) {
  switch (w.for) {
    case 'reply': return (await maxId(db, SINCE.reply, [ticketId])) > since ? 'yes' : 'no';
    // The tasks this flow added (all those of the ticket when it added none)
    case 'tasks': {
      const [r] = await db(`SELECT COUNT(*) AS n FROM ticket_tasks WHERE ticket_id = ? AND state <> 'done'${refs.tasks.length ? ' AND id IN (?)' : ''}`, [ticketId, ...(refs.tasks.length ? [refs.tasks] : [])]);
      return Number(r.n) ? 'no' : 'yes';
    }
    // The answers to the e-mails this flow sent (to any third party of the ticket when it sent none)
    case 'side': {
      if (!refs.sides.length) return (await maxId(db, SINCE.side, [ticketId])) > since ? 'yes' : 'no';
      const [r] = await db("SELECT COUNT(DISTINCT side_id) AS n FROM side_messages WHERE side_id IN (?) AND direction = 'in'", [refs.sides]);
      return Number(r.n) >= refs.sides.length ? 'yes' : 'no';
    }
    // The approvals this flow asked for (one asked after this step began when it asked for none): never taken for granted
    case 'approval': {
      const rows = await db(`SELECT status FROM ticket_approvals WHERE ticket_id = ? AND ${refs.approvals.length ? 'id IN (?)' : 'id > ?'}`, [ticketId, refs.approvals.length ? refs.approvals : since]);
      if (rows.some(r => ['rejected', 'cancelled'].includes(r.status))) return 'refused';
      return rows.length && rows.every(r => r.status === 'approved') ? 'yes' : 'no';
    }
    default: return 'no';
  }
}

// Goes as far as it can: 'done', 'waiting' or 'stopped' (env.reason says why)
async function advance(env, n) {
  while (n.at < n.steps.length) {
    const a = n.steps[n.at];
    if (a.type === 'wait') {
      const w = a.value;
      if (!n.wait) {
        const [t] = await env.db('SELECT * FROM tickets WHERE id = ?', [env.ticketId]);
        n.wait = { from: env.now, until: await untilOf(env.db, t, w, env.now), since: SINCE[w.for] && !(w.for === 'approval' && n.refs.approvals.length) ? await maxId(env.db, SINCE[w.for], [env.ticketId]) : 0 };
      }
      const r = w.for === 'delay' ? 'no' : await came(env.db, env.ticketId, w, n.refs, n.wait.since);
      if (r === 'refused') { env.reason = 'validation refusée ou annulée'; return 'stopped'; }
      if (r === 'no') {
        if (!n.wait.until || env.now < n.wait.until) return 'waiting';
        if (w.for !== 'delay' && w.then === 'stop') { env.reason = 'délai d\'attente dépassé'; return 'stopped'; }
      }
      n.wait = null; n.at++;
      continue;
    }
    if (a.type === 'parallel') {
      if (!n.branches) n.branches = a.value.branches.map(b => ({ name: b.name, ...node(b.actions) }));
      let waiting = false;
      for (const b of n.branches) {
        const r = await advance(env, b);
        if (r === 'stopped') return r;
        if (r === 'waiting') waiting = true;
      }
      if (waiting) return 'waiting';
      for (const b of n.branches) merge(n.refs, b.refs);
      n.branches = null; n.at++;
      continue;
    }
    const [t] = await env.db('SELECT status FROM tickets WHERE id = ?', [env.ticketId]);
    if (t?.status !== 'open') { env.reason = 'ticket fermé'; return 'stopped'; }
    n.at++;
    await env.save();
    try {
      const r = await env.apply({ ...env.base, refs: n.refs }, a, env.rule);
      if (r) { env.done.push(r); env.types.push(a.type); }
    } catch (err) {
      env.base.failed.push({ action: a.type });
      logger.error('Règle : étape', { guildId: env.base.guildId, ticketId: env.ticketId, rule: env.rule.id, action: a.type, err: err.message });
      await require('./ruleEngine').noteFailure(env.db, env.rule.id, { action: a.type, ticketId: env.ticketId });
    }
  }
  return 'done';
}

const save = (db, id, state) => db('UPDATE rule_flows SET state = ? WHERE id = ?', [JSON.stringify(state), id]);
async function end(db, guildId, f, status, reason, actor) {
  const r = await db("UPDATE rule_flows SET status = ?, reason = ?, ended_at = NOW(), busy_until = NULL WHERE id = ? AND status = 'running'", [status, reason || null, f.id]);
  if (r.affectedRows) await recordEvent(db, { actor, action: 'ticket_rule_flow', ticketId: f.ticket_id, details: { rule: f.rule_name, step: status, ...(reason ? { reason } : {}) } });
}

// One flow, one step further. Taken by one process at a time (busy_until, freed after a crash).
async function run({ db, client, guildId, id, now = Date.now(), tm = null }) {
  const took = await db(`UPDATE rule_flows SET busy_until = NOW() + INTERVAL ${BUSY_MIN} MINUTE WHERE id = ? AND status = 'running' AND (busy_until IS NULL OR busy_until < NOW())`, [id]);
  if (!took.affectedRows) return null;
  const engine = require('./ruleEngine');
  const [f] = await db('SELECT * FROM rule_flows WHERE id = ?', [id]);
  const done = [], types = [], failed = [];
  try {
    const [rule] = await db('SELECT id, active FROM ticket_rules WHERE id = ?', [f.rule_id]);
    const [t] = await db('SELECT status, deleted_at FROM tickets WHERE id = ?', [f.ticket_id]);
    const why = t?.status !== 'open' || t.deleted_at ? 'ticket fermé' : !rule ? 'règle supprimée' : !Number(rule.active) ? 'règle désactivée' : null;
    if (why) { await end(db, guildId, f, 'stopped', why, engine.RULE_ACTOR); return { status: 'stopped', done, types, failed }; }
    const state = parseJsonField(f.state, null) || node([]);
    const env = { db, now, ticketId: f.ticket_id, rule: { id: f.rule_id, name: f.rule_name }, done, types, reason: null, apply: engine.apply, save: () => save(db, id, state), base: { db, client, guildId, ticketId: f.ticket_id, tm, failed } };
    const status = await advance(env, state);
    await env.save();
    await require('./automationJournal').flowStep(db, id, { types, failed });
    if (done.length) await recordEvent(db, { actor: engine.RULE_ACTOR, action: 'ticket_rule', ticketId: f.ticket_id, details: { rule: f.rule_name, trigger: f.trigger_name, actions: done, ...(f.branch === 'else' ? { branch: 'else' } : {}) } });
    if (status !== 'waiting') await end(db, guildId, f, status, env.reason, engine.RULE_ACTOR);
    if (done.length || status !== 'waiting') broadcast('ticket', { id: f.ticket_id, flow: status }, guildId);
    return { status, done, types, failed };
  } finally {
    await db('UPDATE rule_flows SET busy_until = NULL WHERE id = ?', [id]).catch(() => null);
  }
}

// A rule applies to a ticket: its flow starts, unless one of the same rule is already going on there
async function start({ db, client, guildId, ticketId, rule, actions, trigger, branch, tm }) {
  const r = await db(`INSERT INTO rule_flows (rule_id, ticket_id, rule_name, trigger_name, branch, state)
    SELECT ?, ?, ?, ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM rule_flows WHERE rule_id = ? AND ticket_id = ? AND status = 'running')`,
  [rule.id, ticketId, rule.name, trigger, branch, JSON.stringify(node(actions)), rule.id, ticketId]);
  if (!r.affectedRows) return null;
  return { id: r.insertId, ...(await run({ db, client, guildId, id: r.insertId, tm })) };
}

// Something happened on a ticket: its flows look at once (otherwise within a minute, runForGuild)
async function wake({ db, client, guildId, ticketId, now }) {
  for (const f of await db("SELECT id FROM rule_flows WHERE ticket_id = ? AND status = 'running' ORDER BY id", [ticketId]).catch(() => [])) await run({ db, client, guildId, id: f.id, now });
}
async function runForGuild({ db, client, guildId }, now = Date.now()) {
  const rows = await db("SELECT id FROM rule_flows WHERE status = 'running' ORDER BY checked_at, id LIMIT 500");
  for (const f of rows) {
    await db('UPDATE rule_flows SET checked_at = NOW() WHERE id = ?', [f.id]);
    await run({ db, client, guildId, id: f.id, now }).catch(err => logger.error('Règle : enchaînement', { guildId, flow: f.id, err: err.message }));
  }
  return rows.length;
}
async function runRuleFlows(client) {
  const { getActiveGuilds } = require('./guildScan'), { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds().catch(() => [])) {
    const db = getTenantDb(guild_id);
    await runForGuild({ db, client, guildId: guild_id }).catch(err => logger.error('Règles : enchaînements', { guildId: guild_id, err: err.message }));
    await require('./automationJournal').purge(db, guild_id).catch(err => logger.warn('Journal des automatisations', { guildId: guild_id, err: err.message }));
    await require('./exchanges').purge(db, guild_id).catch(err => logger.warn('Journal des échanges', { guildId: guild_id, err: err.message }));
    // Over for a year: forgotten
    await db("DELETE FROM rule_flows WHERE status <> 'running' AND ended_at < NOW() - INTERVAL 365 DAY").catch(() => null);
  }
}

// ── For the ticket page ──
// A step: its type and its state; a wait also says what for and until when. Never the texts of the actions.
const view = (n, over) => n.steps.map((a, i) => {
  const state = i < n.at ? 'done' : i === n.at && !over && (n.wait || n.branches) ? 'current' : 'todo';
  return { type: a.type, state,
    ...(a.type === 'wait' ? { for: a.value.for, minutes: a.value.minutes, then: a.value.then, until: state === 'current' && n.wait?.until ? new Date(n.wait.until).toISOString() : null } : {}),
    ...(a.type === 'parallel' ? { branches: a.value.branches.map((b, j) => ({ name: b.name, steps: state === 'done' ? b.actions.map(x => ({ type: x.type, state: 'done', ...(x.type === 'wait' ? { for: x.value.for, minutes: x.value.minutes } : {}) })) : view(n.branches && i === n.at ? n.branches[j] : node(b.actions), over) })) } : {}) };
});
async function listForTicket(db, ticketId) {
  return (await db("SELECT * FROM rule_flows WHERE ticket_id = ? ORDER BY status = 'running' DESC, id DESC LIMIT 20", [ticketId])).map(f => ({
    id: f.id, rule: f.rule_name, status: f.status, reason: f.reason || null, startedAt: f.created_at, endedAt: f.ended_at || null,
    steps: view(parseJsonField(f.state, null) || node([]), f.status !== 'running'),
  }));
}
async function stop({ db, guildId, ticketId, id, actor }) {
  const [f] = await db('SELECT * FROM rule_flows WHERE id = ? AND ticket_id = ?', [id, ticketId]);
  if (!f) return { error: 'Enchaînement introuvable', status: 404 };
  if (f.status !== 'running') return { error: 'Cet enchaînement est déjà terminé', status: 409 };
  await end(db, guildId, f, 'stopped', 'arrêté à la main', actor);
  broadcast('ticket', { id: ticketId, flow: 'stopped' }, guildId);
  return { ok: true };
}
const runningByRule = async db => new Map((await db("SELECT rule_id, COUNT(*) AS n FROM rule_flows WHERE status = 'running' GROUP BY rule_id").catch(() => [])).map(r => [Number(r.rule_id), Number(r.n)]));

module.exports = { WAITS, MAX_BRANCHES, hasSteps, flat, cleanWait, start, run, wake, runForGuild, runRuleFlows, listForTicket, stop, runningByRule };
