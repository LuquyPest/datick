// What someone outside the team reads of a ticket: the conversation, and among the notes written by the
// system only the events that concern them. Anything else (rules, escalations, issues, approvals,
// alerts…) is for the team. A closed list: a new kind of system note is hidden until it is added here.
const EVENTS = [
  '🔒 Ticket fermé par le membre.', '🔒 Fermé automatiquement : résolu depuis ', '🔄 Ticket rouvert par le membre.',
  '👍 Solution confirmée par le demandeur.', '↩️ Le demandeur n\'est pas d\'accord : le ticket reprend.', '↩️ Résolution annulée par ',
  '📩 Ticket ouvert par ', '✍️ Livraison signée par ', '✋ Signature refusée par ',
];
const forClient = note => note.source !== 'system' || (!/^Règle « /.test(note.author_tag || '') && EVENTS.some(e => String(note.content || '').startsWith(e)));

module.exports = { forClient, EVENTS };
