// v20: a reply template (or macro) tried on a real ticket: the text as it would leave, and what each
// action would do, already is, or cannot do and why. Nothing is written nor sent here; the checks are
// those of utils/macroActions.js, which makes them again when the macro is really used.
//   → { text, tooLong, actions: [{ type, state: 'do' | 'same' | 'refused', value?, name?, reason? }] }
const MAX_TEXT = 2000;

// The variables of a text, filled in for this ticket. viewer (utils/fieldAccess.js): the fields this
// person may not see become empty, never their value.
const hasVars = text => /\{\{[a-z][a-z0-9_]*\}\}/i.test(String(text || ''));
async function fillVars(db, ticket, text, { staffName, viewer }) {
  if (!hasVars(text)) return String(text || '');
  const FA = require('./fieldAccess');
  const fields = await require('./ticketFields').fieldsForTicket(db, ticket.id, viewer);
  return require('./discordReply').resolveTemplateVars(text, ticket, staffName, fields, (await FA.fieldRights(db, viewer)).hiddenVars);
}

// Would this ticket move to this status? → null, or the reason of the refusal
async function stageRefusal({ db, tm, ticket, stage, can, cfg = null, willAssign = false }) {
  const info = await require('./stages').stageOf(db, stage);
  if (!info) return 'Statut invalide';
  if (ticket.status !== 'open') return 'Ticket fermé ou introuvable';
  const WF = require('./workflow');
  let settings = cfg || await WF.settings(db);
  // The macro assigns the ticket first: the workflow finds somebody there
  if (willAssign) settings = { ...settings, transitions: settings.transitions.map(t => ({ ...t, requireAssignee: false })) };
  const wf = await WF.check(db, ticket, stage, can, settings);
  if (!wf.ok) return wf.error;
  const channel = await tm.channelOf(ticket);
  if (!channel) return 'Salon Discord introuvable';
  if (!channel.virtual && !channel.isThread?.() && !info.categoryId) return `Aucune catégorie Discord n'est associée à « ${info.label} » (Paramètres)`;
  return null;
}

async function planActions({ db, tm, client, ticket, actions, actor, can }) {
  const out = [];
  if (!actions) return out;
  let willAssign = false;
  if (actions.assignSelf) {
    const mine = (await db('SELECT 1 FROM ticket_assignees WHERE ticket_id = ? AND user_id = ?', [ticket.id, actor.id])).length > 0;
    willAssign = !mine && can('claim_ticket');
    out.push({ type: 'assignSelf', ...(!can('claim_ticket') ? { state: 'refused', reason: 'Tu n\'as pas la permission de prendre un ticket' } : { state: mine ? 'same' : 'do' }) });
  }
  if (actions.priority) out.push({ type: 'priority', value: actions.priority, state: actions.priority === ticket.priority ? 'same' : 'do' });
  if (actions.tagId) {
    const [tag] = await db('SELECT id, name FROM ticket_tags WHERE id = ?', [actions.tagId]);
    const has = tag && (await db('SELECT 1 FROM ticket_tag_assignments WHERE ticket_id = ? AND tag_id = ?', [ticket.id, tag.id])).length > 0;
    out.push({ type: 'tag', value: actions.tagId, name: tag?.name || null, ...(tag ? { state: has ? 'same' : 'do' } : { state: 'refused', reason: 'Tag introuvable' }) });
  }
  // A closed ticket has no status any more: only the closing counts, as in utils/macroActions.js
  if (actions.stage && !actions.close) {
    const info = await require('./stages').stageOf(db, actions.stage), same = actions.stage === (ticket.stage || 'open');
    const reason = same ? null : await stageRefusal({ db, tm, ticket, stage: actions.stage, can, willAssign });
    out.push({ type: 'stage', value: actions.stage, name: info?.label || null, ...(reason ? { state: 'refused', reason } : { state: same ? 'same' : 'do' }) });
  }
  if (actions.close) {
    const reason = !can('close_ticket') ? 'Tu n\'as pas la permission de fermer un ticket' : !(client && await tm.channelOf(ticket)) ? 'Salon Discord introuvable' : null;
    out.push({ type: 'close', ...(reason ? { state: 'refused', reason } : { state: 'do' }) });
  }
  return out;
}

async function planTemplate({ db, tm, client, ticket, template, actor, viewer, can }) {
  const text = await fillVars(db, ticket, template.content, { staffName: actor.username, viewer });
  return { text, tooLong: text.length > MAX_TEXT, actions: await planActions({ db, tm, client, ticket, actions: template.actions, actor, can }) };
}

module.exports = { MAX_TEXT, hasVars, fillVars, stageRefusal, planActions, planTemplate };
