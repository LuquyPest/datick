// v19.0: « which objective would this ticket take, with what deadlines, and why? ». Nothing is written.
// The ticket is a real one, or one imagined ({ priority, type, subject, channel, organizationId, teamId,
// openedAt }); « policy » is an objective as written, saved or not: it takes the place of the saved one
// (same id), else the last place of the list. « team »: the internal limit of a team as written
// ({ id, olaMinutes, calendarId, escalations }).
// → { ticket, via, contract, calendar, policies: [{ id, name, state, criteria }], delays, status, teamDelay }
const SLA = require('./slaPolicies');
const cal = require('./calendars');
const { PREFIX_KIND } = require('./requesterKinds');
const { statusDelay } = require('./slaBoard');

const DRAFT_ID = 'draft';
const FIELDS = ['priorities', 'types', 'subjects', 'channels', 'organizations'];
const iso = ms => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const { channelOf } = SLA;

// An imagined ticket, in the shape of a row of « tickets »
async function imagined(db, input) {
  const has = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const opened = input.openedAt ? new Date(input.openedAt) : new Date();
  if (Number.isNaN(opened.getTime())) return { error: 'Date d\'ouverture invalide' };
  const org = Number(input.organizationId) || null, team = Number(input.teamId) || null;
  const [o] = org ? await db('SELECT id, parent_id FROM organizations WHERE id = ?', [org]) : [];
  if (org && !o) return { error: 'Organisation introuvable' };
  const channel = has(input.channel, SLA.CHANNELS, 'discord'), prefix = Object.keys(PREFIX_KIND).find(k => PREFIX_KIND[k] === channel);
  const t = { id: 0, status: 'open', stage: 'open', priority: has(input.priority, SLA.PRIORITIES, 'normal'), ticket_type: has(input.type, SLA.TYPES, 'request'), subject: input.subject ? String(input.subject).slice(0, 100) : null,
    owner_id: prefix ? `${prefix}:` : '0', organization_id: org, org_parent_id: o?.parent_id || null, team_id: null, created_at: opened, stage_changed_at: opened, sla_paused_minutes: 0, ola_paused_minutes: 0 };
  const T = require('./teams');
  const found = team ? await T.teamOf(db, team) : await T.matchTeam(db, t);
  if (team && !found) return { error: 'Équipe introuvable' };
  return { ticket: { ...t, team_id: found?.id || null, team_since: found ? opened : null } };
}

// Each criterion of an objective, held or not by the ticket
function criteria(p, t) {
  return FIELDS.filter(f => p.conditions[f].length).map(f => ({ field: f, values: p.conditions[f], ok: SLA.matches({ conditions: { ...Object.fromEntries(FIELDS.map(x => [x, []])), [f]: p.conditions[f] } }, t) }));
}

async function levelsOfDraft(db, policy) {
  const r = await require('./slaEscalation').cleanLevels(db, policy.escalations || [], ['tto', 'ttr', 'nrt']);
  return r.error ? r : { value: r.value };
}

async function explain(db, { ticket = null, draft = null, policy = null, team: written = null, now = Date.now() }) {
  let t = ticket;
  if (!t) { const r = await imagined(db, draft || {}); if (r.error) return r; t = r.ticket; }
  else if (t.organization_id) { const [o] = await db('SELECT parent_id FROM organizations WHERE id = ?', [t.organization_id]); t = { ...t, org_parent_id: o?.parent_id || null }; }

  const E = require('./slaEscalation');
  let all = await SLA.listPolicies(db, { escalations: true });
  if (policy) {
    const r = SLA.clean(policy);
    if (r.error) return r;
    const levels = await levelsOfDraft(db, policy);
    if (levels.error) return levels;
    const id = Number(policy.id) || null, old = all.find(p => p.id === id);
    const written = { ...r.value, id: old ? old.id : DRAFT_ID, position: old ? old.position : Infinity, escalations: levels.value, written: true };
    all = old ? all.map(p => (p === old ? written : p)) : [...all, written];
  }
  const { policy: p, via, contract } = await SLA.choose(db, t, all);

  // Why this one and not another
  const stateOf = x => {
    if (x === p) return 'chosen';
    if (!x.active) return 'inactive';
    if (!SLA.matches(x, t)) return 'unmet';
    return via !== 'criteria' ? 'other' : SLA.precision(x) < SLA.precision(p) ? 'less_precise' : 'later';
  };
  const policies = all.map(x => ({ id: x.id, name: x.name, written: !!x.written, state: stateOf(x), criteria: criteria(x, t) }));

  // The hours counted, and whose they are
  const { calendar, from } = p?.businessHours ? await SLA.slaCalendarSource(db, { ...t, sla_contract_id: contract?.id || null }) : { calendar: null, from: null };
  const k = calendar ? cal.asCal(calendar) : null;
  const adder = key => (start, minutes) => (key ? cal.addBusinessMinutes(key, start, minutes) : start + minutes * 60000);
  const fired = new Set(t.id ? (await db('SELECT escalation_id FROM sla_escalation_fired WHERE ticket_id = ?', [t.id])).map(r => r.escalation_id) : []);
  const done = t.resolved_at || t.closed_at || null;
  const delay = (objective, minutes, start, paused, metAt, key, levels) => {
    const add = adder(key), due = start === null ? null : add(start, minutes + paused);
    let s = start === null ? null : SLA.objectiveState(due, metAt, start, now)?.state || null;
    if (s && t.sla_paused_at && !done && ['ttr', 'ola'].includes(objective)) s = 'paused';
    return { objective, minutes, startsAt: iso(start), pausedMinutes: paused, dueAt: iso(due), doneAt: metAt ? iso(new Date(metAt).getTime()) : null, state: s,
      levels: levels.filter(l => l.objective === objective).map(l => ({ ...l, at: start === null ? null : iso(add(start, Math.round(minutes * l.percent / 100) + paused)), fired: fired.has(l.id) })) };
  };
  const opened = new Date(t.created_at).getTime(), delays = [];
  if (p?.ttoMinutes) delays.push(delay('tto', p.ttoMinutes, opened, 0, t.first_response_at, k, p.escalations));
  if (p?.nrtMinutes) delays.push(delay('nrt', p.nrtMinutes, t.nrt_since && !done ? new Date(t.nrt_since).getTime() : null, 0, null, k, p.escalations));
  if (p?.ttrMinutes) delays.push(delay('ttr', p.ttrMinutes, opened, Number(t.sla_paused_minutes || 0), done, k, p.escalations));

  // Beside the objective: the internal limit of the team, and the one of the status
  const [team] = t.team_id ? await db('SELECT id, name, ola_minutes FROM teams WHERE id = ?', [t.team_id]) : [];
  let teamDelay = null;
  if (team && t.team_since) {
    let minutes = Number(team.ola_minutes) || null, hours = await cal.calendarSource(db, t), levels;
    if (written && Number(written.id) === team.id) {
      const ola = E.cleanOla(written.olaMinutes), l = await E.cleanLevels(db, written.escalations || [], ['ola']);
      if (ola.error || l.error) return ola.error ? ola : l;
      minutes = ola.value; levels = l.value;
      // The hours of the organisation still come first
      if (hours.from !== 'organization') hours = (written.calendarId && { calendar: await cal.calendarOf(db, Number(written.calendarId)) }) || await cal.calendarSource(db, {});
    }
    if (minutes) teamDelay = { ...delay('ola', minutes, new Date(t.team_since).getTime(), Number(t.ola_paused_minutes || 0), done, hours.calendar ? cal.asCal(hours.calendar) : null, levels || await E.levelsOf(db, { teamId: team.id })), team: team.name, calendar: hours.calendar?.name || null };
  }
  const [org] = t.organization_id ? await db('SELECT name FROM organizations WHERE id = ?', [t.organization_id]) : [];
  return { value: {
    ticket: { id: t.id || null, subject: t.subject || null, priority: t.priority, type: t.ticket_type || 'request', channel: channelOf(t.owner_id), organization: org?.name || null, team: team?.name || null, openedAt: iso(opened) },
    via, contract: contract ? { id: contract.id, name: contract.name } : null, policy: p ? { id: p.id, name: p.name, businessHours: p.businessHours } : null,
    calendar: calendar ? { id: calendar.id, name: calendar.name, timezone: calendar.timezone, from, empty: !cal.hasHours(k) } : null,
    policies, delays, teamDelay, status: await statusDelay(db, t, now),
  } };
}

module.exports = { explain, DRAFT_ID };
