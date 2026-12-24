// The events told to the outside services, as in utils/webhookEvents.js
export const WEBHOOK_EVENTS = [
  ['Tickets', [
    ['ticket_open', 'Ticket ouvert'], ['ticket_message', 'Message du demandeur'], ['ticket_reply', 'Réponse du staff'], ['ticket_note', 'Note interne'],
    ['ticket_claim', 'Ticket pris en charge'], ['ticket_unassign', 'Personne retirée'], ['ticket_team', 'Équipe changée'], ['ticket_priority', 'Priorité changée'], ['ticket_stage', 'Étape changée'],
    ['ticket_tags', 'Tag ajouté ou retiré'], ['ticket_resolve', 'Solution proposée'], ['ticket_close', 'Ticket fermé'], ['ticket_reopen', 'Ticket rouvert'], ['ticket_merge', 'Tickets fusionnés'], ['ticket_rating', 'Note reçue'],
  ]],
  ['Problèmes, changements, parc et contrats', [
    ['problem_open', 'Problème créé'], ['problem_resolve', 'Problème résolu'], ['change_status', 'Changement qui avance'], ['asset_loan', 'Prêt de matériel'], ['contract_alert', 'Alerte d\'un contrat'],
  ]],
];
const LABELS = Object.fromEntries(WEBHOOK_EVENTS.flatMap(g => g[1]));
export const eventLabel = id => LABELS[id] || id;
