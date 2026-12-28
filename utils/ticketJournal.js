// v20: what happened on a ticket, for the « Historique » tab: who, when, and what it was before and after.
// Only the actions whose result already shows on the ticket page are read from the journal (audit_log):
// never a secret, an access or a cost. No text of a message, no name of a field the reader may not see,
// no number of a ticket they cannot open.
const { ACTIONS } = require('./audit');
const { parseJsonField } = require('./jsonField');

const PAGE = 50;
const KINDS = {
  exchange: ['ticket_open', 'ticket_open_staff', 'ticket_open_api', 'ticket_reply', 'reply_edit', 'reply_retract', 'ticket_note', 'note_edit', 'note_delete', 'note_pin', 'note_unpin', 'scheduled_create', 'scheduled_update',
    'scheduled_delete', 'scheduled_sent', 'side_conversation', 'email_bounced', 'ticket_followup', 'ticket_rating', 'ticket_rating_comment', 'rating_followup'],
  change: ['ticket_stage', 'ticket_priority', 'ticket_subject', 'ticket_type', 'ticket_fields_update', 'ticket_tag_add', 'ticket_tag_remove', 'ticket_close', 'ticket_reopen', 'ticket_resolve', 'ticket_resolution_accept',
    'ticket_resolution_reopen', 'ticket_snooze', 'ticket_wake', 'ticket_link', 'ticket_unlink', 'ticket_merge', 'ticket_split', 'ticket_visibility_change', 'task_add', 'task_state', 'task_delete', 'task_template_apply', 'ticket_skills'],
  people: ['ticket_assign', 'ticket_unassign', 'ticket_team', 'ticket_cc_add', 'ticket_cc_remove', 'approval_request', 'approval_approved', 'approval_rejected', 'approval_remind', 'approval_cancel'],
  auto: ['ticket_rule', 'ticket_rule_flow', 'ticket_escalation', 'ticket_sla_escalation', 'ticket_sla_forced', 'ticket_sla_justified', 'ticket_sla_unjustified', 'ticket_recurring'],
};
const KIND_OF = Object.fromEntries(Object.entries(KINDS).flatMap(([k, list]) => list.map(a => [a, k])));
const PRIORITY = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };
const LEVEL = { 1: 'Très basse', 2: 'Basse', 3: 'Moyenne', 4: 'Haute', 5: 'Très haute', 6: 'Majeure' };

// A value shown: own = typed by someone, never translated
const ours = text => ({ text }), typed = text => ({ text: String(text).slice(0, 200), own: true });

// kind: one of KINDS, or everything. before: the id of the last line read. → { entries, more }
async function journal(db, ticket, { viewer, vis, kind = null, before = null }) {
  const actions = KINDS[kind] || Object.keys(KIND_OF);
  const rows = await db(`SELECT id, created_at, actor_tag, action, source, target_id, details FROM audit_log WHERE ticket_id = ? AND action IN (?) ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ${PAGE + 1}`,
    [ticket.id, actions, ...(before ? [before] : [])]);
  const more = rows.length > PAGE, page = rows.slice(0, PAGE).map(r => ({ ...r, d: parseJsonField(r.details, {}) || {} }));
  const has = (...list) => page.some(r => list.includes(r.action));
  const stages = has('ticket_stage') ? await require('./stages').listStages(db) : [];
  const types = has('ticket_type') ? (await require('./ticketTypes').typeSettings(db)).labels : {};
  const fields = has('ticket_fields_update') ? await db('SELECT id, label, view_access, view_grade_ids FROM ticket_fields') : [];
  const tagIds = [...new Set(page.filter(r => r.action.startsWith('ticket_tag_') && !r.d.tag && Number(r.target_id)).map(r => Number(r.target_id)))];
  const tags = new Map(tagIds.length ? (await db('SELECT id, name FROM ticket_tags WHERE id IN (?)', [tagIds])).map(t => [t.id, t.name]) : []);
  const others = [...new Set(page.flatMap(r => [r.d.with, ...(['ticket_merge', 'ticket_split'].includes(r.action) ? [r.d.from, r.d.into] : [])]).map(Number).filter(n => n > 0 && n !== ticket.id))];
  const seen = new Set(others.length ? (await db(`SELECT id FROM tickets WHERE id IN (?) AND ${vis.sql}`, [others, ...vis.params])).map(t => t.id) : []);
  const { canSeeField } = require('./fieldAccess');

  const stage = key => { const s = stages.find(x => x.key === key); return s ? (s.builtin ? ours(s.label) : typed(s.label)) : ours('Statut supprimé'); };
  const priority = v => ours(LEVEL[v] || PRIORITY[v] || String(v));
  const type = v => (v ? typed(types[v] || v) : ours('Aucun'));
  const both = (d, fn) => ({ ...(d.from !== undefined && d.from !== null ? { from: fn(d.from) } : {}), ...(d.to !== undefined && d.to !== null ? { to: fn(d.to) } : {}) });
  const number = n => (seen.has(Number(n)) ? { to: typed(`#${n}`) } : {});
  const shown = ({ action, d, target_id: target }) => {
    if (action === 'ticket_stage') return both(d, stage);
    if (action === 'ticket_priority') return both(d, priority);
    if (action === 'ticket_type') return { from: type(d.from), to: type(d.to) };
    if (action === 'ticket_subject') return both(d, typed);
    if (action === 'ticket_team') return { to: d.team ? typed(d.team) : ours('Sans équipe') };
    if (action === 'ticket_tag_add' || action === 'ticket_tag_remove') { const name = d.tag || tags.get(Number(target)); return name ? { to: typed(name) } : {}; }
    if (action === 'ticket_assign' || action === 'ticket_unassign') return d.assignee ? { to: typed(d.assignee) } : {};
    if (action === 'ticket_cc_add') return d.hidden || !d.address ? {} : { to: typed(d.address) };
    if (action === 'ticket_snooze') return d.until ? { until: d.until } : {};
    if (action === 'scheduled_create' || action === 'scheduled_update') return d.send_at ? { until: d.send_at } : {};
    if (action === 'ticket_fields_update') { const names = fields.filter(f => (d.fields || []).map(Number).includes(f.id) && canSeeField(f, viewer)).map(f => f.label); return names.length ? { to: typed(names.join(', ')) } : {}; }
    if (action === 'ticket_link' || action === 'ticket_unlink') return number(d.with);
    if (action === 'ticket_merge' || action === 'ticket_split') return number(Number(d.from) === ticket.id ? d.into : d.from);
    if (action.startsWith('task_')) return d.title || d.template ? { to: typed(d.title || d.template) } : {};
    if (action.startsWith('approval_')) return d.approver ? { to: typed(d.approver) } : {};
    if (action === 'ticket_rating') return d.rating ? { to: typed(`${d.rating}/5`) } : {};
    if (action === 'rating_followup') return d.done === true ? { to: ours('Traitée') } : d.done === false ? { to: ours('À traiter de nouveau') } : d.assignee ? { to: typed(d.assignee) } : {};
    if (action === 'ticket_recurring') return d.recurrence ? { to: typed(d.recurrence) } : {};
    return d.rule ? { to: typed(d.rule) } : {};
  };
  return {
    entries: page.map(r => ({ id: r.id, at: r.created_at, action: r.action, kind: KIND_OF[r.action], label: ACTIONS[r.action]?.[0] || r.action, actor: r.actor_tag, auto: r.source === 'system', ...shown(r), ...(r.d.rule && !r.action.startsWith('ticket_rule') ? { rule: r.d.rule } : {}) })),
    more,
  };
}

module.exports = { KINDS, journal };
