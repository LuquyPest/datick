// The buttons of a ticket on Discord (v23.0), in the order of the bar: same list as utils/ticketCard.js
export const TICKET_BUTTONS = ['take', 'reply', 'stage', 'priority', 'assign', 'wait', 'note', 'more'];
export const BUTTON_WORDS = {
  take: 'Prendre / Laisser', reply: 'Répondre avec un modèle', stage: 'Statut', priority: 'Priorité',
  assign: 'Attribuer', wait: 'En attente jusqu\'à', note: 'Note', more: 'Plus',
};
export const BUTTON_EMOJI = { take: '✋', reply: '💬', stage: '🔁', priority: '🚩', assign: '👥', wait: '⏳', note: '📝', more: '➕' };
export const BUTTON_HINTS = {
  take: 'S\'attribuer le ticket, ou le rendre.', reply: 'Choisir une réponse type, la relire, la modifier, l\'envoyer.', stage: 'Changer le statut, selon le workflow.',
  priority: 'Changer la priorité.', assign: 'Donner le ticket à une personne ou à une équipe.', wait: 'Mettre le ticket de côté jusqu\'à une date.',
  note: 'Écrire une note que le demandeur ne voit pas.', more: 'Les actions retirées de la barre, proposer une solution, passer au niveau suivant, changer le titre, ouvrir un salon vocal, ouvrir dans le dashboard.',
};
