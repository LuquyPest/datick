// The words and colours of changes, releases, the board and incidents (v15.4), shared by their pages
export const CHANGE_STATUS = { draft: 'Brouillon', pending: 'En attente de validation', approved: 'Validé', refused: 'Refusé', in_progress: 'En cours', done: 'Terminé', failed: 'En échec', cancelled: 'Annulé' };
export const RISK = { low: 'Risque faible', medium: 'Risque moyen', high: 'Risque élevé' };
export const CAB_DECISION = { approved: 'Approuvé', refused: 'Refusé', postponed: 'Reporté' };
export const RELEASE_STATUS = { preparation: 'Préparation', test: 'Test', deployment: 'Déploiement', verification: 'Vérification', done: 'Terminée', rolled_back: 'Retour arrière', cancelled: 'Annulée' };
export const INCIDENT_STATE = { investigating: 'Recherche en cours', identified: 'Cause identifiée', monitoring: 'Correctif en surveillance', resolved: 'Résolu' };
export const INCIDENT_ROLES = { lead: 'Pilote', tech: 'Technique', comms: 'Communication', scribe: 'Suivi écrit' };

export const PROBLEM_STATUS = { open: 'Ouvert', known_error: 'Erreur connue', resolved: 'Résolu', closed: 'Fermé' };
export const MEETING_STATUS = { planned: 'Prévue', held: 'Tenue', cancelled: 'Annulée' };

const GREY = 'text-ink-3 border-overlay/10 bg-overlay/4', SKY = 'text-sky-300 border-sky-500/25 bg-sky-500/8', AMBER = 'text-amber-300 border-amber-500/25 bg-amber-500/8';
const GREEN = 'text-emerald-300 border-emerald-500/25 bg-emerald-500/8', RED = 'text-red-300 border-red-500/25 bg-red-500/8', ACTIVE = 'text-primary-light border-primary/30 bg-primary/8';
export const TONES = {
  draft: GREY, pending: AMBER, approved: GREEN, refused: RED, in_progress: ACTIVE, done: GREY, failed: RED, cancelled: GREY,
  low: GREEN, medium: AMBER, high: RED,
  preparation: SKY, test: AMBER, deployment: ACTIVE, verification: ACTIVE, rolled_back: RED,
  planned: SKY, held: GREY, postponed: GREY,
  open: SKY, known_error: AMBER, closed: GREY,
  investigating: RED, identified: AMBER, monitoring: SKY, resolved: GREEN,
};
export const options = labels => Object.entries(labels).map(([value, label]) => ({ value, label }));
// Date of the server → what a « datetime-local » box holds, and back
export const toLocal = d => (d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
export const fromLocal = v => (v ? new Date(v).toISOString() : null);
