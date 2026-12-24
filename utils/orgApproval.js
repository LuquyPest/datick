// The organisation's manager agrees before the support works on a request (v11, conception/v11.md
// §3.4): a catalogue service with « accord du responsable de l'organisation d'abord ». The ticket
// opened from it goes to « En attente », and an approval by e-mail (utils/approvals.js, kind 'org')
// goes to the requester's organisation manager: a contact ticked « responsable » on its card, with an
// e-mail address (the organisation's own, else its parent's). Agreed: the ticket goes back to
// « Ouvert »; refused: it is closed with the manager's comment. With no manager to ask, or no
// e-mail set up on the instance, the ticket stays as it is and a note says why.
async function managersOf(db, orgId, ownerId) {
  const [own] = await db('SELECT c.id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value = ?', [String(ownerId)]).catch(() => []);
  const rows = await db(`SELECT c.id, c.display_name, c.email, c.organization_id = ? AS own FROM contacts c
    WHERE c.org_portal_manager = 1 AND c.email IS NOT NULL AND c.email <> ''
      AND (c.organization_id = ? OR c.organization_id = (SELECT parent_id FROM organizations WHERE id = ?))
    ORDER BY own DESC, c.id`, [orgId, orgId, orgId]);
  return rows.filter(r => !own || r.id !== own.id); // not the requester themself
}

async function note(db, ticketId, actor, content) {
  await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, 'system')", [ticketId, 'system', actor.tag.slice(0, 100), content.slice(0, 4000)]);
}

async function request({ db, client, guildId, ticketId, service, tm }) {
  const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
  if (!ticket || ticket.status !== 'open') return { ok: false };
  const actor = { id: 'system', tag: `Catalogue · ${service.name}`, username: `Catalogue · ${service.name}`, source: 'system' };
  // v19.2: or someone of the staff, chosen on the service
  if (service.approverId) {
    try {
      await require('./approvals').requestApproval({ db, client, guildId, ticket, actor, input: { approverId: service.approverId, nextStage: 'open', reason: `Demande « ${service.name} » : elle est traitée après ton accord.` } });
    } catch (err) {
      await note(db, ticketId, actor, `🛂 L'accord prévu pour ce service n'a pas pu être demandé (${err.message}) : la demande suit son cours.`);
      return { ok: false, reason: err.message };
    }
    return hold({ db, ticketId, service, tm, actor, kind: 'service' });
  }
  if (!ticket.organization_id) return { ok: false, reason: 'no-org' };
  const [manager] = await managersOf(db, ticket.organization_id, ticket.owner_id);
  if (!manager) {
    await note(db, ticketId, actor, '🛂 Ce service demande l\'accord du responsable de l\'organisation, mais elle n\'a aucun responsable avec une adresse e-mail (fiche contact) : la demande suit son cours.');
    return { ok: false, reason: 'no-manager' };
  }
  try {
    await require('./approvals').requestApproval({ db, client, guildId, ticket, actor,
      input: { approverEmail: manager.email, approverName: manager.display_name || manager.email, nextStage: 'open', reason: `Demande « ${service.name} » : le support la traite après ton accord.` } });
  } catch (err) {
    await note(db, ticketId, actor, `🛂 Accord du responsable de l'organisation impossible à demander (${err.message}) : la demande suit son cours.`);
    return { ok: false, reason: err.message };
  }
  return hold({ db, ticketId, service, tm, actor, kind: 'org' });
}
// Until the answer: the ticket waits, and so do the tasks of the service
async function hold({ db, ticketId, service, tm, actor, kind }) {
  await db("UPDATE ticket_approvals SET kind = ?, task_template_id = ? WHERE ticket_id = ? AND status = 'pending'", [kind, service.taskTemplateId || null, ticketId]);
  if (tm) await tm.moveToStage(ticketId, 'waiting', actor).catch(() => null);
  return { ok: true };
}

module.exports = { managersOf, request };
