// v19.5 (conception/v19-incidents.md): where a record is on its way, and the one thing to do next. Nothing
// is stored: it is read from the record itself, so that its page and the overview say the same.
//   → null (nothing left) or { code, … } — the dashboard holds the words of each code
const past = (d, now) => !!d && new Date(d).getTime() < now;

// incident: utils/incidents.js getIncident/listIncidents · x: { silence (minutes), last (last update), reviewed, actions (left) }
const silentSince = i => i.lastUpdate?.at || i.created_at;
function ofIncident(i, { silence = 60, actions = 0, now = Date.now() } = {}) {
  if (i.resolved_at) return !i.reviewed ? { code: 'incident_review' } : actions ? { code: 'incident_actions', count: actions } : null;
  if (now - new Date(silentSince(i)).getTime() >= silence * 60000) return { code: 'incident_silent', since: silentSince(i) };
  if (!i.roles?.lead) return { code: 'incident_lead' };
  return { code: { identified: 'incident_monitor', monitoring: 'incident_resolve' }[i.state] || 'incident_identify' };
}

// changes: those that deal with it ({ id, title, status })
const ENDED = ['done', 'failed', 'cancelled', 'refused'];
function ofProblem(p, { changes = [] } = {}) {
  if (p.status === 'closed') return null;
  if (p.status === 'resolved') return { code: 'problem_close' };
  if (!String(p.cause || '').trim()) return { code: 'problem_cause' };
  if (p.status === 'open') return { code: 'problem_known' };
  const live = changes.find(c => !ENDED.includes(c.status));
  if (live) return { code: 'problem_change', change: { id: live.id, title: live.title, status: live.status } };
  if (changes.some(c => c.status === 'done')) return { code: 'problem_resolve' };
  if (!String(p.workaround || '').trim() && p.openTickets) return { code: 'problem_workaround' };
  return { code: 'problem_fix' };
}

// What a draft lacks before its approval is asked, in the order of its page
const missingOf = c => [['deployPlan', !!c.deployPlan], ['rollbackPlan', !!c.rollbackPlan], ['risk', !!c.riskAnswers || !!c.risks], ['window', !!c.startsAt], ['approver', c.approvals.length > 0]].filter(([, ok]) => !ok).map(([k]) => k);
function ofChange(c, { release = c.release, userId = null, now = Date.now() } = {}) {
  if (c.status === 'cancelled') return null;
  if (['refused', 'failed'].includes(c.status)) return { code: 'change_revise', status: c.status };
  if (c.status === 'done') { const left = (c.problems || []).filter(p => !['resolved', 'closed'].includes(p.status)); return left.length ? { code: 'change_problem', problem: { id: left[0].id, title: left[0].title } } : null; }
  if (c.status === 'draft') { const missing = missingOf(c); return missing.length ? { code: 'change_prepare', missing } : { code: 'change_ask' }; }
  if (c.status === 'pending') {
    const wait = c.approvals.filter(a => a.decision === 'pending');
    return { code: 'change_approve', mine: wait.some(a => String(a.approverId) === String(userId)), people: wait.map(a => a.approverName) };
  }
  const tasks = (c.tasks || []).filter(k => !k.done).length;
  if (c.status === 'in_progress') return { code: tasks ? 'change_tasks' : 'change_finish', count: tasks, late: past(c.endsAt, now) };
  // Approved: started by its release when it is in one
  if (release && !['done', 'rolled_back', 'cancelled'].includes(release.status)) return { code: 'change_release', release: { id: release.id, title: release.title } };
  if (past(c.endsAt || c.startsAt, now)) return { code: 'change_window' };
  return { code: 'change_start', at: c.startsAt || null };
}

// m: utils/cab.js getMeeting · members of the board
function ofMeeting(m, { members = 0, now = Date.now() } = {}) {
  if (m.status === 'cancelled') return null;
  const open = m.agenda.filter(a => !a.decision);
  if (!m.agenda.length) return m.status === 'planned' ? { code: 'meeting_agenda' } : m.notes.trim() ? null : { code: 'meeting_notes' };
  if (open.length) {
    const votes = open.reduce((n, a) => n + Math.max(0, members - a.votes.length), 0);
    return m.status === 'planned' && !past(m.startsAt, now) && votes ? { code: 'meeting_votes', count: votes } : { code: 'meeting_decide', count: open.length };
  }
  if (m.status === 'planned') return { code: 'meeting_hold' };
  return m.notes.trim() ? null : { code: 'meeting_notes' };
}

// blockers: utils/releases.js — why it cannot go on, else the stage it can go to
function ofRelease(r, blockers) {
  const to = require('./releases').FORWARD[r.status];
  if (!to) return null;
  return blockers.length ? { code: `release_${blockers[0].code}`, to, blockers } : { code: 'release_move', to };
}

module.exports = { ofIncident, ofProblem, ofChange, ofMeeting, ofRelease, missingOf, silentSince };
