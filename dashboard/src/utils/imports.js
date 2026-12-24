// Words of the import from another tool (v20.4): its pages, and the overview of the data
export const SOURCES = [['zendesk', 'Zendesk'], ['freshdesk', 'Freshdesk'], ['glpi', 'GLPI'], ['osticket', 'osTicket'], ['zammad', 'Zammad'], ['generic', 'Autre (CSV ou JSON)'], ['ldap', 'Annuaire LDAP / AD (contacts)']];
export const SOURCE_NAMES = { ...Object.fromEntries(SOURCES), hubspot: 'HubSpot', salesforce: 'Salesforce' };
export const KINDS = [['tickets', 'Tickets (et leurs conversations)'], ['contacts', 'Contacts'], ['organizations', 'Organisations'], ['articles', 'Articles de la base']];
export const KIND_NAMES = { tickets: 'Tickets', contacts: 'Contacts', organizations: 'Organisations', articles: 'Articles' };
// Where each tool gives its export
export const WHERE = {
  zendesk: 'Dans Zendesk : Centre d\'administration → Compte → Outils → Rapports, puis l\'export JSON (avec les conversations) ou CSV.',
  freshdesk: 'Dans Freshdesk : Admin → Compte → Exporter les données, ou l\'export CSV de la liste des tickets.',
  glpi: 'Dans GLPI : Assistance → Tickets, affiche les colonnes voulues, puis exporte la liste en CSV.',
  osticket: 'Dans osTicket : ouvre une file de tickets, puis Exporter en CSV.',
  zammad: 'Dans Zammad : Rapports, ou l\'API (/api/v1/tickets), enregistrée en JSON.',
  generic: 'N\'importe quel fichier CSV avec une ligne d\'en-tête, ou JSON avec une liste d\'éléments.',
};
export const FIELDS = {
  id: 'Identifiant', subject: 'Sujet', email: 'E-mail du demandeur', name: 'Nom', status: 'Statut', priority: 'Priorité', organization: 'Organisation', domains: 'Domaines', created: 'Créé le', closed: 'Fermé le',
  description: 'Premier message', comments: 'Conversation', question: 'Titre', answer: 'Contenu', category: 'Catégorie',
};
export const WHY = {
  name: 'Nom manquant', email: 'Adresse e-mail manquante ou invalide', requester: 'Adresse du demandeur manquante ou invalide', article: 'Titre ou contenu manquant',
  write: 'Écriture refusée', stopped: 'Trop d\'erreurs : import arrêté à cette ligne',
};
export const RESULT = {
  create: ['À ajouter', 'bg-emerald-500/12 text-emerald-400'], update: ['À mettre à jour', 'bg-sky-500/12 text-sky-400'],
  skip: ['Déjà là', 'bg-overlay/6 text-ink-2'], refuse: ['Refusée', 'bg-red-500/12 text-red-400'],
};
