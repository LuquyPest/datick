// Actions of a macro (reply template with actions), applied after the reply is sent.
// can(permission) tells whether the acting staff member holds a grade permission.
// Refused or impossible actions are returned as warnings, never thrown.
const { recordEvent } = require('./audit');

const STAGE_NAMES = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' };
const PRIORITY_NAMES = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };

async function applyMacroActions({ client, db, guildId, tm, ticket, actions, actor, can }) {
  const applied = [], warnings = [];
  if (!actions) return { applied, warnings };
  if (actions.assignSelf) {
    if (!can('claim_ticket')) warnings.push('Attribution : permission claim_ticket manquante');
    else if (await tm.addAssignee(ticket.id, actor, actor)) applied.push('Attribué à toi');
  }
  if (actions.priority && actions.priority !== ticket.priority) {
    await tm.setPriority(ticket.id, actions.priority, actor);
    applied.push(`Priorité ${PRIORITY_NAMES[actions.priority]}`);
  }
  if (actions.tagId) {
    const [tag] = await db('SELECT id, name FROM ticket_tags WHERE id = ?', [actions.tagId]);
    if (!tag) warnings.push('Tag introuvable');
    else if ((await db('INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [ticket.id, tag.id])).affectedRows) {
      await recordEvent(db, { actor, action: 'ticket_tag_add', ticketId: ticket.id, targetType: 'tag', targetId: tag.id, details: { tag: tag.name } });
      await require('./channelVisibility').syncAfterTagChange(db, client, guildId, ticket.id, tag.id).catch(() => null);
      require('./ruleEngine').tagChanged({ db, client, guildId, ticketId: ticket.id, tagId: tag.id, added: true, actor });
      applied.push(`Tag ${tag.name}`);
    }
  }
  if (actions.stage && actions.stage !== (ticket.stage || 'open') && !actions.close) {
    // v12: the workflow of the space holds for a macro too (it is applied by a person)
    const wf = await require('./workflow').check(db, ticket, actions.stage, can);
    const moved = wf.ok ? await tm.moveToStage(ticket.id, actions.stage, actor) : { ok: false, error: wf.error };
    if (moved.ok) applied.push(`Statut ${STAGE_NAMES[actions.stage] || moved.label}`); else warnings.push(`Statut : ${moved.error}`);
  }
  if (actions.close) {
    if (!can('close_ticket')) warnings.push('Fermeture : permission close_ticket manquante');
    else {
      const channel = client ? await tm.channelOf(ticket) : null;
      if (channel) { await tm.closeTicketWithTranscript(channel, actor); applied.push('Ticket fermé'); }
      else warnings.push('Fermeture : salon Discord introuvable');
    }
  }
  if (!actions.close) await tm.updateChannelTopic(ticket.id).catch(() => null);
  return { applied, warnings };
}

module.exports = { applyMacroActions };
