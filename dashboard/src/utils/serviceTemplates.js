// v19.5: ready-made starts for incidents, problems, changes and releases. Each fills the form of a new
// record; nothing exists before it is created. What only the person knows stays between square brackets
// (an incident cannot be opened while one is left), and a cause is never written in advance.
// t: translates the texts, which become what the person has written. The space adds its own (« En faire un modèle »).
const lines = (t, list) => list.map((x, i) => `${i + 1}. ${t(x)}`).join('\n');
const blanks = (t, list) => list.map(x => t(x)).join('\n');
const all = (t, list) => list.map(x => t(x));
const steps = (t, by) => Object.entries(by).flatMap(([stage, list]) => list.map(x => ({ stage, title: t(x) })));

export const TEMPLATES = {
  incident: [
    { id: 'majeur', title: 'Incident majeur', text: 'Un service entier est arrêté : tout le monde est prévenu, la page de statut aussi.',
      make: t => ({ title: t('[Service] indisponible'), message: t('[Service] ne répond plus depuis [heure]. Nos équipes cherchent la cause et donnent des nouvelles régulièrement. Inutile d\'ouvrir un autre ticket.'), public: true, notifyOnResolve: true }) },
    { id: 'prestataire', title: 'Panne d\'un prestataire', text: 'La réparation dépend de quelqu\'un d\'autre : dis ce qui marche encore.',
      make: t => ({ title: t('Panne chez [prestataire]'), message: t('[Prestataire] rencontre une panne. Nous suivons son avancée. En attendant : [ce qui marche encore].'), public: true, notifyOnResolve: true }) },
    { id: 'ralenti', title: 'Service ralenti', text: 'Ça marche encore, mais mal. Les membres le savent sans que la page de statut change.',
      make: t => ({ title: t('[Service] ralenti'), message: t('[Service] répond plus lentement que d\'habitude. Il reste utilisable, inutile de recommencer plusieurs fois la même action.'), public: false, notifyOnResolve: true }) },
  ],
  problem: [
    { id: 'causes', title: 'Analyse des causes', text: 'Des faits à la cause, question après question, puis ce qui évitera le retour.',
      make: t => ({ description: blanks(t, ['Ce qui se passe :', 'Depuis quand :', 'Qui est touché :']), tasks: all(t, ['Écrire les faits et leurs heures', 'Noter ce qui a changé juste avant', 'Demander cinq fois « pourquoi ? », jusqu\'à la cause', 'Vérifier la cause : la reproduire, ou la faire disparaître', 'Décider ce qui évitera que ça recommence']) }) },
    { id: 'recurrent', title: 'Panne qui revient', text: 'Plusieurs tickets se ressemblent : trouver ce qu\'ils ont en commun.',
      make: t => ({ description: blanks(t, ['La panne revient depuis :', 'À quels moments :']), tasks: all(t, ['Relier tous les tickets semblables', 'Chercher leurs points communs : lieu, heure, matériel, version', 'Donner un contournement aux personnes touchées', 'Trouver la cause']) }) },
  ],
  change: [
    { id: 'standard', title: 'Changement standard', text: 'Déjà fait plusieurs fois, sans surprise : un plan court et un retour arrière simple.',
      make: t => ({ risk: 'low', deployPlan: lines(t, ['Prévenir les personnes concernées', 'Sauvegarder l\'état actuel', 'Appliquer le changement', 'Vérifier que tout marche']), rollbackPlan: lines(t, ['Remettre la sauvegarde', 'Vérifier que tout marche', 'Prévenir les personnes concernées']), tasks: all(t, ['Sauvegarde faite et vérifiée', 'Personnes concernées prévenues']) }) },
    { id: 'important', title: 'Changement important', text: 'Un service essentiel est touché : essai, annonce, surveillance.',
      make: t => ({ risk: 'high', impact: blanks(t, ['Services touchés :', 'Personnes touchées :', 'Durée de la coupure :']), risks: blanks(t, ['Ce qui peut mal se passer :', 'Comment on s\'en aperçoit :']), deployPlan: lines(t, ['Essayer sur un environnement de test', 'Annoncer la coupure', 'Sauvegarder l\'état actuel', 'Appliquer le changement', 'Vérifier chaque service touché', 'Annoncer la fin de la coupure']), rollbackPlan: blanks(t, ['À partir de quand on revient en arrière :', 'Qui le décide :', 'Étapes :']),
        tasks: all(t, ['Essai réussi sur l\'environnement de test', 'Annonce envoyée', 'Sauvegarde faite et vérifiée', 'Personne disponible après le changement']) }) },
    { id: 'urgent', title: 'Correctif urgent', text: 'Pour arrêter une panne : l\'essentiel seulement, le reste s\'écrit après.',
      make: t => ({ risk: 'medium', reason: t('Panne à corriger :'), deployPlan: lines(t, ['Appliquer le correctif', 'Vérifier que la panne a disparu', 'Surveiller pendant une heure']), rollbackPlan: lines(t, ['Retirer le correctif', 'Vérifier l\'état d\'avant']), tasks: all(t, ['Compléter la description après coup']) }) },
  ],
  release: [
    { id: 'version', title: 'Nouvelle version', text: 'Les quatre étapes et leurs points, de la sauvegarde à la surveillance.',
      make: t => ({ rollbackPlan: lines(t, ['Remettre la version d\'avant', 'Remettre la sauvegarde si les données ont changé', 'Prévenir les personnes concernées']), steps: steps(t, { preparation: ['Notes de version écrites', 'Sauvegarde faite et vérifiée', 'Personnes concernées prévenues'], test: ['Essai complet réussi', 'Retour arrière essayé'], deployment: ['Version installée'], verification: ['Fonctions principales vérifiées', 'Aucune erreur nouvelle après une heure'] }) }) },
    { id: 'correctif', title: 'Correctif', text: 'Peu de choses changent : le strict nécessaire, sans oublier de vérifier.',
      make: t => ({ rollbackPlan: lines(t, ['Remettre la version d\'avant']), steps: steps(t, { preparation: ['Sauvegarde faite et vérifiée'], test: ['Correction vérifiée'], verification: ['La panne ne se reproduit pas'] }) }) },
  ],
};
// The blanks of a start still in what was written: « [Service] »
const BLANK = /\[[^[\]\n]{2,40}\]/g;
export const blanksOf = (...texts) => [...new Set(texts.flatMap(x => String(x || '').match(BLANK) || []))];
