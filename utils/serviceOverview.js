// v19.5 (conception/v19-incidents.md): incidents, problems, changes, board and releases on one page — what is
// going on, what waits for someone, what comes in the next days. Nothing is stored: each line is read from
// the records, and opens the page where the action is done.
//   attention: { key, type, id, title, code, urgent, mine, since, … } — the dashboard holds the words of each code
const N = require('./serviceNext');
const L = require('./serviceLinks');

const DAY = 864e5, AHEAD = 7, REVIEW_DAYS = 30;
const DEFAULTS = { silence: 60, causeDays: 7 };
const LIMITS = { silence: [10, 1440], causeDays: [1, 90] };
const ms = d => (d ? new Date(d).getTime() : 0);

async function settings(db) {
  const [c] = await db('SELECT incident_silence_minutes, problem_cause_days FROM guild_config WHERE id = 1').catch(() => []);
  return { silence: Number(c?.incident_silence_minutes) || DEFAULTS.silence, causeDays: Number(c?.problem_cause_days) || DEFAULTS.causeDays };
}
async function saveSettings(db, input = {}) {
  const cur = await settings(db), next = {};
  for (const [k, [min, max]] of Object.entries(LIMITS)) {
    const v = input[k] === undefined ? cur[k] : Number(input[k]);
    if (!Number.isInteger(v) || v < min || v > max) return { error: k === 'silence' ? `Délai sans nouvelle : de ${min} à ${max} minutes` : `Délai sans cause : de ${min} à ${max} jours` };
    next[k] = v;
  }
  await db('UPDATE guild_config SET incident_silence_minutes = ?, problem_cause_days = ? WHERE id = 1', [next.silence, next.causeDays]);
  return { value: next };
}

async function incidents(db, who, s, now, out) {
  const all = await require('./incidents').listIncidents(db), me = x => x && String(x) === who.userId;
  for (const i of all.filter(x => !x.resolved_at)) {
    const line = { type: 'incident', id: i.id, title: i.title };
    out.now.push({ ...line, status: i.state, since: i.created_at, people: i.members, tickets: i.openTickets, lead: i.roles.lead?.name || null, last: i.lastUpdate });
    const mine = Object.values(i.roles).some(r => me(r.userId));
    if (now - ms(N.silentSince(i)) >= s.silence * 60000) out.attention.push({ ...line, code: 'incident_silent', urgent: true, mine, since: N.silentSince(i) });
    if (!i.roles.lead) out.attention.push({ ...line, code: 'incident_lead', urgent: true, mine: false, since: i.created_at });
  }
  // The review is written with « Paramètres »: only they are told
  if (who.manage) for (const i of all.filter(x => x.resolved_at && !x.reviewed && now - ms(x.resolved_at) < REVIEW_DAYS * DAY)) out.attention.push({ type: 'incident', id: i.id, title: i.title, code: 'incident_review', urgent: false, mine: me(i.roles.lead?.userId), since: i.resolved_at });
  const late = await db(`SELECT a.id, a.title AS action, a.owner_id, DATE_FORMAT(a.due_on, '%Y-%m-%d') AS due_on, u.username, i.id AS incident_id, i.title FROM incident_actions a JOIN incidents i ON i.id = a.incident_id LEFT JOIN dashboard_users u ON u.user_id = a.owner_id
    WHERE a.done_at IS NULL AND a.due_on < CURDATE() ${who.manage ? '' : 'AND EXISTS (SELECT 1 FROM incident_reviews r WHERE r.incident_id = i.id AND r.published_at IS NOT NULL)'} ORDER BY a.due_on, a.id LIMIT 50`);
  for (const a of late) out.attention.push({ key: `action-${a.id}`, type: 'incident', id: a.incident_id, title: a.title, code: 'incident_action', text: a.action, urgent: false, mine: me(a.owner_id), since: a.due_on, people: a.username ? [a.username] : [] });
}

async function problems(db, who, s, now, out) {
  const list = (await require('./problems').listProblems(db)).filter(p => ['open', 'known_error'].includes(p.status));
  const links = list.length && who.changes ? await db("SELECT l.target_id, c.id, c.title, c.status FROM change_links l JOIN changes c ON c.id = l.change_id WHERE l.kind = 'problem' AND l.target_id IN (?)", [list.map(p => p.id)]) : [];
  for (const p of list) {
    const line = { type: 'problem', id: p.id, title: p.title, urgent: false, mine: p.assigneeId === who.userId, people: p.assigneeName ? [p.assigneeName] : [], tickets: p.openTickets };
    if (!p.cause.trim()) { if (now - ms(p.createdAt) >= s.causeDays * DAY) out.attention.push({ ...line, code: 'problem_cause', since: p.createdAt }); continue; }
    if (N.ofProblem(p, { changes: links.filter(l => l.target_id === p.id) })?.code === 'problem_resolve') out.attention.push({ ...line, code: 'problem_resolve', since: null });
  }
}

async function changes(db, who, now, out) {
  const C = require('./changes'), list = await C.overview(db, who.userId), byId = new Map(list.map(c => [c.id, c]));
  const waits = await db("SELECT a.change_id, COALESCE(u.username, a.approver_id) AS name FROM change_approvals a JOIN changes c ON c.id = a.change_id AND c.status = 'pending' LEFT JOIN dashboard_users u ON u.user_id = a.approver_id WHERE a.decision = 'pending'");
  const seen = new Set();
  for (const c of list) {
    const line = { type: 'change', id: c.id, title: c.title, mine: c.assigneeId === who.userId, people: c.assigneeName ? [c.assigneeName] : [] }, end = ms(c.endsAt || c.startsAt);
    if (c.status === 'in_progress') out.now.push({ ...line, status: c.status, since: c.startsAt, until: c.endsAt });
    if (c.status === 'pending') out.attention.push({ ...line, code: 'change_approve', urgent: !!c.startsAt && ms(c.startsAt) - now < DAY, mine: c.awaitsMe, people: waits.filter(w => w.change_id === c.id).map(w => w.name), since: null, at: c.startsAt });
    if (['refused', 'failed'].includes(c.status)) out.attention.push({ ...line, code: 'change_revise', status: c.status, urgent: false, since: null });
    if (end && end < now && ['draft', 'pending', 'approved'].includes(c.status)) out.attention.push({ ...line, code: 'change_window', urgent: false, since: c.endsAt || c.startsAt });
    if (c.status === 'in_progress' && c.endsAt && ms(c.endsAt) < now) out.attention.push({ ...line, code: 'change_late', urgent: true, since: c.endsAt });
    if (end >= now) for (const o of c.conflicts.map(id => byId.get(id)).filter(Boolean)) {
      const key = `cross-${Math.min(c.id, o.id)}-${Math.max(c.id, o.id)}`;
      if (seen.has(key) || ms(o.endsAt || o.startsAt) < now) continue;
      seen.add(key);
      out.attention.push({ ...line, key, code: 'change_cross', urgent: false, mine: line.mine || o.assigneeId === who.userId, other: { id: o.id, title: o.title }, at: ms(o.startsAt) > ms(c.startsAt) ? o.startsAt : c.startsAt, since: null });
    }
    if (['draft', 'pending', 'approved'].includes(c.status) && ms(c.startsAt) >= now && ms(c.startsAt) < now + AHEAD * DAY) out.next.push({ type: 'change', id: c.id, title: c.title, status: c.status, at: c.startsAt, until: c.endsAt, people: line.people });
  }
  for (const b of await require('./changeBlackouts').list(db)) {
    if (ms(b.endsAt) <= now || ms(b.startsAt) >= now + AHEAD * DAY) continue;
    if (ms(b.startsAt) <= now) out.now.push({ type: 'blackout', id: b.id, title: b.title, since: b.startsAt, until: b.endsAt });
    else out.next.push({ type: 'blackout', id: b.id, title: b.title, at: b.startsAt, until: b.endsAt });
  }
}

async function board(db, who, now, out) {
  const B = require('./cab'), member = await B.isMember(db, who.userId);
  const votes = await B.waitingFor(db, who.userId);
  for (const m of new Map(votes.map(v => [v.meetingId, v])).values()) out.attention.push({ type: 'meeting', id: m.meetingId, title: m.meeting, code: 'meeting_vote', count: votes.filter(v => v.meetingId === m.meetingId).length, urgent: false, mine: true, since: null, at: m.meetingAt });
  const rows = await db(`SELECT m.id, m.title, m.starts_at, m.status, (SELECT COUNT(*) FROM cab_agenda a JOIN changes c ON c.id = a.change_id WHERE a.meeting_id = m.id AND a.decision IS NULL AND c.status NOT IN ('in_progress', 'done', 'cancelled')) AS open_items
    FROM cab_meetings m WHERE m.status <> 'cancelled' AND m.starts_at BETWEEN ? AND ? ORDER BY m.starts_at`, [new Date(now - 60 * DAY), new Date(now + AHEAD * DAY)]);
  for (const m of rows) {
    if (ms(m.starts_at) >= now) { if (m.status === 'planned') out.next.push({ type: 'meeting', id: m.id, title: m.title, at: m.starts_at }); }
    else if (Number(m.open_items)) out.attention.push({ type: 'meeting', id: m.id, title: m.title, code: 'meeting_decide', count: Number(m.open_items), urgent: false, mine: member || who.founder, since: m.starts_at });
  }
}

async function releases(db, who, now, out) {
  const R = require('./releases');
  for (const r of (await R.listReleases(db)).filter(x => R.STAGES.includes(x.status))) {
    const line = { type: 'release', id: r.id, title: r.title, mine: r.assigneeId === who.userId, people: r.assigneeName ? [r.assigneeName] : [] }, started = ['deployment', 'verification'].includes(r.status);
    if (started) out.now.push({ ...line, status: r.status, since: r.startsAt, until: r.endsAt });
    else if (ms(r.startsAt) >= now && ms(r.startsAt) < now + AHEAD * DAY) out.next.push({ ...line, status: r.status, at: r.startsAt, until: r.endsAt });
    const full = await R.getRelease(db, r.id);
    // Whatever its date: a change that cannot go. Close to its date, or past it: anything left before deploying
    const broken = started ? [] : full.changes.filter(c => ['refused', 'failed', 'cancelled'].includes(c.status));
    const close = !started && r.startsAt && ms(r.startsAt) < now + DAY, left = close ? await R.blockers(db, full, 'deployment') : [];
    if (broken.length || left.length) out.attention.push({ ...line, code: 'release_blocked', urgent: !!close, since: null, at: r.startsAt, why: broken.length ? { code: 'broken', changes: broken.map(c => ({ id: c.id, title: c.title })) } : { code: left[0].code, count: left[0].count || left[0].changes?.length || 0 } });
    else if (r.endsAt && ms(r.endsAt) < now) out.attention.push({ ...line, code: 'release_late', urgent: started, since: r.endsAt });
  }
}

async function overview(db, who, now = Date.now()) {
  const s = await settings(db), out = { now: [], attention: [], next: [] };
  if (who.incidents) await incidents(db, who, s, now, out);
  if (who.problems) await problems(db, who, s, now, out);
  if (who.changes) { await changes(db, who, now, out); await board(db, who, now, out); await releases(db, who, now, out); }
  // Mine and urgent first, then what has waited longest
  const when = x => ms(x.since) || ms(x.at) || Infinity;
  out.attention = out.attention.map(x => ({ key: `${x.code}-${x.id}`, ...x })).sort((a, b) => (b.urgent - a.urgent) || (b.mine - a.mine) || (when(a) === when(b) ? 0 : when(a) - when(b)));
  out.next.sort((a, b) => ms(a.at) - ms(b.at));
  return { ...out, on: { incidents: who.incidents, problems: who.problems, changes: who.changes }, settings: s };
}

module.exports = { overview, settings, saveSettings, LIMITS, reader: L.reader };
