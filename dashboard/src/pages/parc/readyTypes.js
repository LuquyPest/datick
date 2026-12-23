// The ready types of the inventory (v19.4), chosen when it starts or later: written in the language of
// the interface when they are added, then edited like any other type.
//   field: 'Name' (text) · ['Name', 'number' | 'date'] · ['Name', ['choice', …]]
export const READY = [
  { icon: '💻', name: 'Ordinateur portable', ownerRule: 'person', fields: ['Marque', 'Modèle', ['Système', ['Windows', 'macOS', 'Linux', 'ChromeOS']], ['Mémoire (Go)', 'number'], ['Stockage (Go)', 'number']] },
  { icon: '🖥️', name: 'Poste fixe', ownerRule: 'any', fields: ['Marque', 'Modèle', ['Système', ['Windows', 'macOS', 'Linux']], ['Mémoire (Go)', 'number'], ['Stockage (Go)', 'number']] },
  { icon: '📺', name: 'Écran', ownerRule: 'any', fields: ['Marque', 'Modèle', ['Taille (pouces)', 'number']] },
  { icon: '📱', name: 'Téléphone', ownerRule: 'person', fields: ['Marque', 'Modèle', ['Système', ['iOS', 'Android']], 'IMEI', 'Numéro de ligne'] },
  { icon: '🖨️', name: 'Imprimante', ownerRule: 'none', fields: ['Marque', 'Modèle', 'Adresse IP', ['Technologie', ['Laser', 'Jet d\'encre', 'Thermique']]] },
  { icon: '🗄️', name: 'Serveur', ownerRule: 'none', fields: ['Système', 'Adresse IP', 'Rôle', ['Hébergement', ['Sur site', 'Chez un hébergeur', 'Cloud']]] },
  { icon: '📡', name: 'Équipement réseau', ownerRule: 'none', fields: [['Sorte', ['Commutateur', 'Routeur', 'Borne Wi-Fi', 'Pare-feu']], 'Marque', 'Modèle', 'Adresse IP', 'Adresse MAC'] },
  { icon: '🔑', name: 'Licence de logiciel', ownerRule: 'none', fields: ['Éditeur', 'Version', ['Facturation', ['Mensuelle', 'Annuelle', 'Achat unique']]] },
  { icon: '☁️', name: 'Service en ligne', ownerRule: 'none', fields: ['Fournisseur', 'Adresse web', ['Importance', ['Faible', 'Moyenne', 'Haute']]] },
  { icon: '🎧', name: 'Accessoire', ownerRule: 'any', fields: ['Marque', 'Modèle'] },
];
export const fieldName = f => (Array.isArray(f) ? f[0] : f);
// → what POST /assets/types expects, in the language of the interface
export const written = (t, tr) => ({
  name: tr(t.name), icon: t.icon, ownerRule: t.ownerRule,
  fields: t.fields.map(f => { const kind = Array.isArray(f) ? f[1] : 'text'; return { label: tr(fieldName(f)), ...(Array.isArray(kind) ? { type: 'choice', options: kind.map(tr) } : { type: kind }) }; }),
});
