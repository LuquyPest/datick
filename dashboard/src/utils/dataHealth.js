// What waits for somebody in the data of the space (v20.4, utils/dataHealth.js): what happened, what to
// do about it, and where. A line of the server without its words here is not shown.
export const WAITING = {
  'backup-none':       ['Aucune sauvegarde planifiée', 'Sans copie hors du serveur, une panne du disque emporte tout. Choisis une destination, Datick fait le reste.', '/reglages/sauvegarde?etape=destination', 'Régler'],
  'backup-failed':     ['La dernière sauvegarde a échoué', 'La destination a refusé l\'envoi. Essaie-la, puis relance une sauvegarde.', '/reglages/sauvegarde?etape=destination', 'Réparer'],
  'backup-late':       ['La sauvegarde est en retard', 'Aucun envoi réussi depuis plus longtemps que prévu. Lance-en une maintenant pour voir ce qui bloque.', '/reglages/sauvegarde?etape=essai', 'Regarder'],
  'backup-unreadable': ['La dernière sauvegarde ne s\'ouvre pas', 'Elle ne pourrait pas être restaurée. Relance une sauvegarde, puis vérifie-la.', '/reglages/sauvegarde?etape=essai', 'Réparer'],
  'backup-unchecked':  ['Aucune sauvegarde vérifiée récemment', 'Une sauvegarde ne vaut que si elle s\'ouvre. La vérification la relit en entier, sans rien restaurer.', '/reglages/sauvegarde?etape=essai', 'Vérifier'],
  'import-failed':     ['Le dernier import s\'est arrêté', 'Ce qui avait été importé est gardé. Corrige l\'export et relance : rien n\'est repris deux fois.', '/reglages/import?etape=historique', 'Regarder'],
  'import-refused':    ['Des lignes du dernier import ont été refusées', 'Corrige-les dans le fichier et relance l\'import : seules les lignes manquantes seront ajoutées.', '/reglages/import?etape=historique', 'Regarder'],
  'test-old':          ['L\'espace d\'essai a plus d\'un mois', 'Applique ce que tu gardes, puis supprime-le pour repartir d\'une copie à jour la prochaine fois.', '/reglages/essai', 'Comparer'],
  'retention-delete':  ['Des tickets seront supprimés cette nuit', 'La durée de conservation est dépassée. Vérifie le réglage si ce n\'est pas voulu.', '/reglages/donnees-personnelles?partie=conservation', 'Vérifier'],
  'journal-changed':   ['Le journal a été modifié hors de Datick', 'Des lignes ont changé ou disparu dans la base. Regarde lesquelles avant de redémarrer la chaîne.', '/audit?tab=integrity', 'Regarder'],
  'files-full':        ['La place des fichiers se remplit', 'Une fois la limite atteinte, les nouvelles pièces jointes sont refusées. Le propriétaire de l\'instance peut l\'augmenter.', '/reglages/integrations?etape=pieces', 'Regarder'],
};
export const size = b => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} Go` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} Mo` : `${Math.max(b ? 1 : 0, Math.round(b / 1024))} Ko`);
