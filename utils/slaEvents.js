// SLA history of a ticket (v12, ROADMAP 2.3, conception/v12.md §3.13): pauses and resumptions of
// the resolution clock, breaches of each objective (first response, resolution, next response,
// team objective), next responses given in time, and the justified exceptions. It feeds the
// ticket's SLA history and the compliance report.
// A breach is written once (INSERT IGNORE on breach_key): « tto » and « ttr » once per ticket, the
// next response once per cycle (nrt:<start>), the team objective once per stay in a team
// (ola:<team_since>). The 5-minute check (utils/slaEscalation.js) writes the breaches of the open
// tickets; the ticket's history and the report also see the ones the columns show between two
// checks (an objective met late, a deadline passed a minute ago).
const { recordEvent } = require('./audit');

const OBJECTIVES = ['tto', 'ttr', 'nrt', 'ola'];
const MAX_REASON = 500;
const MAX_DAYS = 366;

const msOf = d => (d ? new Date(d).getTime() : null);
const nrtKey = since => `nrt:${Math.floor(msOf(since) / 1000)}`;
const olaKey = since => `ola:${Math.floor(msOf(since) / 1000)}`;

async function record(db, ticketId, kind, { objective = null, key = null, at = null, dueAt = null, minutes = null, policyId = null, teamId = null } = {}) {
  return db(`INSERT IGNORE INTO ticket_sla_events (ticket_id, kind, objective, breach_key, at, due_at, minutes, policy_id, team_id)
    VALUES (?, ?, ?, ?, COALESCE(?, NOW()), ?, ?, ?, ?)`,
  [ticketId, kind, objective, key, at ? new Date(at) : null, dueAt ? new Date(dueAt) : null, minutes, policyId || null, teamId || null])
    .catch(err => { console.error('sla: historique', ticketId, err.message); return null; });
}

// The objectives a ticket has missed, from its columns: [{ objective, key, dueAt }]
function breachesOf(t, now = Date.now()) {
  const out = [];
  const done = msOf(t.resolved_at || t.closed_at);
  const paused = !!t.sla_paused_at;
  const late = (due, metAt, canPause) => {
    const d = msOf(due);
    if (!d) return false;
    if (metAt) return metAt > d;
    return !(canPause && paused) && now >= d;
  };
  if (t.sla_policy_id && late(t.tto_due_at, msOf(t.first_response_at), false)) out.push({ objective: 'tto', key: 'tto', dueAt: t.tto_due_at });
  if (t.sla_policy_id && late(t.ttr_due_at, done, true)) out.push({ objective: 'ttr', key: 'ttr', dueAt: t.ttr_due_at });
  // A next response still waited for (a reply ends the cycle, see slaPolicies.onStaffReply)
  if (t.sla_policy_id && t.nrt_since && !done && late(t.nrt_due_at, null, false)) out.push({ objective: 'nrt', key: nrtKey(t.nrt_since), dueAt: t.nrt_due_at });
  if (t.team_since && late(t.ola_due_at, done, true)) out.push({ objective: 'ola', key: olaKey(t.team_since), dueAt: t.ola_due_at });
  return out;
}

async function syncTicket(db, t, now = Date.now()) {
  let n = 0;
  for (const b of breachesOf(t, now)) {
    const r = await record(db, t.id, 'breach', { objective: b.objective, key: b.key, at: b.dueAt, dueAt: b.dueAt, policyId: t.sla_policy_id, teamId: t.team_id });
    if (r?.affectedRows) n++;
  }
  return n;
}
// The open tickets past one of their deadlines (every 5 minutes, utils/slaEscalation.js)
async function syncOpen(db, now = Date.now()) {
  const rows = await db(`SELECT id, sla_policy_id, team_id, team_since, created_at, first_response_at, resolved_at, closed_at, sla_paused_at, tto_due_at, ttr_due_at, nrt_since, nrt_due_at, ola_due_at
    FROM tickets WHERE status = 'open' AND resolved_at IS NULL AND (tto_due_at < NOW() OR ttr_due_at < NOW() OR nrt_due_at < NOW() OR ola_due_at < NOW()) ORDER BY id DESC LIMIT 5000`).catch(() => []);
  let n = 0;
  for (const t of rows) n += await syncTicket(db, t, now);
  return n;
}

const shape = e => ({
  id: e.id, kind: e.kind, objective: e.objective, at: e.at, dueAt: e.due_at, minutes: e.minutes,
  justified: !!e.justified_at, justification: e.justification || null, justifiedBy: e.justified_by_tag || null, justifiedAt: e.justified_at || null,
});
// The ticket's history, oldest first (its breaches written first)
async function listForTicket(db, t) {
  await syncTicket(db, t);
  return (await db('SELECT * FROM ticket_sla_events WHERE ticket_id = ? ORDER BY at, id LIMIT 500', [t.id])).map(shape);
}

// A breach marked as justified (or no longer): left out of the compliance rate, in the journal
async function justify(db, { ticketId, eventId, reason, actor }) {
  const [e] = await db("SELECT * FROM ticket_sla_events WHERE id = ? AND ticket_id = ? AND kind = 'breach'", [eventId, ticketId]);
  if (!e) return { error: 'Dépassement introuvable', status: 404 };
  if (reason === null) {
    if (!e.justified_at) return { ok: true };
    await db('UPDATE ticket_sla_events SET justified_at = NULL, justified_by = NULL, justified_by_tag = NULL, justification = NULL WHERE id = ?', [e.id]);
    await recordEvent(db, { actor, action: 'ticket_sla_unjustified', ticketId, targetType: 'ticket', targetId: ticketId, details: { objective: e.objective } });
    return { ok: true };
  }
  const text = typeof reason === 'string' ? reason.replace(/[\r\n\t]+/g, ' ').trim() : '';
  if (text.length < 3 || text.length > MAX_REASON) return { error: `Motif requis (de 3 à ${MAX_REASON} caractères)` };
  await db('UPDATE ticket_sla_events SET justified_at = NOW(), justified_by = ?, justified_by_tag = ?, justification = ? WHERE id = ?',
    [String(actor.id).slice(0, 32), String(actor.tag || actor.username || actor.id).slice(0, 100), text, e.id]);
  await recordEvent(db, { actor, action: 'ticket_sla_justified', ticketId, targetType: 'ticket', targetId: ticketId, details: { objective: e.objective, reason: text } });
  return { ok: true };
}

// ── Compliance report ──
// Over the tickets opened in the period (and visible to the reader): for each objective, how many
// were met, missed, and missed with a justification. Rate = met / (met + missed − justified).
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function period(q = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const to = q.to ? String(q.to) : today;
  const from = q.from ? String(q.from) : new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 864e5).toISOString().slice(0, 10);
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)) || to < from) return { error: 'Période invalide (AAAA-MM-JJ, la fin après le début)' };
  if ((Date.parse(to) - Date.parse(from)) / 864e5 >= MAX_DAYS) return { error: `${MAX_DAYS} jours au plus` };
  return { from, to };
}
const counter = () => ({ met: 0, missed: 0, justified: 0 });
const rateOf = c => { const n = c.met + c.missed - c.justified; return n > 0 ? Math.round(c.met / n * 1000) / 10 : null; };
const finish = c => ({ ...c, rate: rateOf(c) });

async function compliance(db, { from, to, policyId = null, teamId = null, contractId = null, vis = { sql: '1 = 1', params: [] }, now = Date.now() }) {
  const where = ['(t.sla_policy_id IS NOT NULL OR t.ola_due_at IS NOT NULL)', 't.created_at >= ?', 't.created_at < DATE_ADD(?, INTERVAL 1 DAY)', vis.sql];
  const params = [from, to, ...vis.params];
  if (policyId) { where.push('t.sla_policy_id = ?'); params.push(policyId); }
  if (teamId) { where.push('t.team_id = ?'); params.push(teamId); }
  // v12 (ROADMAP 2.4): the tickets whose objective a contract gave
  if (contractId) { where.push('t.sla_contract_id = ?'); params.push(contractId); }
  const tickets = await db(`SELECT t.id, t.sla_policy_id, t.sla_contract_id, t.team_id, t.team_since, t.created_at, t.first_response_at, t.resolved_at, t.closed_at, t.sla_paused_at,
      t.tto_due_at, t.ttr_due_at, t.nrt_since, t.nrt_due_at, t.ola_due_at FROM tickets t WHERE ${where.join(' AND ')} ORDER BY t.created_at DESC, t.id DESC LIMIT 20001`, params); // v12 (4.1): date index
  const truncated = tickets.length > 20000;
  if (truncated) tickets.pop();
  const events = new Map();
  for (let i = 0; i < tickets.length; i += 1000) {
    const ids = tickets.slice(i, i + 1000).map(t => t.id);
    for (const e of await db("SELECT ticket_id, kind, objective, breach_key, justified_at FROM ticket_sla_events WHERE ticket_id IN (?) AND kind IN ('breach', 'met')", [ids])) {
      if (!events.has(e.ticket_id)) events.set(e.ticket_id, []);
      events.get(e.ticket_id).push(e);
    }
  }
  const total = Object.fromEntries(OBJECTIVES.map(o => [o, counter()]));
  const groups = { policy: new Map(), team: new Map(), contract: new Map() };
  const add = (map, id, objective, field) => {
    if (!map.has(id)) map.set(id, Object.fromEntries(OBJECTIVES.map(o => [o, counter()])));
    map.get(id)[objective][field]++;
  };
  const count = (t, objective, field) => {
    total[objective][field]++;
    if (t.sla_policy_id) add(groups.policy, t.sla_policy_id, objective, field);
    add(groups.team, t.team_id || 0, objective, field);
    // v12: per contract (0: an objective not given by a contract), the OLA left out (a team's own)
    if (t.sla_policy_id && objective !== 'ola') add(groups.contract, t.sla_contract_id || 0, objective, field);
  };
  for (const t of tickets) {
    const ev = events.get(t.id) || [];
    // Missed: written in the history, or shown by the columns (between two checks)
    const breaches = new Map(ev.filter(e => e.kind === 'breach').map(e => [e.breach_key, { objective: e.objective, justified: !!e.justified_at }]));
    for (const b of breachesOf(t, now)) if (!breaches.has(b.key)) breaches.set(b.key, { objective: b.objective, justified: false });
    for (const b of breaches.values()) {
      count(t, b.objective, 'missed');
      if (b.justified) count(t, b.objective, 'justified');
    }
    const missed = o => [...breaches.values()].some(b => b.objective === o);
    // Met: the first response and the resolution given before their deadline, each next response in time
    if (t.sla_policy_id && t.tto_due_at && t.first_response_at && !missed('tto')) count(t, 'tto', 'met');
    const done = t.resolved_at || t.closed_at;
    if (t.sla_policy_id && t.ttr_due_at && done && !missed('ttr')) count(t, 'ttr', 'met');
    if (t.ola_due_at && done && !missed('ola')) count(t, 'ola', 'met');
    for (const e of ev) if (e.kind === 'met' && e.objective === 'nrt' && !breaches.has(e.breach_key)) count(t, 'nrt', 'met');
  }
  const names = async (sql, ids) => (ids.length ? Object.fromEntries((await db(sql, [ids]).catch(() => [])).map(r => [r.id, r.name])) : {});
  const policyNames = await names('SELECT id, name FROM sla_policies WHERE id IN (?)', [...groups.policy.keys()]);
  const teamNames = await names('SELECT id, name FROM teams WHERE id IN (?)', [...groups.team.keys()].filter(Boolean));
  const contractNames = await names("SELECT c.id, CONCAT(c.name, ' · ', COALESCE(o.name, '')) AS name FROM contracts c LEFT JOIN organizations o ON o.id = c.organization_id WHERE c.id IN (?)", [...groups.contract.keys()].filter(Boolean));
  const rows = (map, label) => [...map.entries()].map(([id, c]) => {
    const all = OBJECTIVES.reduce((s, o) => ({ met: s.met + c[o].met, missed: s.missed + c[o].missed, justified: s.justified + c[o].justified }), counter());
    return { id: id || null, name: label(id), ...Object.fromEntries(OBJECTIVES.map(o => [o, finish(c[o])])), all: finish(all) };
  }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const all = OBJECTIVES.reduce((s, o) => ({ met: s.met + total[o].met, missed: s.missed + total[o].missed, justified: s.justified + total[o].justified }), counter());
  return {
    from, to, tickets: tickets.length, truncated,
    objectives: Object.fromEntries(OBJECTIVES.map(o => [o, finish(total[o])])), all: finish(all),
    byPolicy: rows(groups.policy, id => policyNames[id] || `#${id}`),
    byTeam: rows(groups.team, id => (id ? teamNames[id] || `#${id}` : null)),
    // v12: name « contract · organisation »; null: an objective chosen without a contract
    byContract: rows(groups.contract, id => (id ? contractNames[id] || `#${id}` : null)),
  };
}

module.exports = { OBJECTIVES, MAX_REASON, record, breachesOf, syncTicket, syncOpen, listForTicket, justify, period, compliance, nrtKey, olaKey };
