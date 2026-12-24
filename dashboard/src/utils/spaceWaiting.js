// What a space waits for from the owner of the instance (v21.5, utils/instanceSpaces.js): words, and the way
// there. Short: what the list says of it.
export const SPACE_SHORT = {
  unread: 'Base illisible', 'no-founder': 'Sans fondateur', schema: 'Base pas à jour', storage: 'Place presque pleine', 'bot-removed': 'Bot retiré du serveur', 'bot-absent': 'Bot absent du serveur',
  pending: 'Pas encore actif', maintenance: 'En maintenance', errors: 'Erreurs à traiter', idle: 'Sans activité',
};
export const spaceWaiting = id => ({
  unread:        ['La base de cet espace ne répond pas', 'Regarde l\'état des bases, puis redémarre le bot si elle reste illisible.', '/instance/health?partie=taches', 'Regarder'],
  'no-founder':  ['Cet espace n\'a aucun fondateur', 'Personne ne peut changer ses réglages ni nommer son équipe.', '?onglet=fondateurs', 'Nommer'],
  schema:        ['La base de cet espace n\'est pas à jour', 'Redémarre le bot pour relancer les migrations.', '/instance/health?partie=taches', 'Regarder'],
  storage:       ['L\'espace arrive au bout de sa place', 'Une fois la limite atteinte, les pièces jointes sont refusées. Augmente la limite, ou nettoie les fichiers sans usage.', '/instance/health?partie=services', 'Régler la limite'],
  'bot-removed': ['Le bot a été retiré du serveur Discord', 'L\'espace est suspendu. Il revient de lui-même quand le bot est invité de nouveau.', '?onglet=discord', 'Voir'],
  'bot-absent':  ['Le bot n\'est plus sur le serveur Discord', 'Les tickets de Discord n\'arrivent plus. Invite le bot de nouveau, ou délie le serveur.', '?onglet=discord', 'Voir'],
  pending:       ['Cet espace n\'est pas encore actif', 'Sa préparation n\'est pas allée au bout.', '?onglet=journal', 'Voir'],
  maintenance:   ['L\'espace est en maintenance', 'Son équipe ne peut pas y travailler tant que la maintenance dure.', '?onglet=journal', 'Voir depuis quand'],
  errors:        ['Des erreurs à traiter dans cet espace', 'Elles sont arrivées dans les sept derniers jours.', `/instance/errors?espace=${id}`, 'Regarder'],
  idle:          ['Aucune activité depuis trois mois', 'Demande à ses fondateurs s\'ils s\'en servent encore.', '?onglet=fondateurs', 'Voir'],
});
