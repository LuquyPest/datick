// What each permission of a grade opens (utils/gradePermissions.js on the server), by domain (v16.3)
export const DOMAINS = [
  { id: 'tickets', label: 'Tickets', items: [
    { id: 'view_tickets', label: 'Voir les tickets', help: 'Ouvrir la liste, les tickets et la recherche. Sans ce droit, les autres droits sur les tickets ne servent à rien.' },
    { id: 'claim_ticket', label: 'Prendre en charge', help: 'S\'attribuer un ticket, l\'attribuer à quelqu\'un, le confier à une équipe, l\'escalader.' },
    { id: 'reply_ticket', label: 'Répondre aux utilisateurs', help: 'Écrire au demandeur, changer la priorité, l\'étape, le sujet ou les tags ; travailler sur les problèmes, les changements, le parc et les objets.' },
    { id: 'create_ticket', label: 'Ouvrir un ticket pour un membre', help: 'Créer un ticket au nom d\'une autre personne.' },
    { id: 'close_ticket', label: 'Fermer les tickets', help: 'Fermer, rouvrir, fusionner, séparer, mettre à la corbeille et en sortir.' },
    { id: 'manage_participants', label: 'Gérer les participants', help: 'Ajouter ou retirer des personnes d\'un ticket.' },
    { id: 'view_transcripts', label: 'Voir les transcripts', help: 'Relire les conversations des tickets fermés.' },
  ] },
  { id: 'savoir', label: 'Base de connaissances', items: [
    { id: 'approve_kb', label: 'Valider les articles de la base de connaissances', help: 'Accepter ou refuser un article avant sa publication.' },
  ] },
  { id: 'suivi', label: 'Suivi et coûts', items: [
    { id: 'view_audit', label: 'Journal d\'audit', help: 'Lire le journal, les chiffres de toute l\'équipe et programmer des rapports.' },
    { id: 'manage_costs', label: 'Voir et gérer les coûts', help: 'Lire et modifier les coûts, les taux et les budgets.' },
  ] },
  { id: 'admin', label: 'Administration', sensitive: true, items: [
    { id: 'manage_settings', label: 'Paramètres du bot', help: 'Changer la plupart des réglages : statuts, champs, délais, catalogue, organisations, contrats…' },
    { id: 'manage_rules', label: 'Gérer les règles automatiques', help: 'Écrire les règles qui agissent sur les tickets sans personne.' },
    { id: 'manage_users', label: 'Gérer les utilisateurs', help: 'Inviter des personnes, planifier leurs absences, donner ou retirer des grades. Personne ne peut donner un droit qu\'il n\'a pas.' },
    { id: 'manage_grades', label: 'Gérer les grades', help: 'Créer et modifier les grades, sauf les siens et la hiérarchie ; réserver un ticket à un grade.' },
  ] },
];
export const PERMISSIONS = DOMAINS.flatMap(d => d.items);
export const permLabel = id => PERMISSIONS.find(p => p.id === id)?.label || id;

const BASE = ['view_tickets', 'claim_ticket', 'reply_ticket', 'close_ticket'];
// To start from: nothing is created until it is saved
export const STARTERS = [
  { id: 'lecture', name: 'Lecture seule', color: '#64748b', help: 'Voit les tickets et leurs transcripts, sans rien changer.', permissions: ['view_tickets', 'view_transcripts'] },
  { id: 'support', name: 'Support', color: '#22c55e', help: 'Prend, répond, ferme et ouvre des tickets.', permissions: [...BASE, 'create_ticket', 'manage_participants'] },
  { id: 'referent', name: 'Référent', color: '#3b82f6', help: 'Le support, plus les transcripts, le journal et la validation des articles.', permissions: [...BASE, 'create_ticket', 'manage_participants', 'view_transcripts', 'view_audit', 'approve_kb'] },
  { id: 'responsable', name: 'Responsable d\'équipe', color: '#6366f1', help: 'Le référent, plus l\'équipe, les règles et les réglages.', permissions: PERMISSIONS.map(p => p.id).filter(id => !['manage_grades', 'manage_costs'].includes(id)) },
];
