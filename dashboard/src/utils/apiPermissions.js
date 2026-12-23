// What each right of an API key opens (utils/apiKeys.js on the server), in plain words, by domain (v16.5)
export const API_DOMAINS = [
  { id: 'tickets', label: 'Tickets', items: [
    { id: 'read_tickets', label: 'Lire les tickets', help: 'La liste, le contenu et les messages. Jamais les tickets confidentiels.' },
    { id: 'create_tickets', label: 'Créer des tickets', help: 'Ouvrir un ticket au nom d\'une personne.' },
    { id: 'reply_tickets', label: 'Répondre et noter', help: 'Écrire au demandeur et ajouter des notes internes.' },
    { id: 'update_tickets', label: 'Modifier les tickets', help: 'Changer la priorité, le statut, l\'équipe, les tags et les champs.' },
    { id: 'close_tickets', label: 'Fermer des tickets', help: 'Fermer un ticket, avec une raison.' },
  ] },
  { id: 'clients', label: 'Contacts et organisations', items: [
    { id: 'read_contacts', label: 'Lire les contacts et organisations', help: 'Noms, adresses e-mail et organisations.' },
    { id: 'write_contacts', label: 'Créer et modifier contacts et organisations', help: 'Tenir la liste à jour depuis un autre outil.' },
  ] },
  { id: 'services', label: 'Parc, objets et services', items: [
    { id: 'read_assets', label: 'Lire le parc', help: 'Les éléments du parc et leur propriétaire.' },
    { id: 'write_assets', label: 'Inventorier le parc', help: 'Ajouter et mettre à jour des éléments.' },
    { id: 'read_objects', label: 'Lire les objets personnalisés', help: 'Les objets de chaque type créé dans l\'espace.' },
    { id: 'write_objects', label: 'Créer et modifier les objets personnalisés', help: 'Remplir les objets depuis un autre outil.' },
    { id: 'read_itsm', label: 'Lire problèmes, changements, prêts et contrats', help: 'Les fiches et leur état.' },
    { id: 'write_itsm', label: 'Créer et modifier problèmes, changements, prêts et contrats', help: 'Les mêmes fiches, en écriture.' },
  ] },
  { id: 'savoir', label: 'Base de connaissances', items: [
    { id: 'read_articles', label: 'Lire la base de connaissances', help: 'Les articles, brouillons et articles internes compris, sauf ceux réservés à des grades.' },
    { id: 'write_articles', label: 'Écrire dans la base de connaissances', help: 'Créer et modifier des articles.' },
  ] },
  { id: 'chiffres', label: 'Chiffres et événements', items: [
    { id: 'read_stats', label: 'Lire les statistiques', help: 'Des nombres seulement, aucun contenu.' },
    { id: 'read_reports', label: 'Données pour Power BI, Excel et Metabase', help: 'Le sujet et les chiffres des tickets, en lecture seule.' },
    { id: 'manage_hooks', label: 'S\'abonner aux événements', help: 'Pour Zapier, Make ou n8n : être appelé quand un ticket change.' },
  ] },
  { id: 'sensible', label: 'Données sensibles', items: [
    { id: 'read_restricted', label: 'Champs et pièces jointes restreints', help: 'En plus d\'un droit de lecture : ce qui est réservé à certains grades.' },
  ] },
];
const ITEMS = API_DOMAINS.flatMap(d => d.items);
export const apiPermLabel = id => ITEMS.find(p => p.id === id)?.label || id;
