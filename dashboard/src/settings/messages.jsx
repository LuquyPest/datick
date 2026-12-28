// The messages Datick writes by itself (v22.1, utils/outgoing.js), in words: their name, when they leave,
// why they do not. What the server sends is ids; a message without its words here shows its id.
export const GROUPS = { opening: 'Avant et à l\'ouverture', open: 'Pendant le ticket', end: 'À la fin', other: 'Autres messages aux demandeurs', team: 'À l\'équipe', account: 'Comptes et connexion' };
export const WAYS = { discord: 'Discord', email: 'E-mail', web: 'E-mail de l\'instance', messaging: 'Messageries', push: 'Navigateur', voice: 'Téléphone', dashboard: 'Dashboard et navigateur', sms: 'SMS', slack: 'Slack', teams: 'Teams' };
// id: [name, when it leaves, to whom]
const ASKER = 'Au demandeur', TEAM = 'À l\'équipe';
export const NAMES = {
  faq: ['Réponses proposées', 'Quand un article ressemble à la demande, avant d\'ouvrir le ticket.', ASKER],
  subjectChoice: ['Choix du sujet', 'Au premier message, quand l\'espace propose des sujets.', ASKER],
  welcome: ['Bienvenue', 'Dès que le ticket est ouvert.', ASKER],
  hours: ['Hors horaires', 'À l\'ouverture d\'un ticket quand le support est fermé.', ASKER],
  incident: ['Problème connu en cours', 'À l\'ouverture, si un incident touche ce ticket.', ASKER],
  dailyLimit: ['Limite quotidienne atteinte', 'Quand la personne a déjà ouvert trop de tickets aujourd\'hui.', ASKER],
  staffOpen: ['L\'équipe ouvre un ticket', 'Quand quelqu\'un de l\'équipe contacte la personne en premier.', ASKER],
  reply: ['Sous chaque réponse', 'En bas des réponses de l\'équipe et de certains avis.', ASKER],
  push: ['Nouvelle réponse, dans le navigateur', 'À chaque réponse de l\'équipe, si la personne a accepté les notifications.', ASKER],
  stageOpen: ['De nouveau en file', 'Quand le ticket revient au statut « Ouvert ».', ASKER],
  stageWaiting: ['En attente', 'Quand le ticket passe à un statut d\'attente.', ASKER],
  stageProgress: ['En cours', 'Quand l\'équipe s\'occupe du ticket.', ASKER],
  silenceWarn: ['Avertissement avant fermeture', 'Quand la personne ne répond plus à l\'équipe.', ASKER],
  added: ['Ajout à un ticket', 'Quand la personne devient participante d\'un ticket.', 'Au participant'],
  merged: ['Tickets regroupés', 'Quand son ticket est fusionné avec un autre.', ASKER],
  split: ['Ticket séparé en deux', 'Quand une partie de sa demande est suivie à part.', ASKER],
  voice: ['Salon vocal ouvert', 'Quand l\'équipe propose de se parler.', ASKER],
  incidentUpdate: ['Point sur l\'incident', 'Quand l\'équipe publie une mise à jour.', ASKER],
  incidentResolved: ['Incident résolu', 'Quand l\'incident est déclaré résolu.', ASKER],
  resolution: ['Solution proposée', 'Quand l\'équipe marque le ticket comme résolu.', ASKER],
  closed: ['Ticket fermé', 'À la fermeture.', ASKER],
  silenceClosed: ['Fermé sans réponse', 'Quand le ticket se ferme parce que la personne n\'a pas répondu.', ASKER],
  survey: ['Enquête de satisfaction', 'Après la fermeture, tout de suite ou après le délai choisi.', ASKER],
  ratingThanks: ['Merci pour la note', 'Quand la personne a noté le ticket.', ASKER],
  reopened: ['Ticket rouvert', 'Quand un ticket fermé reprend.', ASKER],
  blocked: ['Personne bloquée', 'Quand l\'équipe bloque quelqu\'un.', 'À la personne bloquée'],
  unblocked: ['Personne débloquée', 'Quand le blocage est levé.', 'À la personne débloquée'],
  followLink: ['Nouveau lien de suivi', 'Quand l\'équipe remplace le lien d\'une demande.', ASKER],
  chatStart: ['Premier contact sur une messagerie', 'Quand la personne démarre la conversation, sur Telegram par exemple.', ASKER],
  phoneBusy: ['Au téléphone, sans réponse', 'Lu à voix haute quand personne ne décroche ou que le support est fermé.', 'À l\'appelant'],
  mailFooter: ['Bas des e-mails', 'Sous chaque e-mail envoyé depuis la boîte de l\'espace.', ASKER],
  thirdParty: ['Bas des e-mails à un tiers', 'Sous les e-mails d\'une conversation avec un fournisseur ou un partenaire.', 'Au tiers'],
  loanReminder: ['Matériel à rendre', 'Avant la date de retour d\'un prêt.', 'À l\'emprunteur'],
  loanLate: ['Matériel en retard', 'Quand la date de retour est passée.', 'À l\'emprunteur'],
  signatureRequest: ['Signature demandée', 'Quand l\'équipe demande une signature.', 'Au signataire'],
  orgInvite: ['Ajout à une organisation', 'Quand un responsable ajoute une personne à son organisation.', 'À la personne ajoutée'],
  orgReport: ['Rapport d\'une organisation', 'Chaque mois, si l\'organisation le reçoit.', 'À l\'organisation'],
  statusConfirm: ['Abonnement à l\'état des services', 'Pour confirmer l\'adresse avant d\'y écrire.', 'À l\'abonné'],
  statusIncident: ['État des services : incident', 'Quand un incident public est ouvert.', 'Aux abonnés'],
  statusUpdate: ['État des services : mise à jour', 'Quand un incident public avance.', 'Aux abonnés'],
  statusResolved: ['État des services : résolu', 'Quand un incident public se termine.', 'Aux abonnés'],
  statusMaintenance: ['État des services : maintenance', 'Quand une maintenance est annoncée, rappelée, commence, finit ou change.', 'Aux abonnés'],
  statusComponent: ['État des services : un service', 'Quand l\'équipe change un état et choisit de prévenir.', 'Aux abonnés'],
  statusManage: ['État des services : mes choix', 'Quand une adresse déjà abonnée demande à s\'abonner.', 'À l\'abonné'],
  'team-ticket_created': ['Nouveau ticket', 'Quand un ticket s\'ouvre.', TEAM],
  'team-member_reply': ['Message du demandeur', 'Quand le demandeur écrit.', TEAM],
  'team-staff_reply': ['Réponse du staff', 'Quand quelqu\'un de l\'équipe répond.', TEAM],
  'team-note': ['Note interne', 'Quand une note est écrite.', TEAM],
  'team-assigned': ['Attribution', 'Quand un ticket est attribué.', TEAM],
  'team-stage': ['Changement de statut', 'Quand le statut change.', TEAM],
  'team-closed': ['Fermeture', 'Quand un ticket se ferme.', TEAM],
  'team-chat_waiting': ['Chat du site', 'Quand un visiteur ouvre un chat depuis le widget.', TEAM],
  'team-sla_breached': ['Objectif SLA dépassé', 'Une fois par ticket et par objectif.', TEAM],
  mention: ['Mention dans une note', 'Quand on cite une personne, un grade ou une équipe avec @.', 'À la personne citée'],
  approvalRequest: ['Accord demandé', 'Quand une validation est demandée par e-mail.', 'À la personne sollicitée'],
  staffDigest: ['Résumé des notifications', 'Chaque jour ou chaque lundi, pour qui l\'a demandé.', TEAM],
  assetExpiry: ['Garanties et contrats', 'Quand une échéance du parc approche.', TEAM],
  scheduledReport: ['Rapport programmé', 'À l\'heure choisie pour chaque rapport.', 'Aux destinataires du rapport'],
  invitation: ['Invitation dans l\'équipe', 'Quand une personne est invitée par e-mail.', 'À la personne invitée'],
  loginLink: ['Lien de connexion', 'Quand une personne demande à se connecter par e-mail.', 'À la personne qui se connecte'],
  passwordReset: ['Mot de passe oublié', 'Quand une personne demande un nouveau mot de passe.', 'À cette personne'],
  verifyEmail: ['Adresse à confirmer', 'Quand une personne ajoute une adresse à son compte.', 'À cette personne'],
};
export const OFF = {
  nobody: 'Personne n\'est prévenu', 'no-way': 'Aucun moyen d\'envoi branché', 'discord-off': 'Serveur Discord non relié', 'stage-off': 'Le demandeur n\'est pas prévenu des changements de statut',
  'resolution-off': 'La résolution avant fermeture est désactivée', 'silence-off': 'La relance des demandeurs est désactivée', 'hours-off': 'Aucun horaire ne prévient quand c\'est fermé', 'faq-off': 'Les réponses proposées sont désactivées', 'rule-off': 'Règle désactivée',
};
export const TRY = {
  demo: 'La démonstration n\'envoie rien.', 'my-discord': 'Ton compte n\'est pas relié à Discord.', 'dm-closed': 'Discord a refusé : tes messages privés sont peut-être fermés.',
  'mail-off': 'L\'e-mail de l\'instance n\'est pas configuré.', 'my-email': 'Ton compte n\'a pas d\'adresse e-mail confirmée.', refused: 'Le serveur d\'e-mail a refusé.',
};
export const MODEL_NAMES = { short: 'Court', formal: 'Avec vouvoiement', details: 'Demande des précisions' };
export const ROLES = { title: 'Titre', body: 'Texte', footer: 'Bas du message' };
// The parts that are neither the title nor the text, or that say more than their role
export const PARTS = {
  'hours.closedNoDate': 'Texte quand la réouverture n\'est pas connue', 'hours.closedBody': 'Texte avec la date de réouverture', 'resolution.autoclose': 'Fermeture sans réponse', 'resolution.link': 'Lien de confirmation', 'survey.link': 'Lien de l\'enquête',
  'blacklisted.reason': 'Raison, si elle est donnée', 'phone.noAnswer': 'Personne ne décroche', 'phone.closed': 'Le support est fermé', 'phone.later': 'Sans messagerie vocale', 'reopen.hint': 'Bas du message, si le ticket peut être rouvert',
  'mention.dm.direct': 'La personne est citée', 'mention.dm.grade': 'Son grade est cité', 'mention.dm.team': 'Son équipe est citée', 'faq.title': 'En-tête', 'subject.timeout': 'Bas du message',
};
export const VARIABLES = {
  id: 'Numéro du ticket', subject: 'Sujet du ticket', guild: 'Nom de l\'espace', when: 'Date de réouverture', days: 'Nombre de jours', max: 'Nombre maximal', warn: 'Heures sans réponse', left: 'Heures restantes', hours: 'Nombre d\'heures',
  url: 'Lien', from: 'Numéro de l\'autre ticket', reason: 'Raison', by: 'Personne qui écrit', name: 'Nom du grade ou de l\'équipe',
};
export const LANGS = [['fr', 'Français'], ['en', 'Anglais'], ['es', 'Espagnol'], ['de', 'Allemand'], ['it', 'Italien'], ['pt', 'Portugais']];
export const langName = l => LANGS.find(x => x[0] === l)?.[1] || l;

// What a text contains that it should not, or lacks: said before saving (the server checks it too)
export const varsOf = s => [...new Set(String(s || '').match(/\{(\w+)\}/g) || [])].map(v => v.slice(1, -1));
export function problemOf(text, { variables, needs = [] }) {
  if (!text) return null;
  const used = varsOf(text), unknown = used.find(v => !variables.includes(v)), lost = needs.find(v => !used.includes(v));
  return unknown ? { unknown } : lost ? { lost } : null;
}
