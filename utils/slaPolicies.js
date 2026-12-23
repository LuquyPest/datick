// SLA objectives (v5.1, conception/v5.md §3.5): a time to first response (TTO) and a time to
// resolution (TTR), counted in business hours on the ticket's calendar (its team's, else the
// space's; none = around the clock). The resolution clock pauses while the ticket waits (a status
// of kind « waiting ») and stops when it is resolved or closed.
// An objective applies by criteria (priorities, types, subjects — a category covers its
// sub-categories —, channels); the most precise one wins, then the first in the list.
// The deadlines are stored on the ticket (tto_due_at, ttr_due_at) and computed again when what
// they depend on changes — so « overdue » is a plain SQL condition.
// v12 (ROADMAP 2.3): an optional next response time (NRT): once the staff has answered, each time
// the requester writes and waits for an answer, the staff has so long to reply (counted from the
// oldest unanswered message); a staff reply ends the cycle. The pauses, the breaches and the next
// responses given in time are written in the ticket's SLA history (utils/slaEvents.js).
// The deadlines per stage (sla_*_hours, per status, per subject) are a separate, older mechanism,
// unchanged.
// The objective of a ticket, in this order (refreshSla):
//   1. the one a business rule set (v6, sla_forced), as long as it exists and is active;
//   2. the one of a contract (v7; v12, ROADMAP 2.4: utils/contracts.js contractForTicket): the
//      contract of the ticket's organisation (else of its parent) in force on the day the ticket was
//      opened, with an active objective — kept for the ticket's whole life, even once the contract
//      has ended; the contract's calendar, if it has one, counts its deadlines;
//   3. else the criteria of the objectives (pickPolicy): the most precise, then the first in the list.
// tickets.sla_contract_id says which contract gave the objective (2.), NULL otherwise.
const { parseJsonField } = require('./jsonField');
const cal = require('./calendars');

const MAX_POLICIES = 30;
const MAX_MINUTES = 365 * 24 * 60;
const PRIORITIES = ['low', 'normal', 'urgent'];
const TYPES = ['incident', 'request'];
const { KINDS: CHANNELS, kindOf: channelOf } = require('./requesterKinds');
const SEP = ' › ';

const shape = r => ({
  id: r.id, name: r.name, position: r.position, active: !!Number(r.active), businessHours: !!Number(r.business_hours),
  ttoMinutes: r.tto_minutes, ttrMinutes: r.ttr_minutes, nrtMinutes: r.nrt_minutes ?? null, conditions: { priorities: [], types: [], subjects: [], channels: [], organizations: [], ...(parseJsonField(r.conditions, {}) || {}) },
});
async function listPolicies(db, { escalations = false } = {}) {
  const list = (await db('SELECT * FROM sla_policies ORDER BY position, id').catch(() => [])).map(shape);
  if (escalations) for (const p of list) p.escalations = await require('./slaEscalation').levelsOf(db, { policyId: p.id });
  return list;
}

function clean(input = {}) {
  const name = typeof input.name === 'string' ? input.name.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) : '';
  if (!name) return { error: 'Nom de l\'objectif requis (60 caractères au plus)' };
  const mins = v => (v === null || v === undefined || v === '' ? null : Number(v));
  const tto = mins(input.ttoMinutes), ttr = mins(input.ttrMinutes), nrt = mins(input.nrtMinutes);
  for (const [v, n] of [[tto, 'Prise en charge'], [ttr, 'Résolution'], [nrt, 'Prochaine réponse']]) if (v !== null && !(Number.isInteger(v) && v > 0 && v <= MAX_MINUTES)) return { error: `${n} : une durée en minutes, d'une minute à un an` };
  if (tto === null && ttr === null) return { error: 'Donne au moins un délai : prise en charge ou résolution' };
  const list = (v, allowed, max = 60) => [...new Set((Array.isArray(v) ? v : []).map(String))].filter(x => !allowed || allowed.includes(x)).slice(0, max);
  const c = input.conditions || {};
  const conditions = { priorities: list(c.priorities, PRIORITIES), types: list(c.types, TYPES), subjects: list(c.subjects, null).map(x => x.slice(0, 100)), channels: list(c.channels, CHANNELS),
    organizations: [...new Set((Array.isArray(c.organizations) ? c.organizations : []).map(Number).filter(Number.isInteger))].slice(0, 100) };
  return { value: { name, ttoMinutes: tto, ttrMinutes: ttr, nrtMinutes: nrt, conditions, businessHours: input.businessHours !== false, active: input.active !== false } };
}

async function savePolicy(db, id, input) {
  const r = clean(input);
  if (r.error) return r;
  const v = r.value;
  const E = require('./slaEscalation');
  const esc = await E.cleanLevels(db, input.escalations, ['tto', 'ttr', 'nrt']);
  if (esc.error) return esc;
  const vals = [v.name, v.ttoMinutes, v.ttrMinutes, v.nrtMinutes, JSON.stringify(v.conditions), v.businessHours ? 1 : 0, v.active ? 1 : 0];
  if (id) {
    const res = await db('UPDATE sla_policies SET name = ?, tto_minutes = ?, ttr_minutes = ?, nrt_minutes = ?, conditions = ?, business_hours = ?, active = ? WHERE id = ?', [...vals, id]);
    if (!res.affectedRows) return { error: 'Objectif introuvable', status: 404 };
  } else {
    const [n] = await db('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS pos FROM sla_policies');
    if (Number(n.n) >= MAX_POLICIES) return { error: `${MAX_POLICIES} objectifs au plus` };
    id = (await db('INSERT INTO sla_policies (name, tto_minutes, ttr_minutes, nrt_minutes, conditions, business_hours, active, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [...vals, Number(n.pos) + 1])).insertId;
  }
  await E.saveLevels(db, { policyId: id }, esc.value);
  return { ok: true, id };
}
async function deletePolicy(db, id) {
  const r = await db('DELETE FROM sla_policies WHERE id = ?', [id]);
  if (!r.affectedRows) return { error: 'Objectif introuvable', status: 404 };
  await require('./slaEscalation').dropLevels(db, { policyId: id });
  return { ok: true };
}
async function reorderPolicies(db, ids) {
  let pos = 1;
  for (const id of (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, MAX_POLICIES)) await db('UPDATE sla_policies SET position = ? WHERE id = ?', [pos++, id]);
}

// Does an objective take this ticket? An empty criterion takes everything
function matches(p, t) {
  const c = p.conditions;
  if (c.priorities.length && !c.priorities.includes(t.priority)) return false;
  if (c.types.length && !c.types.includes(t.ticket_type || 'request')) return false;
  if (c.channels.length && !c.channels.includes(channelOf(t.owner_id))) return false;
  // An organisation's objective covers its sub-organisations (t.org_parent_id, read by refreshSla)
  if (c.organizations.length && !c.organizations.some(id => id === Number(t.organization_id) || id === Number(t.org_parent_id))) return false;
  if (c.subjects.length) {
    const s = String(t.subject || '');
    if (!c.subjects.some(x => s === x || s.startsWith(`${x}${SEP}`))) return false;
  }
  return true;
}
const precision = p => Object.values(p.conditions).filter(v => v.length).length;
function pickPolicy(policies, t) {
  return policies.filter(p => p.active && matches(p, t)).sort((a, b) => precision(b) - precision(a) || a.position - b.position || a.id - b.id)[0] || null;
}

const toDate = ms => (ms == null ? null : new Date(ms));
// The calendar the objective's deadlines are counted on: the contract's that gave the objective (v12),
// else the ticket's usual one (organisation, team, space: utils/calendars.js)
const slaCalendar = async (db, t) => (await slaCalendarSource(db, t)).calendar;
// …and whose it is: { calendar, from: 'contract' | 'organization' | 'team' | 'space' | null }
async function slaCalendarSource(db, t) {
  if (t.sla_contract_id) {
    const [k] = await db('SELECT calendar_id FROM contracts WHERE id = ?', [t.sla_contract_id]).catch(() => []);
    const c = k?.calendar_id ? await cal.calendarOf(db, k.calendar_id) : null;
    if (c) return { calendar: c, from: 'contract' };
  }
  return cal.calendarSource(db, t);
}
// Which objective a ticket takes, and why: { policy, via: 'rule' | 'contract' | 'criteria' | null, contract }
async function choose(db, t, all) {
  // An objective chosen by a rule (v6) stays, as long as it exists and is active
  const forced = t.sla_forced ? all.find(x => x.id === Number(t.sla_policy_id) && x.active) : null;
  if (forced) return { policy: forced, via: 'rule', contract: null };
  // v7, v12: else the objective of the contract in force when the ticket was opened (utils/contracts.js)
  const contract = await require('./contracts').contractForTicket(db, t).catch(() => null);
  const byContract = contract ? all.find(x => x.id === Number(contract.slaPolicyId) && x.active) || null : null;
  if (byContract) return { policy: byContract, via: 'contract', contract };
  const policy = pickPolicy(all, t);
  return { policy, via: policy ? 'criteria' : null, contract: null };
}
// The deadlines of one ticket, from its creation and what it has spent waiting
async function refreshSla(db, ticketId, { policies = null } = {}) {
  const [t] = await db('SELECT t.*, o.parent_id AS org_parent_id FROM tickets t LEFT JOIN organizations o ON o.id = t.organization_id WHERE t.id = ?', [ticketId]);
  if (!t) return null;
  const all = policies || await listPolicies(db);
  const { policy: p, contract } = await choose(db, t, all);
  const contractId = contract?.id || null;
  if (!p) {
    if (t.sla_policy_id || t.tto_due_at || t.ttr_due_at || t.nrt_due_at || t.sla_contract_id) await db('UPDATE tickets SET sla_policy_id = NULL, sla_contract_id = NULL, tto_due_at = NULL, ttr_due_at = NULL, nrt_due_at = NULL WHERE id = ?', [t.id]);
    return null;
  }
  const c = p.businessHours ? await slaCalendar(db, { ...t, sla_contract_id: contractId }) : null;
  const k = c ? cal.asCal(c) : null;
  const start = new Date(t.created_at).getTime();
  const add = (from, minutes) => (k ? cal.addBusinessMinutes(k, from, minutes) : from + minutes * 60000);
  const tto = p.ttoMinutes ? toDate(add(start, p.ttoMinutes)) : null;
  const ttr = p.ttrMinutes ? toDate(add(start, p.ttrMinutes + Number(t.sla_paused_minutes || 0))) : null;
  // The next response: from the oldest message of the requester still unanswered
  const nrt = p.nrtMinutes && t.nrt_since ? toDate(add(new Date(t.nrt_since).getTime(), p.nrtMinutes)) : null;
  await db('UPDATE tickets SET sla_policy_id = ?, sla_contract_id = ?, tto_due_at = ?, ttr_due_at = ?, nrt_due_at = ? WHERE id = ?', [p.id, contractId, tto, ttr, nrt, t.id]);
  return { policyId: p.id, contractId, ttoDueAt: tto, ttrDueAt: ttr, nrtDueAt: nrt };
}
// A rule sets the ticket's objective (v6): kept by later recalculations. { name } or null if unchanged
async function forcePolicy(db, ticketId, policyId) {
  const [p] = await db('SELECT id, name, active FROM sla_policies WHERE id = ?', [policyId]);
  if (!p || !Number(p.active)) return null;
  const [t] = await db('SELECT sla_policy_id, sla_forced FROM tickets WHERE id = ?', [ticketId]);
  if (!t || (Number(t.sla_policy_id) === p.id && Number(t.sla_forced))) return null;
  await db('UPDATE tickets SET sla_policy_id = ?, sla_forced = 1 WHERE id = ?', [p.id, ticketId]);
  await refreshSla(db, ticketId);
  return { name: p.name };
}
const refreshQuietly = (db, ticketId) => refreshSla(db, ticketId).catch(err => console.error('sla: calcul', ticketId, err.message));

// Stage changes: entering a « waiting » status pauses the resolution clock, leaving it resumes it
// (the business time spent waiting moves the resolution deadline)
async function onStageChange(db, ticketId, kind) {
  const [t] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
  if (!t || t.status !== 'open') return;
  const tracked = t.sla_policy_id || t.ola_due_at; // the history only for a ticket with an objective
  if (kind === 'waiting') {
    if (!t.sla_paused_at) {
      await db('UPDATE tickets SET sla_paused_at = NOW() WHERE id = ?', [t.id]);
      if (tracked) await events().record(db, t.id, 'pause', { policyId: t.sla_policy_id, teamId: t.team_id });
    }
    return;
  }
  if (!t.sla_paused_at) return;
  await require('./slaEscalation').onResume(db, t).catch(err => console.error('ola: reprise', t.id, err.message));
  const [p] = t.sla_policy_id ? await db('SELECT business_hours FROM sla_policies WHERE id = ?', [t.sla_policy_id]) : [];
  const c = p && Number(p.business_hours) ? await slaCalendar(db, t) : null;
  const from = new Date(t.sla_paused_at).getTime(), now = Date.now();
  const paused = c ? cal.businessMinutes(cal.asCal(c), from, now) : Math.round((now - from) / 60000);
  await db('UPDATE tickets SET sla_paused_at = NULL, sla_paused_minutes = sla_paused_minutes + ? WHERE id = ?', [paused, t.id]);
  if (tracked) await events().record(db, t.id, 'resume', { minutes: paused, policyId: t.sla_policy_id, teamId: t.team_id });
  await refreshQuietly(db, t.id);
}

// ── Next response (v12) ──
const events = () => require('./slaEvents');
// The requester writes: a cycle starts if none is running (after the first response only — before,
// the first response time applies). restart: the ticket was resolved, a new exchange begins.
async function onRequesterMessage(db, ticketId, { restart = false } = {}) {
  const [t] = await db('SELECT id, status, first_response_at, nrt_since, sla_policy_id FROM tickets WHERE id = ?', [ticketId]);
  if (!t || t.status !== 'open' || !t.first_response_at || (t.nrt_since && !restart)) return;
  await db('UPDATE tickets SET nrt_since = NOW(), nrt_due_at = NULL WHERE id = ?', [t.id]);
  await require('./slaEscalation').onNextResponse(db, t.id);
  if (t.sla_policy_id) await refreshQuietly(db, t.id);
}
// The staff replies: the cycle ends, met or missed (written in the history)
async function onStaffReply(db, ticketId) {
  const [t] = await db('SELECT id, nrt_since, nrt_due_at, sla_policy_id, team_id FROM tickets WHERE id = ?', [ticketId]);
  if (!t?.nrt_since) return;
  if (t.nrt_due_at && t.sla_policy_id) {
    const due = new Date(t.nrt_due_at).getTime(), late = Date.now() > due;
    await events().record(db, t.id, late ? 'breach' : 'met', { objective: 'nrt', key: events().nrtKey(t.nrt_since), at: late ? due : null, dueAt: due, policyId: t.sla_policy_id, teamId: t.team_id });
  }
  await db('UPDATE tickets SET nrt_since = NULL, nrt_due_at = NULL WHERE id = ?', [t.id]);
  await require('./slaEscalation').onNextResponse(db, t.id);
}

// After a change of the objectives: every open ticket gets its deadlines again
async function refreshOpenTickets(db) {
  const policies = await listPolicies(db);
  const ids = (await db("SELECT id FROM tickets WHERE status = 'open' ORDER BY id DESC LIMIT 5000")).map(r => r.id);
  const { refreshOla } = require('./slaEscalation');
  for (const id of ids) { await refreshSla(db, id, { policies }).catch(() => null); await refreshOla(db, id).catch(() => null); }
  return ids.length;
}

// State of the objectives, for the ticket view and the list
const WARNING_RATIO = 0.25; // « warning » in the last quarter of the time
function objectiveState(dueAt, metAt, startMs, now) {
  if (!dueAt) return null;
  const due = new Date(dueAt).getTime();
  if (metAt) return { dueAt: new Date(due).toISOString(), state: new Date(metAt).getTime() <= due ? 'met' : 'missed' };
  if (now >= due) return { dueAt: new Date(due).toISOString(), state: 'breached', minutesLate: Math.round((now - due) / 60000) };
  const total = due - startMs;
  return { dueAt: new Date(due).toISOString(), state: total > 0 && (due - now) / total <= WARNING_RATIO ? 'warning' : 'ok', minutesLeft: Math.round((due - now) / 60000) };
}
function objectives(t, now = Date.now()) {
  if (!t?.sla_policy_id && !t?.ola_due_at) return null;
  const start = new Date(t.created_at).getTime();
  const done = t.resolved_at || t.closed_at;
  const pause = o => (o && t.sla_paused_at && !done ? { ...o, state: 'paused' } : o);
  // OLA (utils/slaEscalation.js): the team's own time, from when the ticket came to it
  const ola = t.ola_due_at ? objectiveState(t.ola_due_at, done, new Date(t.team_since || t.created_at).getTime(), now) : null;
  return {
    policyId: t.sla_policy_id || null,
    contractId: t.sla_policy_id ? t.sla_contract_id || null : null, // v12: the contract that gave the objective
    tto: t.sla_policy_id ? objectiveState(t.tto_due_at, t.first_response_at, start, now) : null,
    ttr: t.sla_policy_id ? pause(objectiveState(t.ttr_due_at, done, start, now)) : null,
    // v12: the next response waited for (none once resolved or closed)
    nrt: t.sla_policy_id && t.nrt_due_at && t.nrt_since && !done ? objectiveState(t.nrt_due_at, null, new Date(t.nrt_since).getTime(), now) : null,
    ola: ola ? { ...pause(ola), teamId: t.team_id } : null,
  };
}
// v12 (ROADMAP 2.4): where the ticket's objective comes from, for the ticket view: the objective's
// name, and the contract that gave it (its organisation, its end, ended or not), or null
async function objectiveSource(db, t) {
  if (!t?.sla_policy_id) return null;
  const [p] = await db('SELECT name FROM sla_policies WHERE id = ?', [t.sla_policy_id]).catch(() => []);
  let contract = null;
  if (t.sla_contract_id) {
    const [c] = await db('SELECT c.id, c.name, c.ends_on, c.calendar_id, o.name AS organization FROM contracts c LEFT JOIN organizations o ON o.id = c.organization_id WHERE c.id = ?', [t.sla_contract_id]).catch(() => []);
    if (c) {
      const { ymd } = require('./contracts'), endsOn = ymd(c.ends_on);
      contract = { id: c.id, name: c.name, organization: c.organization || null, endsOn, ended: !!endsOn && endsOn < ymd(new Date()), calendar: !!c.calendar_id };
    }
  }
  return { policyName: p?.name || null, contract };
}
// SQL: a ticket that has missed one of its objectives and is still open (« Hors délai » view)
const OBJECTIVE_BREACHED_SQL = `(status = 'open' AND ((first_response_at IS NULL AND tto_due_at IS NOT NULL AND tto_due_at < NOW())
  OR (resolved_at IS NULL AND sla_paused_at IS NULL AND ttr_due_at IS NOT NULL AND ttr_due_at < NOW())
  OR (resolved_at IS NULL AND nrt_due_at IS NOT NULL AND nrt_due_at < NOW())
  OR (resolved_at IS NULL AND sla_paused_at IS NULL AND ola_due_at IS NOT NULL AND ola_due_at < NOW())))`;

module.exports = { PRIORITIES, TYPES, CHANNELS, MAX_POLICIES, clean, choose, precision, slaCalendarSource, objectiveState, listPolicies, savePolicy, deletePolicy, reorderPolicies, pickPolicy, matches, refreshSla, refreshQuietly, onStageChange, refreshOpenTickets, objectives, objectiveSource, OBJECTIVE_BREACHED_SQL, channelOf, forcePolicy, onRequesterMessage, onStaffReply };
