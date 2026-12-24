// v19.0: the time limits of the space in one place — what is held, missed or about to be, what asks for a
// decision (overview), and every breach and escalation (history). Read only.
//   objectives (utils/slaPolicies.js), internal limits of the teams (utils/slaEscalation.js), limits per
//   status and per subject (utils/sla.js), breaches (ticket_sla_events), escalations (sla_escalation_log)
const SLA = require('./slaPolicies');
const EV = require('./slaEvents');
const cal = require('./calendars');
const stages = require('./stages');
const { slaStatus } = require('./sla');
const { parseJsonField } = require('./jsonField');

const DAYS = 30, SHOWN = 8, DAY = 864e5;
const VISIBLE = { sql: 't.deleted_at IS NULL', params: [] };
const MARGIN_DAYS = 60; // closed days to be written again when none is left after that
const rate = c => { const n = c.met + c.missed - c.justified; return n > 0 ? Math.round(c.met / n * 1000) / 10 : null; };
const add = list => list.filter(Boolean).reduce((a, c) => ({ met: a.met + c.met, missed: a.missed + c.missed, justified: a.justified + c.justified }), { met: 0, missed: 0, justified: 0 });

const spaceConfig = async db => stages.withStageSla(db, (await db('SELECT sla_open_hours, sla_waiting_hours, sla_in_progress_hours, calendar_id FROM guild_config WHERE id = 1'))[0] || {});
// The limit of the status a ticket is in: { stage, label, hours, dueAt, state, from: 'subject' | 'status' } or null
async function statusDelay(db, t, now = Date.now(), cfg = null) {
  const c = cfg || await spaceConfig(db), s = slaStatus(t, c, now);
  if (!s) return null;
  const st = (await stages.listStages(db)).find(x => x.key === (t.stage || 'open'));
  return { stage: st?.key || 'open', label: st?.label || null, builtin: !!st?.builtin, hours: s.hours, dueAt: s.dueAt, state: s.state, from: s.hours !== c.stageSla[t.stage || 'open'] ? 'subject' : 'status' };
}

// What a calendar lacks to count right, or null: no hour at all, or no closed day ahead
function calendarGap(c, now) {
  if (!cal.hasHours(cal.asCal(c))) return 'calendar_empty';
  const limit = new Date(now + MARGIN_DAYS * DAY).toISOString().slice(0, 10);
  return c.closed.some(x => (x.to || x.from) >= limit) ? null : 'holidays';
}

async function overview(db, { vis = VISIBLE, now = Date.now() } = {}) {
  const day = ms => new Date(ms).toISOString().slice(0, 10);
  const policies = await SLA.listPolicies(db, { escalations: true });
  const teams = (await require('./teams').listTeams(db)).filter(t => t.olaMinutes);
  const cfg = await spaceConfig(db), statuses = await stages.listStages(db);
  const report = await EV.compliance(db, { from: day(now - (DAYS - 1) * DAY), to: day(now), vis, now });
  const tickets = await db(`SELECT t.* FROM tickets t WHERE t.status = 'open' AND t.resolved_at IS NULL AND ${vis.sql} ORDER BY t.id DESC LIMIT 5000`, vis.params);

  // Open tickets: late, about to be, by objective, team, status and subject
  const count = new Map(), bump = (key, state) => { const c = count.get(key) || { open: 0, soon: 0, late: 0 }; c.open++; if (state === 'breached') c.late++; if (state === 'warning') c.soon++; count.set(key, c); };
  const worst = l => (l.includes('breached') ? 'breached' : l.includes('warning') ? 'warning' : 'ok');
  const watch = [], total = { open: tickets.length, soon: 0, late: 0, none: 0 };
  for (const t of tickets) {
    const o = SLA.objectives(t, now), mine = [];
    for (const k of ['tto', 'nrt', 'ttr', 'ola']) {
      const x = o?.[k];
      if (x && !(k === 'tto' && t.first_response_at)) mine.push({ objective: k, state: x.state, dueAt: x.dueAt });
    }
    const of = keys => worst(mine.filter(x => keys.includes(x.objective)).map(x => x.state));
    if (t.sla_policy_id) bump(`policy:${t.sla_policy_id}`, of(['tto', 'nrt', 'ttr'])); else total.none++;
    if (t.ola_due_at) bump(`team:${t.team_id}`, of(['ola']));
    const s = slaStatus(t, cfg, now);
    if (s) { bump(`status:${t.stage || 'open'}`, s.state); mine.push({ objective: 'status', state: s.state, dueAt: s.dueAt.toISOString() }); }
    const state = worst(mine.map(x => x.state));
    if (state === 'breached') total.late++;
    if (state === 'warning') total.soon++;
    // One line per ticket: its worst limit, the earliest
    const next = mine.filter(x => x.state === state).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))[0];
    if (state !== 'ok') watch.push({ t, ...next });
  }
  // Soon first (there is still time), then the most recently late
  watch.sort((a, b) => (a.state !== b.state ? (a.state === 'warning' ? -1 : 1) : a.state === 'warning' ? new Date(a.dueAt) - new Date(b.dueAt) : new Date(b.dueAt) - new Date(a.dueAt)));
  const soon = watch.filter(x => x.state === 'warning').slice(0, SHOWN), late = watch.filter(x => x.state === 'breached').slice(0, SHOWN - Math.min(soon.length, SHOWN / 2));
  const shown = [...soon.slice(0, SHOWN - late.length), ...late], ids = shown.map(x => x.t.id);
  const who = ids.length ? await db('SELECT a.ticket_id, u.username FROM ticket_assignees a JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id IN (?) ORDER BY u.username', [ids]) : [];
  const allTeams = new Map((await db('SELECT id, name FROM teams')).map(x => [x.id, x.name]));

  const empty = { open: 0, soon: 0, late: 0 }, of = key => count.get(key) || empty;
  const byPolicy = new Map(report.byPolicy.map(r => [r.id, r])), byTeam = new Map(report.byTeam.map(r => [r.id, r]));
  const month = c => ({ ...c, rate: rate(c) });
  const list = policies.map(({ escalations, ...p }) => { const r = byPolicy.get(p.id); return { ...p, levels: escalations.length, ...of(`policy:${p.id}`), month: month(add(r ? [r.tto, r.nrt, r.ttr] : [])) }; });
  const internal = teams.map(t => ({ id: t.id, name: t.name, olaMinutes: t.olaMinutes, calendarId: t.calendarId, levels: t.escalations.length, ...of(`team:${t.id}`), month: month(add([byTeam.get(t.id)?.ola])) }));

  // ── What asks for a decision ──
  const attention = [], active = policies.filter(p => p.active);
  const calendars = await cal.listCalendars(db), used = await cal.usage(db);
  if (!active.length) attention.push({ kind: 'none' });
  else if (total.none) attention.push({ kind: 'uncovered', count: total.none });
  if (active.some(p => p.businessHours) && !used[cfg.calendar_id]) attention.push({ kind: 'no_calendar' });
  for (const c of calendars) { const gap = used[c.id] && calendarGap(c, now); if (gap) attention.push({ kind: gap, id: c.id, name: c.name }); }
  const same = p => JSON.stringify(Object.keys(p.conditions).sort().map(k => [k, [...p.conditions[k]].map(String).sort()]));
  active.forEach((p, i) => { const first = active.slice(0, i).find(x => same(x) === same(p)); if (first) attention.push({ kind: 'shadowed', id: p.id, name: p.name, by: first.name }); });
  // Missed, and nobody is told: no level, and no « objective breached » notification either
  const told = (await require('./notifications').listRules(db)).some(r => r.active && r.event === 'sla_breached');
  if (!told) for (const p of list) if (p.active && !p.levels && p.month.missed - p.month.justified > 0) attention.push({ kind: 'silent', id: p.id, name: p.name, count: p.month.missed - p.month.justified });

  const space = calendars.find(c => c.id === cfg.calendar_id), k = space && cal.asCal(space), next = k && cal.nextOpening(k, now);
  return {
    days: DAYS, total, month: month(add([report.all])),
    watch: shown.map(({ t, objective, state, dueAt }) => ({ id: t.id, subject: t.subject || null, objective, state, dueAt, minutes: Math.round(Math.abs(now - new Date(dueAt)) / 60000),
      policy: policies.find(p => p.id === t.sla_policy_id)?.name || null, team: allTeams.get(t.team_id) || null, people: who.filter(w => w.ticket_id === t.id).map(w => w.username) })),
    attention, policies: list, teams: internal,
    statuses: statuses.filter(s => s.slaHours).map(s => ({ key: s.key, label: s.label, builtin: s.builtin, hours: s.slaHours, ...of(`status:${s.key}`) })),
    subjects: Object.entries(cfg.subjectSla).filter(([, h]) => Number(h) > 0).map(([subject, hours]) => ({ subject, hours: Number(hours) })),
    calendar: space ? { id: space.id, name: space.name, openNow: cal.isOpen(k, now), nextOpening: next ? new Date(next).toISOString() : null } : null,
  };
}

// ── History: breaches and escalations, the most recent first ──
const KINDS = ['breach', 'escalation'], STATES = ['justified', 'open'];
const like = s => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;
async function history(db, { q = '', kind = '', objective = '', policy = '', state = '', days = 0, limit = 50, offset = 0, vis = VISIBLE } = {}, now = Date.now()) {
  const where = [vis.sql], params = [...vis.params];
  const [owner, ref] = String(policy).split('-').length === 2 ? ['team', String(policy).split('-')[1]] : ['policy', policy];
  if (KINDS.includes(kind)) { where.push('h.kind = ?'); params.push(kind); }
  if (EV.OBJECTIVES.includes(objective)) { where.push('h.objective = ?'); params.push(objective); }
  // « equipe-3 »: the internal limit of a team; a number: an objective
  if (policy) { where.push(owner === 'team' ? "h.objective = 'ola' AND h.team_id = ?" : "h.objective <> 'ola' AND h.policy_id = ?"); params.push(Number(ref) || 0); }
  if (STATES.includes(state)) where.push(`h.kind = 'breach' AND h.justified_at IS ${state === 'justified' ? 'NOT ' : ''}NULL`);
  if (Number(days) > 0) { where.push('h.at > NOW() - INTERVAL ? DAY'); params.push(Math.min(Number(days), 3660)); }
  const text = String(q).trim().slice(0, 100), number = /^#?(\d{1,9})$/.exec(text);
  if (number) { where.push('t.id = ?'); params.push(Number(number[1])); }
  else if (text) { where.push('(t.subject LIKE ? OR p.name LIKE ? OR g.name LIKE ?)'); params.push(like(text), like(text), like(text)); }
  const from = `FROM (
      SELECT 'breach' AS kind, e.id, e.ticket_id, e.objective, e.breach_key, NULL AS percent, NULL AS result, NULL AS done, e.at, e.due_at, e.policy_id, e.team_id, e.justified_at, e.justified_by_tag, e.justification FROM ticket_sla_events e WHERE e.kind = 'breach'
      UNION ALL SELECT 'escalation', l.id, l.ticket_id, l.objective, NULL, l.percent, l.result, l.done, l.at, NULL, l.policy_id, l.team_id, NULL, NULL, NULL FROM sla_escalation_log l
    ) h JOIN tickets t ON t.id = h.ticket_id LEFT JOIN sla_policies p ON p.id = h.policy_id LEFT JOIN teams g ON g.id = h.team_id WHERE ${where.join(' AND ')}`;
  const max = Math.min(Math.max(parseInt(limit) || 50, 1), 500), skip = Math.max(parseInt(offset) || 0, 0);
  const [{ n }] = await db(`SELECT COUNT(*) AS n ${from}`, params);
  const rows = await db(`SELECT h.*, t.subject, t.first_response_at, t.resolved_at, t.closed_at, t.nrt_since, t.team_since, p.name AS policy, g.name AS team ${from} ORDER BY h.at DESC, h.kind, h.id DESC LIMIT ${max} OFFSET ${skip}`, params);
  // How late: until it was done, or until now. Unknown for an exchange or a stay in a team that is over
  const late = r => {
    if (r.kind !== 'breach' || !r.due_at) return {};
    const over = r.objective === 'nrt' ? !r.nrt_since || r.breach_key !== EV.nrtKey(r.nrt_since) : r.objective === 'ola' ? !r.team_since || r.breach_key !== EV.olaKey(r.team_since) : false;
    if (over) return { lateMinutes: null, running: false };
    const done = r.objective === 'tto' ? r.first_response_at || r.closed_at : r.resolved_at || r.closed_at;
    return { lateMinutes: Math.max(0, Math.round(((done ? new Date(done).getTime() : now) - new Date(r.due_at).getTime()) / 60000)), running: !done };
  };
  return { total: Number(n), rows: rows.map(r => ({
    id: `${r.kind}:${r.id}`, eventId: r.id, kind: r.kind, at: r.at, ticketId: r.ticket_id, subject: r.subject || null, objective: r.objective, percent: r.percent === null ? null : Number(r.percent), ...late(r),
    result: r.result || null, done: parseJsonField(r.done, []) || [], policyId: r.policy_id || null, policy: r.policy || null, team: r.team || null,
    justified: !!r.justified_at, justifiedBy: r.justified_by_tag || null, justification: r.justification || null,
  })) };
}

module.exports = { DAYS, overview, history, statusDelay };
