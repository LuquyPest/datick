// The events told to the outside (v14.6): the space's webhook, the extensions, the subscriptions of the
// API keys (utils/webhookEmitter.js). The first six date from v1 to v12 and are emitted where they happen;
// the others follow the journal (utils/audit.js → fromAudit), so whatever does the action — dashboard,
// Discord, a rule, the API — the event leaves once.
// A receiver that chose no event (« all ») keeps getting the first ones only: a new event is asked for.
const FIRST = ['ticket_open', 'ticket_close', 'ticket_claim', 'ticket_note', 'ticket_priority', 'rule_applied'];
const TICKET = ['ticket_message', 'ticket_reply', 'ticket_stage', 'ticket_team', 'ticket_unassign', 'ticket_tags', 'ticket_resolve', 'ticket_reopen', 'ticket_merge', 'ticket_rating'];
const ITSM = ['problem_open', 'problem_resolve', 'change_status', 'asset_loan', 'contract_alert'];
const EVENTS = [...FIRST, ...TICKET, ...ITSM];

// action of the journal → [event, extra(details, entry)]. Numbers and names, never the text of a message.
const pick = (...keys) => d => Object.fromEntries(keys.filter(k => d[k] !== undefined).map(k => [k, d[k]]));
const MAP = {
  ticket_reply: ['ticket_reply'],
  ticket_stage: ['ticket_stage', pick('from', 'to')],
  ticket_team: ['ticket_team', pick('team')],
  ticket_unassign: ['ticket_unassign'],
  ticket_tag_add: ['ticket_tags', (d, e) => ({ change: 'added', tagId: Number(e.targetId) || null })],
  ticket_tag_remove: ['ticket_tags', (d, e) => ({ change: 'removed', tagId: Number(e.targetId) || null })],
  ticket_resolve: ['ticket_resolve'],
  ticket_reopen: ['ticket_reopen'],
  ticket_resolution_reopen: ['ticket_reopen'],
  ticket_merge: ['ticket_merge', pick('into', 'from')],
  ticket_rating: ['ticket_rating', pick('rating')],
  problem_create: ['problem_open', (d, e) => ({ problemId: Number(e.targetId), title: d.title })],
  problem_resolve: ['problem_resolve', (d, e) => ({ problemId: Number(e.targetId) })],
  change_status: ['change_status', (d, e) => ({ changeId: Number(e.targetId), from: d.from, to: d.to })],
  asset_loan: ['asset_loan', (d, e) => ({ assetId: Number(e.targetId), loanId: d.loan, step: d.step })],
  contract_alert: ['contract_alert', (d, e) => ({ organizationId: Number(e.targetId), contractId: d.id })],
};
function fromAudit(db, entry) {
  const m = MAP[entry.action];
  if (!m || !db?.guildId) return null;
  const a = entry.actor || {};
  const payload = { ...(entry.ticketId ? { ticketId: entry.ticketId } : {}), by: String(a.tag || a.username || a.id || 'system').slice(0, 100), ...(m[1] ? m[1](entry.details || {}, entry) : {}) };
  return require('./webhookEmitter').fireTicketWebhook(db, m[0], payload);
}

module.exports = { EVENTS, FIRST, TICKET, ITSM, fromAudit };
