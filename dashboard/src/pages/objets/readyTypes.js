// The ready types of the custom objects (v22.4): written in the language of the interface when they are added,
// then edited like any other type.
//   field: 'Name' (text) · ['Name', 'number' | 'date' | 'longtext'] · ['Name', 'date', days before it is told] · ['Name', ['choice', …]]
export const READY = [
  { icon: '🚐', name: 'Véhicule', plural: 'Véhicules', fields: ['Immatriculation', 'Marque', 'Modèle', ['Énergie', ['Essence', 'Diesel', 'Électrique', 'Hybride']], ['Kilométrage', 'number'], ['Contrôle technique avant le', 'date', 30], ['Assuré jusqu\'au', 'date', 30]] },
  { icon: '🏢', name: 'Local', plural: 'Locaux', fields: ['Adresse', 'Étage', ['Usage', ['Bureau', 'Salle de réunion', 'Entrepôt', 'Logement']], ['Surface (m²)', 'number'], ['Places', 'number'], ['Accès', 'longtext']] },
  { icon: '🪪', name: 'Badge', plural: 'Badges', fields: ['Numéro du badge', 'Zones ouvertes', ['État du badge', ['Actif', 'Perdu', 'Désactivé']], ['Remis le', 'date'], ['Valable jusqu\'au', 'date', 30]] },
  { icon: '🔁', name: 'Abonnement', plural: 'Abonnements', fields: ['Fournisseur', 'Référence client', ['Renouvellement', ['Automatique', 'À décider']], ['Fin de l\'abonnement', 'date', 60]] },
  { icon: '🗝️', name: 'Clé de porte', plural: 'Clés de porte', fields: ['Numéro de la clé', 'Ce qu\'elle ouvre', ['Exemplaires', 'number'], ['À rendre le', 'date', 7]] },
];
// → what POST /objects/types expects, in the language of the interface
export const written = (t, tr) => ({
  name: tr(t.name), plural: tr(t.plural), icon: t.icon, gradeIds: [],
  fields: t.fields.map(f => { const [label, kind = 'text', watch] = [].concat(Array.isArray(f) ? [f[0], f[1], f[2]] : [f]); return { label: tr(label), ...(Array.isArray(kind) ? { type: 'choice', options: kind.map(tr) } : { type: kind, ...(watch ? { watch } : {}) }) }; }),
});
