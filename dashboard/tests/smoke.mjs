// Dashboard smoke test: serves the production build, mocks the API, opens the main pages in
// headless Chromium (dark and light themes) and fails on a console error or a missing title.
// Screenshots go to tests/screenshots/ (uploaded by the CI as an artifact).
//   npm run build && npm run test:smoke
import { chromium, firefox, webkit } from 'playwright-core';
import { preview } from 'vite';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const OUT = path.resolve('tests/screenshots');
// Accessibility audit (axe-core, WCAG 2.2 A/AA): serious and critical violations fail the test
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const A11Y_IMPACTS = new Set(['serious', 'critical']);
mkdirSync(OUT, { recursive: true });

import { now, MOCK, OUTGOING, outgoingSeen, PNG } from './fixtures.mjs';
import { CHECKS } from './a11y-checks.mjs';

// The calls of the pages, not the pages under /reglages/api
const API = u => u.pathname.startsWith('/api/');

// [name, path, text that must be visible, anonymous visitor, desktop only]
const PAGES = [
  ['login', '/login', 'Discord', true],
  ['reset-password', '/reset-password', 'Mot de passe oublié', true],
  ['installation', '/installation', 'Créer le compte du propriétaire', true],
  ['invitation', '/invitation?token=x', 'Rejoindre l\'équipe', true],
  ['dashboard', '/', 'Nouveautés depuis ta dernière visite'],
  ['accueil-a-faire', '/', 'À faire maintenant'], // v15.2
  ['accueil-accords', '/', 'On me demande mon accord'],
  ['accueil-journee', '/', 'Préparer le poste de Paul'], // v21.0
  ['accueil-chiffres-delais', '/?chiffres=delais', 'Résolution, en moyenne'],
  ['accueil-chiffres-activite', '/?chiffres=activite', 'Ouvertures, fermetures'],
  ['accueil-chiffres-heures', '/?chiffres=heures', 'sur les 30 derniers jours'],
  ['accueil-chiffres-priorites', '/?chiffres=priorites', 'Tous les tickets, ouverts et fermés'],
  ['accueil-chiffres-equipe', '/?chiffres=equipe', 'Le plus de tickets fermés'],
  ['tickets', '/tickets', 'Problème de paiement 1'],
  ['ticket', '/tickets/1', 'Voici la capture'],
  ['ticket-taches', '/tickets/1?onglet=travail', 'Rembourser la commande en double', false, true],
  ['ticket-tache-suite', '/tickets/1?onglet=travail', 'Attend la fin de « Rembourser la commande en double »', false, true], // v23.4
  ['taches', '/taches', 'Rembourser la commande en double'], // v23.4
  ['taches-toutes', '/taches?vue=toutes', 'Attend la fin de « Rembourser la commande en double »'],
  ['taches-sans-personne', '/taches?vue=sans-personne&q=hérités', 'Vérifier les droits hérités'],
  // side panel of the ticket view: on a phone it is a drawer behind the « Infos du ticket » button
  ['ticket-enchainements', '/tickets/1?onglet=travail', 'Attendre la fin des tâches', false, true], // v14.7
  ['ticket-validation', '/tickets/1?onglet=travail', 'Rembourser 120 € hors délai', false, true],
  ['ticket-demandeur', '/tickets/1', 'lea.martin@acme.example', false, true], // v15.2; on a phone: behind « Infos » (checked below)
  ['ticket-copies', '/tickets/8', 'adjoint@ext.test', false, true],
  ['ticket-copie-cachee', '/tickets/8', 'Copie cachée (Cci)', false, true], // v12.3
  ['ticket-non-remis', '/tickets/8', 'Ta dernière réponse n\'est pas arrivée à client@ext.test'], // v12.3
  ['ticket-resoudre', '/tickets/1', 'Résoudre', false, true],
  ['ticket-matrice', '/tickets/1', 'Forcer la priorité', false, true],
  ['settings-matrice', '/reglages/sujets?partie=priorite', 'Calculer la priorité'],
  ['settings-horaires', '/settings?tab=horaires', 'Horaires de l\'espace'],
  ['settings-sla-tableau', '/reglages/objectifs-sla', 'Délais par priorité'], // v16.0, v19.0 (its own tab); « Monter la priorité » : états sla-critere et sla-escalade
  ['settings-regles', '/reglages/regles/1?etape=limites', 'Arrêter après cette règle'],
  ['regles-liste', '/settings?tab=regles', 'Brouillon à publier'], // v16.0: the list, one page per rule
  ['regle-statut', '/reglages/regles/2', 'En attente'], // the statuses of the space, in the sentence and the form
  ['regle-nouvelle', '/reglages/regles/nouvelle', 'Nouvelle règle'],
  ['regle-essai', '/reglages/regles/1?onglet=essai', 'Simuler sur les 50 derniers tickets'],
  ['regle-versions', '/reglages/regles/1?onglet=versions', 'Versions publiées'],
  ['settings-regles-temps', '/reglages/regles/2', 'en heures ouvrées'],
  ['settings-regles-groupes', '/reglages/regles/1?etape=si', 'Ajouter un groupe'],
  ['settings-regles-sinon', '/reglages/regles/1', 'Pas VIP : file habituelle'],
  ['settings-regles-webhook', '/reglages/regles/3', 'Nouvelle adresse'],
  ['settings-regles-parallele', '/reglages/regles/4?etape=actions:0', 'La suite commence quand toutes les branches sont finies.'], // v14.7
  ['settings-regles-tiers', '/reglages/regles/3?etape=actions:1', 'Le demandeur ne voit pas cet e-mail'], // v14.4
  ['settings-notifications', '/reglages/notifications?partie=textes', 'Ouvrir les messages envoyés'],
  ['reglages-acces-deux', '/reglages/acces?partie=double', 'La double authentification n\'est pas exigée'], // v22.0
  ['reglages-bienvenue', '/reglages/general?partie=messages', 'Tous les messages envoyés'],
  ['reglages-messages', '/reglages/messages-envoyes', 'Un texte contient une variable inconnue'], // v22.1
  ['reglages-messages-bienvenue', '/reglages/messages-envoyes/welcome', 'Merci, on lit ta demande.'],
  ['reglages-messages-sujet', '/reglages/messages-envoyes/closed?langue=en', 'Thank you.'],
  ['reglages-messages-compte', '/reglages/messages-envoyes/invitation', 'Son texte est écrit dans Datick'],
  ['reglages-couleurs', '/reglages/general?partie=couleurs', 'Couleurs des messages'],
  ['reglages-journaux', '/reglages/salons?partie=journaux', 'Un salon choisi n\'existe plus sur Discord'],
  ['reglages-boutons', '/reglages/salons?partie=boutons', 'Les actions de tous les jours, le reste dans « Plus »'], // v23.0
  ['reglages-relances', '/reglages/fonctions?partie=relances', 'L\'avertissement partirait après la fermeture'],
  ['reglages-inactivite', '/reglages/tickets?partie=inactivite', 'Inactivité et limites'],
  ['reglages-notification', '/reglages/notifications?partie=assigned', 'Personne ne peut la couper dans son profil'],
  ['settings-slack-teams', '/reglages/messageries?branchement=slack&etape=bouton', 'Interactivity → Request URL'],
  ['organisations', '/organisations/1', 'Domaines d\'adresse e-mail'],
  ['organisation-contacts', '/organisations/1?onglet=contacts', 'Paul Martin'], // v15.1
  ['organisation-portail', '/organisations/1?onglet=portail', 'Tel que le client le voit'], // v20.1
  ['organisation-apercu', '/organisations/1', 'Personnes clés chez le client'],
  ['organisation-activite', '/organisations/1?onglet=activite', 'Organisation enregistrée'],
  ['probleme-tickets', '/problemes/1?onglet=tickets', '#1 '],
  ['probleme-activite', '/problemes/1?onglet=activite', 'Problème modifié'],
  ['reglages-modules', '/reglages/fonctions?partie=modules', 'Appliqué tout de suite'],
  ['settings-catalogue', '/settings?tab=catalogue', 'Demander du matériel'], // its form: checked once open, in « dark »
  ['settings-workflow', '/reglages/workflow', 'Choisis un statut ou une transition pour voir ses réglages et les changer.'],
  ['settings-workflow-statut', '/reglages/workflow?statut=s_1', 'Vu par le demandeur comme'], // v18.4
  ['settings-workflow-brouillon', '/reglages/workflow', 'Abandonner le brouillon'],
  ['settings-workflow-simulation', '/reglages/workflow', 'Simuler sur un ticket'],
  ['settings-recurrents', '/reglages/catalogue?vue=recurrents', 'Prochaine ouverture'],
  ['recurrent', '/reglages/recurrents/1', 'Attendre que le précédent soit fermé'], // v16.4
  ['recurrent-nouveau', '/reglages/recurrents/nouveau', 'Créer la récurrence'],
  ['settings-modeles-taches', '/reglages/catalogue?vue=taches', 'Nouveau modèle de tâches'],
  ['modele-taches', '/reglages/modeles-taches/1', 'À faire sous (jours)'], // v16.4
  ['planning', '/planning', 'Préparer le poste de Léa'],
  ['planning-commun', '/planning', 'Astreinte du soir'],
  ['planning-jour', '/planning?vue=jour', 'Préparer le poste de Léa'], // v16.0
  ['planning-mois', '/planning?vue=mois', 'Planning'],
  ['planning-communs-gestion', '/planning', 'Plannings communs'],
  // v22.3: one line per person, the shared plannings and their record
  ['planning-personnes', '/planning?vue=personnes&de=shared:1', 'Lina'],
  ['planning-communs', '/planning/communs', 'Accueil du siège'],
  ['planning-communs-nouveau', '/planning/communs/nouveau', 'Nouveau planning commun'],
  ['planning-fiche', '/planning/communs/1', 'Heures à couvrir'],
  ['planning-fiche-repetitions', '/planning/communs/1?onglet=repetitions', 'Chaque semaine, prochaine fois :'],
  ['planning-fiche-semaines', '/planning/communs/1?onglet=semaines', 'Semaine normale'],
  ['planning-fiche-semaine-modifier', '/planning/communs/1?onglet=semaines&semaine=1&geste=modifier', 'Nom de la semaine type'],
  ['planning-fiche-historique', '/planning/communs/1?onglet=historique', 'Semaine type appliquée'],
  ['adresse-inconnue', '/zz-inconnue', 'Page introuvable'], // v21.5.1
  ['couts', '/couts', 'Acme'],
  ['couts-sans-taux', '/couts?par=user', '2 h sans taux, comptées à zéro'], // v21.4
  ['couts-taux', '/couts/taux', 'Taux horaire de l\'espace'],
  ['couts-taux-personnes', '/couts/taux?personne=2', 'Passe avant tous les autres'],
  ['couts-ticket', '/couts/tickets/1', 'Équipe du ticket'],
  ['tableaux', '/tableaux', 'Ouverts sans attribution'],
  ['tableaux-tous', '/tableaux/tous', 'Vue de la direction'], // v21.4
  ['tableaux-modeles', '/tableaux/modeles', 'Suivi d\'une équipe'],
  ['tableaux-modifier', '/tableaux/1/modifier', 'Chacun y voit ses propres chiffres'],
  ['tableaux-nouveau', '/tableaux/nouveau?modele=equipe', 'Un choix fait ici remplace celui de chaque bloc.'],
  ['tableaux-ecrans', '/tableaux/ecrans', 'Mur de l\'accueil'],
  ['tableaux-ecran', '/tableaux/ecrans/5', '2 vues, 30 s chacune'],
  ['noc-ecran', '/noc?ecran=5', 'Vue 1 sur 2'],
  ['problemes', '/problemes/1?onglet=taches', 'Commander 50 licences de plus'],
  ['changements', '/changements/1', 'Ta validation est demandée'],
  ['ticket-changement', '/tickets/1?onglet=liens', 'Migration de la base de données', false, true],
  ['ticket-probleme', '/tickets/1?onglet=liens', 'Se reconnecter sur vpn2.example.com', false, true],
  ['ticket-cout', '/tickets/1?onglet=travail', 'Remboursement des frais de port', false, true],
  ['ticket-pj-restreinte', '/tickets/1', 'Pièce jointe restreinte', false, true],
  ['champs-acces', '/reglages/champs/2', 'Qui peut le modifier (parmi ceux qui le voient)'],
  ['ticket-sla', '/tickets/1', 'Historique SLA', false, true], // v12 (ROADMAP 2.3)
  ['tickets-colonnes', '/tickets', 'Organisation', false, true],
  ['espace-taches', '/espace/123456789012345678/1', 'Rembourser la commande'],
  ['equipes-ola', '/equipe?tab=equipes', 'Délai interne (OLA)'],
  ['ticket-resolu', '/tickets/8', 'Accès rétabli sur le partage Compta', false, true],
  ['settings', '/settings', 'Réglages'],
  ['reglages-recherche', '/reglages/equipe', 'Rechercher un réglage'],
  ['reglages-mise-en-route', '/reglages/mise-en-route', 'Sauvegarde planifiée hors du serveur'],
  ['reglages-page-outils', '/reglages/general', 'Historique de cette page'],
  ['cles-api-rotation', '/reglages/api/1', 'Ancienne clé acceptée jusqu'],
  ['cle-api-nouvelle', '/reglages/api/nouvelle', 'Ce que cette clé pourra faire'], // v16.5
  ['tag-fiche', '/reglages/tags/2', 'Fusionner avec un autre tag'], // v16.5
  ['cles-api-flux', '/reglages/api', 'Flux OData'], // v14.5
  ['cles-api-adresses', '/reglages/api/1', '203.0.113.0/24'], // v14.6
  ['cles-api-comptes-service', '/reglages/api?vue=comptes', 'La personne responsable ne fait plus partie du staff'],
  ['settings-salons', '/reglages/salons?partie=stats', 'Statistiques publiques'],
  ['settings-tickets', '/reglages/salons?partie=forme', 'Tickets sur Discord'],
  ['settings-retention', '/reglages/cloture?partie=retention', 'Tickets fermés : rétention et archives'], // v23.5: leads to « Données personnelles »
  ['settings-statuts', '/reglages/tickets?partie=statuts', 'Attente fournisseur'],
  ['settings-categories', '/reglages/sujets?partie=sujets', 'Remboursement'],
  ['kanban-statuts', '/kanban', 'Attente fournisseur'],
  ['equipes', '/equipe?tab=equipes', 'Reçoit les tickets des sujets'],
  ['competences', '/equipe?tab=competences', "Compétences de l'espace"],
  ['parc', '/parc/1?onglet=activite', 'Création'], // v15.3: the history is a tab
  ['parc-a-traiter', '/parc?vue=a-traiter', 'Réparations qui traînent'], // v19.4
  ['parc-a-traiter-sujet', '/parc?vue=a-traiter&quoi=warranty', 'Voir la suite'],
  ['parc-mis-de-cote', '/parc?vue=a-traiter&quoi=cote', 'Signaler de nouveau'],
  ['parc-reparation', '/parc/3', 'Retour de réparation'],
  ['parc-sorti', '/parc/4', 'Remettre dans le parc'],
  ['parc-licences', '/parc?vue=licences', 'Antivirus'],
  ['parc-contrats', '/parc?vue=licences&quoi=contrats', 'Globex'],
  ['contrats', '/contrats', 'Interventions'], // v23.4
  ['contrats-bientot-finis', '/contrats?vue=bientot-finis', 'Bientôt fini'],
  ['contrats-fiche', '/contrats/1', 'À ce rythme, il sera épuisé vers le'],
  ['contrats-fiche-tickets', '/contrats/1?onglet=tickets', '3 autre(s) ticket(s) comptent dans ce contrat'],
  ['contrats-fiche-historique', '/contrats/1?onglet=historique', 'Alerte envoyée : 90 % consommés'],
  ['contrats-fiche-a-venir', '/contrats/5', 'rien n\'est encore décompté'],
  ['contrats-nouveau', '/contrats/nouveau?organisation=1', 'Ce que dit ce contrat'],
  ['parc-types', '/parc?vue=types', 'Types prêts'],
  ['parc-relations', '/parc/1?onglet=relations', 'BASE-PAIE'],
  ['parc-tickets', '/parc/1?onglet=tickets', 'Écran noir au démarrage'],
  ['parc-vue-csv', '/parc?vue=csv', 'Exporter le parc (CSV)'],
  ['modeles', '/modeles', 'Partir d\'un exemple'], // v20
  ['modeles-page', '/modeles/1', 'Ticket pour l\'essai'],
  ['ticket-historique', '/tickets/1?onglet=historique', 'Changement de statut'],
  ['ticket-tiers', '/tickets/1?onglet=tiers', 'Le demandeur ne voit rien de ces échanges.'], // v14.3
  ['analytics-prevision', '/analytics?tab=forecast', 'Jour le plus chargé'],
  ['parc-releve', '/parc/1', 'Latitude 5450'], // v14.8
  ['parc-pret', '/parc/1?onglet=prets', 'Chargeur et sacoche'], // v14.2
  ['changement-periode', '/changements/1', 'Créneau dans une période bloquée : Clôture comptable'],
  ['parc-licence', '/parc/1?onglet=garantie', '2 utilisé(s) sur 5'],
  ['parc-echeances', '/parc', '3/2 sièges'],
  ['mises-en-production', '/mises-en-production/1', 'Points à vérifier'],
  ['mises-en-production-points', '/mises-en-production/1', 'Sauvegarde vérifiée'], // v15.4: the points of each stage
  ['mises-en-production-changements', '/mises-en-production/1?onglet=changements', 'Migration de la base', false, true],
  ['mises-en-production-plan', '/mises-en-production/1?onglet=plan', 'Restaurer la sauvegarde'],
  ['mises-en-production-activite', '/mises-en-production/1?onglet=activite', 'Étape de mise en production'],
  ['comite', '/comite/1', 'Décision du comité :'],
  ['file-equipe', '/queue', 'Équipe Paiements'],
  ['settings-sauvegarde', '/reglages/import', 'Importer depuis un autre bot'],
  ['donnees-etat', '/reglages/etat-donnees', 'La dernière sauvegarde ne s\'ouvre pas'], // v20.4
  ['donnees-imports', '/reglages/import?etape=historique', '540 ajouté(s)'],
  ['donnees-destination', '/reglages/sauvegarde?etape=destination', 'Tester la destination'],
  ['donnees-horaire', '/reglages/sauvegarde?etape=horaire', 'Relire l\'archive une fois par mois'],
  ['donnees-essai', '/reglages/sauvegarde?etape=essai', 'Vérifier la dernière sauvegarde'],
  ['settings-import-outil', '/reglages/import', 'Importer depuis un autre outil'],
  ['settings-sauvegarde-espace', '/settings?tab=sauvegarde', 'Télécharger la sauvegarde'],
  ['kanban-lignes', '/kanban?groupe=stage&lignes=assignee', 'Afficher la suite (10)'], // v22.4
  ['kanban-lignes-cartes', '/kanban?groupe=stage&lignes=assignee&cartes=subject,team,organization,tags,last,since&repli=waiting&plis=2', 'Litige'],
  ['kanban-replie', '/kanban?groupe=stage&repli=waiting,closed', 'Attente fournisseur'],
  ['objets-a-traiter', '/objets?vue=a-traiter', 'Champ obligatoire vide'],
  ['objets-a-traiter-sujet', '/objets?vue=a-traiter&quoi=1-date-livree_le', 'Voir la suite'],
  ['objets-importer', '/objets?type=1&vue=importer', 'Télécharger un modèle'],
  ['settings-objets-type', '/reglages/objets/1', 'Ce qui sera signalé'],
  ['settings-objets-nouveau', '/reglages/objets/nouveau', 'Nom, au singulier'],
  ['objets', '/objets/1', 'CMD-1042'], // v13
  ['objets-liste', '/objets', 'CMD-1043'], // v15.3
  ['objets-activite', '/objets/1?onglet=activite', 'Création'],
  ['objets-cite', '/objets/1?onglet=lies', 'CMD-1043'],
  ['settings-objets', '/reglages/objets', 'Réservé à'],
  ['settings-espace-client', '/reglages/espace-client', 'Le lien par e-mail ne partira pas'], // v20.1
  ['settings-apparence-clients', '/reglages/apparence-clients', 'Tel que le client le voit'],
  ['settings-accueil-clients', '/reglages/accueil-clients', 'Ajouter un bloc'], // v14
  ['pages-clients', '/reglages/pages-clients?page=approval', 'Ton accord permet à l\'équipe d\'avancer'], // v22.5
  ['pages-clients-signature', '/reglages/pages-clients?page=signature', 'Garantie de deux ans.'],
  ['pages-clients-solution', '/reglages/pages-clients?page=solution', 'ferme la demande'],
  ['pages-clients-suivi', '/reglages/pages-clients?page=follow', 'Chaque réponse t\'arrive aussi par e-mail'],
  ['pages-clients-enquete', '/reglages/pages-clients?page=survey', 'Donner une note de 1 à 5'],
  ['pages-clients-secret', '/reglages/pages-clients?page=secret', 'il s\'affiche une seule fois'],
  ['pages-clients-invite', '/reglages/pages-clients?page=guest', 'Imprimante en panne'],
  ['pages-clients-invitation', '/reglages/pages-clients?page=invitation', 'Créer ton compte pour alex@example.com'],
  ['pages-clients-formulaire', '/reglages/pages-clients?page=form', 'Aucun compte n\'est créé'],
  ['pages-clients-mot-de-passe', '/reglages/pages-clients?page=password', 'Donner l\'adresse e-mail'],
  ['pages-clients-expire', '/reglages/pages-clients?page=signature&etat=expired', 'Ce lien a expiré'],
  ['pages-clients-secret-utilise', '/reglages/pages-clients?page=secret&etat=used', 'le secret doit être changé'],
  ['appels', '/appels', '+33611110003'], // v13
  ['appels-fiche', '/appels/3', 'Autres appels du même numéro'], // v21.3
  ['appels-fiche-ticket', '/appels/12', '#8 Commande 1287'],
  ['settings-telephonie', '/reglages/telephonie?etape=service', 'Ouvrir un ticket pour un appel manqué'],
  ['settings-essai', '/reglages/essai', 'Aussi modifié dans l\'espace réel'], // v13
  ['settings-integrations', '/settings?tab=integrations', 'Tickets par e-mail'],
  ['settings-widget', '/reglages/widget?etape=code', 'Voir le formulaire'],
  ['settings-adresses', '/settings?tab=integrations&etape=adresses', 'Autres adresses'],
  ['settings-signature', '/settings?tab=integrations&etape=signature', 'datick2612ab12._domainkey.example.com'], // v12.4
  ['analytics', '/analytics', 'Qui porte la charge'], // v19.1: the gallery
  ['analytics-volume', '/analytics?tab=volume', 'Répartition horaire'],
  ['analytics-periode-seule', '/analytics?days=90', 'Répartition horaire'], // the address of before, without a report
  ['analytics-hebdo', '/analytics?tab=weekly', 'Classement du staff'],
  ['analytics-mensuel', '/analytics?tab=monthly', 'Sujets les plus fréquents'],
  ['analytics-envois', '/analytics?tab=sendings', 'Adresse refusée par le serveur d\'e-mail'],
  ['programme', '/analytics/programmes/1', 'L\'e-mail, s\'il partait maintenant'],
  ['programme-nouveau', '/analytics/programmes/nouveau?modele=delais', 'Rien ne part avant l\'enregistrement.'],
  ['programme-mensuel', '/analytics/programmes/nouveau?modele=direction', 'Le mois écoulé, en PDF'],
  ['analytics-garde', '/analytics?tab=builder&saved=1&rows=organization&measures=opened,ttrMetPct&days=90', 'Délais des clients'],
  ['analytics-qualite', '/analytics?tab=quality', 'Temps de première réponse'], // v16.0: the ten addresses
  ['analytics-staff', '/analytics?tab=staff', 'Depuis le début'],
  ['analytics-temps', '/analytics?tab=time', 'Tickets les plus longs'],
  ['analytics-comparaison', '/analytics?tab=compare', 'Tickets reçus'],
  ['analytics-reouvertures', '/analytics?tab=reopens', 'Taux de réouverture'],
  ['analytics-rapports', '/analytics?tab=reports', 'Sans équipe'],
  ['analytics-sla-conformite', '/analytics?tab=sla', 'Conformité SLA'], // v12 (ROADMAP 2.3)
  ['analytics-programmes', '/analytics?tab=scheduled', 'Hebdo direction'],
  ['analytics-constructeur', '/analytics?tab=builder', 'Période précédente :'], // v12 (ROADMAP 3.7)
  ['noc', '/noc', 'Panne de la messagerie'], // v12 (ROADMAP 3.7)
  ['analytics-enquete', '/analytics?tab=survey', 'taux de réponse 65 %'],
  // v22.2: the survey, the answers and the low ratings have their page; the settings lead there
  ['settings-enquete', '/reglages/cloture?partie=enquete', 'Régler l\'enquête'],
  ['satisfaction', '/satisfaction', '2 note(s) basse(s) sans personne'],
  ['satisfaction-enquete', '/satisfaction/enquete', 'Ajouter une question'],
  ['satisfaction-modeles', '/satisfaction/enquete?partie=modeles', 'Recommandation (NPS)'],
  ['satisfaction-versions', '/satisfaction/enquete?partie=versions', 'Avant l\'historique'],
  ['satisfaction-reponses', '/satisfaction/reponses', 'Facture de mars'],
  ['satisfaction-basses', '/satisfaction/a-traiter?etat=attente', 'Clé de licence'],
  ['satisfaction-reponse', '/satisfaction/reponses/1', 'Suivi de cette note basse'],
  
  ['settings-types', '/reglages/sujets?partie=types', 'Nom des incidents'],
  ['audit', '/audit', "Journal d'activité"],
  ['audit-integrite', '/audit?tab=integrity', 'Lignes modifiées hors de Datick'],
  ['audit-redemarrer', '/audit?tab=integrity', 'Redémarrer la chaîne'],
  ['equipe', '/equipe', 'Nouvel arrivant'],
  ['personne', '/reglages/equipe/2', 'Compétences et langues'], // v16.3
  ['personne-droits', '/reglages/equipe/2?onglet=droits', 'Ce que cette personne peut faire'],
  // v20.2: the team at a glance, its absences, what was changed; a group of « Accès par tag »
  ['equipe-ensemble', '/reglages/equipe?tab=ensemble', 'À regarder'], ['equipe-absences', '/reglages/equipe?tab=absences', 'Absences planifiées'], ['equipe-historique', '/reglages/equipe?tab=historique', 'Permissions du grade changées'],
  ['personne-historique', '/reglages/equipe/2?onglet=historique', 'Grade donné'], ['roles-groupe', '/reglages/roles/1', 'Qui verra quoi'], ['roles-nouveau', '/reglages/roles/nouveau', 'Nom du groupe'],
  ['personne-activite', '/reglages/equipe/2?onglet=activite', 'Derniers tickets fermés'],
  ['grade-page', '/reglages/grades/2', 'Droits sensibles'],
  ['grade-nouveau', '/reglages/grades/nouveau', 'Partir d\'un modèle'],
  ['activite', '/activite?vue=avis', 'Très rapide, merci'],
  ['activite-evolution', '/activite', 'Réponses envoyées par semaine'], // v21.0
  ['activite-jours', '/activite?vue=jours', 'Réponses et notes internes écrites chaque jour'],
  ['activite-tickets', '/activite?vue=tickets&periode=month', 'Commande 1287'],
  ['incidents', '/incidents', '7 membre(s) touché(s)'],
  // v12 (ROADMAP 3.2): state, scope, follow-up (update, linked tickets, timeline), ticket view
  ['incidents-etat', '/incidents', 'Cause identifiée'],
  ['incidents-diffuser', '/incidents?incident=1', 'Diffuser une mise à jour'],
  ['incidents-chronologie', '/incidents?incident=1', 'Le prestataire a trouvé la cause'],
  ['incidents-roles', '/incidents/1', 'Suivi écrit'], // v15.4
  ['incidents-annonce', '/incidents/1?onglet=annonce', 'Ce qui est touché'],
  ['incidents-page-de-statut', '/incidents?vue=page-de-statut', 'Page de statut publique'],
  ['page-de-statut-maintenances', '/incidents?vue=page-de-statut&partie=maintenances', 'Planifier une maintenance'], // v23.3
  ['page-de-statut-apercu', '/incidents?vue=page-de-statut&partie=page', 'Titre de la page'],
  ['page-de-statut-abonnes', '/incidents?vue=page-de-statut&partie=abonnes', 'Derniers envois'],
  ['page-de-statut-historique', '/incidents?vue=page-de-statut&partie=historique', 'par la maintenance'],
  ['incidents-suivi-resolu', '/incidents/2?onglet=suivi', 'Acheter un routeur de secours'],
  ['incidents-tickets-lies', '/incidents/1?onglet=tickets', 'Lier les tickets ouverts concernés'],
  ['incidents-revue', '/incidents?incident=2', 'Aucun matériel de secours sur place.'], // v14.8
  // v19.5: the services together, and each record read as a way
  ['services-ensemble', '/services', 'Ce qui attend une action'],
  ['services-moi', '/services?filtre=moi', 'Ton avis est attendu'],
  ['services-modeles', '/services?vue=modeles', 'Analyse des causes'],
  ['services-historique', '/services?vue=historique', 'Plan de déploiement'],
  ['incidents-etape', '/incidents/1', 'Appliquer le correctif'],
  ['incidents-liens', '/incidents/1', 'Remplacement du pare-feu'],
  ['incidents-activite', '/incidents/1?onglet=activite', 'Mise à jour diffusée'],
  ['probleme-etape', '/problemes/1', 'Préparer la correction'],
  ['comite-etape', '/comite/1', '1 changement(s) attendent la décision du comité.'],
  ['mises-en-production-etape', '/mises-en-production/1', '1 point(s) restent à vérifier avant la suite.'],
  ['ticket-incident', '/tickets/1?onglet=liens', 'retour prévu vers 15 h', false, true],
  // v12 (ROADMAP 3.4): notification centre (history, grouped by ticket)
  ['notifications', '/notifications', 'Les notifications sont gardées 90 jours.'],
  ['notifications-reglages', '/notifications?onglet=reglages&volet=calme', 'Heures calmes, chaque jour'],
  ['notifications-historique', '/notifications', 'tu peux confirmer le remboursement'],
  ['notifications-sans-ticket', '/notifications', 'Article à relire : Rembourser une commande'],
  ['acces-invites', '/acces-invites', 'Maître Dupont'],
  ['sante', '/sante', 'Gérer les rôles'],
  ['invite', '/invite', 'Litige commande', true],
  ['profils', '/profils', 'Une fiche par personne'],
  ['profil', '/profils/200000000000000005', 'Déjà remboursé deux fois'],
  ['profil-discussion', '/profils/200000000000000005?onglet=discussion', 'Noté, merci.'], // v15.3
  ['profil-tickets', '/profils/200000000000000005?onglet=tickets', 'Facture introuvable'],
  ['profil-materiel', '/profils/200000000000000005?onglet=materiel', 'PC-COMPTA-07'],
  ['profil-objets', '/profils/200000000000000005?onglet=objets', 'CMD-1042'],
  ['profil-espace', '/profils/200000000000000005?onglet=espace', 'Avec son compte Discord'], // v20.1
  ['profil-doublon', '/profils/200000000000000005', 'Une autre fiche semble être la même personne :'],
  ['clients', '/clients', 'Organisations sans responsable'],
  ['profil-activite', '/profils/200000000000000005?onglet=activite', 'Contact modifié'],
  ['procedures', '/procedures', 'Nouvelle procédure'],
  ['procedure', '/procedures/1', 'Procédure active'], // v16.4
  ['patchnotes', '/patchnotes', 'Patchnotes'],
  ['profile', '/profile', 'Presque plus de codes de secours'], // v21.2: one part at a time, each with its address
  ['profil-identite', '/reglages/profil?partie=identite', 'Couleur de bannière'],
  ['profil-securite', '/reglages/profil?partie=securite', 'codes de secours restants : 2'],
  ['profil-connexion', '/reglages/profil?partie=securite&volet=connexion', 'Dernière utilisation'],
  ['profil-2fa', '/reglages/profil?partie=securite&volet=2fa', 'Nouveaux codes de secours'],
  ['profil-sessions', '/reglages/profil?partie=securite&volet=sessions', 'Session actuelle'],
  ['profil-notifications', '/reglages/profil?partie=notifications', 'n\'arrive pas par'],
  ['profil-evenement', '/reglages/profil?partie=notifications&volet=evenements&evenement=assigned', 'Aucun de tes navigateurs n\'est activé dans cet espace.'],
  ['profil-absences', '/reglages/profil?partie=absences', 'Mode vacances'],
  ['profil-dates', '/reglages/profil?partie=affichage', 'Dates et heures'], // v12 (ROADMAP 3.6)
  ['docs-api', '/docs-api', 'Corps de la requête'],
  ['roles', '/roles', 'Comptabilité'],
  ['instance', '/instance/overview', "Vue d'ensemble"],
  ['instance-serveurs', '/instance/guilds', 'Filiale Nord'], // v21.5: what waits first; the owner is on the page of the space
  ['instance-espace', '/instance/guilds/123456789012345678', 'Daryu'],
  ['instance-espace-attend', '/instance/guilds/223456789012345678', 'Cet espace n\'a aucun fondateur'],
  ['instance-espace-fondateurs', '/instance/guilds/123456789012345678?onglet=fondateurs', 'Claire'],
  ['instance-espace-discord', '/instance/guilds/123456789012345678?onglet=discord', 'Pour confirmer, recopie le nom de l\'espace'],
  ['instance-espace-donnees', '/instance/guilds/123456789012345678?onglet=donnees', 'Restaurer une sauvegarde'],
  ['instance-espace-journal', '/instance/guilds/123456789012345678?onglet=journal', 'Daryu'],
  ['instance-erreur', '/instance/errors/4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e', 'Marquer comme traitée'],
  ['instance-blocages', '/instance/blocked', 'Aucune adresse bloquée'],
  ['instance-extensions', '/instance/extensions', 'Le matériel du demandeur'], // v14.6
  ['instance-sante', '/instance/health', 'Mettre à jour'],
  ['instance-discord', '/instance/health', 'Serveurs Discord'],
  ['instance-sauvegardes', '/instance/health?partie=sauvegardes', 'Essai de restauration'],
  ['instance-services', '/instance/health?partie=services', 'Stockage des fichiers'],
  ['instance-taches', '/instance/health?partie=taches', 'backup-watch'],
  ['tous-mes-espaces', '/tous-mes-espaces', 'Panne VPN siège'],
  ['instance-connexion', '/instance/login', 'Refusé au dernier essai'],
  ['instance-connexion-google', '/instance/login?moyen=google', 'Adresse de retour à déclarer'],
  ['instance-boites-email', '/instance/login?moyen=boites', 'Enregistrer les applications e-mail'],
  ['instance-annuaire', '/instance/login?moyen=annuaire', 'Annuaire LDAP / Active Directory'],
  ['instance-saml', '/instance/login?moyen=saml', 'SAML 2.0'],
  ['instance-scim', '/instance/login?moyen=scim', 'Adresse SCIM (Tenant URL)'],
  ['instance-sso-obligatoire', '/instance/login?moyen=organisations', 'Comptes de secours'],
  ['email-oauth', '/settings?tab=integrations&etape=cles', 'Identifiant et mot de passe'],
  ['email-webhook', '/settings?tab=integrations&etape=arrivee', 'Adresse de réception, à coller chez'],
  ['email-apparence', '/settings?tab=integrations&etape=apparence', 'Mettre en forme aux couleurs de l\'espace (nom, logo et couleur de l\'espace membre)'],
  ['email-quarantaine', '/settings?tab=integrations&etape=quarantaine', 'Gagnez un voyage'],
  ['profil-signature', '/reglages/profil?partie=identite', 'Enregistrer la signature'],
  ['login-fournisseurs', '/login', 'Continuer avec', true],
  ['confidentialite', '/confidentialite', 'Données enregistrées', true],
  ['validation', '/validation#abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', 'Geste commercial de 50 €', true],
  ['solution', '/solution#123456789012345678.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', 'Le remboursement de 50 €', true],
  ['secret', '/secret#sec_123456789012345678_' + 'a1'.repeat(32), 'Accès VPN', true], // v12 (ROADMAP 4.10)
  ['ticket-secrets', '/tickets/1', 'Mot de passe du routeur', false, true], // on a phone: behind « Infos » (checked below)
  ['ticket-ia', '/tickets/1', 'Résumer le ticket', false, true], // v12 (ROADMAP 5.1); on a phone: behind « Infos » (checked below)
  ['ticket-traduction', '/tickets/1', 'Traduction affichée sous le message'], // v12.4
  ['settings-ia', '/reglages/ia', 'Consignes de rédaction (facultatif)'],
  ['settings-ia-traduction', '/reglages/ia', 'Traduire automatiquement les messages reçus'],
  ['instance-ia', '/instance/health?partie=services', 'Les demandes sont facturées'],
  ['espace-login', '/espace', 'Recevoir un lien de connexion', true],
  ['espace', '/espace', 'Ancienne commande'],
  ['espace-accueil', '/espace?guild=123456789012345678', 'Paiements par carte ralentis'], // v14
  ['espace-tickets', '/espace/tickets', 'Ancienne commande'],
  ['espace-organisation', '/espace', 'Imprimante du 2e étage'],
  ['espace-ticket', '/espace/123456789012345678/1', 'Colis renvoyé'],
  ['espace-fichiers', '/espace/123456789012345678/1', 'facture-1287.pdf'],
  ['espace-etapes', '/espace/123456789012345678/1', 'Une solution est proposée : confirme-la'], // v15.5
  ['espace-a-faire', '/espace/tickets', 'Achat d\'un portable à 900 €'], // v15.5
  ['espace-solution', '/espace/123456789012345678/1', 'Paiement validé de notre côté'],
  ['espace-aide', '/espace/aide', 'Comment changer mon mot de passe'],
  ['espace-mes-donnees', '/espace/mes-donnees', 'Le fichier est joint à ton ticket.'], // v23.5
  ['espace-mon-organisation', '/espace/organisation', 'Forfait annuel 40 h'],
  // v12 (ROADMAP 3.5): the delegated administrator manages the organisation's contacts
  ['espace-org-tickets', '/espace/organisation?onglet=tickets', 'Accès au dossier partagé'], // v20.1
  ['espace-org-contrats', '/espace/organisation?onglet=contrats', 'Il reste 27.5 h'],
  ['espace-org-parc', '/espace/organisation?onglet=parc', '2e étage'],
  ['espace-admin-contacts', '/espace/organisation?onglet=contacts', 'julie@acme.example'],
  ['espace-admin-ajout', '/espace/organisation?onglet=contacts', 'Le prévenir par e-mail'],
  ['signature', '/signature#abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', 'Serveur installé, sauvegardes vérifiées', true],
  ['espace-nouveau', '/espace/nouveau', 'Signaler une panne'],
  ['espace-nouveau-etiquette', '/espace/nouveau?guild=123456789012345678&element=AbCdEfGh23456789', 'IMP-2E · Imprimante'], // v12.4
  ['formulaire-public', '/formulaire/123456789012345678/arrivee', 'Dis-nous qui arrive', true], // v14
  ['suivi-lien', '/suivi/123456789012345678/1', 'Tu suis cette demande par ton lien personnel', true], // v14.9
  ['ticket-whatsapp', '/tickets/9', 'Envoyer un modèle WhatsApp'],
  ['formulaire-inconnu', '/formulaire/123456789012345678/rien', 'Ce formulaire n\'est pas disponible', true],
  ['aide-publique', '/aide/123456789012345678', 'Comment suivre ma livraison', true],
  ['aide-article', '/aide/123456789012345678/3', 'dès l\'envoi du colis', true],
  ['registre-rgpd', '/reglages/registre', 'Registre des traitements (RGPD)'], // v16.5: its own page
  // v15.5: the knowledge base has its list, its tabs, the page of an article and that of its editor
  ['faq', '/faq', 'Réinitialiser la double authentification'],
  ['faq-reglages', '/faq?onglet=reglages', 'Base de connaissances publique'],
  ['faq-arborescence', '/faq?onglet=arborescence', 'Suivi du colis'],
  ['faq-article', '/faq/3', 'Le lien expire au bout de 30 jours.'],
  ['faq-versions', '/faq/3?onglet=versions', '11 ligne(s) ajoutée(s)'],
  ['faq-avis', '/faq/3?onglet=avis', 'Il manque le lien vers le transporteur'],
  ['faq-traductions', '/faq/3?onglet=traductions', 'Écrire la traduction :'],
  ['faq-proposition', '/faq/9', 'Les lecteurs voient encore le texte publié.'],
  ['faq-editeur', '/faq/3/modifier', 'Titre, comme la question d\'un lecteur'],
  ['faq-nouveau', '/faq/nouveau', 'Enregistrer en brouillon'],
  ['boite', '/boite', 'Non pris'],
  ['veille-ovh', '/veille-ovh', 'KS-A'],
  ['faq-modeles', '/faq?onglet=modeles', 'Problème connu'], // v19.3
  ['faq-modele', '/faq/nouveau?modele=pas-a-pas', 'Un passage du modèle reste à écrire.'],
  ['faq-brouillon', '/faq/5', 'Les lecteurs voient toujours le texte publié.'],
  ['faq-traiter', '/faq?onglet=a-traiter&quoi=brouillons', 'Brouillon de Léa'],
  ['faq-retours', '/faq?onglet=lecteurs', 'Il manque le lien vers le transporteur'],
  // v12 (ROADMAP 3.1): validation before publication, review, an article from a ticket
  ['faq-validation', '/faq?onglet=a-traiter', 'Modification proposée par Marc'],
  ['faq-relecture', '/faq?onglet=a-traiter', 'Marquer comme relu'],
  ['faq-validation-reglage', '/faq?onglet=reglages', 'Validation avant publication'],
  ['ticket-article', '/tickets/8', 'Créer un article depuis ce ticket', false, true],
  ['aide-avis', '/aide/123456789012345678/3', 'Cet article t\'a-t-il aidé ?', true],
  // v11.5: accessibility audit of every v9–v11 screen (each page here goes through axe)
  ['reglages-profil', '/reglages/profil', 'Profil et connexion'],
  ['reglages-acces', '/reglages/acces', 'Connexion et sécurité'],
  ['reglages-horaires', '/reglages/horaires', 'Horaires'],
  // v19.0: the time limits, one page per tab, then one per objective, team and calendar
  ['reglages-sla', '/reglages/sla', 'Tickets à regarder'],
  ['reglages-sla-modeles', '/reglages/modeles-sla', 'Incidents urgents, jour et nuit'],
  ['reglages-sla-essai', '/reglages/essai-sla', 'Un ticket imaginé'],
  ['reglages-sla-historique', '/reglages/historique-sla', 'Panne du fournisseur'],
  ['sla-tableau-modele', '/reglages/objectifs-sla?modele=serre', 'Le modèle est écrit dans le tableau'],
  ['objectif', '/reglages/objectifs-sla/1', 'Les tickets concernés'],
  ['objectif-modele', '/reglages/objectifs-sla/nouveau?modele=nuit&partie=delais', 'Pas encore créé'],
  ['objectif-equipe', '/reglages/objectifs-sla/equipe-1', 'Le délai interne'],
  ['calendrier', '/reglages/horaires/1', 'Ajouter les jours fériés'],
  ['calendrier-modele', '/reglages/horaires/nouveau?modele=pause', 'Quand tombe un délai ?'],
  ['reglages-notifications', '/reglages/notifications', 'Notifications'],
  ['reglages-fonctions', '/reglages/fonctions', 'Fonctions facultatives'],
  ['reglages-tickets', '/reglages/tickets', 'Inactivité et limites'],
  ['reglages-catalogue', '/reglages/catalogue', 'Catalogue de services'],
  ['reglages-catalogue-client', '/reglages/catalogue?vue=demandeur', 'Changer l\'ordre'], // v19.2
  ['reglages-catalogue-demandes', '/reglages/catalogue-demandes', 'Panne de l\'imprimante du deuxième étage'],
  ['reglages-catalogue-modeles', '/reglages/catalogue-modeles', 'Arrivée d\'un salarié'],
  ['reglages-automatisations', '/reglages/automatisations', 'À l\'ouverture d\'un ticket'], // v18.0
  ['reglages-automatisations-arretees', '/reglages/automatisations?vue=arretees', 'Rappel à la personne en charge'],
  ['reglages-regles', '/reglages/regles', 'Règles'],
  ['reglages-journal-auto', '/reglages/journal-automatisations', 'Conditions non remplies :'],
  ['reglages-modeles', '/reglages/modeles', 'Enchaîner plusieurs étapes'],
  ['regle-modele', '/reglages/regles/nouvelle?modele=arrivee', 'Matériel'],
  ['reglages-formulaires', '/reglages/formulaires', 'Signaler un problème'],
  ['reglages-formulaire', '/reglages/formulaires/1', 'Utilisé par'], // v16.2: one page per form, service and panel
  ['reglages-service', '/reglages/catalogue/1', 'Côté demandeur'],
  ['reglages-service-ticket', '/reglages/catalogue/1?etape=ticket', 'Autres tickets ouverts par la même demande'],
  ['reglages-service-questions', '/reglages/catalogue/1?etape=questions', 'Demander aussi un message libre'],
  ['reglages-service-acces', '/reglages/catalogue/1?etape=acces', 'Adresse du formulaire (facultative)'],
  ['reglages-service-brouillon', '/reglages/catalogue/3?etape=accord', 'Abandonner le brouillon'],
  ['reglages-service-versions', '/reglages/catalogue/1?onglet=versions', 'La plus ancienne gardée'],
  ['reglages-service-modele', '/reglages/catalogue/nouveau?modele=arrivee', 'Un brouillon n\'est vu par aucun demandeur.'],
  ['reglages-panel', '/reglages/panels/1', 'Le panel a changé depuis sa publication'],
  ['reglages-champs', '/reglages/champs', 'Nouveau champ'],
  ['champ', '/reglages/champs/3', 'Nom dans les modèles de réponse'], // v16.4
  ['champ-nouveau', '/reglages/champs/nouveau', 'Créer le champ'],
  ['reglages-tags', '/reglages/tags', 'Tags'],
  ['reglages-salons', '/reglages/salons', 'Salons et catégories'],
  ['reglages-roles', '/reglages/roles', 'Accès par tag'],
  ['reglages-sante', '/reglages/sante', 'Santé du serveur'],
  ['reglages-grades', '/reglages/grades', 'Gestion des grades'],
  ['reglages-invites', '/reglages/invites', 'Accès invités'],
  ['reglages-integrations', '/reglages/integrations', 'Tickets par e-mail'],
  ['reglages-api', '/reglages/api', 'Clés API'],
  ['reglages-sauvegarde', '/reglages/sauvegarde', 'Sauvegarde complète de l\'espace'],
  ['reglages-membres', '/reglages/membres', 'Ce que l\'espace garde sur une personne : le lire, l\'exporter ou l\'effacer.'],
  ['donnees-perso', '/reglages/donnees-personnelles', 'Nadia Benali'], // v23.5
  ['donnees-perso-toutes', '/reglages/donnees-personnelles?partie=demandes&vue=toutes', 'Données effacées'],
  ['donnees-perso-demande', '/reglages/donnees-personnelles/demandes/1', 'Je quitte l\'association, efface mes données.'],
  ['donnees-perso-historique', '/reglages/donnees-personnelles/demandes/1?onglet=historique', 'Fondateurs prévenus : échéance proche'],
  ['donnees-perso-effacee', '/reglages/donnees-personnelles/demandes/4', 'La demande ne garde plus rien de cette personne.'],
  ['donnees-perso-nouvelle', '/reglages/donnees-personnelles/demandes/nouvelle?ticket=1', 'Ce qui sera suivi'],
  ['donnees-perso-personne', '/reglages/donnees-personnelles?partie=personne&id=200000000000000005', 'Noter une demande'],
  ['donnees-perso-conservation', '/reglages/donnees-personnelles?partie=conservation', 'Réglées pour toute l\'instance'],
  ['donnees-perso-registre', '/reglages/donnees-personnelles?partie=registre', 'Ce qui manque'],
  ['reglages-blacklist', '/reglages/blacklist', 'Blacklist'],
  ['reglages-accueil', '/reglages', 'Choisis ce que tu veux régler, ou cherche-le.'],
  ['reglages-sujets', '/reglages/sujets', 'Sujets et priorités'],
  ['reglages-cloture', '/reglages/cloture', 'Fermeture et satisfaction'],
  ['reglages-ia', '/reglages/ia', 'Aide de l\'IA'],
  ['reglages-canaux', '/reglages/canaux?branchement=whatsapp&etape=adresse', 'Jeton de vérification (Verify token)'], // v12.4
  ['reglages-widget', '/reglages/widget', 'Widget web'],
  // v23.2
  ['chats', '/chats', 'Attendent une réponse'],
  ['chats-reglages', '/reglages/widget?etape=chat', 'Message quand le chat est fermé'],
  ['chats-apparence', '/reglages/widget?etape=apparence', 'Message d\'accueil'],
  ['reglages-messageries', '/reglages/messageries', 'Slack et Teams'],
  ['reglages-outils', '/reglages/outils', 'Jira, GitHub, GitLab et CRM'],
  // v20.3: the connections, what they exchanged, and their steps
  ['branchements', '/reglages/branchements', 'Les clés sont refusées'],
  ['echanges', '/reglages/echanges', 'Contenu illisible'],
  ['branchement-email', '/reglages/integrations?etape=verifier', 'Aucun e-mail ne part.'],
  ['branchement-email-filtre', '/reglages/integrations?etape=filtrage', 'Score de spam à partir duquel filtrer'],
  ['branchement-email-pieces', '/reglages/integrations?etape=pieces', 'Espace total (Mo)'],
  ['branchement-email-envoi', '/reglages/integrations?etape=envoi', 'Un refus définitif'],
  ['branchement-telegram', '/reglages/canaux?branchement=telegram', 'Datick lit le compte avec les clés enregistrées.'],
  ['branchement-sms', '/reglages/canaux?branchement=sms&etape=cles', 'Account SID'],
  ['branchement-telephonie', '/reglages/telephonie?etape=accueil', 'Phrase d\'accueil'],
  ['branchement-teams', '/reglages/messageries?branchement=teams', 'Dans le canal Teams, ouvre « Workflows ».'],
  ['branchement-jira', '/reglages/outils?branchement=jira&etape=cles', 'Clé du projet Jira'],
  ['branchement-crm', '/reglages/outils?branchement=crm&etape=synchro', 'Synchroniser maintenant'],
  ['branchement-supervision', '/reglages/supervision?branchement=3&etape=apercu', 'Voir ce qui se passerait'],
  ['branchement-extension', '/reglages/extensions?branchement=1', 'Droits sur l\'API'],
  ['reglages-supervision', '/reglages/supervision', 'Alertes de supervision'],
  ['reglages-extensions', '/reglages/extensions', 'Webhooks et API'],
  ['reglages-extensions-catalogue', '/reglages/extensions', 'Catalogue de l\'instance'], // v14.6
  ['reglages-import', '/reglages/import', 'Importer'],
  ['reglages-historique', '/reglages/historique', 'Historique des modifications'],
  ['instance-journal', '/instance/journal', 'Journal de l\'instance'],
  ['instance-erreurs', '/instance/errors', 'Délai dépassé'],
  ['problemes-liste', '/problemes', 'Problèmes'],
  ['changements-liste', '/changements', 'Remplacement du pare-feu'],
  ['changements-calendrier', '/changements?vue=calendrier', 'Changements prévus en même temps'], // v15.4
  ['changements-semaine', '/changements?vue=calendrier&pas=semaine', 'Aujourd\'hui'],
  ['changements-brouillon', '/changements/4', 'Avant de demander la validation'],
  ['changements-validations', '/changements/1?onglet=validations', 'Personnes qui valident'],
  ['changements-liens', '/changements/1?onglet=liens', '#1 '],
  ['changements-activite', '/changements/1?onglet=activite', 'Changement modifié'],
  ['changements-conflit', '/changements/1', 'D\'autres changements sont prévus en même temps'],
  ['comite-liste', '/comite', '1 changement(s) attendent ton avis'],
  ['comite-activite', '/comite/1?onglet=activite', 'Réunion du comité des changements'],
  ['mises-en-production-liste', '/mises-en-production', 'Mises en production'],
  // v13: the last pages the accessibility checks did not open
  ['enquete', '/enquete#1.jeton', 'Nous recommanderiez-vous ?', true],
  ['double-authentification', '/totp-verify', 'Vérification 2FA', false, false, { needsTotp: true }],
  ['compte-en-attente', '/pending', 'Compte en attente'],
  ['staff', '/staff', 'Collègue'],
  ['transcripts', '/transcripts', 'Commande 1287'],
  ['recherche', '/search', 'Tes dernières recherches'],
  ['recherche-resultats', '/search?q=commande', 'COMMANDE-77'], // v21.1
  ['recherche-messages', '/search?q=commande&type=messages&statut=open', 'le suivi ne bouge plus'],
  ['messages-programmes', '/messages', 'Votre colis est parti ce matin.'],
  ['newsletter', '/newsletter', 'Rendez-vous lundi à 10 h dans le salon vocal.'],
  ['newsletter-nouveau', '/newsletter/nouveau', '4 destinataire(s)'], // v21.3
  ['newsletter-fiche', '/newsletter/1', 'Ses messages privés sont fermés sur Discord.'],
  ['newsletter-programme', '/newsletter/2', 'Annuler l\'envoi'],
  ['connexions', '/login-logs', 'Chrome sur Windows'],
  ['organisations-liste', '/organisations', 'Organisations'],
  ['changement', '/changements/1', 'Changements'],
  ['liste-noire', '/reglages/blacklist', 'spammeur'],
  ['hors-ligne', '/offline.html', 'Pas de connexion', true],
  // Written by the server (tests/server-pages.mjs)
  ['serveur-statut', '/__serveur/statut', 'Paiements refusés', true],
  ['serveur-statut-choix', '/__serveur/statut-choix', 'Enregistrer mes choix', true], // v23.3
  ['serveur-widget', '/__serveur/widget', 'Sunset FA', true],
  ['serveur-chat', '/__serveur/apercu-widget-talk', 'Je regarde ça avec toi', true], // v23.2
  ['serveur-etiquette', '/__serveur/etiquette', 'Sunset FA', true],
  ['serveur-etiquettes', '/__serveur/etiquettes', 'IMP-2E', true],
  ['serveur-conversation', '/__serveur/conversation', 'Je regarde.', true],
];

// v13: what opens over a page, or inside it, checked by axe like a page.
//   [name, path, what opens it, what must then be there]
// The first click waits for the page to be there: Firefox and WebKit start slowly on a busy machine
const SLOW = 10000;
// The questions asked before an action (src/utils/ask.jsx), answered as they come: reply(message) → yes or no
function answering(page, reply = () => true) {
  let on = true;
  (async () => {
    while (on) {
      const box = page.locator('form[aria-labelledby="ask-message"]').last();
      try { if (await box.count()) await (reply(await box.locator('#ask-message').innerText()) ? box.locator('button[type="submit"]') : box.getByRole('button', { name: 'Annuler' })).click({ timeout: 1000 }); } catch { /* gone, or the page changes */ }
      await new Promise(r => setTimeout(r, 40));
    }
  })();
  return () => { on = false; };
}
const button = (name, exact = false) => p => p.getByRole('button', { name, exact }).locator('visible=true').first().click({ timeout: SLOW });
const link = name => p => p.getByRole('link', { name, exact: true }).locator('visible=true').first().click({ timeout: SLOW });
const dialog = p => p.locator('[role="dialog"]').locator('visible=true').last();
const STATES = [
  ['sla-critere', '/reglages/objectifs-sla/1', button(/^100 %/), p => p.getByText('Monter la priorité').locator('visible=true').first()], // v16.0
  ['sla-escalade', '/reglages/objectifs-sla', p => p.getByRole('link', { name: /^Escalade ?1/ }).first().click({ timeout: SLOW }), p => p.getByRole('combobox', { name: 'Objectif', exact: true }).locator('visible=true').first()],
  ['sla-essai', '/reglages/essai-sla', button('Essayer', true), p => p.getByText('Rempli, mais moins précis')], // v19.0
  ['sla-justifier', '/reglages/historique-sla', async p => { await p.getByRole('checkbox', { name: 'Tout sélectionner' }).check({ timeout: SLOW }); await p.getByRole('button', { name: 'Justifier', exact: true }).click({ timeout: SLOW }); }, p => p.getByLabel('Motif du dépassement'), true],
  ['planning-a-regler', '/planning', p => p.getByRole('button', { name: /^À régler/ }).click({ timeout: 4000 }), p => p.getByText('Personne n\'est prévu.')], // v22.3
  ['planning-creneau-repete', '/planning/communs/1?onglet=repetitions', button(/^Chaque semaine, prochaine fois/), dialog],
  ['planning-apercu', '/planning/communs/1?onglet=semaines&semaine=1&geste=appliquer', button(/^Voir l'aperçu/), p => p.getByText('2 créneau(x) à poser')],
  ['tache-planifiee', '/planning', button(/^10:00 · Préparer le poste/), dialog],
  ['evenements-webhook', '/reglages/extensions', p => p.getByRole('switch', { name: /^Webhooks sortants/ }).click({ timeout: 4000 }), p => p.getByText('Changement qui avance')], // v14.6
  ['cle-droits', '/reglages/api/4', button('Modifier les droits', true), p => p.getByRole('checkbox', { name: /^Lire les statistiques/ })], // v16.5
  ['palette', '/', p => p.keyboard.press('Control+k'), p => p.getByRole('listbox', { name: 'Résultats' })],
  ['notifications', '/', button(/^Notifications/), dialog],
  ['raccourcis', '/tickets/1', p => p.keyboard.press('?'), dialog],
  ['onglet-nouveau', '/tickets/1', button('Ouvrir un ticket', true), dialog],
  ['dispositions', '/tickets/1', button('Dispositions', true), dialog],
  ['menu-ia', '/tickets/1', button('IA', true), p => p.getByRole('menu')],
  ['historique-membre', '/tickets/1', button('membre1', true), dialog],
  ['corbeille', '/tickets', button('Corbeille'), dialog],
  ['traiter-a-la-suite', '/tickets', button('Traiter à la suite', true), p => p.getByRole('region', { name: 'Traitement à la suite' }).getByText('2 sur 3')], // v15.2
  ['traiter-ma-file', '/queue', button('Traiter à la suite', true), p => p.getByRole('region', { name: 'Traitement à la suite' }).getByText('Mes tickets')],
  ['chiffres', '/analytics?tab=volume', async p => { await p.locator('.recharts-bar-rectangle').first().waitFor({ timeout: 4000 }); await p.locator('summary').first().click({ timeout: 4000 }); }, p => p.locator('details[open] table').first()],
  ['chiffre-tickets', '/analytics?tab=builder', async p => { await p.locator('button[title="Voir les tickets"]').first().click({ timeout: 4000 }); }, p => p.getByRole('dialog', { name: 'Les tickets de ce chiffre' }).getByRole('listitem').first()], // v14.5
  ['tag', '/reglages/tags', button('Nouveau tag'), dialog],
  ['grades-comparer', '/reglages/grades', button('Comparer', true), p => p.getByRole('region', { name: 'Comparaison des grades' })], // v16.3
  ['invitation', '/reglages/equipe', button('Inviter', true), dialog],
  ['role', '/reglages/roles', link('Nouveau groupe'), p => p.getByLabel('Nom du groupe')], // v20.2: a page, no longer a window
  ['blocage', '/reglages/blacklist', button('Bloquer une personne', true), p => p.getByLabel('Personne à bloquer')],
  ['panel', '/reglages/panels', async p => { await p.getByRole('link', { name: 'Nouveau panel' }).click({ timeout: 4000 }); }, p => p.getByLabel('Nom interne')],
  ['formulaire', '/reglages/formulaires', async p => { await p.getByRole('link', { name: 'Nouveau formulaire' }).click({ timeout: 4000 }); }, p => p.getByLabel('Nom du formulaire')],
  ['fiche-membre', '/equipe', async p => { await button('Statistiques', true)(p); await p.getByRole('link', { name: 'Daryu' }).first().click({ timeout: 4000 }); }, p => p.locator('summary', { hasText: 'Voir les chiffres' })],
  ['article', '/faq', button('Nouvel article'), p => p.getByRole('textbox', { name: 'Texte de l\'article' })], // v15.5: a page, no longer a window
  ['message-programme', '/messages', button('Programmer', true), dialog],
  ['tableau', '/tableaux', async p => { await link('Nouveau tableau')(p); await link(/^Ma journée/)(p); }, p => p.getByRole('button', { name: /^Déplacer : Mes tickets ouverts/ })], // v21.4: a page, from a board ready to use
  ['tableau-bloc', '/tableaux/1/modifier', button(/^Régler : Tickets ouverts/), p => p.getByLabel('Ce que le bloc montre')],
  ['tableau-tickets', '/tableaux', button('Voir les tickets', true), p => p.getByRole('dialog').getByText('Imprimante').first()],
  ['ecran-seuils', '/tableaux/ecrans/5', button(/^Seuils/), p => p.getByLabel('Sans première réponse : seuil rouge')],
  ['organisation', '/organisations', button('Nouvelle organisation'), p => p.getByLabel('Domaines d\'adresse e-mail')],
  ['tickets-types', '/tickets', async p => { await button('Filtrer', true)(p); await button('Type', true)(p); }, p => p.getByRole('button', { name: 'Panne', exact: true })], // v15.1: in « Filtrer »
  ['tickets-dates', '/tickets', async p => { await button('Filtrer', true)(p); await button('Créé', true)(p); }, p => p.getByLabel('Du', { exact: true })],
  ['probleme-resoudre', '/problemes/1', button('Résoudre', true), p => p.getByLabel('Solution du problème')],
  ['probleme-nouveau', '/problemes', button('Nouveau problème'), p => p.getByLabel('Titre du nouveau problème')],
  ['organisations-colonnes', '/organisations', button('Colonnes', true), p => p.getByRole('checkbox', { name: 'Horaires' })],
  ['tiers-fil', '/tickets/1?onglet=tiers', button(/Retour de l'écran/), p => p.getByText('Voici le bon de retour')], // v14.3
  ['tiers-nouveau', '/tickets/1?onglet=tiers', button('Écrire à un tiers'), p => p.getByLabel('Objet de l\'e-mail')],
  ['parc-prets', '/parc', link('Prêts'), p => p.getByText('Libre sur une période', { exact: true })], // v14.2
  ['parc-sources', '/parc', link('Sources'), p => p.getByText('Lire maintenant')], // v14.8
  ['parc-source-nouvelle', '/parc', async p => { await link('Sources')(p); await button('Ajouter une source')(p); }, p => p.getByLabel('Secret de l\'application')],
  ['parc-consommables', '/parc', async p => { await link('Consommables')(p); await button(/^Toner noir/)(p); }, p => p.getByText('Imprimante de l’accueil', { exact: true })],
  ['modele-whatsapp', '/tickets/9', async p => { await button('Envoyer un modèle WhatsApp')(p); await p.getByLabel('Modèle approuvé').selectOption({ index: 1 }); }, p => p.getByText('Meta facture les modèles envoyés.')], // v14.9
  ['revue-incident', '/incidents?incident=2', button('Modifier la revue'), p => p.getByLabel('Ce qui a manqué')],
  ['preter', '/parc/1?onglet=prets', button('Prêter ou réserver'), p => p.getByLabel('Personne qui emprunte')],
  ['changement-risque', '/changements/4', button('Évaluer en 5 questions'), p => p.getByLabel('Jamais')], // v15.4
  ['changement-refus', '/changements/1', button('Refuser', true), p => p.getByLabel('Motif du refus')],
  ['changement-creneau', '/changements/1', button(/^Modifier le créneau/), p => p.getByLabel('Fin du créneau')],
  ['changement-nouveau', '/changements', button('Nouveau changement'), p => p.getByLabel('Titre du nouveau changement')],
  ['mise-en-production-nouvelle', '/mises-en-production', button('Nouvelle mise en production'), p => p.getByLabel('Titre de la nouvelle mise en production')],
  ['reunion-nouvelle', '/comite', button('Nouvelle réunion'), p => p.getByLabel('Titre de la nouvelle réunion')],
  ['services-delais', '/services', p => p.getByText('Régler les délais d\'alerte').click({ timeout: 4000 }), p => p.getByLabel(/^Problème sans cause après/)],
  ['incident-modele', '/incidents?nouveau=1&modele=majeur', async () => {}, p => p.getByText('[Service] · [heure]')],
  ['incident-apercu', '/incidents/1', async p => { await p.getByLabel('Texte de la mise à jour').fill('Retour à la normale en cours.'); await button('Voir l\'aperçu')(p); }, p => p.getByRole('region', { name: 'Aperçu du message' }).getByRole('button', { name: 'Diffuser', exact: true })],
  ['statut-etat', '/incidents?vue=page-de-statut', async p => { await p.getByLabel('État de « Site web »').selectOption('major_outage'); await p.getByLabel('Prévenir les abonnés par e-mail').check(); }, p => p.getByRole('button', { name: 'Changer et prévenir' })], // v23.3
  ['statut-service', '/incidents?vue=page-de-statut', button('Modifier « Site web »'), p => p.getByLabel('Description, visible sur la page')],
  ['statut-maintenance', '/incidents?vue=page-de-statut&partie=maintenances', async p => { await button('Planifier une maintenance')(p); await button('Mise à jour', true)(p); }, p => p.getByRole('group', { name: /^Services touchés/ })],
  ['statut-maintenance-apercu', '/incidents?vue=page-de-statut&partie=maintenances', async p => { await button('Modifier Mise à jour du site')(p); await button('Voir l\'aperçu')(p); }, p => p.getByRole('region', { name: 'Aperçu de la maintenance' }).getByText('Au même moment :')],
  ['statut-maintenance-annuler', '/incidents?vue=page-de-statut&partie=maintenances', button('Annuler Mise à jour du site'), p => p.getByRole('button', { name: 'Confirmer l\'annulation', disabled: false })],
  ['incident-relier', '/incidents/1', button('Relier une fiche'), p => p.getByLabel('Le changement qui l\'a causé')],
  ['probleme-modele', '/problemes?nouveau=1&modele=causes&incident=1', async () => {}, p => p.getByText('Vérifier la cause : la reproduire, ou la faire disparaître')],
  ['changement-modele', '/changements?nouveau=1&modele=e5', async () => {}, p => p.getByText('Basculer sur le second')],
  ['mise-en-production-modele', '/mises-en-production?nouveau=1&modele=version', async () => {}, p => p.getByText('Retour arrière essayé')],
  ['incident-nouveau', '/incidents', async p => { await button('Nouvel incident')(p); await p.getByText('Limiter à des sujets').click({ timeout: 4000 }); }, p => p.getByRole('group', { name: /^Sujets concernés/ })],
  ['incident-resoudre', '/incidents/1', button('Résoudre', true), p => p.getByLabel('Message de résolution')],
  ['incident-perimetre', '/incidents/1?onglet=annonce', button('Modifier', true), p => p.getByRole('group', { name: /^Organisations touchées/ })],
  ['periode-bloquee', '/changements?vue=calendrier', button('Bloquer une période'), p => p.getByLabel('Nom de la période')],
  ['element', '/parc', button('Nouvel élément'), p => p.locator('main input').nth(1)],
  ['objet', '/objets', button('Nouvel objet'), p => p.getByRole('button', { name: 'Créer', exact: true })],
  ['remettre', '/parc/2', button('Remettre', true), p => p.getByLabel('À qui le remettre')], // v15.3
  ['parc-reparer', '/parc/2', button('Mettre en réparation', true), p => p.getByLabel('Ce qui est en panne')], // v19.4
  ['parc-retour-reparation', '/parc/3', button('Retour de réparation', true), p => p.getByLabel('Coût de la réparation')],
  ['parc-sortir', '/parc/3', async p => { await button('Autres actions', true)(p); await button('Sortir du parc', true)(p); }, p => p.getByText('Licences libérées :')],
  ['parc-regler', '/parc?vue=a-traiter', button(/^Remettre à quelqu'un :/), p => p.getByLabel('À qui le remettre')],
  ['parc-import-colonnes', '/parc?vue=csv', async p => { await p.getByLabel('Éléments à importer (CSV)').fill('x'); await button('Continuer', true)(p); }, p => p.getByLabel('Type pour Laptop')],
  ['parc-import-apercu', '/parc?vue=csv', async p => { await p.getByLabel('Éléments à importer (CSV)').fill('x'); await button('Continuer', true)(p); await button('Voir l\'aperçu', true)(p); await button(/^À modifier/)(p); }, p => p.getByRole('link', { name: '💻 PC-COMPTA-07' })],
  ['parc-source-apercu', '/parc?vue=sources', button('Aperçu', true), p => p.getByText('LAPTOP-NEUF')],
  ['parc-source-appareils', '/parc?vue=sources', button('Appareils et lectures', true), p => p.getByRole('heading', { name: 'Dernières lectures' })],
  ['parc-types-prets', '/parc?vue=types', button('Types prêts', true), p => p.getByLabel(/Licence de logiciel/)],
  ['parc-depart', '/parc', async p => { await p.route('**/api/assets/types', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"types":[]}' }), { times: 1 }); await p.reload({ waitUntil: 'networkidle' }); }, p => p.getByText('Remplir le parc')],
  ['proprietaire', '/parc/1', button('Modifier : Propriétaire'), p => p.getByLabel('Propriétaire', { exact: true })],
  ['parc-selection', '/parc', async p => { await p.getByRole('checkbox', { name: 'Tout sélectionner' }).check({ timeout: 4000 }); await button('Changer le lieu')(p); }, p => p.getByLabel('Nouveau lieu')],
  ['bloquer', '/profils/200000000000000005', button('Bloquer', true), p => p.getByLabel('Durée du blocage')],
  ['objet-csv', '/objets', button('Importer', true), p => p.getByRole('textbox', { name: 'Éléments à importer (CSV)' })],
  ['objet-csv-colonnes', '/objets?type=1&vue=importer', async p => { await p.getByRole('textbox', { name: 'Éléments à importer (CSV)' }).fill('Commande;Prix\nCMD-2001;59,90'); await button('Continuer')(p); }, p => p.getByRole('combobox', { name: 'Colonne Prix' })], // v22.4
  ['objet-csv-apercu', '/objets?type=1&vue=importer', async p => { await p.getByRole('textbox', { name: 'Éléments à importer (CSV)' }).fill('Commande;Prix\nCMD-2001;59,90'); await button('Continuer')(p); await button('Voir l\'aperçu')(p); await p.getByRole('button', { name: /^À modifier/ }).click({ timeout: 4000 }); }, p => p.getByText('Expédiée')],
  ['objets-types-prets', '/reglages/objets', button('Types prêts'), p => p.getByText('Clé de porte')],
  ['objet-ticket-creer', '/tickets/1?onglet=liens', button('Créer un objet pour ce ticket'), p => p.getByLabel('Montant *')],
  ['kanban-cartes', '/kanban', button('Cartes', true), dialog],
  ['type-element', '/parc', async p => { await link('Types')(p); await button('Nouveau type')(p); }, p => p.getByLabel('Nom du type')],
  ['journal-filtre', '/audit', async p => { await button('Filtrer', true)(p); await button('Personne', true)(p); }, p => p.getByLabel('Personne', { exact: true })], // v16.5
  ['audit-analytique', '/audit', button('Analytique', true), p => p.locator('.recharts-bar-rectangle').first()],
  ['appel-ticket', '/appels', link('Léa Martin'), p => p.getByLabel('Sujet de l\'appel')],
  // The call comes by the live stream: one event, once the page listens
  ['fiche-appel', '/tickets', async p => {
    await p.route('**/api/events*', async r => { await new Promise(ok => setTimeout(ok, 1000)); return r.fulfill({ status: 200, contentType: 'text/event-stream', body: 'retry: 600000\nevent: call\ndata: {"id":4,"status":"ringing","direction":"in","agentId":null}\n\n' }); });
    await p.reload({ waitUntil: 'load' });
    await p.getByText('Paul Appelant').waitFor({ timeout: 5000 }).finally(() => p.unroute('**/api/events*'));
  }, p => p.getByRole('region', { name: 'Appels en cours' })],
  ['espace-nouveau', '/instance/guilds', button('Créer un espace'), p => p.locator('input:focus, [role="dialog"]').first()],
];
// EventSource has no mock: its connection errors are expected
const IGNORED = /EventSource|text\/event-stream|MIME type|\/api\/events|status of 401/;

// The public pages of the server, written beforehand by smoke-docker.sh (its container only sees dashboard/)
if (existsSync('../web/routes')) execFileSync(process.execPath, ['tests/server-pages.mjs'], { stdio: 'inherit' });

const server = await preview({ preview: { host: '127.0.0.1', port: 4175, strictPort: true, proxy: {} }, logLevel: 'error',
  plugins: [{ name: 'pages-du-serveur', configurePreviewServer: s => { s.middlewares.use('/__serveur', (req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(readFileSync(path.join(OUT, 'serveur', `${path.basename(new URL(req.url, 'http://x').pathname)}.html`))); }); } }] });
// proxy: {} — no backend here; the « leave the ticket » beacon (keepalive) escapes page.route
const base = 'http://127.0.0.1:4175';
// v15.0: Firefox and Safari's engine have a pass of their own; a browser starts when a pass asks for it
const ENGINES = { chromium, firefox, webkit }, started = {};
const browserOf = (name = 'chromium') => (started[name] ||= ENGINES[name].launch(name === 'chromium' && process.env.CHROME ? { executablePath: process.env.CHROME } : {}));
const failures = [];

// Desktop in both themes, then a phone: on the phone no page may scroll sideways
const RUNS = [
  { run: 'dark', theme: 'dark', viewport: { width: 1440, height: 900 }, skin: 'classic' },
  { run: 'light', theme: 'light', viewport: { width: 1440, height: 900 }, skin: 'classic' },
  { run: 'mobile', theme: 'dark', viewport: { width: 390, height: 844 }, mobile: true },
  { run: 'en', theme: 'dark', viewport: { width: 1440, height: 900 }, lang: 'en' },
  { run: 'pro', theme: 'dark', viewport: { width: 1440, height: 900 } },
  { run: 'pro-light', theme: 'light', viewport: { width: 1440, height: 900 }, skin: 'pro' },
  // v13: every page as at 400 % (320 px wide), its text spaced, enlarged, then in forced colours
  { run: 'zoom', theme: 'light', viewport: { width: 320, height: 640 }, zoom: true },
  // v15.0: the same pages under the two other engines: shown, without an error, without scrolling sideways
  { run: 'firefox', theme: 'light', viewport: { width: 1440, height: 900 }, engine: 'firefox' },
  { run: 'webkit', theme: 'dark', viewport: { width: 1440, height: 900 }, engine: 'webkit' },
];
// SMOKE_RUNS=dark,light… runs only these passes (the CI runs each one on its own machine, in parallel)
const ONLY = (process.env.SMOKE_RUNS || '').split(',').map(x => x.trim()).filter(Boolean);
const unknown = ONLY.filter(r => !RUNS.some(x => x.run === r));
if (unknown.length) { console.error(`SMOKE_RUNS inconnus : ${unknown.join(', ')}`); process.exit(1); }

// SMOKE_PAGES=analytics,objets… : only the pages whose name starts so (while working on one)
const SOME = (process.env.SMOKE_PAGES || '').split(',').map(x => x.trim()).filter(Boolean);

// One browser page of a pass, with the API mocked. state: what a test asks for on purpose.
async function openPage({ run: theme, theme: colorTheme, viewport, mobile, lang, skin, engine }) {
  const state = { anonymous: false, expect409: false, expect403: false };
  // reducedMotion: the CSS entry animations end at once (index.css), so a page is read in its final state
  const page = await (await browserOf(engine)).newPage({ viewport, ...(mobile ? { isMobile: true } : {}), hasTouch: !!mobile, locale: 'fr-FR', reducedMotion: 'reduce', ...(engine === 'webkit' ? { serviceWorkers: 'block' } : {}) }); // WebKit: past a service worker, the API is no longer mocked
  await page.addInitScript(([t, l, sk]) => { if (window.origin === 'null') return; /* a preview shown in a closed frame has no storage */ localStorage.setItem('theme', t); if (l && !sessionStorage.getItem('smokeLang')) localStorage.setItem('uiLang', l); if (sk) localStorage.setItem('uiSkinV2', sk); }, [colorTheme, lang, skin]);
  page.on('console', m => { if (m.type() === 'error' && !IGNORED.test(m.text()) && !(state.expect403 && /status of 403/.test(m.text())) && !(state.expect409 && /status of 409/.test(m.text())) && !(state.cut && /ERR_FAILED|status of 410/.test(m.text()))) failures.push(`[${theme}] console: ${m.text()}`); });
  page.on('pageerror', e => failures.push(`[${theme}] page: ${e.message}`));
  await page.route(API, route => {
    const u = new URL(route.request().url());
    if (state.anonymous && (u.pathname.endsWith('/auth/me') || u.pathname === '/api/member/me')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    if (state.me && u.pathname === '/api/auth/me') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK[u.pathname], ...state.me }) });
    if (u.pathname === '/api/attachment') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    // v12.3: the detailed checks of « dark » write in the Markdown box, without the delay to undo; the other passes keep the defaults
    if (theme === 'dark' && u.pathname === '/api/profile/prefs' && route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ splitView: false, tourDone: 'v99', uiSkin: null, display: { editor: 'markdown', undoSend: 0 } }) });
    const body = u.pathname.endsWith('/presence') && route.request().method() === 'POST'
      ? { viewers: [{ userId: '2', username: 'Collègue', avatar: null, since: now }] }
      : u.pathname.endsWith('/home') && !page.url().includes('guild=') ? { home: null } // without a home page: the list of tickets
      : typeof MOCK[u.pathname] === 'function' ? MOCK[u.pathname](route.request()) // v21.4: an answer that follows what is asked
      : MOCK[u.pathname] ?? (route.request().method() === 'GET' ? [] : { ok: true });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { page, state };
}

// axe-core on what is on the screen: WCAG 2.2 AA, and (v13) the visible text of a button or link in its
// accessible name (2.5.3), which axe leaves out by default
async function axe(page, label, within = null) {
  await page.addScriptTag({ content: AXE });
  // Colours are judged once settled: a button just enabled is still fading in (v23.3)
  await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime < 2000).map(a => a.finished)), new Promise(r => setTimeout(r, 2000))]));
  const violations = await page.evaluate(async sel => (await window.axe.run(sel || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'label-content-name-mismatch': { enabled: true } } })).violations
    .map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => `${n.target.join(' ')} ${(n.any[0]?.message || '').replace(/\s+/g, ' ').slice(0, 140)}`) })), within);
  for (const v of violations.filter(x => A11Y_IMPACTS.has(x.impact))) failures.push(`${label} a11y ${v.impact} ${v.id} — ${v.help} : ${v.nodes.join(' | ')}`);
}

// v13: the figures of the charts on the screen
async function charts(page, label) {
  if (!await page.locator('.recharts-wrapper').count()) return;
  await page.addScriptTag({ content: CHECKS });
  for (const c of await page.evaluate(() => window.__a11y.charts())) failures.push(`${label} ${c}`);
}

// v13: the checks of a11y-checks.mjs on a page already open
async function adapted(page, label) {
  if (page.viewportSize().width !== 320) throw new Error(`${label} : fenêtre de ${page.viewportSize().width} px au lieu de 320`);
  await page.addScriptTag({ content: CHECKS });
  const say = (what, list) => { if (list.length) failures.push(`${label} ${what} : ${[...new Set(list)].slice(0, 6).join(' | ')}${list.length > 6 ? ` … (${list.length})` : ''}`); };
  say('à 320 px', await page.evaluate(() => [...window.__a11y.sideways(), ...window.__a11y.cuts()]));
  say('texte espacé', await page.evaluate(() => window.__a11y.spaced()));
  say('graphiques', await page.evaluate(() => window.__a11y.charts()));
  // Larger text alone, the window as it is (a page zoomed whole is the 320 px above)
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  say('texte espacé à 1280 px', await page.evaluate(() => window.__a11y.spaced()));
  say('texte à 200 %', await page.evaluate(() => window.__a11y.doubled()));
  await page.emulateMedia({ forcedColors: 'active' });
  await page.waitForTimeout(60); // an element with transition-all takes its border a frame later
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  say('couleurs forcées', await page.evaluate(() => [...window.__a11y.forced(), ...window.__a11y.focus()]));
  await page.emulateMedia({ forcedColors: 'none' });
}

// v15.0: the tickets kept on the device — turned on in the profile, read when the network is gone, erased
// at sign-out. With a server of its own, which also plays the API and is really stopped: a cut simulated
// by the browser does not reach a service worker the same way in the three engines.
async function offline(spec) {
  const { run } = spec, port = 4176, url = `http://127.0.0.1:${port}`;
  let signedOut = false;
  const serve = () => preview({ preview: { host: '127.0.0.1', port, strictPort: true, proxy: {} }, logLevel: 'error', plugins: [{ name: 'api', configurePreviewServer: s => { s.middlewares.use('/api', (req, res) => {
    const p = `/api${new URL(req.url, 'http://x').pathname}`;
    if (p === '/api/events') { res.statusCode = 204; return res.end(); }
    if (p === '/api/attachment') { res.setHeader('Content-Type', 'image/png'); return res.end(PNG); }
    res.statusCode = signedOut && p === '/api/auth/me' ? 401 : 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(res.statusCode === 401 ? {} : p.endsWith('/presence') ? { viewers: [] } : MOCK[p] ?? (req.method === 'GET' ? [] : { ok: true })));
  }); } }] });
  let own = await serve();
  const stop = () => new Promise(ok => { own.httpServer.close(ok); own.httpServer.closeAllConnections(); });
  const page = await (await browserOf(spec.engine)).newPage({ viewport: spec.viewport, locale: 'fr-FR', reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('uiLang', 'fr'));
  page.on('pageerror', e => failures.push(`[${run}] lecture hors ligne, page: ${e.message}`));
  const step = async (what, ok) => { if (!await Promise.resolve(ok).catch(() => false)) failures.push(`[${run}] lecture hors ligne : ${what}`); };
  const shown = text => page.getByText(text, { exact: false }).locator('visible=true').first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  const kept = () => page.evaluate(() => new Promise(ok => {
    const r = indexedDB.open('datick-offline', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tickets', { keyPath: 'key' });
    r.onsuccess = () => { const all = r.result.transaction('tickets').objectStore('tickets').getAll(); all.onsuccess = () => { r.result.close(); ok(all.result); }; };
    r.onerror = () => ok(null);
  }));
  const open = async p => { await page.goto(url + p, { waitUntil: 'load' }); await page.waitForTimeout(700); };
  const before = failures.length;
  await open('/tickets/1');
  await step('un ticket est gardé sans l\'avoir demandé', (await kept())?.length === 0);
  await open('/reglages/profil?partie=affichage');
  await step('case introuvable dans le profil', page.getByLabel('Garder sur cet appareil les tickets que j\'ouvre').check({ timeout: 4000 }).then(() => true));
  await open('/tickets/1');
  let t;
  for (let i = 0; i < 25 && !t; i++) { [t] = await kept() || []; if (!t) await page.waitForTimeout(200); } // written once the ticket and its messages are there
  await step('le ticket ouvert n\'est pas gardé', t?.id === 1 && t.messages.length > 0);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await stop();
  await page.goto(url + '/tickets/1').catch(() => {});
  await step('page « Pas de connexion » absente', shown('Pas de connexion'));
  await step('le message du ticket ne se relit pas', shown('Voici la capture'));
  await page.screenshot({ path: path.join(OUT, `${run}-hors-ligne-ticket.png`) });
  if (!spec.engine) await axe(page, `[${run}] ticket relu hors ligne`);
  await page.setViewportSize({ width: 320, height: 640 });
  await step('déborde à 320 px', page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByRole('button', { name: /Tous les tickets gardés/ }).click({ timeout: 4000 }).catch(() => {});
  await step('liste des tickets gardés', shown('Tickets gardés sur cet appareil'));
  await page.screenshot({ path: path.join(OUT, `${run}-hors-ligne-liste.png`) });
  // The server is back and says nobody is signed in any more: nothing stays
  signedOut = true;
  own = await serve();
  await open('/login');
  let left;
  for (let i = 0; i < 25 && left !== 0; i++) { left = (await kept())?.length; if (left) await page.waitForTimeout(200); }
  await step('les tickets restent après la déconnexion', left === 0);
  console.log(`${failures.length > before ? 'FAIL' : 'PASS'}  ${run} lecture hors ligne`);
  await page.close();
  await stop();
}

const KEY_PAGES = new Set(['dashboard', 'tickets', 'ticket', 'analytics', 'faq', 'profile', 'settings', 'objets', 'instance', 'espace-ticket', 'espace-accueil', 'formulaire-public']);

const lost = [...KEY_PAGES].filter(n => !PAGES.some(([x]) => x === n));
if (lost.length) { console.error(`KEY_PAGES inconnues : ${lost.join(', ')}`); process.exit(1); }

// The pages of a pass are shared between a few browser pages working at the same time
const WORKERS = Number(process.env.SMOKE_WORKERS) || 3;

async function pass(spec) {
  const { run: theme, viewport, mobile, lang, zoom, engine } = spec;
  const { page, state } = await openPage(spec);
  // Dashboard in English: interface translated, what people wrote and the public pages untouched
  if (lang === 'en') {
    const EN = [
      ['settings', '/settings', ['Settings', 'Ticket prefix'], ['Préfixe des tickets']],
      ['reglages-notifications', '/reglages/notifications?partie=assigned', ['Assignment', 'The team', 'Everything is saved'], ['Personne n\'est prévenu', 'Destinataires', 'pas branché']], // v22.0
      ['reglages-boutons', '/reglages/salons?partie=boutons', ['The essentials', 'Buttons shown', 'Take / Leave', 'Where this ticket stands', 'Write a note the requester does not see.'], ['L\'essentiel', 'Boutons montrés', 'Prendre', 'Où en est', 'Aperçu', 'Comme avant']], // v23.0
      ['reglages-messages', '/reglages/messages-envoyes', ['A text contains an unknown variable', 'Current text', 'As soon as the ticket is open.', 'Text of Datick'], ['Au demandeur', 'Personnalisé', 'Quand', 'Texte de']], // v22.1
      ['reglages-messages-fiche', '/reglages/messages-envoyes/welcome', ['What the person receives', 'Send me a test', 'One text per language', 'Name of the space', 'Previous versions'], ['Partir d', 'Bas du message', 'Sujet du ticket', 'Aperçu']],
      ['reglages-acces', '/reglages/acces?partie=double', ['Two-factor authentication is not required'], ['Double authentification', 'À regarder']],
      ['planning-fiche', '/planning/communs/1', ['Hours to cover', 'To sort out', '5 member(s)', 'Typical weeks'], ['À régler', 'Heures à couvrir', 'Semaines types', 'membre(s)']], // v22.3
      ['planning-fiche-historique', '/planning/communs/1?onglet=historique', ['Typical week applied', 'this time only', 'before:'], ['Semaine type', 'cette fois', 'avant :']],
      ['kanban-lignes', '/kanban?groupe=stage&lignes=assignee', ['Rows', 'Cards', 'Collapse all rows', 'Here for', 'Unassigned'], ['Lignes', 'Cartes', 'Replier', 'Ici depuis', 'Non attribués']], // v22.4
      ['objets-a-traiter', '/objets?vue=a-traiter', ['To handle', 'Required field empty', 'New date', 'Fill in'], ['À traiter', 'Champ obligatoire', 'Nouvelle date', 'à remplir']],
      ['settings-objets-type', '/reglages/objets/2', ['Preview of the record', '30 day(s) before the date', 'Who sees these objects'], ['Aperçu', 'Obligatoire', 'avant la date']],
      ['parc-a-traiter', '/parc?vue=a-traiter', ['To handle', 'Overdue loans', 'Repairs taking too long', 'Back from repair', 'New date', 'Hand over to someone', 'Licences and contracts'], ['À traiter', 'Prêts en retard', 'Sans propriétaire', 'Même n° de série', 'fin le', 'à rendre le', 'jour(s)']], // v19.4
      ['parc-licences', '/parc?vue=licences', ['44 used out of 50', 'Seats', 'Organisation'], ['utilisé(s)', 'Sièges', 'Échéance']],
      // v23.4
      ['taches', '/taches?vue=toutes', ['Mine', 'My team', 'Waits for “Rembourser la commande en double” to end', '2 day(s) after the other', 'Finish', 'Take', 'Deadline', 'Title'], ['Les miennes', 'Attend la fin', 'Échéance', 'Terminer', 'Prendre']],
      ['contrats', '/contrats', ['Ending soon', 'Almost used up', 'Exceeded', 'in 20 day(s)', 'New contract', 'What is promised'], ['Bientôt', 'Presque', 'Dépassé', 'jour(s)', 'En cours']],
      ['contrats-fiche', '/contrats/1', ['At this pace it will run out', 'Hours spent per month', 'What is left', 'Renew', 'Previous contract', 'Nothing planned'], ['À ce rythme', 'Heures passées', 'Renouveler', 'précédent', 'Prévenir']],
      ['contrats-historique', '/contrats/1?onglet=historique', ['Alert sent: 90 % used', 'Contract changed', 'Created by renewing the previous contract:', 'yes → no'], ['Alerte', 'Contrat modifié', 'oui', 'Forfait']],
      ['donnees-perso', '/reglages/donnees-personnelles?partie=demandes&vue=toutes', ['To handle', 'Due soon', 'Overdue', 'New request', 'Erasure', 'Data erased', 'Data of a person', 'Alerts and customer space', '3 day(s) late'], ['À traiter', 'Bientôt', 'Dépassée', 'Effacement', 'Nouvelle demande', 'Conservation', 'jour(s)']], // v23.5
      ['donnees-perso-demande', '/reglages/donnees-personnelles/demandes/1', ['Erasure request', 'Verify the identity', 'Do what is asked', 'Answer and finish', 'See what would be erased', 'Extend the due date', 'Person in charge', 'From a ticket'], ['Vérifier', 'Répondre', 'Prolonger', 'Personne en charge', 'Demande', 'Preuve']],
      ['donnees-perso-historique', '/reglages/donnees-personnelles/demandes/4?onglet=historique', ['Data erased: 3 ticket(s), 2 message(s) elsewhere, 1 file(s)', 'Name and texts removed after the erasure'], ['Données effacées', 'Nom et textes']],
      ['donnees-perso-nouvelle', '/reglages/donnees-personnelles/demandes/nouvelle', ['What the person asks for', 'What will be tracked', 'Record the request', 'Nothing is sent to the person'], ['Ce que', 'Noter', 'Rien n', 'Reçue']],
      ['donnees-perso-conservation', '/reglages/donnees-personnelles?partie=conservation', ['Set for the whole instance', 'Delete the files of tickets closed for more than', 'Call log', '365 days', 'No limit', 'Nothing is removed.'], ['Réglées', 'Supprimer les fichiers', 'jours', 'Sans limite', 'Journal']],
      ['donnees-perso-registre', '/reglages/donnees-personnelles?partie=registre', ['What is missing', 'Its address', 'To complete', 'What the space does with data', 'Changes: download it again'], ['Ce qui manque', 'À compléter', 'Des changements', 'Généré']],
      ['contrats-nouveau', '/contrats/nouveau', ['A block of hours', 'What this contract says', 'Organisation to choose', '40 h of work'], ['Un forfait', 'À choisir', 'de travail', 'À la fin']],
      ['parc-vue-csv', '/parc?vue=csv', ['The file', 'The columns', 'Past imports', 'Undone: 12 element(s) deleted', 'Download a template'], ['Le fichier', 'Imports passés', 'Défaire', 'refusée(s)']],
      ['veille-ovh', '/veille-ovh', ['New alert', 'In stock only', 'Pause', 'Order on OVH', 'Full sheet', 'Watch this server'], ['Nouvelle alerte', 'Disponibles seulement', 'Mettre en pause', 'Surveiller ce serveur']],
      // sentences with a value inside (number, size): they only translate if their template matches
      // v20.4: the page shows one part at a time; what was checked on it is checked on its parts
      ['instance-sante', '/instance/health', ['State', 'Jobs and databases', 'Last update succeeded'], ['Tâches et bases', 'il y a', 'latence', 'prêt', 'a échoué']],
      ['instance-sauvegardes', '/instance/health?partie=sauvegardes', ['Attachments and images', '128 files', 'Restore drill', 'databases restored in 42 s', 'Last restore: Sunset FA'], ['Pièces jointes et images', 'fichiers ·', 'bases restaurées', 'il y a', 'a échoué']],
      ['instance-services', '/instance/health?partie=services', ['File storage', '214 file(s)', '85 % of 2000 MB', '45.0 GB free on the disk', 'Last cleaning on', '1 file(s) not found on the disk'], ['Stockage des fichiers', 'libres sur', 'introuvable', 'Sans limite', 'il y a']],
      ['instance-serveurs', '/instance/guilds', ['3 space(s) registered', '2 to handle', 'No founder', 'Storage almost full (93 %)', 'Last activity'], ['Sans fondateur', 'espace(s)', 'à traiter', 'Dernière']],
      ['instance-espace', '/instance/guilds/123456789012345678', ['Right now', 'Nothing is waiting in this space', 'Founders'], ['En ce moment', 'Rien n\'attend', 'au total']],
      ['instance-erreurs', '/instance/errors', ['2 different error(s), 16 occurrence(s)', 'Came back', 'times', 'From '], ['différente', 'Revenue', 'fois', 'Traitée']],
      ['instance-erreur', '/instance/errors/4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e', ['Mark as handled', 'Over 30 days', 'First time'], ['Marquer comme', 'Sur 30 jours', 'occurrence du']],
      ['instance-connexion', '/instance/login', ['Refused at the last trial', '1 way(s) turned on do not work', 'Last sign-in', '4 person(s)'], ['Refusé au dernier', 'moyen(s)', 'Dernière connexion', 'personne(s)']],
      ['instance-extensions', '/instance/extensions', ['Installed in 2 space(s)', 'Receives an API key with these rights', 'version 1.1.0'], ['Installée dans', 'Reçoit une clé']],
      ['instance', '/instance/overview', ['The copy outside the server failed', 'A new version is available'], ['La copie hors du serveur a échoué\n', 'Une nouvelle version', 'Regarde le message']],
      ['donnees-etat', '/reglages/etat-donnees', ['The last backup does not open', 'Ticket retention', 'after 36 months', '118 added, 2 refused'], ['ne s\'ouvre pas', 'Conservation des tickets', 'ajouté(s)', 'Dernier envoi']],
      ['donnees-imports', '/reglages/import?etape=historique', ['Choose the tool it comes from', '540 added, 0 updated, 12 already there', '2 refused'], ['ajouté(s)', 'Imports précédents', 'Complet\n']],
      ['donnees-essai', '/reglages/sauvegarde?etape=essai', ['Check the last backup', '48210 line(s) and 214 file(s) read', 'readable'], ['Vérifier la dernière', 'ligne(s)', 'lisible']],
      ['mise-en-route', '/reglages/mise-en-route', ['Client space on the web', 'Not for us', '4 of 8'], ['Pas pour nous', 'Espace client', 'À faire']],
      ['audit', '/audit', ['Access and rights', 'What failed', 'added: 118'], ['Accès et droits', 'Ce qui a échoué', 'ajoutés']],
      ['profile', '/profile', ['Security of my account', 'Almost out of recovery codes', 'Only one way to sign in', 'See the sign-ins', 'Overview'], ['Presque plus', 'moyen de te', 'Connexions refusées', 'Identité']],
      ['profil-securite', '/reglages/profil?partie=securite', ['On · recovery codes left: 2', '1 way to sign in', 'No passkey', '2 devices signed in'], ['codes de secours', 'appareil', 'moyen de']],
      ['appels', '/appels', ['Missed calls without a ticket', 'Missed', 'Voice message', 'Hidden number'], ['Manqué', 'Numéro', 'Durée', 'équipe', 'Personne', 'Rappelle']],
      ['appels-fiche', '/appels/3', ['Other calls from the same number', 'Direction', 'Duration'], ['Autres appels', 'Sens', 'équipe', 'Reçu', 'Durée', 'Sujet de']],
      ['transcripts', '/transcripts', ['The conversations kept when tickets are closed.', 'Generated by', 'Read'], ['Les conversations', 'Généré', 'Lire', 'Sujet']],
      ['connexions', '/login-logs', ['Repeated failures', 'New device', 'Given up at the code'], ['Échecs', 'Nouvel appareil', 'Abandonnée', 'Appareil', 'Inhabituel', 'connexions', 'sur Windows']],
      ['newsletter', '/newsletter', ['Write a message', 'Messages not received by everyone', '2 of 5'], ['Écrire', 'Programmé', 'Envoyé', 'Échecs', '2 sur 5']],
      ['newsletter-nouveau', '/newsletter/nouveau', ['As it will arrive', '4 recipient(s)', 'When it leaves'], ['Comme il', 'destinataire', 'Quand', 'Maintenant', 'Absents', 'Sujet']],
      ['newsletter-fiche', '/newsletter/1', ['Their private messages are closed on Discord.', 'Retry the failures (1)'], ['Ses messages', 'Reprendre', 'Envoyé', 'Échec', 'Incertain', 'Pourquoi', 'Écrit par']],
      ['profil-evenement', '/reglages/profil?partie=notifications&volet=evenements&evenement=assigned', ['You receive it when:', 'the ticket is assigned to you now', 'None of your browsers is turned on in this space.', 'Send me a test', 'The space requires it.', 'Arrives through', 'Quiet hours: 22:00 – 07:00', 'Does not concern you today'], ['Arrive par', 'on t\'attribue', 'Pas prévu', 'en pause', 'M\'envoyer', 'Heures calmes']],
      // v21.4: the boards, the wall screens and the costs
      ['tableaux', '/tableaux', ['New board', 'See tickets', 'Refresh'], ['Nouveau tableau', 'Voir les tickets', 'Chiffres de']],
      ['tableaux-modifier', '/tableaux/1/modifier', ['Name and sharing', 'Add a block'], ['Nom et partage', 'Ajouter un bloc', 'Chacun y voit']],
      ['tableaux-ecran', '/tableaux/ecrans/5', ['2 views, 30 s each', 'Levels'], ['Seuils', 'chacune', 'Aperçu, avec']],
      ['couts', '/couts?par=user', ['2 h without a rate', 'Set a rate'], ['sans taux', 'Donner un taux', 'par rapport à']],
      ['couts-ticket', '/couts/tickets/1', ['Fixed amount per ticket', '1 time entry(ies)'], ['Forfait', 'Le premier taux', 'temps noté']],
      ['tickets', '/tickets', ['ticket(s) found', 'Save the view'], ['Enregistrer la vue']],
      // v22.5: the preview of the pages clients see (the page itself follows the language of the visitor)
      ['pages-clients', '/reglages/pages-clients?page=approval', ['When it is sent', '14 days, a single answer.', 'Pages clients see', 'Already used', 'Start again', 'Remplacement d\'un écran' /* the browser is in French: the example speaks like its page */], ['Quand elle', 'Replacing a screen', 'Durée du', 'Déjà utilisé', 'Recommencer', 'est un exemple']],
      // v22.2: the satisfaction in one place
      ['satisfaction', '/satisfaction', ['2 low rating(s) with nobody on it', '+7 pt compared with the period before', 'Answers to the questions', '26 answer(s) out of 40 survey(s) sent'], ['sans personne', 'période', 'réponse(s)', 'Répartition']],
      ['satisfaction-enquete', '/satisfaction/enquete', ['When and with which tool', 'As the client sees it', 'Try it on myself', '1 day after'], ['Quand et', 'Essayer', 'Modèles', '1 jour après']],
      ['satisfaction-basses', '/satisfaction/a-traiter?etat=attente', ['To handle', 'Assigned to', 'Received on'], ['Confiée', 'Reçue le', 'Commentaire']],
      ['satisfaction-reponse', '/satisfaction/reponses/1', ['Follow-up of this low rating', 'Contact the client again', 'Other ratings by this person'], ['Suivi de', 'Recontacter', 'Marquer comme']],
      ['branchements', '/reglages/branchements', ['The keys are refused', 'Repair', 'Prometheus production', '3 e-mail(s) in quarantine'], ['Réparer', 'en quarantaine', 'Pas branché']],
      ['echanges', '/reglages/echanges', ['Unreadable content', 'Prometheus production', 'Kept for 30 days'], ['Contenu illisible', 'Gardé 30 jours']],
      ['branchement-telegram', '/reglages/canaux?branchement=telegram', ['Check the keys', 'Latest exchanges'], ['Vérifier les clés', 'Derniers échanges']],
      ['docs-api', '/docs-api', ['Language of the examples', 'The examples read the key from the environment variable', 'Complete scripts', 'too many requests', 'Opens a ticket on behalf of a person'], ['Langage des exemples', 'Scripts complets', 'avec le code HTTP', 'identifiée par son adresse']],
      // the pinned note is staff writing: it stays as written
      ['ticket', '/tickets/1', ['Reply', 'Switch to Markdown', 'Note interne : vérifier Stripe'], ['Répondre']],
      // sidebar labels (group titles are shown in capitals; the « What's new » card quotes the release notes as written: not checked)
      ['dashboard', '/', ['ADMINISTRATION', 'My queue', 'TRACKING'], ['Ma file', 'SUIVI']],
      // v23.2
      ['incidents-page-de-statut', '/incidents?vue=page-de-statut', ['Public status page', 'To do', 'held by the incident', 'Add a service', 'Availability over 90 days', 'no longer matches'], ['Ajouter un service', 'tenu par', 'À faire', 'Disponibilité', 'abonné']],
      ['page-de-statut-maintenances', '/incidents?vue=page-de-statut&partie=maintenances', ['Plan maintenance', 'Reminder to the subscribers', '1 day before', 'Its window is now'], ['Planifier', 'Rappel', 'créneau', 'Brouillons', 'Prévue']],
      ['page-de-statut-historique', '/incidents?vue=page-de-statut&partie=historique', ['by the incident', 'by itself', 'Maintenance announced', 'Show more', 'The name of the space'], ['tout seul', 'annoncée', 'abonné', 'nom de l']],
      ['chats', '/chats', ['Site chats', 'Waiting for a reply', 'The chat is open on your site', 'Followed by', 'Nobody has taken it'], ['Attendent une réponse', 'Visiteur parti', 'Attend depuis', 'Personne ne l']],
      ['chats-reglages', '/reglages/widget?etape=chat', ['Chat hours', 'Message when the chat is closed', '3 days'], ['Horaires du chat', 'Prochaine ouverture', 'heures']],
      ['chats-apparence', '/reglages/widget?etape=apparence', ['Text of the button', 'Side of the button', 'Welcome message'], ['Texte du bouton', 'Côté du bouton']],
      // v21.0
      ['accueil', '/?chiffres=delais', ['Planned for today', 'What moved', '2 message(s) received', 'Priority changed', 'Figures of the space', 'out of 40 tickets handled', 'Préparer le poste de Paul'], ['Prévu aujourd', 'Ce qui a bougé', 'message(s) reçu', 'Chiffres de l', 'tickets traités', 'jusqu\'à', 'de plus']],
      ['activite', '/activite', ['My activity', 'Goal of the month', 'Compared with the 30 days before.', '1st reply (median)', 'team: 14 per person', 'This month: 2 of 6', 'Day by day'], ['Comparé', 'équipe :', 'Objectif', 'Il en reste', 'au classement', 'Jour par jour']],
      // v21.1
      ['recherche', '/search?q=commande', ['Search', '2 messages match', 'See the 1000+ results', '4 ticket(s), 1 open', 'Not published', 'Commande & Cie', 'Their tickets'], ['Tous les statuts', 'correspondent', 'Voir les', 'dont', 'Non publié', 'résultat(s)', 'Écrit par']],
      ['recherche-recentes', '/search', ['Your last searches', 'Clear all', 'facture novembre'], ['Tes dernières', 'Tout effacer']],
      // v19.5: the services read together; sentences that carry a number, a date or a name included
      ['services-ensemble', '/services', ['Incidents, problems, changes and releases, in one place.', 'Right now', 'What awaits an action', 'Incident without news', 'Blocked period', 'member(s) affected, ', 'Planned end: '], ['En ce moment', 'Ce qui attend', 'sans nouvelle', 'touché(s)', 'Fin prévue', 'Depuis', 'Pour moi']],
      ['services-modeles', '/services?vue=modeles', ['Root cause analysis', 'Standard change'], ['Analyse des causes', 'Changement standard', 'Incident majeur', 'Panne d\'un prestataire']],
      ['services-historique', '/services?vue=historique', ['Update sent', 'Record linked', 'Release stage', 'Deployment plan', 'Problem behind it'], ['Mise à jour diffusée', 'Fiche reliée', 'Changement modifié', 'Étape de', 'Plan de', 'à l\'origine']],
      ['incidents-etape', '/incidents/1', ['Next action', 'Apply the fix', 'Write an update', 'Linked records'], ['Prochaine action', 'Appliquer', 'Fiches reliées', 'relié(s)']],
      ['probleme-etape', '/problemes/1', ['Next action', 'Prepare the fix'], ['Prochaine action', 'Préparer la correction']],
      ['comite-etape', '/comite/1', ["1 change(s) await the board's decision."], ['Prochaine action', 'attendent la décision']],
      ['mises-en-production-etape', '/mises-en-production/1', ['1 point(s) are still to be checked before going on.'], ['Prochaine action', 'restent à vérifier']],
    ];
    // v17.0.1: an objective created from the table carries a name in the language of the person who creates it
    {
      const made = [], record = r => { if (r.request().method() === 'POST') made.push(r.request().postDataJSON()); return r.fallback(); };
      const SLA = u => u.pathname === '/api/sla-policies';
      await page.route(SLA, record); await page.goto(base + '/reglages/objectifs-sla', { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
      try { await page.locator('input[aria-label^="Low"]').last().fill('72', { timeout: 4000 }); await page.getByRole('button', { name: 'Save the table' }).click({ timeout: 4000 }); await page.waitForTimeout(400); } catch (e) { console.log(`      ${e.message.split('\n')[0]}`); }
      await page.unroute(SLA, record);
      if (made[0]?.name !== 'Low priority') failures.push(`[en] objectif SLA créé depuis le tableau : nom ${JSON.stringify(made[0]?.name)}`);
      console.log(`${made[0]?.name === 'Low priority' ? 'PASS' : 'FAIL'}  en objectif SLA créé avec un nom en anglais`);
    }
    for (const [name, p, wanted, absent] of EN) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const text = await page.evaluate(() => document.body.innerText);
      const missing = wanted.filter(w => !text.includes(w));
      const left = absent.filter(a => text.includes(a));
      // texts of the fields (placeholder, label) are translated too; what is typed in them is not
      if (name === 'instance-services' && !(await page.evaluate(() => [...document.querySelectorAll('input')].some(i => i.placeholder.includes('(unchanged)'))))) missing.push('placeholder (unchanged)');
      if (missing.length || left.length) failures.push(`[en] ${name}: manquant ${JSON.stringify(missing)}, encore en français ${JSON.stringify(left)}`);
      await page.screenshot({ path: path.join(OUT, `en-${name}.png`) });
      console.log(`${missing.length || left.length ? 'FAIL' : 'PASS'}  en ${name}`);
    }
    // v17.1: the question before an action is translated, with the name it carries (the grey window never was)
    {
      await page.goto(base + '/reglages/champs/3', { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
      let said = '';
      try { await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).first().click({ timeout: 4000 }); await page.waitForTimeout(300); said = await page.locator('#ask-message').innerText({ timeout: 3000 }); await page.keyboard.press('Escape'); } catch (e) { console.log(`      ${e.message.split('\n')[0]}`); }
      const good = /^Delete the field/.test(said) && !said.includes('{');
      if (!good) failures.push(`[en] question avant une suppression : ${JSON.stringify(said)}`);
      console.log(`${good ? 'PASS' : 'FAIL'}  en question avant une action`);
    }
    // The other languages load their own dictionary the same way: one page each is enough here
    // (tests/i18n-check.mjs checks that they cover every text of en.js)
    for (const [l, wanted] of [['es', ['Ajustes', 'Prefijo de los tickets']], ['de', ['Einstellungen', 'Ticket-Präfix']]]) {
      await page.evaluate(v => { sessionStorage.setItem('smokeLang', '1'); localStorage.setItem('uiLang', v); }, l);
      await page.goto(base + '/settings', { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const text = await page.evaluate(() => document.body.innerText);
      const missing = wanted.filter(w => !text.includes(w));
      const left = text.includes('Préfixe des tickets');
      if (missing.length || left) failures.push(`[en] ${l} settings: manquant ${JSON.stringify(missing)}${left ? ', encore en français' : ''}`);
      console.log(`${missing.length || left ? 'FAIL' : 'PASS'}  ${l} settings`);
    }
    await page.evaluate(() => { sessionStorage.removeItem('smokeLang'); localStorage.setItem('uiLang', 'en'); });
    state.anonymous = true;
    await page.goto(base + '/espace', { waitUntil: 'networkidle' });
    const portalFr = await page.getByText('Se connecter avec Discord').first().isVisible().catch(() => false);
    if (!portalFr) failures.push('[en] espace membre traduit alors qu\'il suit la langue du membre');
    console.log(`${portalFr ? 'PASS' : 'FAIL'}  en espace membre inchangé`);
    await page.close();
    return;
  }

  const todo = PAGES.filter(([name, , , , desktopOnly]) => !(desktopOnly && (mobile || zoom)) && (!SOME.length || SOME.some(x => name.startsWith(x))));
  const visit = async ({ page, state }, [name, p, text, anon = false, , me = null]) => {
    state.anonymous = anon;
    state.me = me;
    if (zoom) await page.setViewportSize(viewport); // the checks of the page before left it at 1280 px
    await page.goto(base + p, { waitUntil: 'networkidle' });
    // Only pages with a chart wait for its entry animation (1.5 s, drawn by Recharts): the others are
    // final once the network is idle (a fixed wait on every page made this pass 9 minutes long)
    await page.waitForTimeout(150);
    if (await page.locator('.recharts-wrapper').count()) await page.waitForTimeout(1500);
    // v16.1: on a narrow window the menu of the settings opens on demand
    if (name === 'reglages-recherche' && viewport.width < 768) await page.getByRole('button', { name: 'Menu', exact: true }).click({ timeout: SLOW }).catch(() => {});
    // On a busy machine the text comes later: waited for, at most 5 s
    const visible = await page.getByText(text, { exact: false }).locator('visible=true').first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (!visible) failures.push(`[${theme}] ${name}: « ${text} » introuvable`);
    if (mobile || engine) {
      // against the phone's width: when the page is wider, a phone zooms out and window.innerWidth grows with it
      const overflow = await page.evaluate(w => Math.max(document.documentElement.scrollWidth, window.innerWidth) - w, viewport.width);
      if (overflow > 1) failures.push(`[${theme}] ${name}: la page déborde de ${overflow} px en largeur`);
    }
    await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) });
    if (zoom) { await adapted(page, `[${theme}] ${name}`); console.log(`${visible ? 'PASS' : 'FAIL'}  ${theme} ${name}`); return; }
    if (engine) { console.log(`${visible ? 'PASS' : 'FAIL'}  ${theme} ${name}`); return; } // axe reads the page, not the engine: the other passes do it
    await axe(page, `[${theme}] ${name}`);
    // The pages of the server follow the theme of the browser, not ours: read in the other one too
    if (p.startsWith('/__serveur/')) {
      await page.emulateMedia({ colorScheme: 'dark' });
      await axe(page, `[${theme}] ${name} (sombre)`);
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await charts(page, `[${theme}] ${name}`);
    // The other passes leave these checks to « zoom »; the one of the pull requests keeps the key pages
    if (theme === 'dark' && KEY_PAGES.has(name)) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.waitForTimeout(150);
      await adapted(page, `[${theme}] ${name}`);
      await page.setViewportSize(viewport);
    }
    console.log(`${visible ? 'PASS' : 'FAIL'}  ${theme} ${name}`);
  };
  const others = await Promise.all(Array.from({ length: WORKERS - 1 }, () => openPage(spec)));
  await Promise.all([{ page, state }, ...others].map(async w => { while (todo.length) await visit(w, todo.shift()); }));
  // v13: what opens over the pages. The phone and « zoom » keep the pages alone
  if (!mobile && !zoom) {
    const states = STATES.filter(([name]) => !SOME.length || SOME.some(x => `etat-${name}`.startsWith(x)));
    await Promise.all([{ page, state }, ...others].map(async w => {
      while (states.length) {
        const [name, p, open, opened] = states.shift();
        w.state.anonymous = false; w.state.me = null;
        await w.page.goto(base + p, { waitUntil: 'networkidle' });
        const ok = await open(w.page).then(() => opened(w.page).waitFor({ timeout: SLOW })).then(() => true, () => false);
        if (!ok) failures.push(`[${theme}] état ouvert ${name} : non atteint`);
        await w.page.waitForTimeout(100);
        await w.page.screenshot({ path: path.join(OUT, `${theme}-etat-${name}.png`) });
        if (!engine) await axe(w.page, `[${theme}] état ouvert ${name}`);
        await charts(w.page, `[${theme}] état ouvert ${name}`);
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} état ouvert ${name}`);
      }
    }));
  }
  await Promise.all(others.map(w => w.page.close()));
  // v15.0: the permission to notify is asked at the first click, never when the page opens
  if ((theme === 'dark' || engine) && (!SOME.length || SOME.some(x => 'dashboard'.startsWith(x)))) {
    const p = await (await browserOf(engine)).newPage({ viewport, locale: 'fr-FR', ...(engine === 'webkit' ? { serviceWorkers: 'block' } : {}) });
    await p.addInitScript(() => { window.asked = 0; Object.defineProperty(Notification, 'permission', { get: () => 'default' }); Notification.requestPermission = async () => { window.asked++; return 'default'; }; });
    await p.route(API, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK[u] ?? []) }); });
    await p.goto(base + '/', { waitUntil: 'networkidle' });
    const opened = await p.evaluate(() => window.asked);
    await p.getByRole('heading', { name: 'Accueil' }).first().click({ timeout: 4000 }).catch(() => {});
    const clicked = await p.evaluate(() => window.asked);
    if (opened !== 0 || clicked !== 1) failures.push(`[${theme}] autorisation de notifier : demandée ${opened} fois à l'ouverture, ${clicked} après un clic`);
    console.log(`${opened === 0 && clicked === 1 ? 'PASS' : 'FAIL'}  ${theme} autorisation de notifier au premier clic`);
    await p.close();
  }
  if ((theme === 'dark' || engine) && (!SOME.length || SOME.some(x => 'hors-ligne'.startsWith(x)))) await offline(spec);
  // v21.0: the home page follows the day; one page for one's own figures: a period answered late never
  // replaces the one shown, the target is changed there, the old address leads to it
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('accueil') || x.startsWith('activite')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], calls = [];
    const step = async (what, fn) => { const ok = await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; }); if (!ok) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-accueil-${wrong.length}.png`) }).catch(() => {}); } };
    const seen = l => l.first().waitFor({ timeout: 5000 }).then(() => true);
    const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const A = MOCK['/api/staff/me/activity'], own = u => u.pathname === '/api/staff/me/activity', goals = u => u.pathname === '/api/goals', recent = u => u.pathname === '/api/dashboard/recent';
    let goal = { ...MOCK['/api/goals'], own: null, target: 50 };
    const LATE = { 7: 900, 30: 300, 90: 0 };
    const answer = async r => { const p = new URL(r.request().url()).searchParams.get('period'); calls.push(p); await new Promise(z => setTimeout(z, LATE[p] ?? 300)); await json(r, { ...A, period: p, figures: { ...A.figures, closed: 1000 + (Number(p) || 0) }, previous: p === 'all' ? null : A.previous }).catch(() => {}); };
    const target = async r => { if (r.request().method() === 'PUT') { const t = r.request().postDataJSON().target; goal = { ...goal, own: t, target: t ?? 50 }; } await json(r, goal); };
    const slowly = async r => { const st = new URL(r.request().url()).searchParams.get('status'); await new Promise(z => setTimeout(z, st === 'open' ? 900 : 100)); await json(r, [{ id: 70, subject: `Statut demandé ${st || 'tous'}`, owner_tag: 'membre7', status: 'open', priority: 'normal' }]).catch(() => {}); };
    await page.route(own, answer); await page.route(goals, target); await page.route(recent, slowly);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const moves = page.locator('[data-home="moves"]');
    await step('ordre de la page : à faire, la journée, mon mois, l\'espace', async () => { const tops = []; for (const n of ['À faire maintenant', 'Prévu aujourd\'hui', 'Objectif du mois', 'Chiffres de l\'espace']) tops.push((await page.getByRole('heading', { name: n, exact: true }).boundingBox()).y); return tops.every((y, i) => !i || y > tops[i - 1]); });
    await step('ce qui a bougé : la suite sur demande', async () => { if (await moves.getByRole('listitem').count() !== 6) return false; await moves.getByRole('button', { name: 'Afficher 2 de plus' }).click(); return await moves.getByRole('listitem').count() === 8; });
    await page.getByRole('heading', { name: 'Prévu aujourd\'hui' }).evaluate(e => e.scrollIntoView()); await page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile-' : ''}accueil-journee.png`) });
    await step('derniers tickets : la réponse tardive ne remplace pas la bonne', async () => { await moves.getByRole('button', { name: 'Derniers tickets' }).click(); await moves.getByRole('button', { name: 'Ouverts' }).click(); await moves.getByRole('button', { name: 'Fermés' }).click(); await seen(moves.getByText('Statut demandé closed')); await page.waitForResponse(r => r.url().includes('status=open'), { timeout: 3000 }).catch(() => {}); return await moves.getByText('Statut demandé closed').count() === 1 && await moves.getByText('Statut demandé open').count() === 0; });
    await step('chiffres : un seul ouvert, gardé dans l\'adresse', async () => { await page.getByRole('button', { name: /^Délais et satisfaction/ }).click(); await page.getByRole('button', { name: /^Heures d'arrivée/ }).click(); await seen(page.getByText('sur les 30 derniers jours')); if (await page.getByText('Résolution, en moyenne').count() || !page.url().endsWith('?chiffres=heures')) return false; await page.reload({ waitUntil: 'networkidle' }); return seen(page.getByText('sur les 30 derniers jours')); });
    await page.getByRole('heading', { name: 'Objectif du mois' }).evaluate(e => e.scrollIntoView()); await page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile-' : ''}accueil-chiffres.png`) });
    await step('vers « Mon activité »', async () => { await page.getByRole('link', { name: /^Ouvrir « Mon activité »/ }).click(); await page.waitForURL(/\/activite$/, { timeout: 4000 }); return seen(page.getByText('1030', { exact: true })); });
    await step('changer de période vite : la dernière demandée reste', async () => { const late = page.waitForResponse(r => r.url().includes('period=7'), { timeout: 4000 }); await page.getByRole('button', { name: '7 jours', exact: true }).click(); await page.getByRole('button', { name: '90 jours', exact: true }).click(); await seen(page.getByText('1090', { exact: true })); await late; await page.waitForTimeout(100); return await page.getByText('1090', { exact: true }).count() === 1 && await page.getByText('1007', { exact: true }).count() === 0 && page.url().includes('periode=90'); });
    await step('objectif : le mien, puis celui de l\'espace', async () => { const g = page.locator('[data-goal]'); await g.getByRole('button', { name: 'Changer mon objectif' }).click(); const box = g.getByLabel('Tickets à traiter dans le mois'); await box.fill('0'); if (!await g.getByRole('button', { name: 'Enregistrer' }).isDisabled()) return false; await box.fill('30'); await box.press('Enter'); await seen(g.getByText('sur 30 tickets traités')); await g.getByRole('button', { name: 'Changer mon objectif' }).click(); await g.getByRole('button', { name: /^Reprendre celui de l'espace/ }).click(); return seen(g.getByText('sur 50 tickets traités')); });
    await page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile-' : ''}activite-objectif.png`), fullPage: true });
    await step('/staff d\'un membre du support mène à ses chiffres', async () => { state.me = { role: 'support' }; await page.goto(base + '/staff', { waitUntil: 'networkidle' }); await page.waitForURL(/\/activite\?periode=month$/, { timeout: 4000 }); return calls.at(-1) === 'month' && seen(page.getByRole('heading', { name: 'Mon activité' })); });
    state.me = null;
    await page.unroute(own, answer); await page.unroute(goals, target); await page.unroute(recent, slowly);
    if (wrong.length) failures.push(`[${theme}] accueil et activité : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} accueil et activité : journée, chiffres, périodes, objectif, ancienne adresse`);
  }
  // v21.1: the search page: an answer that comes late never replaces the one asked for, the rest does not wait
  // for the messages, the address holds everything, the arrows go through the results, the last searches
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('recherche')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], calls = [];
    const step = async (what, fn) => { const ok = await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; }); if (!ok) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-recherche-${wrong.length}.png`) }).catch(() => {}); } };
    const seen = l => l.first().waitFor({ timeout: 5000 }).then(() => true), json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const results = u => u.pathname === '/api/search/results', last = u => u.pathname === '/api/search/recent';
    const known = { com: 900, commande: 300, paiement: 300 }, base_ = MOCK['/api/search/results'];
    let kept = ['facture novembre', 'imprimante'];
    const answer = async r => {
      const p = Object.fromEntries(new URL(r.request().url()).searchParams); calls.push(p);
      await new Promise(z => setTimeout(z, p.types === 'messages' ? 900 : known[p.q] ?? 0));
      const none = p.q.startsWith('comande') && p.exact, types = p.type ? [p.type] : p.types ? p.types.split(',') : null;
      const groups = base_.groups.filter(g => !types || types.includes(g.type)).map(g => (none ? { ...g, total: 0, capped: false, items: [] }
        : g.type !== 'tickets' ? g : { ...g, total: 45, items: p.type ? Array.from({ length: 20 }, (_, i) => ({ id: 100 * (Number(p.page) || 1) + i, subject: `${p.q} page ${p.page} ligne ${i}`, owner: 'membre', status: p.status || 'open' })) : [{ ...g.items[0], subject: `Résultat de ${p.q}` }, g.items[1]] }));
      await json(r, { terms: [p.q], groups, ...(p.q.startsWith('comande') && !p.exact ? { corrected: 'commande' } : {}) }).catch(() => {});
    };
    const recents = async r => { const q = r.request(), b = q.method() === 'GET' ? null : q.postDataJSON(); if (q.method() === 'POST') kept = [b.q, ...kept.filter(x => x !== b.q)]; if (q.method() === 'DELETE') kept = b?.q ? kept.filter(x => x !== b.q) : []; await json(r, kept); };
    await page.route(results, answer); await page.route(last, recents);
    await page.goto(base + '/search', { waitUntil: 'networkidle' });
    const box = page.getByRole('searchbox', { name: 'Rechercher partout' }), tab = n => page.getByRole('group', { name: 'Type de résultat' }).getByRole('button', { name: n }), hits = page.locator('[data-results] a[data-hit]');
    await step('une recherche récente reprise', async () => { await page.getByRole('button', { name: 'imprimante', exact: true }).click(); await seen(page.getByText('Résultat de imprimante')); return page.url().endsWith('?q=imprimante') && await box.inputValue() === 'imprimante'; });
    await step('la réponse tardive ne remplace pas la bonne', async () => { const late = page.waitForResponse(r => /[?&]q=com&/.test(r.url()) && r.url().includes('tickets'), { timeout: 5000 }); await box.fill('com'); await page.waitForTimeout(350); await box.fill('commande'); await seen(page.getByText('Résultat de commande')); await late; await page.waitForTimeout(100); return await page.getByText('Résultat de commande').count() === 1 && await page.getByText('Résultat de com', { exact: true }).count() === 0; });
    await step('le reste n\'attend pas les messages', async () => { await box.fill('paiement'); await seen(page.getByText('Résultat de paiement')); if (!await page.getByText('Lecture des messages…').count()) return false; await seen(page.locator('[data-results="messages"]')); return await page.getByText('Résultat de paiement').count() === 1 && await page.getByText('Lecture des messages…').count() === 0; });
    await step('au clavier : du champ aux résultats et retour', async () => { await box.focus(); await page.keyboard.press('ArrowDown'); if (!await hits.first().evaluate(e => e === document.activeElement)) return false; await page.keyboard.press('ArrowDown'); if (!await hits.nth(1).evaluate(e => e === document.activeElement)) return false; await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); return box.evaluate(e => e === document.activeElement); });
    await step('un type, une page, un filtre : dans l\'adresse', async () => { await tab(/^Tickets/).click(); await seen(page.getByText('paiement page 1 ligne 19')); await page.getByRole('button', { name: 'Page suivante' }).click(); await seen(page.getByText('paiement page 2 ligne 0')); if (!/type=tickets/.test(page.url()) || !/page=2/.test(page.url())) return false; await page.getByLabel('Statut', { exact: true }).selectOption('closed'); await seen(page.getByText('paiement page 1 ligne 0')); return /statut=closed/.test(page.url()) && !/page=/.test(page.url()) && calls.some(c => c.type === 'tickets' && c.status === 'closed' && c.page === '1'); });
    await step('un résultat ouvert, puis retour : même recherche', async () => { await hits.first().click(); await page.waitForURL(/\/tickets\/100$/, { timeout: 4000 }); await page.goBack(); await seen(page.getByText('paiement page 1 ligne 0')); return await box.inputValue() === 'paiement' && await page.getByLabel('Statut', { exact: true }).inputValue() === 'closed' && kept[0] === 'paiement'; });
    await step('retour : tous les types', async () => { await page.goBack(); await page.goBack(); await seen(page.locator('[data-results="contacts"]')); return !/type=/.test(page.url()); });
    await step('faute de frappe : dite', async () => { await box.fill('comande'); return seen(page.getByText('Rien pour « comande ». Résultats pour « commande ».')); });
    await page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile-' : ''}recherche-corrigee.png`) });
    await step('recherches récentes effacées une par une, puis toutes', async () => { await box.fill(''); const list = page.locator('[data-recent]'); await seen(list); await list.getByRole('button', { name: 'Oublier « imprimante »' }).click(); await page.waitForFunction(() => !document.querySelector('[data-recent]')?.textContent.includes('imprimante'), null, { timeout: 4000 }); await list.getByRole('button', { name: 'Tout effacer' }).click(); return seen(page.getByText('Commence à taper pour chercher')); });
    if (!mobile) await step('palette : mêmes résultats, et la suite dans la page', async () => {
      await page.keyboard.press('Control+k'); const pal = page.getByRole('dialog', { name: 'Palette de commandes' }); await pal.getByRole('combobox').fill('commande');
      await seen(pal.getByRole('option', { name: /Claire Commande/ })); if (!calls.at(-1).types || calls.at(-1).types.includes('messages')) return false;
      await pal.getByRole('option', { name: 'Chercher partout, messages compris' }).click(); await page.waitForURL(/\/search\?q=commande$/, { timeout: 4000 }); return await seen(page.getByText('Résultat de commande')) && await box.inputValue() === 'commande';
    });
    await page.unroute(results, answer); await page.unroute(last, recents);
    if (wrong.length) failures.push(`[${theme}] recherche : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} recherche : réponses tardives, clavier, adresse, retour, récentes, palette`);
  }
  // v20: the daily work. The views, a ticket read beside its list, « Ma file » by what is expected, and an
  // action on several tickets shown before it is applied
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('quotidien')))) {
    state.anonymous = false;
    const calls = [], wrong = [];
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const saved = { id: 7, name: 'Paiements urgents', filters: { status: 'open', priority: 'urgent' }, is_default: false, pinned: false, shared: false };
    const record = r => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === 'GET' && u.pathname === '/api/ticket-views') return r.fulfill(json([saved]));
      if (q.method() === 'GET' || u.pathname.endsWith('/presence') || ['/api/tickets/counts', '/api/profile/prefs'].includes(u.pathname)) return r.fallback();
      calls.push([q.method(), u.pathname, q.postDataJSON()]);
      return r.fallback();
    };
    await page.route(API, record);
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v200-${mobile ? 'mobile' : theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = url => page.goto(base + url, { waitUntil: 'networkidle' });
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    const shot = name => page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile' : theme}-quotidien-${name}.png`) });
    const label = `[${mobile ? 'mobile' : theme}]`, preview = page.locator('[data-ticket-preview]');
    const views = page.getByRole('group', { name: 'Vues', exact: true });
    await step('vues : les principales en vue, les autres dans un menu', async () => {
      await go('/tickets'); await views.getByRole('button', { name: /^À répondre/ }).click({ timeout: 4000 });
      if (await views.getByRole('button', { name: /^À répondre/ }).getAttribute('aria-pressed') !== 'true' || await views.getByRole('button', { name: /^Fermés/ }).count()) return false;
      await views.getByRole('button', { name: 'Plus de vues' }).click(); await axe(page, `${label} plus de vues`, '[role="dialog"]'); await shot('vues');
      await page.getByRole('button', { name: /^Fermés/ }).click();
      return await views.getByRole('button', { name: /^Fermés/ }).getAttribute('aria-pressed') === 'true';
    });
    await step('vue enregistrée : renommée, puis remise à jour', async () => {
      await go('/tickets'); await page.getByRole('button', { name: 'Options de la vue « Paiements urgents »' }).click({ timeout: 4000 });
      await page.getByRole('button', { name: 'Renommer', exact: true }).click(); const d = page.getByRole('dialog');
      await d.getByRole('textbox').fill('Paiements à voir'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      if (sent('PATCH', '/api/ticket-views/7')?.[2].name !== 'Paiements à voir') return false;
      calls.length = 0;
      await page.getByRole('button', { name: /^Paiements (à voir|urgents)/ }).click(); await page.getByRole('button', { name: /^Retirer le filtre Priorité/ }).click({ timeout: 4000 });
      await page.getByRole('button', { name: /^Mettre à jour «/ }).click({ timeout: 4000 }); await page.waitForTimeout(300);
      const f = sent('PATCH', '/api/ticket-views/7')?.[2].filters;
      return f?.status === 'open' && !f.priority;
    });
    await step('Ma file : trois groupes, l\'aperçu sans quitter la liste', async () => {
      await go('/queue'); await page.getByRole('region', { name: /^Attendent une réponse/ }).getByText('Attend une première réponse depuis').waitFor({ timeout: 4000 });
      const order = await page.locator('[data-group]').evaluateAll(l => l.map(x => x.dataset.group).join()); await axe(page, `${label} Ma file`); await shot('file');
      await page.getByRole('button', { name: 'Aperçu du ticket #1' }).click(); await preview.getByText('Problème de paiement 1').first().waitFor({ timeout: 5000 });
      await page.waitForTimeout(400); await axe(page, `${label} aperçu d'un ticket`); await shot('apercu');
      const here = new URL(page.url()).pathname === '/queue';
      if (mobile) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); return here && order === 'late,reply,rest' && await preview.count() === 0; }
      return here && order === 'late,reply,rest' && await page.getByRole('heading', { name: 'Ma file' }).isVisible();
    });
    if (!mobile) {
      await step('liste : aperçu au clavier, suivi de la ligne, puis refermé', async () => {
        await go('/tickets'); await page.keyboard.press('j'); await page.keyboard.press('p'); await preview.waitFor({ timeout: 5000 });
        const first = await preview.getAttribute('aria-label'); await page.keyboard.press('j'); await page.waitForTimeout(400);
        const second = await preview.getAttribute('aria-label'); await page.keyboard.press('p'); await page.waitForTimeout(300);
        return first === 'Ticket #1' && second === 'Ticket #2' && await preview.count() === 0 && new URL(page.url()).pathname === '/tickets';
      });
      await step('sur plusieurs tickets : vu avant, puis appliqué à ceux qui changent', async () => {
        await go('/tickets'); await page.keyboard.press('j'); await page.keyboard.press('x'); await page.keyboard.press('j'); await page.keyboard.press('x'); await page.keyboard.press('j'); await page.keyboard.press('x');
        const bar = page.getByRole('region', { name: 'Actions sur la sélection' }); await bar.getByText('3 sélectionné(s)').waitFor({ timeout: 4000 });
        await bar.getByRole('button', { name: 'Priorité' }).click(); await bar.getByRole('button', { name: 'Statut' }).click();
        if (await bar.locator('[data-menu]').count() !== 1) return false;
        await axe(page, `${label} actions sur la sélection`); await shot('selection');
        await bar.getByRole('button', { name: 'Priorité' }).click(); await bar.getByRole('button', { name: 'Urgent', exact: true }).click();
        const d = page.getByRole('dialog'); await d.getByText('2 ticket(s) vont changer').waitFor({ timeout: 4000 }); await d.getByText('Ticket fermé').waitFor({ timeout: 4000 });
        await axe(page, `${label} avant d'appliquer`); await shot('avant');
        if (sent('POST', '/api/tickets/bulk')) return false;
        await d.getByRole('button', { name: 'Appliquer' }).click(); await page.waitForTimeout(300);
        const b = sent('POST', '/api/tickets/bulk')?.[2];
        return b?.action === 'priority' && b.value === 'urgent' && b.ids.join() === '1,2' && await d.count() === 0;
      });
      await step('boîte d\'équipe : ce qui est attendu, et l\'aperçu', async () => {
        await go('/boite'); await page.locator('main [data-next]').first().waitFor({ timeout: 4000 }); await shot('boite'); return true;
      });
    }
    await page.unroute(API, record);
    if (wrong.length) failures.push(`${label} travail quotidien : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${mobile ? 'mobile' : theme} travail quotidien : vues, Ma file, aperçu, sélection`);
  }
  // v20: the templates (from an example, tried on a ticket, saved), the macro seen before it leaves, a reply
  // kept for later, and the history of a ticket
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('reponses')))) {
    state.anonymous = false;
    const calls = [], wrong = [], asked = [];
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const later = [{ id: 41, ticket_id: 1, sender_id: '1', sender_tag: 'Daryu', content: 'Ton remboursement est parti.', send_at: new Date(Date.now() + 864e5).toISOString(), sent: 0, editable: true, ticket_status: 'open', subject: 'Problème de paiement 1' }];
    const record = r => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === 'GET') {
        if (u.pathname === '/api/messages') return r.fulfill(json(u.searchParams.get('ticket_id') === '1' ? later : []));
        if (u.pathname.endsWith('/journal')) asked.push(u.searchParams.toString());
        return r.fallback();
      }
      if (u.pathname.endsWith('/presence') || ['/api/tickets/counts', '/api/profile/prefs'].includes(u.pathname)) return r.fallback();
      calls.push([q.method(), u.pathname, q.postDataJSON()]);
      if (u.pathname === '/api/templates') return r.fulfill(json({ id: 9, ...q.postDataJSON(), use_count: 0 }));
      if (u.pathname === '/api/tickets/1/apply-template') return r.fulfill(json({ applied: [], warnings: [] }));
      return r.fallback();
    };
    await page.route(API, record);
    const label = `[${mobile ? 'mobile' : theme}]`;
    const step = async (what, fn) => { calls.length = 0; asked.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v200b-${mobile ? 'mobile' : theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = url => page.goto(base + url, { waitUntil: 'networkidle' });
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    const shot = name => page.screenshot({ path: path.join(OUT, `${mobile ? 'mobile' : theme}-reponses-${name}.png`) });
    await step('modèle : parti d\'un exemple, essayé, enregistré', async () => {
      await go('/modeles'); await page.getByRole('link', { name: /^Demander des précisions/ }).click({ timeout: 4000 });
      const text = page.getByRole('textbox', { name: 'Réponse', exact: true });
      if (!(await text.inputValue()).startsWith('Bonjour {{username}},')) return false;
      await page.getByRole('region', { name: 'Le texte reçu' }).getByText('entre de bonnes mains').waitFor({ timeout: 5000 });
      await text.press('Control+End'); await page.getByRole('button', { name: 'Numéro du ticket', exact: true }).click();
      if (!(await text.inputValue()).endsWith('{{ticket_id}}')) return false;
      await page.getByText('Ce changement de statut n\'est pas prévu').waitFor({ timeout: 4000 }); await axe(page, `${label} nouveau modèle`); await shot('modele');
      if (sent('POST', '/api/templates')) return false;
      await page.getByRole('button', { name: 'Créer le modèle' }).click(); await page.waitForTimeout(400);
      const b = sent('POST', '/api/templates')?.[2];
      return b?.scope === 'personal' && b.actions.stage === 'waiting' && b.actions.assignSelf === true && b.content.endsWith('{{ticket_id}}') && page.url().endsWith('/modeles/9');
    });
    await step('modèle d\'un autre : lu, essayé, dupliqué, pas changé', async () => {
      await go('/modeles/2'); await page.getByText('Duplique-le pour avoir le tien.').waitFor({ timeout: 4000 });
      if (!await page.getByRole('textbox', { name: 'Réponse', exact: true }).isDisabled() || await page.getByRole('button', { name: 'Enregistrer', exact: true }).count()) return false;
      await page.getByRole('button', { name: 'Dupliquer' }).click(); await page.waitForTimeout(300);
      return await page.getByLabel('Nom', { exact: true }).inputValue() === 'Dossier transmis (copie)' && page.url().endsWith('/modeles/nouveau');
    });
    await step('ticket : la macro montrée avant l\'envoi, retirée d\'un clic', async () => {
      await go('/tickets/1'); const reply = page.getByRole('button', { name: 'Répondre', exact: true }).last(); if (mobile) await reply.click({ timeout: 4000 });
      await page.getByRole('button', { name: 'Modèles', exact: true }).click({ timeout: 4000 });
      if (await page.getByLabel('Nom du modèle').count()) return false;
      await page.getByRole('button', { name: /^Dossier transmis/ }).click();
      const strip = page.getByRole('region', { name: 'Ce que fera la macro à l\'envoi' }); await strip.getByText('Ne se fera pas').waitFor({ timeout: 4000 });
      await axe(page, `${label} macro avant l'envoi`); await shot('macro');
      const early = calls.filter(c => c[1].endsWith('/apply-template') || c[1].endsWith('/reply'));
      if (early.length) { console.log(`      parti avant l'envoi : ${JSON.stringify(early)}`); return false; }
      await strip.getByRole('button', { name: 'Envoyer sans les actions' }).click(); await strip.waitFor({ state: 'detached', timeout: 4000 }); return true;
    });
    await step('réponse gardée pour plus tard, et celles déjà prévues', async () => {
      const planned = page.getByRole('region', { name: 'Messages programmés' }); await planned.getByText('Partira le').waitFor({ timeout: 4000 });
      await page.getByRole('button', { name: 'Plus tard', exact: true }).click({ timeout: 4000 }); const d = page.getByRole('dialog');
      if (!(await d.getByLabel('Message').inputValue()).startsWith('Bonjour')) return false;
      await d.getByRole('button', { name: 'Demain 9 h' }).click(); await axe(page, `${label} envoyer plus tard`); await shot('plus-tard');
      await d.getByRole('button', { name: 'Programmer', exact: true }).click(); await page.waitForTimeout(400);
      const b = sent('POST', '/api/messages')?.[2];
      return b?.ticket_id === 1 && new Date(b.send_at) > new Date() && b.content.startsWith('Bonjour') && await d.count() === 0;
    });
    await step('historique : avant et après, par nature, plus ancien', async () => {
      await go('/tickets/1?onglet=historique'); const line = page.locator('[data-journal="ticket_stage"]'); await line.getByText('Attente fournisseur').waitFor({ timeout: 4000 });
      if (!(await line.innerText()).includes('Ouvert') || !(await page.locator('[data-journal="ticket_priority"]').innerText()).includes('par la règle')) return false;
      await axe(page, `${label} historique`); await shot('historique');
      await page.getByRole('button', { name: 'Voir plus ancien' }).click(); await page.waitForTimeout(200);
      await page.getByRole('button', { name: 'Personnes', exact: true }).click(); await page.waitForTimeout(300);
      return asked.includes('before=71') && asked.includes('kind=people');
    });
    await page.unroute(API, record);
    if (wrong.length) failures.push(`${label} réponses : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${mobile ? 'mobile' : theme} réponses : modèles, essai, macro, plus tard, historique`);
  }
  // v17: a card dragged with the mouse (Firefox has its own rules for that), moved from the keyboard with the
  // reason of a refusal, the groupings, the filters of the list, a limit; scheduled messages
  if ((theme === 'dark' || engine === 'firefox') && (!SOME.length || SOME.some(x => x.startsWith('kanban')))) {
    state.anonymous = false;
    const calls = [], asked = [], wrong = [];
    const T = (id, o = {}) => ({ ...MOCK['/api/tickets/board'].columns[0].tickets[0], id, owner_tag: `membre${id}`, subject: `Sujet ${id}`, assignees: [], ...o });
    const BOARDS = {
      assignee: { group: 'assignee', step: 50, hidden: 3, columns: [{ key: 'none', total: 1, tickets: [T(21)] }, { key: '1', label: 'Daryu', me: true, total: 1, tickets: [T(22, { assignees: [{ user_id: '1', username: 'Daryu' }] })] }, { key: '2', label: 'Lina', total: 0, tickets: [] }] },
      team: { group: 'team', step: 50, columns: [{ key: 'none', total: 1, tickets: [T(23)] }, { key: '1', label: 'Paiements', total: 0, tickets: [] }] },
      priority: { group: 'priority', step: 50, columns: [{ key: 'urgent', total: 1, limit: 1, all: 1, tickets: [T(24, { priority: 'urgent' })] }, { key: 'normal', total: 1, tickets: [T(25, { priority: 'normal' })] }, { key: 'low', total: 0, tickets: [] }] },
    };
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const record = r => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === 'GET' && u.pathname === '/api/tickets/board') { asked.push(u.searchParams); const b = BOARDS[u.searchParams.get('group')]; return b ? r.fulfill(json(b)) : r.fallback(); }
      if (q.method() === 'GET' || u.pathname.endsWith('/presence') || ['/api/tickets/counts', '/api/profile/prefs'].includes(u.pathname)) return r.fallback();
      calls.push([q.method(), u.pathname, q.postDataJSON()]);
      return r.fulfill(json({ ok: true }));
    };
    await page.route(API, record);
    const step = async (what, fn) => { calls.length = 0; asked.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v170-${wrong.length}.png`) }).catch(() => {}); } };
    const go = url => page.goto(base + url, { waitUntil: 'networkidle' });
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    const col = name => page.getByRole('region', { name, exact: true });
    const card = id => page.locator(`[data-card$=":${id}"]`);
    await page.evaluate(() => ['kanbanGroup', 'kanbanDisplay'].forEach(k => localStorage.removeItem(k)));
    await step('carte glissée à la souris', async () => {
      await go('/kanban'); await card(1).waitFor({ timeout: 4000 });
      await card(1).dragTo(col('En cours'), { timeout: 5000 }); await page.waitForTimeout(300);
      return sent('PATCH', '/api/tickets/1/move')?.[2].stage === 'in_progress';
    });
    await step('au clavier : refus expliqué, puis déplacée et le focus la suit', async () => {
      await go('/kanban'); const opener = page.getByRole('button', { name: 'Déplacer le ticket #1', exact: true });
      await opener.focus(); await page.keyboard.press('Enter');
      const menu = page.getByRole('dialog', { name: 'Déplacer le ticket #1' });
      await menu.getByText('demande qu\'une personne soit assignée').waitFor({ timeout: 4000 }); if (!engine) await axe(page, `[${theme}] déplacer une carte`);
      await menu.getByRole('button', { name: /^En attente/ }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
      if (calls.length) return false;
      await menu.getByRole('button', { name: 'En cours', exact: true }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
      return sent('PATCH', '/api/tickets/1/move')?.[2].stage === 'in_progress' && await page.evaluate(() => document.activeElement?.dataset.card) === 'in_progress:1' && await page.getByRole('status').filter({ hasText: 'Ticket #1 déplacé' }).count() === 1;
    });
    await step('par personne : prise par une autre, sans rester à personne', async () => {
      await go('/kanban'); await page.getByLabel('Regrouper par').selectOption('assignee'); await col('Daryu (moi)').waitFor({ timeout: 4000 }); if (!engine) await axe(page, `[${theme}] Kanban par personne`);
      await card(22).dragTo(col('Lina'), { timeout: 5000 }); await page.waitForTimeout(400);
      return new URL(page.url()).searchParams.get('groupe') === 'assignee' && calls.map(c => `${c[0]} ${c[1]}`).join() === 'POST /api/tickets/22/assignees,DELETE /api/tickets/22/assignees/1' && calls[0][2].user_id === '2';
    });
    await step('par équipe', async () => {
      await go('/kanban?groupe=team'); await card(23).dragTo(col('Paiements'), { timeout: 5000 }); await page.waitForTimeout(300);
      return sent('PATCH', '/api/tickets/23/team')?.[2].teamId === 1;
    });
    await step('limite dépassée : signalée, le déplacement passe', async () => {
      await go('/kanban?groupe=priority'); await col('Urgent').getByText('1 sur 1').waitFor({ timeout: 4000 });
      await card(25).dragTo(col('Urgent'), { timeout: 5000 });
      await page.getByText('« Urgent » dépasse sa limite de 1').waitFor({ timeout: 4000 });
      return sent('PATCH', '/api/tickets/25/priority')?.[2].priority === 'urgent';
    });
    await step('limite posée', async () => {
      await go('/kanban?groupe=priority'); await page.getByRole('button', { name: 'Limite de la colonne Normal' }).click({ timeout: 4000 });
      await page.getByLabel('Nombre de tickets à ne pas dépasser').fill('8'); await page.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.waitForTimeout(200);
      const b = sent('PUT', '/api/tickets/board/limit')?.[2];
      return b?.group === 'priority' && b.column === 'normal' && b.limit === 8;
    });
    await step('filtres de l\'adresse envoyés avec le regroupement', async () => {
      await go('/kanban?groupe=team&priority=urgent');
      return asked.at(-1).get('group') === 'team' && asked.at(-1).get('priority') === 'urgent' && await page.getByRole('button', { name: /Retirer le filtre Priorité/ }).count() === 1;
    });
    // v22.4: the lines, a card moved to another line and column at once, what is folded, the view that keeps it all
    const cell = name => page.getByRole('group', { name, exact: true });
    await step('lignes : choisies, dans l\'adresse, demandées au serveur', async () => {
      await page.setViewportSize({ width: 1440, height: 1700 }); await go('/kanban?groupe=stage'); await page.getByLabel(/^Lignes/).selectOption('assignee'); await page.getByRole('region', { name: 'Lina' }).waitFor({ timeout: 4000 }); if (!engine) await axe(page, `[${theme}] Kanban en lignes`);
      return new URL(page.url()).searchParams.get('lignes') === 'assignee' && asked.at(-1).get('rows') === 'assignee' && await cell('Lina, En attente').getByRole('article').count() === 2;
    });
    await step('glisser vers une autre ligne et une autre colonne : la personne d\'abord, chaque fois avec la valeur vue', async () => {
      await page.locator('[data-card="1|open:1"]').dragTo(cell('Lina, En cours'), { timeout: 5000 }); await page.getByRole('status').filter({ hasText: 'Ticket #1 déplacé : En cours, Lina' }).waitFor({ state: 'attached', timeout: 4000 });
      return JSON.stringify(calls) === JSON.stringify([['POST', '/api/tickets/1/assignees', { user_id: '2', expected: ['1'] }], ['DELETE', '/api/tickets/1/assignees/1', { expected: ['1', '2'] }], ['PATCH', '/api/tickets/1/move', { stage: 'in_progress', expected: 'open' }]]);
    });
    await step('au clavier : changer de ligne, le focus suit', async () => {
      await go('/kanban?groupe=stage&lignes=assignee'); await cell('Daryu (moi), En cours').getByRole('button', { name: 'Déplacer le ticket #3', exact: true }).press('Enter');
      const row = page.getByRole('group', { name: 'Mettre sur la ligne' }); await row.getByRole('button', { name: 'Lina', exact: true }).press('Enter'); await page.waitForFunction(() => document.activeElement?.dataset.card === '2|in_progress:3', null, { timeout: 4000 });
      return calls.map(c => c[0]).join() === 'POST,DELETE';
    });
    await step('quelqu\'un a changé le ticket entre-temps : la suite ne part pas, et cela se dit', async () => {
      const stop = r => (r.request().method() === 'PATCH' ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Ce champ a été modifié entre-temps', conflict: { field: 'stage', current: 'waiting' } }) }) : r.fallback());
      await go('/kanban?groupe=stage&lignes=assignee'); state.expect409 = true; await page.route('**/api/tickets/1/move', stop);
      await page.locator('[data-card="1|open:1"]').dragTo(cell('Lina, En cours'), { timeout: 5000 }); await page.getByText('le déplacement n\'a été fait qu\'en partie').waitFor({ timeout: 4000 });
      await page.unroute('**/api/tickets/1/move', stop); state.expect409 = false;
      return await page.getByText('Ce champ a été modifié entre-temps').isVisible();
    });
    await step('organisation : la ligne ne change pas, et on dit pourquoi', async () => {
      const org = { group: 'stage', rows: 'organization', step: 10, total: 1, moreLines: 0, columns: [{ key: 'open', total: 1 }, { key: 'in_progress', total: 0 }], lines: [{ key: '1', label: 'Acme', total: 1 }], cells: [{ row: '1', column: 'open', total: 1, tickets: [T(26, { organization_id: 1 })] }] };
      const only = r => (new URL(r.request().url()).searchParams.get('rows') === 'organization' ? r.fulfill(json(org)) : r.fallback()), BOARD = u => u.pathname === '/api/tickets/board';
      await page.route(BOARD, only); await go('/kanban?groupe=stage&lignes=organization'); await page.getByRole('button', { name: 'Déplacer le ticket #26' }).click({ timeout: 4000 });
      const menu = page.getByRole('dialog', { name: 'Déplacer le ticket #26' }), good = await menu.getByRole('group').count() === 1 && await menu.getByRole('button', { name: 'En cours', exact: true }).isVisible() && await page.getByText('L\'organisation vient du demandeur').isVisible();
      await page.unroute(BOARD, only); return good;
    });
    await step('lignes et colonnes repliées : gardées dans l\'adresse ; la suite d\'une case', async () => {
      await go('/kanban?groupe=stage&lignes=assignee'); await page.getByRole('region', { name: 'Lina' }).getByRole('button', { name: /^Lina/ }).click({ timeout: 4000 }); await page.getByRole('button', { name: 'Replier la colonne En attente' }).click();
      await page.getByRole('button', { name: 'Afficher la suite (10)' }).click(); await page.getByText('#31', { exact: true }).waitFor({ timeout: 4000 });
      const u = new URL(page.url()).searchParams, more = asked.find(q => q.has('row'));
      return u.get('plis') === '2' && u.get('repli') === 'waiting' && !await cell('Lina, En attente').count() && more?.get('row') === '1' && more.get('column') === 'open' && more.get('offset') === '2';
    });
    await step('vue enregistrée avec sa présentation', async () => {
      await go('/kanban?groupe=team&lignes=priority'); await page.getByRole('button', { name: 'Enregistrer la vue' }).click({ timeout: 4000 }); const d = page.getByRole('alertdialog').or(page.getByRole('dialog')).last();
      await d.getByRole('textbox').fill('Par équipe'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      return sent('POST', '/api/ticket-views')?.[2].filters.board === 'groupe=team&lignes=priority';
    });
    await page.evaluate(() => localStorage.removeItem('kanbanDisplay')); await page.setViewportSize({ width: 1440, height: 900 });
    await step('message programmé : par jour, texte changé', async () => {
      await go('/messages'); await page.getByText('Ticket fermé : ne partira pas').waitFor({ timeout: 4000 });
      await page.getByRole('button', { name: 'Modifier le message du ticket #8' }).click(); const d = page.getByRole('dialog'); await d.getByLabel('Message').fill('Votre colis arrive demain.'); if (!engine) await axe(page, `[${theme}] message programmé`);
      await d.getByRole('button', { name: 'Enregistrer' }).click(); await page.waitForTimeout(300);
      return sent('PATCH', '/api/messages/1')?.[2].content === 'Votre colis arrive demain.' && await page.getByRole('main').getByRole('heading', { level: 3 }).count() >= 2;
    });
    await step('message programmé : ticket trouvé par son sujet', async () => {
      await go('/messages'); await page.getByRole('main').getByRole('button', { name: 'Programmer', exact: true }).click(); const d = page.getByRole('dialog');
      await d.getByRole('button', { name: 'Programmer' }).click(); await page.getByText('Tous les champs sont requis').waitFor({ timeout: 4000 });
      await d.getByPlaceholder('Numéro, sujet ou demandeur').fill('fact'); await d.getByRole('button', { name: /^#\d+/ }).first().click({ timeout: 4000 });
      await d.getByLabel('Message').fill('Bonjour'); await d.getByLabel('Envoyer le').fill('2030-01-02T09:30'); await d.getByRole('button', { name: 'Programmer' }).click(); await page.waitForTimeout(300);
      const b = sent('POST', '/api/messages')?.[2];
      return b?.ticket_id > 0 && b.content === 'Bonjour' && b.send_at.startsWith('2030-01-02');
    });
    await page.unroute(API, record); await page.evaluate(() => localStorage.removeItem('kanbanGroup'));
    if (wrong.length) failures.push(`[${theme}] kanban : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${engine || theme} kanban : glisser, clavier, regroupements, limites, messages programmés`);
  }
  // v18.0-18.1: the automations in one view, then a rule as a diagram: one part opened beside it (kept
  // in the address), steps moved, added and removed, the try-out written on the cards
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => 'schema'.startsWith(x)))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    const step = async (what, fn) => { if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v18-${theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const press = name => page.getByRole('button', { name, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const card = name => page.getByRole('button', { name }).locator('visible=true').first();
    const chosen = l => l.getAttribute('aria-pressed').then(v => v === 'true');
    const lane = page.getByRole('region', { name: 'Alors', exact: true });
    const steps = () => lane.getByRole('button', { name: /^Étape \d/ }).allInnerTexts().then(l => l.map(t => t.split('\n').slice(1).join(' ')));
    const RULES = u => /^\/api\/rules(\/|$)/.test(u.pathname);
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return r.fallback();
      sent.push([q.method(), p, q.postDataJSON()]);
      if (p === '/api/rules/test') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ matched: true, conditions: [{ field: 'channel', ok: true }], actions: [] }) });
      return r.fallback();
    };
    await page.route(RULES, answers);
    await go('/reglages/automatisations');
    await step('vue d\'ensemble : une règle mène à sa page', async () => { await page.getByRole('link', { name: 'Relance du demandeur' }).locator('visible=true').first().click({ timeout: 4000 }); await page.waitForURL(/\/reglages\/regles\/2$/, { timeout: 4000 }); return true; });
    await go('/reglages/regles/1');
    await step('une carte ouvre son réglage, gardé dans l\'adresse', async () => {
      await card(/^Étape 3 Note interne/).click({ timeout: 4000 }); await page.waitForURL(/etape=actions%3A2$/, { timeout: 4000 });
      await page.reload({ waitUntil: 'networkidle' });
      return await chosen(card(/^Étape 3 Note interne/)) && await page.getByRole('heading', { name: 'Étape 3', exact: true }).isVisible() && !await page.getByText('Un ticket est ouvert', { exact: true }).locator('xpath=ancestor::label').count();
    });
    await step('une étape montée reste ouverte', async () => {
      await press('Monter'); await page.waitForURL(/etape=actions%3A1$/, { timeout: 4000 });
      const list = await steps();
      return list[1].startsWith('Note interne') && list[2].startsWith('Ajouter le tag') && await page.evaluate(() => document.activeElement?.id === 'partie');
    });
    await step('une étape ajoutée s\'ouvre, à compléter', async () => {
      await lane.getByRole('button', { name: 'Ajouter une étape' }).click(); await page.getByRole('button', { name: 'Réponse automatique', exact: true }).click({ timeout: 4000 });
      await page.waitForURL(/etape=actions%3A4$/, { timeout: 4000 });
      return await card(/^Étape 5 .*À compléter$/).isVisible() && await page.getByRole('button', { name: 'Publier', exact: true }).isDisabled();
    });
    await step('une étape retirée', async () => { await press('Retirer l\'étape'); await page.waitForURL(/etape=actions%3A3$/, { timeout: 4000 }); return (await steps()).length === 4 && await page.getByRole('button', { name: 'Publier', exact: true }).isEnabled(); });
    await step('une étape envoyée de « Alors » à « Sinon », et retour', async () => {
      const place = page.getByLabel('Déplacer vers', { exact: true });
      await place.selectOption('elseActions'); await page.waitForURL(/etape=elseActions%3A1$/, { timeout: 4000 });
      const three = (await steps()).length;
      await place.selectOption('actions'); await page.waitForURL(/etape=actions%3A3$/, { timeout: 4000 });
      return three === 3 && (await steps()).length === 4;
    });
    await step('conditions ouvertes au clavier', async () => { await card(/^Si /).focus(); await page.keyboard.press('Enter'); await page.waitForURL(/etape=si$/, { timeout: 4000 }); await page.getByLabel('Toutes ou au moins une condition', { exact: true }).waitFor({ timeout: 4000 }); return true; });
    await step('essai écrit sur le schéma, effacé dès que la règle change', async () => {
      await page.getByLabel('Ticket sur lequel essayer').fill('commande'); await page.getByRole('button', { name: /^#8 Commande 1287/ }).click({ timeout: 4000 }); await press('Essayer');
      await page.getByText('La règle s\'appliquerait.').waitFor({ timeout: 4000 });
      const then = await lane.getByText('Se ferait').count(), other = await page.getByRole('region', { name: 'Sinon', exact: true }).getByText('Pas concernée').count(), met = await card(/^Si .*Remplies$/).isVisible();
      await page.getByLabel('Nom de la règle').scrollIntoViewIfNeeded(); await axe(page, `[${theme}] règle essayée`); await page.screenshot({ path: path.join(OUT, `${theme}-regle-essayee.png`) });
      await page.getByLabel('Nom de la règle').fill('Clients VIP du soir'); await page.waitForTimeout(200);
      return sent.find(c => c[1] === '/api/rules/test')?.[2].rule.actions[1].type === 'note' && then === 4 && other === 1 && met && !await lane.getByText('Se ferait').count();
    });
    await step('adresse d\'étape inconnue : le déclencheur', async () => { await go('/reglages/regles/1?etape=foo/1/2:0'); return chosen(card(/^Quand /)); });
    await step('nouvelle règle : vide, titre traduit', async () => { await go('/reglages/regles/nouvelle'); return await page.getByText('Ajoute au moins une étape').isVisible() && await page.getByRole('heading', { name: 'Nouvelle règle', exact: true }).getAttribute('translate') === null && await page.getByRole('button', { name: 'Activer', exact: true }).isDisabled(); });
    // v18.3: from the overview to the passages of one automation, then the step that failed
    await step('journal : passages d\'une automatisation, filtrés, puis l\'étape à corriger', async () => {
      await go('/reglages/automatisations?vue=regles');
      if (!mobile) { const asked = page.waitForRequest(q => q.url().includes('/api/automations/runs?') && q.url().includes('automation=rule:1') && q.url().includes('days=7'), { timeout: 4000 }); await page.getByRole('link', { name: '12 ticket(s)' }).click({ timeout: 4000 }); await asked; } else await go('/reglages/journal-automatisations');
      await page.getByRole('link', { name: 'Corriger l\'étape' }).locator('visible=true').first().click({ timeout: 4000 });
      await page.waitForURL(/\/reglages\/regles\/3\?etape=actions%3A1$/, { timeout: 4000 });
      return chosen(card(/^Étape 2 E-mail à un tiers/));
    });
    // v18.2: a template, its two blanks, then the draft
    await step('modèle : la règle est écrite, rien n\'est créé', async () => {
      sent.length = 0; await go('/reglages/automatisations'); await page.getByRole('link', { name: 'Nouvelle automatisation' }).click({ timeout: 4000 });
      await page.getByRole('link', { name: /^Donner à la bonne équipe/ }).click({ timeout: 4000 });
      await page.getByText('Ouvre chaque carte « À compléter » pour finir ce modèle.').waitFor({ timeout: 4000 });
      return await page.getByLabel('Nom de la règle').inputValue() === 'Donner à la bonne équipe' && await page.getByRole('button', { name: /À compléter$/ }).count() === 2 && await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).isDisabled() && !sent.length;
    });
    await step('modèle complété : enregistré éteint', async () => {
      await card(/^Si /).click(); await page.getByRole('group', { name: 'Valeurs' }).getByRole('button').first().click({ timeout: 4000 });
      await card(/^Étape 1 /).click(); await page.getByLabel('Équipe', { exact: true }).selectOption({ index: 1 });
      await press('Enregistrer le brouillon'); await page.waitForTimeout(300);
      const b = sent.find(c => c[0] === 'POST' && c[1] === '/api/rules')?.[2];
      return b?.active === false && b.conditions[0].values.length === 1 && b.actions[0].type === 'team' && Number.isInteger(b.actions[0].value);
    });
    await page.unroute(RULES, answers);
    if (wrong.length) failures.push(`[${theme}] automatisations et règle en schéma : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} automatisations et règle en schéma`);
  }

  // v19.0: from the overview to one objective, its levels, the try-out with what is written, a ready-made
  // start, the internal limit of a team, a calendar, and a miss justified from the history
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('schema-sla')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    const step = async (what, fn) => { if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v19-${theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const press = name => page.getByRole('button', { name, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const card = name => page.getByRole('button', { name }).locator('visible=true').first();
    const at = async re => { await page.waitForURL(re, { timeout: 4000 }); return true; };
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const record = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return r.fallback();
      if (!/^\/api\/((sla|sla-policies|teams|calendars)(\/|$)|tickets\/\d+\/sla\/)/.test(p)) return r.fallback(); // the rest leaves by itself (presence, drafts)
      const body = q.postDataJSON(); sent.push([q.method(), p, body]);
      if (p === '/api/sla-policies') return r.fulfill(json({ id: 9, policies: [...MOCK['/api/sla-policies'].policies, { ...body, id: 9, position: 9 }] }));
      if (/^\/api\/sla-policies\/\d+$/.test(p)) return r.fulfill(json({ policies: MOCK['/api/sla-policies'].policies.map(x => (x.id === Number(p.split('/').at(-1)) ? { ...x, ...body } : x)) }));
      if (p === '/api/teams/1/ola') return r.fulfill(json(MOCK['/api/teams'].map(x => ({ ...x, ...body }))));
      return r.fallback();
    };
    await page.route(API, record);
    const last = (m, p) => sent.filter(c => c[0] === m && c[1] === p).at(-1)?.[2];
    await go('/reglages/sla');
    await step('vue d\'ensemble : ce qui manque mène à la bonne page', async () => { await page.getByRole('link', { name: 'Ajouter une escalade' }).click({ timeout: 4000 }); return at(/\/reglages\/objectifs-sla\/3$/); });
    await step('vue d\'ensemble : un objectif ouvert seul', async () => { await go('/reglages/sla'); await page.getByRole('link', { name: 'Incidents urgents', exact: true }).click({ timeout: 4000 }); await at(/\/objectifs-sla\/1$/); return await card(/^Tickets concernés/).getAttribute('aria-pressed') === 'true' && await page.getByRole('heading', { name: 'Les délais', exact: true }).count() === 0; });
    await step('niveau ajouté : ouvert, au clavier, sans pourcentage en double', async () => {
      await press('Ajouter un niveau'); await at(/partie=niveau%3A2$/);
      const p = page.getByLabel('Pourcentage du délai'); if (await p.inputValue() !== '75') return false;
      await p.fill('100'); await page.getByText('Un autre niveau est déjà à ce pourcentage.').waitFor({ timeout: 4000 });
      const shut = await page.getByRole('button', { name: 'Enregistrer', exact: true }).isDisabled();
      await p.fill('90'); return shut && await page.getByRole('button', { name: 'Enregistrer', exact: true }).isEnabled() && await card(/^90 % .*après 7 h 12 min$/).isVisible();
    });
    await step('essai avec ce qui est écrit, effacé dès que l\'objectif change', async () => {
      await press('Essayer'); await page.getByText('Rempli, mais moins précis').waitFor({ timeout: 4000 });
      const b = last('POST', '/api/sla/test'); if (!mobile) await axe(page, `[${theme}] objectif essayé`); await page.screenshot({ path: path.join(OUT, `${theme}-objectif-essaye.png`), fullPage: mobile });
      await page.getByLabel('Nom de l\'objectif').fill('Incidents graves'); await page.waitForTimeout(200);
      return b.policy.id === 1 && b.policy.escalations.length === 3 && b.ticket.priority === 'normal' && !await page.getByText('Rempli, mais moins précis').count() && !sent.some(c => c[0] === 'PUT');
    });
    await step('objectif enregistré en entier', async () => { await press('Enregistrer'); await page.getByText('Objectif enregistré').first().waitFor({ timeout: 4000 }); const b = last('PUT', '/api/sla-policies/1'); return b.name === 'Incidents graves' && b.escalations.map(l => l.percent).join() === '50,100,90' && b.escalations[1].teamId === 1 && !await page.getByText('Modifications non enregistrées').count(); });
    await step('modèle : un choix demandé avant de créer, rien n\'est envoyé', async () => {
      sent.length = 0; await go('/reglages/modeles-sla'); await page.getByRole('link', { name: /^Un sujet sensible/ }).click({ timeout: 4000 });
      const make = page.getByRole('button', { name: 'Créer l\'objectif', exact: true }); await make.waitFor({ timeout: 4000 });
      if (!await make.isDisabled() || sent.length) return false;
      await page.getByRole('group', { name: /^Sujets/ }).getByRole('button', { name: 'Paiement', exact: true }).click({ timeout: 4000 }); await make.click({ timeout: 4000 }); await at(/\/objectifs-sla\/9$/).catch(() => null);
      const b = last('POST', '/api/sla-policies'); return b.conditions.subjects.join() === 'Paiement' && b.escalations.length === 2 && b.name === 'Sujet sensible';
    });
    await step('tableau prêt : écrit, puis enregistré ligne par ligne', async () => {
      sent.length = 0; await go('/reglages/objectifs-sla?modele=serre'); if (await page.getByLabel('Urgente — Résolution : heures').inputValue() !== '4' || sent.length) return false;
      await press('Enregistrer le tableau'); await page.getByText('Tableau enregistré').first().waitFor({ timeout: 4000 });
      return sent.filter(c => c[0] === 'POST').map(c => c[2].conditions.priorities.join()).join() === 'normal,low' && last('PUT', '/api/sla-policies/3')?.ttoMinutes === 15 && last('PUT', '/api/sla-policies/2')?.ttrMinutes === 1620;
    });
    await step('délai interne : l\'équipe garde le reste', async () => {
      sent.length = 0; await go('/equipe?tab=equipes'); await page.getByRole('link', { name: /^Régler le délai interne/ }).first().click({ timeout: 4000 }); await at(/equipe-1$/);
      await page.getByLabel('Délai interne : heures').fill('6'); await press('Enregistrer'); await page.getByText('Délai interne enregistré').first().waitFor({ timeout: 4000 });
      const b = last('PUT', '/api/teams/1/ola'); return b.olaMinutes === 360 && Object.keys(b).sort().join() === 'calendarId,escalations,olaMinutes' && b.escalations.length === 1;
    });
    await step('horaires : lundi copié, aperçu demandé avec ce qui est écrit', async () => {
      await go('/reglages/horaires'); await page.getByRole('link', { name: 'Support Paris', exact: true }).click({ timeout: 4000 }); await at(/\/horaires\/1$/);
      await page.waitForTimeout(500); sent.length = 0; await press('Copier du mardi au vendredi'); await page.waitForTimeout(700);
      const b = last('POST', '/api/calendars/preview'); await page.getByText('se termine le').waitFor({ timeout: 4000 });
      return b.calendar.hours.fri.length === 2 && b.calendar.hours.sat.length === 0 && b.minutes === 480 && !sent.some(c => c[0] === 'PUT');
    });
    await step('modifications non enregistrées : demandé avant de partir', async () => { await page.getByRole('navigation', { name: 'Fil d\'Ariane' }).getByRole('link', { name: 'Horaires' }).click({ timeout: 4000 }); await page.getByRole('button', { name: 'Abandonner' }).click({ timeout: 4000 }); return at(/\/reglages\/horaires$/); });
    if (!mobile) await step('historique : les dépassements justifiés, pas les escalades', async () => {
      sent.length = 0; const asked = page.waitForRequest(q => q.url().includes('/api/sla/history') && q.url().includes('policy=equipe-1') && q.url().includes('days=30'), { timeout: 4000 }); await go('/reglages/historique-sla?policy=equipe-1&days=30'); await asked;
      await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check(); await press('Justifier'); await page.getByLabel('Motif du dépassement').fill('Panne générale'); await page.getByRole('dialog').getByRole('button', { name: 'Justifier' }).click({ timeout: 4000 }); await page.waitForTimeout(500);
      return sent.map(c => c[1]).sort().join() === '/api/tickets/12/sla/events/28/justification,/api/tickets/8/sla/events/31/justification,/api/tickets/9/sla/events/20/justification' && sent.every(c => c[2].reason === 'Panne générale');
    });
    await page.unroute(API, record);
    if (wrong.length) failures.push(`[${theme}] SLA et horaires : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} SLA et horaires`);
  }

  // v19.1: the gallery, one report at a time, a report kept under a name, one scheduled with its preview
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('schema-rapports')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    const step = async (what, fn) => { if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v191-${theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const press = name => page.getByRole('button', { name, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const at = async re => { await page.waitForURL(re, { timeout: 4000 }); return true; };
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const list = MOCK['/api/analytics/scheduled'], kept = MOCK['/api/analytics/saved'].reports;
    const record = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET' || !p.startsWith('/api/analytics/')) return r.fallback();
      const body = q.postDataJSON(); sent.push([q.method(), p, body]);
      if (p === '/api/analytics/scheduled') return r.fulfill(json({ ...list, id: 9, reports: [...list.reports, { ...body, id: 9, last: null }] }));
      if (/\/scheduled\/\d+$/.test(p)) return r.fulfill(json({ ...list, reports: list.reports.map(x => (x.id === Number(p.split('/').at(-1)) ? { ...x, ...body } : x)) }));
      if (/\/scheduled\/\d+\/send$/.test(p)) return r.fulfill(json({ sent: 1, failed: [{ to: 'compta@example.com', why: 'refused' }], result: 'partial', reason: 'refused' }));
      if (p === '/api/analytics/scheduled/test') return r.fulfill(json({ sent: 1, failed: [], result: 'done', reason: null, to: 'moi@example.com' }));
      if (p === '/api/analytics/saved') return r.fulfill(json({ id: 9, reports: [...kept, { ...body, id: 9, mine: true, ownerName: 'Daryu' }] }));
      if (/\/saved\/\d+$/.test(p)) return r.fulfill(json({ id: 1, reports: q.method() === 'DELETE' ? kept.slice(1) : kept.map(x => (x.id === 1 ? { ...x, ...body } : x)) }));
      return r.fallback();
    };
    await page.route(API, record);
    const last = (m, p) => sent.filter(c => c[0] === m && c[1] === p).at(-1)?.[2];
    await go('/analytics');
    await step('galerie : chercher, puis un seul rapport ouvert', async () => {
      await page.getByLabel('Chercher un rapport').fill('reouv'); if (await page.getByRole('main').getByRole('listitem').count() !== 1) return false;
      await page.getByRole('link', { name: /^Réouvertures/ }).click({ timeout: 4000 }); await at(/tab=reopens/); await page.getByText('Taux de réouverture').waitFor({ timeout: 4000 });
      return !await page.getByLabel('Chercher un rapport').count();
    });
    await step('l\'échec d\'un envoi mène à son rapport', async () => { await go('/analytics'); await page.getByRole('region', { name: 'À regarder' }).getByRole('link', { name: 'Bilan clients' }).click({ timeout: 4000 }); return at(/\/analytics\/programmes\/2$/); });
    await step('tableau prêt : ouvert, puis gardé sous un nom', async () => {
      await go('/analytics'); await page.getByRole('link', { name: /^Qui porte la charge/ }).click({ timeout: 4000 }); await at(/tab=builder/);
      await press('Enregistrer ce tableau'); await page.getByLabel('Nom du rapport').fill('Charge du mois'); await page.getByLabel('Partager avec le staff').check(); await press('Enregistrer'); await at(/saved=9/);
      const b = last('POST', '/api/analytics/saved'); return b.name === 'Charge du mois' && b.shared === true && b.options.measures.join() === 'opened,closed,stillOpen' && b.options.compare === true && b.options.days === 30;
    });
    await step('tableau gardé : un changement se voit, et s\'enregistre dessus', async () => {
      await go('/analytics'); await page.getByRole('link', { name: /^Délais des clients/ }).click({ timeout: 4000 }); await at(/saved=1/); await page.getByRole('heading', { name: 'Délais des clients' }).waitFor({ timeout: 4000 });
      if (await page.getByText('Modifié depuis l\'enregistrement').count()) return false;
      await page.getByLabel('Lignes').selectOption('subject'); await page.getByText('Modifié depuis l\'enregistrement').waitFor({ timeout: 4000 }); await press('Enregistrer'); await page.getByText('Rapport enregistré').first().waitFor({ timeout: 4000 });
      return last('PUT', '/api/analytics/saved/1').options.rows === 'subject';
    });
    await step('envoi prêt : une adresse demandée, rien n\'est créé', async () => {
      sent.length = 0; await go('/analytics?tab=scheduled'); await page.getByRole('link', { name: /^Le point du lundi/ }).click({ timeout: 4000 });
      const make = page.getByRole('button', { name: 'Programmer', exact: true }); await make.waitFor({ timeout: 4000 }); await page.getByText('L\'e-mail, s\'il partait maintenant').waitFor({ timeout: 4000 });
      await page.waitForTimeout(700); return await make.isDisabled() && sent.every(c => c[1].endsWith('/preview')) && last('POST', '/api/analytics/scheduled/preview').by === 'team';
    });
    await step('l\'aperçu suit ce qui est écrit', async () => { await page.getByLabel('Regrouper').selectOption('priority'); await page.waitForTimeout(700); return last('POST', '/api/analytics/scheduled/preview').by === 'priority' && await page.getByText('rapport-team').first().isVisible(); });
    await step('essai à soi', async () => { await press('M\'envoyer un essai'); await page.getByText('Essai envoyé à moi@example.com').first().waitFor({ timeout: 4000 }); return !!last('POST', '/api/analytics/scheduled/test'); });
    await step('créé avec son jour et ses adresses', async () => {
      await page.getByRole('button', { name: /^Envoi / }).click({ timeout: 4000 }); await page.getByRole('combobox', { name: 'Jour', exact: true }).selectOption('3');
      await page.getByRole('button', { name: /^Destinataires / }).click({ timeout: 4000 }); const box = page.getByLabel('Ajouter une adresse');
      await box.fill('pas-une-adresse'); if (!await page.getByRole('button', { name: 'Ajouter', exact: true }).isDisabled()) return false;
      await box.fill('direction@example.com, compta@example.com'); await page.keyboard.press('Enter');
      if (!mobile) await axe(page, `[${theme}] rapport programmé`); await page.screenshot({ path: path.join(OUT, `${theme}-programme-ecrit.png`), fullPage: mobile });
      await press('Programmer'); await at(/\/programmes\/9$/); const b = last('POST', '/api/analytics/scheduled'); return b.weekday === 3 && b.recipients.length === 2 && b.by === 'priority' && b.content === 'breakdown';
    });
    await step('envoyé à la main, l\'adresse refusée est dite', async () => {
      await go('/analytics/programmes/1'); await press('Envoyer maintenant'); await page.getByRole('button', { name: 'Confirmer' }).click({ timeout: 4000 }); await page.getByText('Envoyé à 1 adresse(s), 1 refusée(s)').first().waitFor({ timeout: 4000 });
      return await page.getByText('Envoyé en partie').first().isVisible();
    });
    if (!mobile) await step('mis en pause depuis la liste', async () => { sent.length = 0; await go('/analytics?tab=scheduled'); await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check(); await press('Mettre en pause'); await page.waitForTimeout(500); const b = sent.filter(c => c[0] === 'PUT'); return b.length === 2 && b.every(c => c[2].active === false && c[2].recipients.length > 0); });
    await page.unroute(API, record);
    if (wrong.length) failures.push(`[${theme}] rapports : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} rapports`);
  }

  // v19.2: the catalogue — what waits for someone, a template, one part opened at a time, a draft beside
  // what is published, a try that opens nothing, an older version, the order seen by the requester
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('parcours-service')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    const step = async (what, fn) => { if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v192-${theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const button = (name, exact = true) => page.getByRole('button', { name, exact }).locator('visible=true').first();
    const part = name => page.getByRole('button', { name }).first();
    const opened = () => page.locator('[id^="partie-"]').count();
    const services = MOCK['/api/catalog'].services;
    const CAT = u => /^\/api\/catalog(\/|$)/.test(u.pathname);
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return r.fallback();
      const body = q.postDataJSON(); sent.push([q.method(), p, body]);
      const reply = p.endsWith('/try') ? { ok: true, content: '', ticket: { subject: 'Matériel', type: 'request', priority: 'urgent', team: 'Paiements', tasks: { name: 'Arrivée', titles: ['Préparer le poste'] } }, extra: [], approval: null, sla: 'Incidents urgents', delayDays: 5, fields: [] }
        : p.endsWith('/draft') && q.method() === 'PUT' ? { id: 1, services: services.map(s => (s.id === 1 ? { ...s, draft: body } : s)) } : { id: p === '/api/catalog' ? 4 : 1, services };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) });
    };
    await page.route(CAT, answers);
    await go('/reglages/catalogue');
    await step('à regarder : le problème mène à la bonne partie', async () => { await page.getByRole('region', { name: 'À regarder' }).getByRole('link', { name: 'Corriger' }).first().click({ timeout: 4000 }); await page.waitForURL(/catalogue\/1\?etape=acces$/, { timeout: 4000 }); return page.getByLabel('Fin de l\'adresse').waitFor({ timeout: 4000 }).then(() => true, () => false); });
    await step('une seule partie ouverte, gardée dans l\'adresse', async () => {
      await part(/^\d? ?Le délai/).click({ timeout: 4000 }); await page.waitForURL(/etape=delai$/, { timeout: 4000 });
      return await opened() === 1 && await page.getByLabel(/^Délai annoncé au demandeur/).inputValue() === '5';
    });
    await step('un délai impossible est dit et bloque la publication', async () => {
      await page.getByLabel(/^Délai annoncé au demandeur/).fill('120');
      return await page.getByRole('alert').filter({ hasText: 'de 1 à 90 jours' }).isVisible() && await button('Publier').isDisabled();
    });
    await step('brouillon enregistré à côté de la version publiée', async () => {
      await page.getByLabel(/^Délai annoncé au demandeur/).fill('8'); await button('Enregistrer le brouillon').click({ timeout: 4000 });
      await page.getByText('Tu vois le brouillon.', { exact: false }).waitFor({ timeout: 4000 });
      const [method, p, body] = sent.at(-1);
      return method === 'PUT' && p === '/api/catalog/1/draft' && body.delayDays === 8 && body.taskTemplateId === 1 && await page.getByText('Brouillon à publier', { exact: true }).isVisible();
    });
    await step('essai : ce que l\'équipe recevrait, rien d\'ouvert', async () => {
      await page.getByRole('radio', { name: 'Portable' }).check(); await button('Essayer').click({ timeout: 4000 });
      await page.getByText('La demande serait acceptée.').waitFor({ timeout: 4000 });
      return sent.at(-1)[1] === '/api/catalog/try' && sent.at(-1)[2].answers.kind === 'Portable' && await page.getByText('Préparer le poste').last().isVisible();
    });
    await go('/reglages/catalogue/1?onglet=versions');
    await step('une version dit ce qui a changé et se remet en place', async () => {
      const line = page.getByRole('listitem').filter({ hasText: 'Lina' }).first(), says = (await line.innerText()).includes('Ce qu\'il voit dans le catalogue');
      await page.getByRole('button', { name: 'Restaurer' }).first().click({ timeout: 4000 }); await page.getByRole('alertdialog').getByRole('button').last().click({ timeout: 4000 });
      await page.waitForTimeout(300); return says && sent.at(-1)[1] === '/api/catalog/1/versions/2/restore';
    });
    await go('/reglages/catalogue-modeles');
    await step('modèle : rien de créé avant l\'enregistrement, puis un brouillon complet', async () => {
      const before = sent.length;
      await page.getByRole('link', { name: /^Demander du matériel/ }).click({ timeout: 4000 }); await page.waitForURL(/modele=materiel/, { timeout: 4000 });
      await part(/Le ticket ouvert/).waitFor({ timeout: 4000 });
      const review = await page.getByText('À relire', { exact: true }).count(); if (sent.length !== before || review !== 1) return false;
      await part(/Le ticket ouvert/).click({ timeout: 4000 }); if (await page.getByText('À relire', { exact: true }).count()) return false;
      await button('Enregistrer le brouillon').click({ timeout: 4000 }); await page.waitForURL(/catalogue\/4/, { timeout: 4000 });
      const [method, p, body] = sent.at(-1);
      return method === 'POST' && p === '/api/catalog' && body.active === false && body.fields.length === 4 && body.fields[1].showIf.equals === body.fields[0].choices[3] && body.orgApproval;
    });
    await go('/reglages/catalogue?vue=demandeur');
    await step('ordre des services changé au clavier', async () => {
      await button('Changer l\'ordre').click({ timeout: 4000 }); await page.getByRole('button', { name: 'Descendre : Signaler une panne' }).press('Enter'); await button('Enregistrer l\'ordre').click({ timeout: 4000 });
      await page.waitForTimeout(200); return sent.at(-1)[1] === '/api/catalog/order' && sent.at(-1)[2].ids.join() === '1,5,3,4,2';
    });
    await step('les anciennes vues mènent à leur page', async () => { await go('/reglages/catalogue?vue=taches'); await page.waitForURL(/reglages\/modeles-taches$/, { timeout: 4000 }); return true; });
    await page.unroute(CAT, answers);
    if (wrong.length) failures.push(`[${theme}] catalogue de services : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} catalogue de services : à regarder, parties, brouillon, essai, versions, modèles, ordre`);
  }

  // v19.3: the knowledge base — what to look at, a template, the reader's view, a draft beside the published
  // text, who wrote each version, searches and comments dealt with, and the member's side
  if ((theme === 'dark' || mobile) && (!SOME.length || SOME.some(x => x.startsWith('parcours-base')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    const step = async (what, fn) => { if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v193-${theme}-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const button = name => page.getByRole('button', { name, exact: true }).locator('visible=true').first();
    const entries = MOCK['/api/faq'].entries;
    const API = u => /^\/api\/(faq|member\/guilds\/\d+\/faq)(\/|$)/.test(u.pathname);
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return r.fallback();
      const body = q.postDataJSON(); sent.push([q.method(), p, body]);
      const id = Number(/^\/api\/faq\/(\d+)/.exec(p)?.[1]), e = entries.find(x => x.id === id);
      const reply = p.endsWith('/searches') && q.method() === 'POST' ? { ids: [2] } : p.endsWith('/draft') && q.method() === 'PUT' ? { ...e, draft: body, draft_at: new Date().toISOString(), draft_by_tag: 'Daryu' } : p === '/api/faq' ? { id: 5, ...body } : e || { ok: true };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) });
    };
    await page.route(API, answers);
    await go('/faq');
    await step('à regarder : une carte mène à ce qu\'elle annonce', async () => {
      await page.getByRole('region', { name: 'À regarder' }).getByRole('link', { name: /^À corriger/ }).click({ timeout: 4000 }); await page.waitForURL(/quoi=corriger$/, { timeout: 4000 });
      await page.getByText('Une image n\'existe plus.').waitFor({ timeout: 4000 });
      return !await page.getByText('Modification proposée par Marc').count();
    });
    await go('/faq?onglet=modeles');
    await step('modèle : le plan est écrit, rien n\'est créé', async () => {
      const before = sent.length; await page.getByRole('link', { name: /^Résoudre un problème/ }).click({ timeout: 4000 }); await page.waitForURL(/modele=panne$/, { timeout: 4000 });
      await button('Vu par le lecteur').click({ timeout: 4000 });
      return sent.length === before && await page.getByRole('region', { name: 'L\'article tel qu\'il sera lu' }).getByRole('heading', { name: 'La solution' }).isVisible() && await page.getByText('Un passage du modèle reste à écrire.').isVisible();
    });
    await go('/faq/3/modifier');
    await step('un brouillon s\'enregistre à côté du texte publié', async () => {
      if (!await button('Enregistrer le brouillon').isDisabled()) return false;
      await page.getByLabel(/^Titre, comme/).fill('Où est mon colis ?'); await button('Enregistrer le brouillon').click({ timeout: 4000 });
      await page.getByText('Brouillon de Daryu', { exact: false }).waitFor({ timeout: 4000 });
      const [method, p, body] = sent.at(-1); return method === 'PUT' && p === '/api/faq/3/draft' && body.question === 'Où est mon colis ?' && body.answer === undefined && body.since === null;
    });
    await step('publier dit ce qui change', async () => {
      await page.getByLabel(/^Ce qui change/).fill('Titre plus simple'); await button('Publier').click({ timeout: 4000 }); await page.waitForURL(/faq\/3$/, { timeout: 4000 });
      const [method, p, body] = sent.at(-1); return method === 'PATCH' && p === '/api/faq/3' && body.fromDraft === true && body.note === 'Titre plus simple' && body.question === 'Où est mon colis ?';
    });
    await go('/faq/3?onglet=versions');
    await step('une version : qui, pourquoi, et une seule ouverte', async () => {
      const line = page.getByRole('button', { name: /^Version 2/ }); if (!(await line.innerText()).includes('Marc') || !(await line.innerText()).includes('Les étapes sont ajoutées')) return false;
      await line.click(); await page.getByRole('button', { name: 'Lire en entier' }).click({ timeout: 4000 });
      return await page.locator('main ol > li button[aria-expanded="true"]').count() === 1 && await page.getByRole('heading', { name: 'Suivre ma livraison', exact: true }).isVisible();
    });
    await go('/faq?onglet=lecteurs');
    await step('une recherche sans réponse va à un article existant', async () => {
      const line = page.getByRole('listitem').filter({ hasText: 'facture en double' }); await line.getByRole('button', { name: 'Un article existe déjà…' }).click({ timeout: 4000 });
      await line.getByRole('textbox').fill('code'); await line.getByRole('button', { name: 'Code promo des membres' }).click({ timeout: 4000 }); await page.waitForTimeout(400);
      const [edit, mark] = sent.slice(-2); return edit[1] === '/api/faq/5' && edit[2].keywords === 'promo, facture en double' && mark[1] === '/api/faq/insights/searches' && mark[2].state === 'done' && mark[2].articleId === 5;
    });
    await step('un avis se marque comme traité', async () => { await button('Marquer comme traité').click({ timeout: 4000 }); await page.waitForTimeout(300); return sent.at(-1)[1] === '/api/faq/feedback/1' && sent.at(-1)[2].handled === true; });
    await go('/espace/aide');
    await step('le client dit si l\'article l\'a aidé', async () => {
      const line = page.getByRole('listitem').filter({ hasText: 'Mon paiement est refusé' }); await line.locator('summary').click({ timeout: 4000 }); await line.getByRole('button', { name: 'Non' }).click({ timeout: 4000 });
      await line.getByRole('textbox').fill('Et par virement ?'); await line.getByRole('button', { name: 'Envoyer' }).click(); await line.getByRole('status').waitFor({ timeout: 4000 });
      return sent.some(s => s[1].endsWith('/faq/2/read')) && sent.at(-1)[1].endsWith('/faq/2/feedback') && sent.at(-1)[2].helpful === false && sent.at(-1)[2].comment === 'Et par virement ?';
    });
    await step('une recherche trouve aussi par les mots de l\'équipe', async () => {
      await page.getByRole('searchbox').fill('mastercard'); await page.getByText('Mon paiement est refusé').waitFor({ timeout: 5000 });
      return sent.at(-1)[1].endsWith('/faq/searches') && sent.at(-1)[2].q === 'mastercard';
    });
    await page.unroute(API, answers);
    if (wrong.length) failures.push(`[${theme}] base de connaissances : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} base de connaissances : à regarder, modèles, brouillon, versions, recherches, avis, côté client`);
  }

  // v22.3: a slot to fill given to somebody from « À régler », one time of a repeated slot changed by two
  // people, skipped, a typical week whose preview got old, a slot dragged to somebody else
  if (!engine && (!SOME.length || SOME.some(x => /^planning/.test(x)))) {
    state.anonymous = false; state.expect409 = true;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `echec-planning-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { sent.length = 0; await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const json = async (r, b, status = 200) => { await new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))); return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {}); };
    const CALLS = u => /^\/api\/planning(\/|$)/.test(u.pathname);
    const care = MOCK['/api/planning/attention'], seen = MOCK['/api/planning/shared/1/weeks/1/preview'], [, rep] = MOCK['/api/planning/shared/1'].upcoming;
    let fixed = false, refuse = null;
    const answers = r => {
      const q = r.request(), u = new URL(q.url()), m = MOCK[u.pathname], b = q.method() === 'GET' ? null : q.postDataJSON();
      sent.push([q.method(), u.pathname, b || Object.fromEntries(u.searchParams)]);
      if (refuse && q.method() !== 'GET' && !u.pathname.endsWith('/preview')) { const no = refuse; refuse = null; return json(r, no, 409); }
      if (['PATCH', 'DELETE'].includes(q.method()) && /\/slots\/\d+$/.test(u.pathname)) { fixed = true; return json(r, { ok: true }); }
      if (u.pathname === '/api/planning/attention' && fixed) return json(r, { ...care, total: care.total - 1, counts: { ...care.counts, open: 0 }, items: care.items.slice(1) });
      return m === undefined ? r.fallback() : json(r, typeof m === 'function' ? m(q) : m);
    };
    await page.route(CALLS, answers);
    const wrote = () => sent.filter(c => c[0] !== 'GET');
    await step('à régler : un créneau à pourvoir donné en un geste, au clavier', async () => {
      await go('/planning'); await page.getByRole('button', { name: /^À régler/ }).focus({ timeout: 4000 }); await page.keyboard.press('Enter');
      const line = page.getByRole('button', { name: /^À pourvoir/ }); await line.focus({ timeout: 4000 }); await page.keyboard.press('Enter');
      const lina = page.getByRole('group', { name: 'Régler' }).getByRole('button', { name: /^Lina/ }); await lina.waitFor({ timeout: 4000 });
      await axe(page, `[${theme}] planning, à régler`); await page.screenshot({ path: path.join(OUT, `${theme}-planning-regler.png`) });
      await lina.focus(); await page.keyboard.press('Enter'); await line.waitFor({ state: 'detached', timeout: 6000 });
      await page.waitForFunction(() => /^À régler/.test(document.activeElement?.textContent || ''), null, { timeout: 4000 });
      const [w, ...more] = wrote();
      return !more.length && w[0] === 'PATCH' && w[1].endsWith('/slots/11') && w[2].userId === '2' && w[2].version === 1 && !('scope' in w[2]);
    });
    await step('créneau répété : changé entre-temps, repris, cette fois seulement', async () => {
      await go('/planning/communs/1'); await page.getByRole('button', { name: /Astreinte du soir.*Daryu/ }).first().click({ timeout: 4000 });
      const box = page.getByRole('dialog'), title = box.getByLabel('Intitulé du créneau'); await title.fill('Garde', { timeout: 4000 });
      refuse = { error: 'Ce créneau a été modifié entre-temps', conflict: { field: 'slot', by: 'Lina', at: new Date().toISOString(), current: { ...rep, title: 'Astreinte courte', version: 5 } } };
      await box.getByRole('button', { name: 'Enregistrer le créneau' }).click(); await box.getByRole('alert').getByText('Astreinte courte').waitFor({ timeout: 4000 });
      if (await title.inputValue() !== 'Garde') return false; // nothing written is lost before the person chooses
      await axe(page, `[${theme}] créneau changé entre-temps`);
      await box.getByRole('button', { name: 'Partir de cette version' }).click(); if (await title.inputValue() !== 'Astreinte courte') return false;
      await box.getByLabel('Cette fois et les suivantes').check(); await box.getByRole('button', { name: 'Enregistrer le créneau' }).click(); await box.waitFor({ state: 'detached', timeout: 6000 });
      const [a, b, ...more] = wrote();
      return !more.length && a[2].scope === 'one' && a[2].version === 4 && !('until' in a[2]) && b[2].scope === 'next' && b[2].version === 5 && b[2].occurrence === 3;
    });
    await step('créneau répété : sauté une fois', async () => {
      await go('/planning/communs/1?onglet=repetitions'); await page.getByRole('button', { name: /^Chaque semaine, prochaine fois/ }).click({ timeout: 4000 });
      await press('Sauter cette fois'); await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 6000 });
      const [w] = wrote(); return w[0] === 'DELETE' && w[1].endsWith('/slots/1') && w[2].scope === 'one' && w[2].occurrence === '3';
    });
    await step('semaine type : rien d\'écrit avant l\'aperçu, un aperçu dépassé se remplace', async () => {
      await go('/planning/communs/1?onglet=semaines&semaine=1'); await press('Appliquer sur une période'); await press('Voir l\'aperçu');
      await page.getByText('2 créneau(x) à poser').waitFor({ timeout: 4000 }); if (wrote().some(c => c[1].endsWith('/apply'))) return false;
      refuse = { error: 'Le planning a changé depuis l\'aperçu : regarde-le de nouveau', conflict: { field: 'preview', preview: { ...seen, count: 1, signature: 'neuf', items: seen.items.slice(0, 2) } } };
      await press('Poser 2 créneau(x)'); await page.getByText('1 créneau(x) à poser').waitFor({ timeout: 4000 }); await press('Poser 1 créneau(x)');
      await page.getByRole('tab', { name: /^À venir/, selected: true }).waitFor({ timeout: 6000 });
      const ap = wrote().filter(c => c[1].endsWith('/apply')); return ap.length === 2 && ap[0][2].signature === 'abc' && ap[1][2].signature === 'neuf' && ap[1][2].from === ap[0][2].from;
    });
    if (!mobile) await step('par personne : un créneau glissé vers quelqu\'un d\'autre', async () => {
      await go('/planning?vue=personnes&de=shared:1'); const n = new Date().getDate();
      await page.getByRole('button', { name: /Astreinte du soir/ }).first().dragTo(page.locator(`[data-cell="2:${n}"]`), { timeout: 5000 });
      await page.getByText('Créneau changé, cette fois seulement').waitFor({ timeout: 4000 });
      const [w] = wrote(); return w[2].userId === '2' && w[2].scope === 'one' && w[2].startsAt === new Date(new Date().setHours(18, 0, 0, 0)).toISOString();
    });
    await page.unroute(CALLS, answers);
    state.expect409 = false;
    if (wrong.length) failures.push(`[${theme}] planning commun : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} planning commun : à régler, une seule fois, à deux, semaine type${mobile ? '' : ', glissé'}`);
  }

  // v21.4: a board composed from a template and put in order with the keyboard then the mouse, a wall screen
  // read and set, a rate tried before it is saved, the cost of a ticket followed from the report
  if (!engine && (!SOME.length || SOME.some(x => /^(tableaux|couts|noc)/.test(x)))) {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `echec-tableaux-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const json = async (r, b) => { await new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {}); };
    const CALLS = u => /^\/api\/(dashboards|costs|analytics\/noc)(\/|$)/.test(u.pathname);
    const { boards } = MOCK['/api/dashboards'], { screens } = MOCK['/api/dashboards/screens'];
    const answers = r => {
      const q = r.request(), u = new URL(q.url()), m = MOCK[u.pathname], b = q.method() === 'GET' ? null : q.postDataJSON();
      sent.push([q.method(), u.pathname, b || Object.fromEntries(u.searchParams)]);
      if (q.method() === 'POST' && u.pathname === '/api/dashboards') return json(r, { id: 9, boards: [...boards, { ...boards[0], ...b, id: 9, issues: [] }] });
      if (q.method() === 'PUT' && u.pathname === '/api/dashboards/screens/5') return json(r, { id: 5, screens: [{ ...screens[0], ...b }] });
      if (q.method() === 'PUT' && u.pathname === '/api/costs/settings') return json(r, { ...MOCK[u.pathname], ...b });
      return m === undefined ? r.fallback() : json(r, typeof m === 'function' ? m(q) : m);
    };
    await page.route(CALLS, answers);
    const wrote = () => sent.filter(c => ['PUT', 'POST', 'DELETE'].includes(c[0]) && !/\/(data|tickets|try)$/.test(c[1]));
    const order = () => page.locator('[data-block]').evaluateAll(l => l.map(x => x.getAttribute('aria-label')));
    await step('tableau : composé depuis un modèle, rangé au clavier puis à la souris', async () => {
      await go('/tableaux/modeles'); await page.getByRole('link', { name: /^Ma journée/ }).click({ timeout: 4000 });
      const grip = n => page.getByRole('button', { name: `Déplacer : ${n} (flèches du clavier)` });
      await grip('Mes tickets ouverts').focus({ timeout: 4000 }); await page.keyboard.press('ArrowRight');
      await page.getByText('Mes tickets ouverts : place 2 sur 5').waitFor({ state: 'attached', timeout: 4000 });
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Déplacer : Mes tickets ouverts'), null, { timeout: 4000 });
      // The figures first: the list grows with its tickets, and what is under it moves
      await page.waitForFunction(() => !document.querySelector('[data-block] [aria-label="Chargement"]'), null, { timeout: 5000 });
      if (!mobile) { await grip('En attente du demandeur').dragTo(page.locator('[data-block="0"]')); if ((await order())[0] !== 'En attente du demandeur') return false; }
      const kept = await order();
      await press('Ajouter un bloc'); await page.getByRole('button', { name: /^Satisfaction/ }).click({ timeout: 4000 });
      await page.getByLabel('Titre du bloc (facultatif)').fill('Notes du mois'); await page.getByText('4.6').waitFor({ timeout: 4000 });
      await axe(page, `[${theme}] tableau en cours d'écriture`); await page.screenshot({ path: path.join(OUT, `${theme}-tableaux-ecriture.png`) });
      await press('Nom et partage'); await page.getByLabel('Nom du tableau').fill('Le matin');
      if (wrote().length) return false;
      await press('Enregistrer le tableau'); await page.waitForURL(/\/tableaux\/9$/, { timeout: 4000 });
      const [made, ...more] = wrote(); if (more.length || made[1] !== '/api/dashboards') return false;
      const w = made[2].widgets, names = { mine: 'Mes tickets ouverts', unassigned: 'Ouverts sans attribution', breached: 'Objectifs SLA dépassés', waiting: 'En attente du demandeur' };
      return made[2].name === 'Le matin' && made[2].sharing === 'private' && w.length === 6 && w[5].title === 'Notes du mois' && w.every(x => !('_k' in x)) && JSON.stringify(w.slice(0, 5).map(x => names[x.metric] || 'Liste de tickets')) === JSON.stringify(kept);
    });
    await step('écran mural : ses vues l\'une après l\'autre, arrêtées, et l\'affichage de toujours', async () => {
      await go('/noc?ecran=5'); await page.getByRole('heading', { level: 1, name: /Mur de l'accueil/ }).waitFor({ timeout: 4000 });
      if (!sent.some(c => c[1] === '/api/analytics/noc' && c[2].team === '1')) return false;
      await page.getByRole('region', { name: /Attendent une réponse/ }).or(page.getByRole('heading', { name: /Attendent une réponse/ })).first().waitFor({ timeout: 4000 });
      if (await page.getByText('Problème de paiement').count()) return false; // the subjects are hidden
      await press('Arrêter la rotation'); await page.getByRole('button', { name: 'Reprendre la rotation' }).waitFor({ timeout: 4000 });
      await page.keyboard.press('ArrowRight'); await page.getByText('Vue 2 sur 2').waitFor({ timeout: 4000 }); await page.getByText('Urgent à traiter').waitFor({ timeout: 4000 });
      await page.getByText('#2', { exact: true }).waitFor({ timeout: 4000 }); await axe(page, `[${theme}] écran mural, un tableau`);
      if (await page.getByText('Imprimante du 2e étage').count()) return false;
      await page.getByLabel('Écran mural affiché').selectOption(''); await page.getByRole('heading', { level: 1, name: 'Mode NOC' }).waitFor({ timeout: 4000 });
      return !new URL(page.url()).searchParams.has('ecran');
    });
    await step('écran mural : un seuil à l\'envers refusé, puis enregistré', async () => {
      sent.length = 0; await go('/tableaux/ecrans/5'); await page.getByRole('button', { name: /^Seuils/ }).click({ timeout: 4000 });
      const warn = page.getByLabel('Sans première réponse : seuil orange'), save = page.getByRole('button', { name: 'Enregistrer l\'écran' });
      await warn.fill('9'); await page.getByRole('alert').getByText('Le seuil orange doit venir avant le rouge.').waitFor({ timeout: 4000 });
      if (!await save.isDisabled()) return false;
      await warn.fill('3'); await save.click({ timeout: 4000 }); await page.getByText('Écran enregistré').waitFor({ timeout: 4000 });
      const [put, ...more] = wrote();
      return !more.length && put[2].settings.levels.waiting.warn === 3 && put[2].settings.levels.waiting.bad === 4 && put[2].settings.views.length === 2 && put[2].settings.views[1].board === 1;
    });
    await step('coûts : un taux essayé, rien d\'enregistré, puis enregistré', async () => {
      sent.length = 0; await go('/couts/taux?personne=2');
      const lina = page.getByLabel('Lina', { exact: true }); await lina.fill('75', { timeout: 4000 }); await press('Essayer ces taux');
      await page.getByText('3 ticket(s) sur 14 changent de coût.').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] taux essayés`); await page.screenshot({ path: path.join(OUT, `${theme}-couts-essai.png`), fullPage: true });
      const tried = sent.find(c => c[1].endsWith('/try'));
      if (tried?.[2].settings.userRates['2'] !== 7500 || wrote().length) return false;
      await lina.fill('80'); await page.getByText('Les taux ont changé depuis le dernier essai.').waitFor({ timeout: 4000 });
      await lina.fill('abc'); if (!await page.getByRole('button', { name: 'Enregistrer les taux' }).isDisabled()) return false;
      await lina.fill('80,50'); await press('Enregistrer les taux'); await page.getByText('Taux enregistrés').waitFor({ timeout: 4000 });
      const [put, ...more] = wrote();
      return !more.length && put[1] === '/api/costs/settings' && put[2].userRates['2'] === 8050 && put[2].userRates['1'] === 6000 && put[2].defaultRateCents === 4500;
    });
    await step('coûts : du rapport au ticket, jusqu\'au taux retenu', async () => {
      sent.length = 0; await go('/couts'); await page.getByRole('link', { name: 'Acme' }).click({ timeout: 4000 });
      await page.getByRole('link', { name: '#1 Problème de paiement 1' }).click({ timeout: 4000 });
      await page.waitForURL(/\/couts\/tickets\/1$/, { timeout: 4000 });
      await page.getByRole('region', { name: 'Daryu' }).getByRole('listitem').filter({ hasText: 'Personne' }).getByRole('img', { name: 'Retenu' }).waitFor({ timeout: 4000 });
      return sent.some(c => c[1] === '/api/costs/report' && c[2].in === 'organization:1' && c[2].by === 'ticket');
    });
    await page.unroute(CALLS, answers);
    if (wrong.length) failures.push(`[${theme}] tableaux, écrans et coûts : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} tableaux composés, écrans muraux réglés, taux essayés`);
  }

  // v22.2: a model taken, tried on oneself, saved over somebody else's version only when asked; a low rating taken,
  // written about while a colleague changes it, answered with a secret in it, then dealt with
  if (!engine && (!SOME.length || 'satisfaction-parcours'.startsWith(SOME.find(x => x.startsWith('satisfaction')) || '-'))) {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `${theme}-satisfaction-echec-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 6000 });
    const see = t => page.getByText(t, { exact: true }).locator('visible=true').first().waitFor({ timeout: 6000 });
    const json = async (r, b, status = 200) => { await new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))); return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {}); };
    const { message, ...first } = MOCK['/api/surveys/settings']; let survey = first, row = MOCK['/api/surveys/responses/1'], secret = true;
    const CALLS = u => u.pathname.startsWith('/api/surveys/') || u.pathname === '/api/tickets/8/followup';
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return p === '/api/surveys/settings' ? json(r, { ...survey, message }) : p === '/api/surveys/responses/1' ? json(r, row) : r.fallback();
      const b = q.postDataJSON(); sent.push([q.method(), p, b]);
      if (p.endsWith('/trial')) return json(r, { link: `${base}/enquete#essai-1.x`, sent: 'discord' });
      if (p === '/api/surveys/settings') {
        if (b.expected !== survey.version) return json(r, { error: 'L\'enquête a été modifiée entre-temps', conflict: { current: survey, by: 'Lina', at: null } }, 409);
        survey = { ...b, expected: undefined, version: survey.version + 1 }; return json(r, survey);
      }
      if (p.endsWith('/followup') && p.startsWith('/api/tickets/')) { if (secret && !b.secrets) return json(r, { error: 'Secret', secret: { types: ['password'] } }, 409); row = { ...row, state: 'contacted', contactedAt: new Date().toISOString(), contactedBy: 'Daryu' }; return json(r, { ok: true }); }
      if (b.expected !== row.rev) return json(r, { error: 'Ce suivi a été modifié entre-temps', conflict: row }, 409);
      row = { ...row, rev: row.rev + 1, ...('note' in b ? { note: b.note } : {}), ...('assigneeId' in b ? { assigneeId: b.assigneeId, assignee: 'Daryu', state: 'taken' } : {}), ...('done' in b ? { state: b.done ? 'done' : 'taken', doneAt: b.done ? new Date().toISOString() : null, doneBy: 'Daryu' } : {}) };
      return json(r, row);
    };
    await page.route(CALLS, answers);
    await step('réglages : mènent à l\'enquête', async () => { await go('/reglages/cloture?partie=enquete'); await page.getByRole('link', { name: 'Régler l\'enquête' }).click({ timeout: 6000 }); await see('Ajouter une question'); return new URL(page.url()).pathname === '/satisfaction/enquete'; });
    await step('enquête : un modèle repris se voit dans l\'aperçu, rien n\'est enregistré', async () => {
      await page.getByRole('button', { name: /^Modèles/ }).click({ timeout: 6000 }); await page.getByRole('button', { name: /^Recommandation \(NPS\)/ }).click({ timeout: 6000 });
      const preview = page.getByRole('region', { name: 'Aperçu' }); await preview.getByText('Pourquoi cette note ?').waitFor({ timeout: 6000 }); await see('Modifications non enregistrées');
      return !sent.length && await page.getByLabel('Question 1', { exact: true }).inputValue() !== '';
    });
    await step('enquête : essayée sur soi telle qu\'elle est écrite', async () => {
      await press('Essayer sur moi'); await see('Essai envoyé en message privé sur Discord.'); await axe(page, `[${theme}] essai de l'enquête`);
      return sent.length === 1 && sent[0][2].questions.length === 2 && await page.getByRole('link', { name: 'Ouvrir l\'essai' }).getAttribute('target') === '_blank';
    });
    await step('enquête : une version enregistrée par un collègue n\'est jamais écrasée sans le dire', async () => {
      sent.length = 0; survey = { ...survey, version: 4, questions: [{ id: 'q1', label: 'Question de Lina', type: 'text' }] }; state.expect409 = true;
      await press('Enregistrer'); await see('Question de Lina'); const kept = await page.getByLabel('Question 2', { exact: true }).inputValue(); await axe(page, `[${theme}] enquête modifiée entre-temps`);
      await press('Enregistrer la mienne'); await page.getByText('Question de Lina').waitFor({ state: 'detached', timeout: 6000 }); state.expect409 = false;
      return kept === 'Pourquoi cette note ?' && sent.map(c => c[2].expected).join() === '3,4' && survey.version === 5 && await page.getByText('Modifications non enregistrées').count() === 0;
    });
    await step('note basse : prise en charge, la note écrite reste quand un collègue a changé le suivi', async () => {
      sent.length = 0; await go('/satisfaction'); await page.getByRole('link', { name: /Commande 1287/ }).click({ timeout: 6000 }); await press('Je m\'en occupe'); await page.getByText('Confiée', { exact: true }).first().waitFor({ timeout: 6000 });
      await page.getByRole('button', { name: /^Modifier : Note de suivi/ }).click({ timeout: 6000 }); await page.getByLabel('Note de suivi', { exact: true }).fill('Appelé, à revoir'); row = { ...row, rev: 7 }; state.expect409 = true;
      await press('Enregistrer'); await see('Ce suivi a été modifié entre-temps'); const typed = await page.getByLabel('Note de suivi', { exact: true }).inputValue();
      await press('Enregistrer'); await page.getByLabel('Note de suivi', { exact: true }).waitFor({ state: 'detached', timeout: 6000 }); await see('Appelé, à revoir'); state.expect409 = false; return typed === 'Appelé, à revoir' && row.note === typed && row.rev === 8;
    });
    await step('note basse : un secret dans le message demande un choix, puis elle est traitée', async () => {
      sent.length = 0; state.expect409 = true; await page.getByLabel('Recontacter le client').fill('Ton accès : exemple'); await press('Envoyer au client');
      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first(); await dialog.waitFor({ timeout: 6000 }); await axe(page, `[${theme}] secret dans un message de suivi`);
      await dialog.getByRole('button').filter({ hasText: /tel quel|lien/i }).first().click({ timeout: 6000 }); await page.getByText(/^Client recontacté par Daryu/).waitFor({ timeout: 6000 }); state.expect409 = false;
      await press('Marquer comme traitée'); await page.getByText(/^Traitée par Daryu/).waitFor({ timeout: 6000 }); await press('Rouvrir'); await page.getByText(/^Traitée par/).waitFor({ state: 'detached', timeout: 6000 });
      return sent.filter(c => c[1].startsWith('/api/tickets/')).length === 2 && !!sent[1][2].secrets && row.doneAt === null;
    });
    await step('réponses : les filtres dans l\'adresse, les droits dans les onglets', async () => {
      const asked = page.waitForRequest(q => /responses\?/.test(q.url()) && q.url().includes('note=basse') && q.url().includes('days=30'), { timeout: 8000 }); asked.catch(() => {});
      await go('/satisfaction/reponses?note=basse&periode=30'); await asked; const csv = await page.getByRole('button', { name: /CSV/ }).count();
      state.me = { role: 'support', permissions: ['view_tickets'] }; await go('/satisfaction/reponses/1'); await see('Suivi de cette note basse'); const read = await page.getByRole('button', { name: 'Marquer comme traitée' }).count() + await page.getByLabel('Recontacter le client').count();
      await go('/satisfaction/enquete'); await page.getByText(/^Voici ce que reçoit le client/).waitFor({ timeout: 6000 }); const shut = await page.getByLabel('Question 1', { exact: true }).isDisabled() && await page.getByRole('button', { name: 'Enregistrer', exact: true }).count() === 0;
      state.me = { role: 'support', permissions: [] }; await go('/satisfaction'); await see('Répartition des notes'); const tabs = await page.getByRole('navigation', { name: 'Parties de la satisfaction' }).getByRole('link').count();
      state.me = null; return csv === 1 && read === 0 && shut && tabs === 2;
    });
    state.me = null; state.expect409 = false; await page.unroute(CALLS, answers);
    if (wrong.length) failures.push(`[${theme}] satisfaction : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} satisfaction, de l'enquête à la note basse traitée`);
  }

  // v23.2: the live chat, by the real script of the widget on a site of another address: found again from page to
  // page, its key never given to the site, files, « Terminer », the chat closed while writing; then the team's side
  if (!engine && !lang && (!SOME.length || SOME.some(x => 'chats-parcours'.startsWith(x)))) {
    const wrong = [], step = async (what, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${what} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `${theme}-chats-echec-${wrong.length}.png`) }).catch(() => {}); } };
    const wait = () => new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))), SITE = 'http://site.example.test', MAX = 8000;
    const file = n => readFileSync(path.join(OUT, 'serveur', `${n}.html`), 'utf8');
    const talk = { open: false, on: true, off: false, ended: false, typing: false, notes: [], keys: [], urls: [], reads: [], formed: [] };
    const key = Array.from({ length: 40 }, () => 'abcdefghij'[Math.floor(Math.random() * 10)]).join('');
    const say = (from, text) => talk.notes.push({ id: talk.notes.length + 1, from, author: from === 'staff' ? 'Lina' : null, text });
    const chatApi = async r => {
      const q = r.request(), u = new URL(q.url()), p = u.pathname.replace('/api/widget/jeton', ''), after = Number(u.searchParams.get('after')) || 0, json = (b, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(b) }).catch(() => {});
      talk.urls.push(q.url()); await wait(); if (talk.slow && p === '/chat/live') await new Promise(ok => setTimeout(ok, 1200));
      if (p === '/look') return json({ label: 'Une question ?', color: '#0f766e', ink: '#ffffff', side: 'left' });
      if (p === '/suggest') return json([]);
      if (p === '/tickets') { talk.formed.push(q.postData() || ''); return json({ ok: true }); }
      if (p === '/chat' && q.method() === 'GET') return json(talk.on ? { available: true } : { available: false, away: 'Le chat ouvre lundi.' });
      if (p === '/chat') { if (talk.off) return json({ off: true, away: 'Tout le monde vient de partir.' }, 409); talk.open = true; talk.shared = q.postDataJSON().shared; say('visitor', q.postDataJSON().message); return json({ ok: true, session: key, messages: talk.notes }); }
      talk.keys.push(q.headers()['x-chat-session']);
      if (talk.ended || q.headers()['x-chat-session'] !== key) return json({ error: 'Terminée' }, 404);
      if (p.endsWith('/end')) { talk.ended = true; return json({ ok: true }); }
      if (p.endsWith('/files')) { say('visitor', '📎 photo.png (1 Ko)'); return json({ ok: true, files: [{ name: 'photo.png', kept: true }, { name: 'outil.exe', kept: false }], messages: talk.notes.filter(n => n.id > after) }); }
      if (q.method() === 'POST') { say('visitor', q.postDataJSON().text); return json({ ok: true, messages: talk.notes.filter(n => n.id > q.postDataJSON().after) }); }
      talk.reads.push(Number(u.searchParams.get('read')));
      return json({ open: true, typing: talk.typing, messages: talk.notes.filter(n => n.id > after) });
    };
    const WIDGET = u => u.pathname.startsWith('/api/widget/jeton'), siteR = r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: file('site-widget') }), pageR = r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: file('widget') }), scriptR = r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', headers: { 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: file('widget-script') });
    await page.route(WIDGET, chatApi); await page.route(u => u.origin === SITE, siteR); await page.route(base + '/widget/jeton', pageR); await page.route(base + '/widget.js', scriptR);
    const frame = page.frameLocator('iframe'), button = page.locator('button[aria-expanded]'), has = t => frame.getByText(t, { exact: false }).locator('visible=true').first().waitFor({ timeout: MAX });
    const fill = async (message, name = 'Alex') => { await frame.locator('#n').fill(name, { timeout: MAX }); await frame.locator('#e').fill('alex@example.com'); await frame.locator('#s').selectOption('Compte'); await frame.locator('#m').fill(message); };
    state.anonymous = false; state.me = null; state.expect409 = true;
    const quiet = failures.length;
    await step('le bouton prend l\'apparence réglée', async () => { await page.goto(SITE + '/', { waitUntil: 'load' }); await button.waitFor({ timeout: MAX }); const s = await button.evaluate(b => [b.textContent, b.style.left, getComputedStyle(b).backgroundColor]); return s[0] === 'Une question ?' && s[1] === '20px' && s[2] === 'rgb(15, 118, 110)'; });
    await step('le chat s\'ouvre, la réponse arrive, « lu » suit ce qui est affiché', async () => {
      await button.click(); await frame.locator('#tc[aria-pressed=true]').waitFor({ timeout: MAX }); await fill('Bonjour, je n\'arrive plus à entrer'); await frame.locator('#b').click(); await frame.locator('#log').getByText('Bonjour, je n\'arrive plus à entrer').waitFor({ timeout: MAX });
      say('staff', 'Bonjour ! Je regarde.'); talk.typing = true; await frame.locator('#log').getByText('Bonjour ! Je regarde.').waitFor({ timeout: MAX }); await has('L\'équipe est en train d\'écrire'); talk.typing = false;
      for (let i = 0; i < 40 && !talk.reads.includes(2); i++) await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, `${theme}-chats-widget.png`) }); return talk.reads.includes(2);
    });
    await step('axe dans la fenêtre du widget', async () => { await axe(page, `[${theme}] widget sur un site`); return true; });
    await step('d\'une page à l\'autre du site : la même conversation, sans ressaisir', async () => { await page.getByRole('link', { name: 'Une autre page' }).click(); await page.waitForURL(SITE + '/page-2'); await frame.locator('#log').getByText('Bonjour ! Je regarde.').waitFor({ timeout: MAX }); return await frame.locator('#f').isHidden(); });
    await step('fermée, la fenêtre dit combien de réponses attendent', async () => { await button.click(); say('staff', 'C\'est réparé.'); await page.waitForFunction(() => document.querySelector('button[aria-expanded]').textContent === 'Une question ? (1)', null, { timeout: 20000 }); const unread = !talk.reads.includes(3); await button.click(); await has('C\'est réparé.'); return unread; });
    await step('un fichier, et le refus dit', async () => { await frame.locator('#cf').setInputFiles([{ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('a') }, { name: 'outil.exe', mimeType: 'image/png', buffer: Buffer.from('b') }]); await has('Fichier refusé : outil.exe'); await has('📎 photo.png'); return true; });
    await step('la clé n\'est ni dans une adresse, ni sur le site', async () => { const site = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, document.documentElement.outerHTML])); return talk.keys.length > 3 && talk.keys.every(k => k === key) && !talk.urls.some(u => u.includes(key)) && !site.includes(key); });
    await step('« Terminer » demande, puis oublie', async () => {
      await frame.locator('#ce').click(); await has('Terminer la conversation ?'); await frame.locator('#cy0').click(); await frame.locator('#ct').fill('encore là'); await frame.locator('#ct').press('Enter'); await frame.locator('#log').getByText('encore là').waitFor({ timeout: MAX });
      
      // Ended while the widget was asking for news and sending a message: what they answer replaces nothing
      const live = m => page.waitForRequest(q => q.url().includes('/chat/live') && q.method() === m, { timeout: MAX }); talk.slow = true; const news = live('GET'); await news;
      const last = live('POST'); await frame.locator('#ct').fill('un dernier mot'); await frame.locator('#ct').press('Enter'); await last;
      await frame.locator('#ce').click(); await frame.locator('#cy1').click(); await has('la suite arrivera par e-mail'); await page.waitForTimeout(2000); await has('la suite arrivera par e-mail'); talk.slow = false;
      await page.reload({ waitUntil: 'load' }); await button.click(); await frame.locator('#f').waitFor({ timeout: MAX });
      const inside = page.frames().find(x => x.url().startsWith(base)); return await inside.evaluate(() => !JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('datick-chat')) && await frame.locator('#log > div').count() === 0;
    });
    await step('tout le monde part pendant la saisie : le même message part par le formulaire', async () => { talk.off = true; await frame.locator('#tc[aria-pressed=true]').waitFor({ timeout: MAX }); await fill('Message gardé'); await frame.locator('#b').click(); await has('Tout le monde vient de partir.'); const kept = await frame.locator('#m').inputValue(); await frame.locator('#b').click(); await has('Message envoyé !'); return kept === 'Message gardé' && talk.formed.length === 1 && talk.formed[0].includes('Message gardé'); });
    await step('hors horaires : le message réglé et le formulaire', async () => { talk.on = false; await page.reload({ waitUntil: 'load' }); await button.click(); await has('Le chat ouvre lundi.'); return await frame.locator('#f').isVisible() && await frame.locator('#tabs').isHidden(); });
    await page.unroute(WIDGET, chatApi); await page.unroute(base + '/widget/jeton', pageR); await page.unroute(base + '/widget.js', scriptR);
    // The unknown session of a page closed is a 404 the browser writes in its console
    for (let i = failures.length - 1; i >= quiet; i--) if (/status of 404/.test(failures[i])) failures.splice(i, 1);
    // ── The team ──
    const sent = [], LIVE = u => u.pathname === '/api/live-chats', TAKE = u => /^\/api\/tickets\/31\/assignees$/.test(u.pathname);
    let taken = false;
    const list = async r => { await wait(); const d = structuredClone(MOCK['/api/live-chats']); if (taken) d.chats[0].assignees = [{ id: '1', name: 'Daryu' }]; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }).catch(() => {}); };
    const take = async r => { if (r.request().method() === 'POST') { sent.push(r.request().postDataJSON()); taken = true; } await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); };
    await page.route(LIVE, list); await page.route(TAKE, take);
    await step('qui attend le plus est en premier ; prendre ouvre le ticket à côté', async () => {
      await page.goto(base + '/chats', { waitUntil: 'load' }); const group = page.getByRole('region', { name: /^Attendent une réponse/ }); await group.waitFor({ timeout: MAX }); const order = await group.locator('a[href^="/tickets/"]').evaluateAll(l => l.map(a => a.getAttribute('href')));
      await group.getByRole('button', { name: 'Prendre le chat #31' }).click(); await page.locator('[data-ticket-preview]').first().waitFor({ timeout: MAX }); for (let i = 0; i < 40 && !taken; i++) await page.waitForTimeout(100);
      return order.join() === '/tickets/30,/tickets/31' && sent.length === 1 && sent[0].user_id === '1';
    });
    await page.unroute(LIVE, list); await page.unroute(TAKE, take);
    await step('réglages : l\'aperçu suit la saisie, une modification croisée se choisit', async () => {
      const seen = [], puts = [], PRE = u => u.pathname === '/api/widget-settings/preview', SET = u => u.pathname === '/api/widget-settings';
      const pre = async r => { seen.push(r.request().postDataJSON()); await wait(); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ html: `<!DOCTYPE html><html lang="fr"><title>x</title><p>${r.request().postDataJSON().look.title}</p>` }) }).catch(() => {}); };
      const theirs = { ...MOCK['/api/widget-settings'], look: { ...MOCK['/api/widget-settings'].look, title: 'Le titre de Lina' } };
      const put = async r => { if (r.request().method() !== 'PUT') return r.fallback(); const b = r.request().postDataJSON(); puts.push(b); await wait(); return puts.length === 1 ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'x', conflict: { current: theirs, by: 'Lina', at: new Date().toISOString() } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...theirs, look: b.look }) }); };
      await page.route(PRE, pre); await page.route(SET, put); await page.goto(base + '/reglages/widget?etape=apparence', { waitUntil: 'load' });
      await page.getByLabel('Titre', { exact: true }).fill('Bonjour toi', { timeout: MAX }); await page.frameLocator('iframe[title="Aperçu du widget"]').first().getByText('Bonjour toi').waitFor({ timeout: MAX });
      await page.locator('#etape-apparence').getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.getByRole('alert').getByText('Le widget a été modifié entre-temps').waitFor({ timeout: MAX }); const typed = await page.getByLabel('Titre', { exact: true }).inputValue();
      await page.getByRole('button', { name: 'Garder les miens' }).click(); await page.getByText('Modifications non enregistrées').first().waitFor({ state: 'hidden', timeout: MAX }); await page.unroute(PRE, pre); await page.unroute(SET, put);
      return typed === 'Bonjour toi' && puts.length === 2 && puts[0].expected.look.title === 'Une question ?' && puts[1].expected.look.title === 'Le titre de Lina' && puts[1].look.title === 'Bonjour toi' && puts[1].enabled === true;
    });
    state.expect409 = false;
    if (wrong.length) failures.push(`[${theme}] chat du site : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} chat du site : widget sur un site, page de l'équipe, réglages`);
  }

  // v22.5: the pages opened by a link: said why when it no longer works, a step back before what is final, the
  // network cut in the middle, one sending for two clicks, readable whatever the colour, and their preview
  if (!engine && (!SOME.length || SOME.some(x => 'pages-clients-parcours'.startsWith(x)))) {
    state.anonymous = true; state.cut = true;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; sent.length = 0; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `${theme}-pages-clients-echec-${wrong.length}.png`) }).catch(() => {}); } };
    // Another fragment alone does not load the page again
    let visit = 0;
    const go = async p => { await page.goto(base + p.replace('#', `?essai=${++visit}#`), { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 6000 });
    const see = t => page.getByText(t, { exact: true }).locator('visible=true').first().waitFor({ timeout: 6000 });
    const wait = () => new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300)));
    let color = '#0f766e', cuts = 0, gone = null;
    const LINKS = u => /^\/api\/(approvals|signature|resolution|secrets|survey|form|auth\/(invitation|password-reset))(\/|$)/.test(u.pathname);
    const READ = /\/(link|invitation|arrivee)$/;
    const server = async r => {
      const q = r.request(), p = new URL(q.url()).pathname, reads = READ.test(p);
      if (!reads) sent.push([p, /multipart/.test(q.headers()['content-type'] || '') ? (q.postDataBuffer()?.toString('utf8') || '') : q.postDataJSON()]);
      await wait();
      if (cuts > 0) { cuts--; return r.abort('failed').catch(() => {}); }
      if (gone) return r.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'Ce lien a expiré ou a déjà servi', ...(gone === 'unknown' ? {} : { reason: gone }) }) }).catch(() => {});
      const body = MOCK[p] ?? { ok: true };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reads && !p.startsWith('/api/form') ? { ...body, brand: { name: 'Sunset Shop', color, logo: null, favicon: null } } : body) }).catch(() => {});
    };
    await page.route(LINKS, server);
    const attempts = () => sent.map(([, b]) => (typeof b === 'string' ? /name="attempt"\r\n\r\n(\w+)/.exec(b)?.[1] : b.attempt)), once = n => sent.length === n && new Set(attempts()).size === 1 && !!attempts()[0];
    await step('accord : revenir en arrière garde le commentaire, coupure, renvoi avec la même marque', async () => {
      await go('/validation#exemple'); await page.getByLabel('Commentaire (facultatif)').fill('Oui, mais avant lundi'); await press('Donner mon accord');
      await page.getByRole('group', { name: 'Donner ton accord ?' }).waitFor({ timeout: 6000 }); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Donner mon accord', exact: true }).waitFor({ timeout: 6000 }); if (sent.length) return false;
      await press('Donner mon accord'); cuts = 1; await press('Oui, je donne mon accord'); await page.getByRole('alert').getByText(/^La connexion a coupé/).waitFor({ timeout: 6000 });
      const typed = await page.getByLabel('Commentaire (facultatif)').inputValue(); await axe(page, `[${theme}] page client, coupure`);
      await press('Réessayer'); await see('Merci, ton accord a été transmis à l\'équipe.'); return typed === 'Oui, mais avant lundi' && once(2) && sent[1][1].comment === typed && !page.url().includes('#');
    });
    await step('deux clics sur le même bouton : un seul envoi', async () => {
      await go('/solution#exemple'); await press('C\'est résolu'); await page.getByRole('button', { name: 'Oui, c\'est résolu', exact: true }).evaluate(b => { b.click(); b.click(); }); await see('Merci ! Le ticket est fermé.'); return once(1);
    });
    await step('signature : la case fait la confirmation, un refus la demande', async () => {
      await go('/signature#exemple'); const sign = page.getByRole('button', { name: 'Signer', exact: true }); await sign.waitFor({ timeout: 6000 }); const shut = await sign.isDisabled(); await press('Refuser');
      await page.getByLabel('Pourquoi tu refuses').fill('Il manque un câble'); await press('Refuser de signer'); if (sent.length) return false; await press('Oui, je refuse'); await see('Merci, ton refus a été transmis à l\'équipe.'); return shut && once(1) && sent[0][1].accept === false && sent[0][1].reason === 'Il manque un câble';
    });
    await step('secret : lu après une coupure, puis quitté', async () => {
      await go('/secret#exemple'); await press('Afficher le secret'); if (sent.length) return false; await see('Prêt à le noter ?'); cuts = 1; await press('Oui, l\'afficher'); await page.getByRole('alert').waitFor({ timeout: 6000 }); await press('Réessayer'); await see('Tournesol-2027'); return once(2) && !page.url().includes('#');
    });
    await step('la page qui ne se charge pas se redemande', async () => { cuts = 1; await go('/enquete#exemple'); await page.getByRole('alert').getByText(/ton lien n'a pas été utilisé/).waitFor({ timeout: 6000 }); await press('Réessayer'); await see('Donner une note de 1 à 5. Le reste est facultatif.');
      const shut = await page.getByRole('button', { name: 'Envoyer', exact: true }).isDisabled(); await page.getByRole('radio', { name: '4 / 5' }).first().click(); cuts = 1; await press('Envoyer'); await page.getByRole('alert').waitFor({ timeout: 6000 }); await press('Réessayer'); await see('Merci, ta réponse est enregistrée !'); return shut && once(2) && sent[1][1].rating === 4; });
    await step('formulaire : rien perdu, une seule demande', async () => {
      await go('/formulaire/123456789012345678/arrivee'); await page.getByLabel('Écran').check({ timeout: 6000 }); await press('Continuer'); await page.getByLabel('Ta demande').fill('Elle arrive lundi.'); await page.getByLabel('Adresse e-mail').fill('rh@example.com'); await page.setInputFiles('input[type=file]', { name: 'devis.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
      cuts = 1; await press('Envoyer la demande'); await page.getByRole('alert').getByText(/^La connexion a coupé/).waitFor({ timeout: 6000 }); const kept = await page.getByLabel('Ta demande').inputValue(); await press('Réessayer'); await see('Demande envoyée'); return kept === 'Elle arrive lundi.' && once(2) && sent[1][1].includes('devis.pdf');
    });
    await step('invitation et mot de passe : la même marque après une coupure', async () => {
      const word = ['Phrase', 'assez', 'longue'].join(' ');
      await go('/invitation?token=exemple'); await page.getByLabel('Ton nom').fill('Alex'); for (const l of [/^Mot de passe/, 'Le même, encore une fois']) await page.getByLabel(l).fill(word); cuts = 1; await press('Rejoindre l\'équipe'); await page.getByRole('alert').waitFor({ timeout: 6000 }); await press('Réessayer'); await see('Tu fais maintenant partie de l\'équipe de Sunset FA.'); const first = once(2);
      sent.length = 0; await go('/reset-password?token=exemple'); await page.getByLabel(/^Mot de passe/).fill(word); await page.getByLabel('Le même, encore une fois').fill('autre'); await press('Enregistrer le mot de passe'); await see('Les deux mots de passe ne sont pas identiques.'); if (sent.length) return false;
      await page.getByLabel('Le même, encore une fois').fill(word); cuts = 1; await press('Enregistrer le mot de passe'); await page.getByRole('alert').waitFor({ timeout: 6000 }); await press('Réessayer'); await see('Mot de passe changé'); return first && once(2);
    });
    await step('un lien fermé dit pourquoi, un lien inconnu ne dit rien d\'un ticket', async () => {
      for (const [why, title] of [['expired', 'Ce lien a expiré'], ['used', 'Ce lien a déjà servi'], ['revoked', 'Ce lien a été annulé'], ['replaced', 'Un lien plus récent t\'a été envoyé'], ['unknown', 'Ce lien ne fonctionne pas']]) { gone = why; await go('/validation#exemple'); await page.getByRole('heading', { name: title }).waitFor({ timeout: 6000 }); await see('Que faire ?'); if (/ticket|demande #|Sunset/i.test(await page.locator('main').innerText())) return false; }
      await axe(page, `[${theme}] lien inconnu`); gone = null; await go('/validation#exemple'); await press('Refuser'); await see('Refuser cette demande ?'); gone = 'used'; await press('Oui, je refuse'); await page.getByRole('heading', { name: 'Ce lien a déjà servi' }).waitFor({ timeout: 6000 }); gone = null; return true;
    });
    await step('lisible quelle que soit la couleur choisie', async () => {
      const seen = [];
      for (const c of ['#ffffff', '#000000', '#777777', '#7b7b7b', '#ffcc00', '#e11d48', '#0284c7']) { color = c; await go('/solution#exemple'); const b = page.getByRole('button', { name: 'C\'est résolu', exact: true }); await b.waitFor({ timeout: 6000 });
        seen.push(await b.evaluate(el => { const l = v => { const [r, g, x] = v.match(/\d+/g).slice(0, 3).map(n => n / 255).map(n => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * x; }; const s = getComputedStyle(el), [a, d] = [l(s.color), l(s.backgroundColor)].sort((m, n) => n - m); return [s.backgroundColor, (a + 0.05) / (d + 0.05)]; })); }
      color = '#0f766e'; const low = seen.filter(([, r]) => r < 4.5); if (low.length) console.log(`      ${JSON.stringify(low)}`); return !low.length && new Set(seen.map(x => x[0])).size === 7;
    });
    await step('la langue du visiteur', async () => {
      await go('/validation#exemple'); await page.getByLabel('Langue').selectOption('de'); await page.getByRole('button', { name: 'Zustimmen', exact: true }).waitFor({ timeout: 8000 }); const lang = await page.locator('[data-client-page]').getAttribute('lang'); await page.evaluate(() => localStorage.removeItem('memberLang')); return lang === 'de';
    });
    await step('aperçu : chaque page et chaque situation, rien n\'est envoyé', async () => {
      state.anonymous = false; await go('/reglages/pages-clients'); const calls = [], heard = q => { if (/\/api\/(tickets\/counts|profile\/prefs)$/.test(q.url())) return; /* the frame of the dashboard: counts of the menu, display preferences */ if (q.method() !== 'GET' || /\/api\/(approvals|signature|resolution|secrets|survey\/|form\/|guest|member|auth\/invitation)/.test(q.url())) calls.push(`${q.method()} ${q.url()}`); }; page.on('request', heard);
      const nav = page.getByRole('navigation', { name: 'Pages vues par les clients' }), shown = page.locator('[data-client-page]'); await nav.getByRole('button').first().waitFor({ timeout: 6000 }); const count = await nav.getByRole('button').count(), small = await page.getByRole('button', { name: 'Toutes les pages' }).isVisible() || !await shown.count() || !await shown.isVisible();
      let states = 0;
      for (let i = 0; i < count; i++) {
        const one = nav.getByRole('button').nth(i), name = (await one.textContent()).trim(); await one.click({ timeout: 6000 }); await page.getByRole('heading', { name, exact: true, level: 2 }).waitFor({ timeout: 6000 }); const g = page.getByRole('group', { name: 'Situation' }); await g.waitFor({ timeout: 6000 });
        for (const b of await g.getByRole('button').all()) { await b.click(); await shown.getByText(/^(Ce qu'on te demande|Que faire \?)$/).first().waitFor({ timeout: 6000 }); states++; }
        if (small) await press('Toutes les pages');
      }
      await go('/reglages/pages-clients?page=approval'); await press('Donner mon accord'); await press('Oui, je donne mon accord'); await see('Merci, ton accord a été transmis à l\'équipe.'); await press('Recommencer'); await page.getByRole('button', { name: 'Donner mon accord', exact: true }).waitFor({ timeout: 6000 });
      page.off('request', heard); if (calls.length) console.log(`      ${calls.slice(0, 3).join(' ; ')}`); return count === 10 && states === 35 && !calls.length && page.url().includes('/reglages/pages-clients');
    });
    await page.unroute(LINKS, server); state.anonymous = false; state.cut = false;
    if (wrong.length) failures.push(`[${theme}] pages vues par les clients : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} pages vues par les clients : coupure, double clic, liens fermés, couleurs, aperçu`);
  }

  // v21.5: a space from what waits in it, an error dealt with that stays open when it came back meanwhile, a
  // provider tried on what is typed, a manifest read before it is offered
  if (!engine && (!SOME.length || 'instance-parcours'.startsWith(SOME.find(x => x.startsWith('instance')) || '-'))) {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `${theme}-instance-echec.png`) }).catch(() => {}); } };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const json = async (r, b) => { await new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }); };
    const ERR = '/api/instance/error-groups/4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e', SPACE = '/api/instance/spaces/123456789012345678';
    let group = MOCK[ERR], space = MOCK[SPACE], trial = { checks: [{ id: 'https', ok: true }, { id: 'fields', ok: true }, { id: 'reach', ok: true }, { id: 'issuer', ok: true }, { id: 'app', ok: false, said: 'invalid_client' }], ok: false, sure: false, saved: false };
    const CALLS = u => u.pathname.startsWith('/api/instance/');
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return p === ERR ? json(r, group) : p === SPACE ? json(r, space) : r.fallback();
      const b = q.postDataJSON(); sent.push([q.method(), p, b]);
      if (p === `${ERR}/handled`) { group = !b.handled ? { ...group, state: 'open', handledAt: null, handledBy: null } : b.lastId < group.lastId ? { ...group, state: 'back' } : { ...group, state: 'handled', handledAt: new Date().toISOString(), handledBy: 'Daryu', note: b.note }; return json(r, group); }
      if (p.endsWith('/maintenance')) { space = { ...space, maintenance: b.enabled, waiting: b.enabled ? [{ id: 'maintenance', level: 'warn' }] : [] }; return json(r, { ok: true }); }
      if (p.endsWith('/google/test')) return json(r, trial);
      if (p === '/api/instance/login-providers') return json(r, { ...MOCK[p], google: { ...MOCK[p].google, ...b.google, clientSecret: undefined } });
      if (p.endsWith('/extensions/preview')) return json(r, { item: { ...MOCK['/api/instance/extensions'].items[0], version: '1.3.0', addedAt: null }, replaces: { version: '1.2.0' } });
      if (p === '/api/instance/extensions') return json(r, MOCK[p]);
      return json(r, { ok: true });
    };
    await page.route(CALLS, answers);
    await step('espace : de ce qui attend à la fiche, la maintenance dite tout de suite', async () => {
      await go('/instance/guilds'); await page.getByRole('link', { name: 'Sunset FA' }).first().click({ timeout: 4000 });
      await page.waitForURL(/\/instance\/guilds\/123456789012345678$/, { timeout: 4000 }); await page.getByText('Rien n\'attend dans cet espace.').waitFor({ timeout: 4000 });
      await press('Mode maintenance'); await page.getByText('L\'espace est en maintenance').waitFor({ timeout: 4000 });
      await press('Désactiver maintenance'); await page.getByText('Rien n\'attend dans cet espace.').waitFor({ timeout: 4000 });
      return sent.filter(c => c[1].endsWith('/maintenance')).map(c => c[2].enabled).join() === 'true,false';
    });
    await step('espace : suspendre et supprimer demandent confirmation, délier le nom recopié', async () => {
      sent.length = 0; await press('Suspendre'); await page.getByRole('heading', { name: 'Suspendre l\'espace Sunset FA ?' }).waitFor({ timeout: 4000 }); await press('Annuler');
      await press('Supprimer'); await page.getByRole('heading', { name: /^Supprimer définitivement Sunset FA/ }).waitFor({ timeout: 4000 }); await axe(page, `[${theme}] suppression d'un espace`); await press('Annuler');
      await page.getByRole('tab', { name: 'Discord' }).click({ timeout: 4000 }); const off = page.getByRole('button', { name: 'Délier', exact: true });
      await off.waitFor({ timeout: 4000 }); const shut = await off.isDisabled(); await page.getByLabel(/recopie le nom de l'espace/).fill('Sunset FA');
      return shut && await off.isEnabled() && !sent.length;
    });
    await step('erreur : traitée avec une note, revenue pendant ce temps, rouverte', async () => {
      sent.length = 0; await go('/instance/errors/4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e'); await page.getByLabel('Note (facultatif)').fill('relais redémarré');
      group = { ...group, lastId: group.lastId + 1 }; // one more, while the page was open
      await press('Marquer comme traitée'); await page.getByText('Elle avait été traitée, puis elle est revenue.').waitFor({ timeout: 4000 });
      await press('Marquer comme traitée'); await page.getByText('Elle se rouvrira d\'elle-même à la prochaine occurrence.').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] erreur traitée`);
      const kept = await page.getByText('relais redémarré').count(); await press('Rouvrir'); await page.getByLabel('Note (facultatif)').waitFor({ timeout: 4000 });
      return kept > 0 && sent.length === 3 && sent[0][2].lastId === 912 && sent[1][2].lastId === 913 && sent[2][2].handled === false;
    });
    await step('erreurs : les filtres dans l\'adresse', async () => {
      await go('/instance/errors'); const asked = page.waitForRequest(q => q.url().includes('/error-groups?') && q.url().includes('state=handled') && q.url().includes('context=http'), { timeout: 6000 }); asked.catch(() => {});
      await page.getByRole('button', { name: /^http 14$/ }).click({ timeout: 4000 }); await press('Traitées'); await asked; await page.getByText('Aucune erreur pour ces filtres').waitFor({ timeout: 4000 });
      const q = new URL(page.url()).searchParams; return q.get('etat') === 'handled' && q.get('source') === 'http';
    });
    await step('connexion : essayer ce qui est tapé sans l\'enregistrer, puis n\'enregistrer que ce moyen', async () => {
      sent.length = 0; await go('/instance/login'); await page.getByRole('button', { name: /^Google/ }).click({ timeout: 4000 });
      await page.getByLabel('Secret de l\'application').fill('valeur-essai'); await press('Essayer sans connecter personne');
      await page.getByText('Ce moyen ne marcherait pas').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] essai d'un fournisseur`); await page.screenshot({ path: path.join(OUT, `${theme}-instance-essai.png`) });
      const tried = sent.length === 1 && sent[0][1] === '/api/instance/login-providers/google/test' && sent[0][2].clientSecret === 'valeur-essai';
      trial = { ...trial, checks: trial.checks.map(c => ({ ...c, ok: true, said: undefined })), ok: true, sure: true };
      await press('Essayer sans connecter personne'); await page.getByText('La configuration est bonne').waitFor({ timeout: 4000 });
      await press('Enregistrer'); await page.getByText('Moyen de connexion enregistré').waitFor({ timeout: 4000 });
      const put = sent.find(c => c[0] === 'PUT'); return tried && Object.keys(put[2]).join() === 'google' && new URL(page.url()).searchParams.get('moyen') === 'google';
    });
    await step('extension : lue, puis ajoutée', async () => {
      sent.length = 0; await go('/instance/extensions'); await page.getByRole('textbox', { name: 'Ajouter une extension' }).fill('https://extension.example.com/manifest.json');
      await press('Lire ce qu\'elle demande'); await page.getByText('Remplace la version 1.2.0 du catalogue.').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] manifeste lu`);
      const before = sent.every(c => c[1].endsWith('/preview')); await press('Ajouter au catalogue'); await page.getByText('Extension ajoutée au catalogue').waitFor({ timeout: 4000 });
      return before && sent.at(-1)[1] === '/api/instance/extensions' && sent.at(-1)[2].manifestUrl.startsWith('https://');
    });
    await page.unroute(CALLS, answers);
    if (wrong.length) failures.push(`[${theme}] instance : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} instance, des espaces aux erreurs et à la connexion`);
  }

  // v20.4: from what waits to its step, a backup checked, a file seen line by line before anything is written,
  // a setup step left aside, settings of retention seen before they are saved
  if (!engine && (!SOME.length || 'donnees-parcours'.startsWith(SOME.find(x => x.startsWith('donnees')) || '-'))) {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `echec-donnees-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); await page.waitForTimeout(200); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    // answers as late as those of a real server: a step that closes or opens too soon shows here
    const json = async (r, b) => { await new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300))); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }); };
    const CALLS = u => /^\/api\/(imports|space-backup|config|ticket-retention)(\/|$)/.test(u.pathname);
    const answers = r => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === 'GET') { if (u.pathname.endsWith('/preview')) sent.push(['GET', u.pathname, Object.fromEntries(u.searchParams)]); return r.fallback(); }
      const b = q.postDataJSON(); sent.push([q.method(), u.pathname, b]);
      if (u.pathname === '/api/imports') return json(r, b.dryRun ? MOCK['/api/imports'] : { ...MOCK['/api/imports'], dryRun: false, sample: undefined, analysis: undefined });
      if (u.pathname === '/api/space-backup/schedule/check') return json(r, MOCK['/api/space-backup/schedule'].lastCheck);
      if (u.pathname.startsWith('/api/config/setup-status/')) return json(r, { ...MOCK['/api/config/setup-status'], total: 7, items: MOCK['/api/config/setup-status'].items.map(i => (u.pathname.endsWith(`/${i.id}`) ? { ...i, skipped: b.skipped } : i)) });
      return r.fallback();
    };
    await page.route(CALLS, answers);
    await step('état des données : ce qui attend mène à l\'étape qui répare', async () => {
      await go('/reglages/etat-donnees'); await axe(page, `[${theme}] état des données`);
      await page.getByRole('listitem').filter({ hasText: 'La dernière sauvegarde ne s\'ouvre pas' }).getByRole('link', { name: 'Réparer' }).click({ timeout: 4000 });
      await page.waitForURL(/\/reglages\/sauvegarde\?etape=essai$/, { timeout: 4000 });
      if (!await page.getByRole('button', { name: /^Envoyer une sauvegarde/ }).evaluate(b => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })) return false;
      await press('Vérifier la dernière sauvegarde'); await page.getByText('Sauvegarde lisible jusqu\'à la dernière ligne').waitFor({ timeout: 4000 });
      return sent.some(c => c[0] === 'POST' && c[1] === '/api/space-backup/schedule/check');
    });
    await step('import : les lignes vues, les colonnes corrigées, rien d\'écrit avant « Importer »', async () => {
      sent.length = 0; await go('/reglages/import');
      await page.getByText('Zendesk', { exact: true }).locator('visible=true').first().click({ timeout: 4000 });
      // a step opens by itself once the one before is done: a click is only for a step that stays closed
      const open = async (title, target) => {
        const head = page.getByRole('button', { name: title });
        for (let i = 0; i < 40 && !await target.isVisible(); i++) { if (i % 10 === 5 && await head.getAttribute('aria-expanded') === 'false') await head.click({ timeout: 4000 }); await page.waitForTimeout(100); }
        await target.waitFor({ timeout: 1000 });
      };
      const what = page.getByLabel('Ce que contient le fichier'); await open(/Donner le fichier exporté/, what);
      await what.selectOption('contacts');
      await page.locator('input[type="file"][accept*=".ndjson"]').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from('Ref;Courriel\n1001;alice@example.com\n') });
      const name = page.getByRole('combobox', { name: 'Nom', exact: true });
      await page.getByText(/colonne\(s\) dans le fichier/).waitFor({ timeout: 4000 }); await open(/Vérifier les colonnes/, name);
      await page.getByText('Colonnes laissées de côté :').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] colonnes d'un import`);
      await name.selectOption('Nom complet'); await page.waitForTimeout(300);
      const mapped = sent.at(-1)[2];
      await open(/Voir ce qui serait importé/, page.getByRole('cell', { name: 'Alice Martin' })); await page.getByText('Ligne 4', { exact: true }).waitFor({ timeout: 4000 });
      await axe(page, `[${theme}] aperçu d'un import`); await page.screenshot({ path: path.join(OUT, `${theme}-donnees-apercu.png`) });
      const before = sent.length && sent.every(c => c[2].dryRun === true);
      await press('Importer 2 ligne(s)'); await page.getByText('Import terminé : 2 ajouté(s)').waitFor({ timeout: 4000 });
      const written = sent.filter(c => c[2].dryRun === false);
      return before && mapped.mapping.name === 'Nom complet' && mapped.format === 'csv' && written.length === 1 && written[0][2].mapping.name === 'Nom complet' && written[0][2].kind === 'contacts';
    });
    await step('configuration : ce que le fichier changerait, puis rien sans « Importer »', async () => {
      sent.length = 0; await go('/reglages/sauvegarde');
      await page.locator('input[type="file"][accept*="json"]:not([accept*="ndjson"])').first().setInputFiles({ name: 'config.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
      const seen = page.getByRole('region', { name: 'Ce que le fichier changerait' });
      await seen.getByText('Retour colis').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] aperçu d'une configuration`);
      await seen.getByRole('button', { name: 'Annuler' }).click();
      return !sent.some(c => c[1] === '/api/config/import') && !await seen.count();
    });
    await step('conservation : une durée changée, son effet demandé, rien d\'enregistré', async () => {
      await go('/reglages/cloture?partie=retention'); await page.waitForTimeout(500); sent.length = 0;
      await page.getByLabel('Durée de conservation en mois').fill('48'); await page.getByText('Aperçu de ce qui est à l\'écran').waitFor({ timeout: 4000 }); await page.waitForTimeout(600);
      return sent.at(-1)?.[1] === '/api/ticket-retention/preview' && sent.at(-1)[2].months === '48' && sent.every(c => c[0] === 'GET') && !await page.getByRole('button', { name: 'Appliquer maintenant' }).count();
    });
    await step('mise en route : une étape laissée de côté', async () => {
      sent.length = 0; await go('/reglages/mise-en-route'); await press('Pas pour nous'); await page.getByRole('button', { name: /^Délais de traitement/, expanded: true }).waitFor({ timeout: 4000 });
      const put = sent.find(c => c[0] === 'PUT');
      return put?.[1] === '/api/config/setup-status/kb' && put[2].skipped === true;
    });
    await step('journal : une vue rapide, gardée dans l\'adresse', async () => {
      await go('/audit'); const asked = page.waitForRequest(q => q.url().includes('/api/audit?') && q.url().includes('view=alertes'), { timeout: 4000 }); asked.catch(() => {});
      await press('Ce qui a échoué'); await asked;
      if (!(await page.getByRole('link', { name: 'CSV' }).getAttribute('href')).includes('view=alertes')) return false;
      return new URL(page.url()).searchParams.get('view') === 'alertes' && await page.getByRole('button', { name: 'Ce qui a échoué', exact: true }).getAttribute('aria-pressed') === 'true';
    });
    await step('santé de l\'instance : ses parties, dans l\'adresse', async () => {
      await go('/instance/overview'); await page.getByRole('region', { name: 'Ce qui attend une action' }).getByRole('link').first().click({ timeout: 4000 });
      await page.waitForURL(/\/instance\/health\?partie=sauvegardes/, { timeout: 4000 }); await press('Tâches et bases');
      await page.getByText('backup-watch').waitFor({ timeout: 4000 });
      return new URL(page.url()).searchParams.get('partie') === 'taches';
    });
    await page.unroute(CALLS, answers);
    if (wrong.length) failures.push(`[${theme}] données et administration : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} données, de ce qui attend à l'import vu avant d'écrire`);
  }

  // v20.3: from what is broken to the step that repairs it, a key checked, an alert tried, an extension read
  // before it is installed
  if (!engine && (!SOME.length || 'branchements-parcours'.startsWith(SOME.find(x => x.startsWith('branchement')) || '-'))) {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) wrong.push(label); };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); await page.waitForTimeout(200); };
    const press = n => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    await step('étape ouverte par un lien : elle reste ouverte quand l\'état des branchements arrive en dernier', async () => {
      const LATE = u => u.pathname === '/api/integrations', late = async r => { await new Promise(ok => setTimeout(ok, 1000)); await r.fallback(); };
      await page.route(LATE, late); await page.goto(base + '/reglages/widget?etape=code', { waitUntil: 'load' }); const link = page.getByText('Voir le formulaire').locator('visible=true').first();
      await link.waitFor({ timeout: 8000 }); await page.getByRole('button', { name: /Coller le code sur ton site.*Fait/ }).waitFor({ timeout: 8000 }); await page.waitForTimeout(300); await page.unroute(LATE, late); return link.isVisible();
    });
    const CALLS = u => /^\/api\/(messaging-settings|monitoring-sources|extensions)(\/|$)/.test(u.pathname);
    const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    const answers = r => {
      const q = r.request(), p = new URL(q.url()).pathname;
      if (q.method() === 'GET') return r.fallback();
      sent.push([q.method(), p, q.postDataJSON()]);
      if (p.endsWith('/telegram/test')) return json(r, { ok: true, detail: 'Le jeton est bon : bot @exemple_bot.' });
      if (p.endsWith('/preview')) return json(r, { ok: true, priority: 'urgent', team: null, autoClose: true, alerts: [{ title: 'Disque plein', severity: 'critical', firing: true, subject: 'Disque plein', ticketId: null }] });
      if (p.endsWith('/extensions/check')) return json(r, { name: 'Lecture', version: '2.0', description: '', panel: null, permissions: ['read_tickets'], events: ['ticket_open'], webhook: 'lecture.example.com', installed: false });
      if (q.method() === 'PUT' && p.endsWith('/sms')) return json(r, { ...MOCK['/api/messaging-settings'], sms: { ...MOCK['/api/messaging-settings'].sms, provider: 'twilio', from: '+33644600000', authTokenSet: true } });
      return r.fallback();
    };
    await page.route(CALLS, answers);
    await go('/reglages/branchements');
    await step('ce qui est en échec mène à l\'étape à réparer', async () => {
      await page.getByRole('region', { name: 'À regarder' }).getByRole('listitem').filter({ hasText: 'Telegram' }).getByRole('link', { name: 'Réparer' }).click({ timeout: 4000 });
      await page.waitForURL(/canaux\?branchement=telegram&etape=cles$/, { timeout: 4000 });
      await page.getByLabel('Jeton du bot').waitFor({ timeout: 4000 }); return true;
    });
    await step('une seule étape ouverte, et la vérification répond', async () => {
      await page.getByRole('button', { name: /Vérifier les clés/ }).locator('visible=true').click({ timeout: 4000 });
      await page.getByLabel('Jeton du bot').waitFor({ state: 'hidden', timeout: 4000 }); // one step at a time
      await press('Vérifier'); await page.getByText('Le jeton est bon : bot @exemple_bot.').waitFor({ timeout: 4000 });
      return sent.at(-1)?.[1] === '/api/messaging-settings/telegram/test';
    });
    await step('les clés enregistrées ouvrent l\'étape suivante, une clé tapée survit à une étape fermée', async () => {
      await go('/reglages/canaux?branchement=sms&etape=cles');
      await page.getByLabel('Jeton Twilio').fill('jeton'); await page.getByRole('button', { name: /Préparer le numéro/ }).click(); await page.getByRole('button', { name: /Coller les clés/ }).locator('visible=true').click();
      if (await page.getByLabel('Jeton Twilio').inputValue() !== 'jeton') throw new Error('clé tapée perdue');
      await press('Enregistrer'); await page.getByRole('button', { name: /Vérifier les clés/ }).locator('visible=true').and(page.locator('[aria-expanded="true"]')).waitFor({ timeout: 4000 });
      if (!sent.some(c => c[1].endsWith('/sms') && c[2].authToken === 'jeton')) throw new Error('clé non envoyée');
      return await page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'true', null, { timeout: 4000 }).then(() => true, () => false);
    });
    await step('une alerte essayée sans ticket', async () => {
      await go('/reglages/supervision?branchement=3&etape=apercu'); await press('Voir ce qui se passerait');
      await page.getByText('Ouvre un ticket, priorité').waitFor({ timeout: 4000 });
      await axe(page, `[${theme}] alerte essayée`); await page.screenshot({ path: path.join(OUT, `${theme}-alerte-essayee.png`) });
      return sent.at(-1)?.[1] === '/api/monitoring-sources/3/preview';
    });
    await step('une extension est lue avant d\'être installée', async () => {
      await go('/reglages/extensions'); await page.getByLabel('Manifeste de l\'extension (JSON) ou son adresse https').fill('https://lecture.example.com/m.json');
      if (await page.getByRole('button', { name: 'Installer', exact: true }).count()) return false; // the ones of the catalogue say their name
      await press('Lire ce qu\'elle demande'); await page.getByRole('button', { name: 'Installer', exact: true }).waitFor({ timeout: 4000 });
      return !sent.some(c => c[1] === '/api/extensions') && await page.getByText('lecture.example.com', { exact: true }).isVisible();
    });
    await page.unroute(CALLS, answers);
    if (wrong.length) failures.push(`[${theme}] branchements : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} branchements, du panneau d'échec à l'essai`);
  }

  // v21.3: calls, sign-ins, transcripts and messages to the team, by their addresses and actions. The
  // messages are kept here as the server would: one question at a time, slow answers included.
  if (!engine && (!SOME.length || SOME.some(x => 'suivi-parcours'.startsWith(x)))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [], asked = [];
    let delay = 0, news = structuredClone(MOCK['/api/newsletter/1']);
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) wrong.push(label); };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    const CALLS = u => /^\/api\/(newsletter|calls|transcripts)(\/|$)/.test(u.pathname);
    const answers = async r => {
      const q = r.request(), u = new URL(q.url()), p = u.pathname;
      if (q.method() === 'GET') asked.push(p + u.search); else sent.push([q.method(), p, q.postDataJSON()]);
      if (delay) await new Promise(ok => setTimeout(ok, delay));
      if (p === '/api/newsletter/send') { news = { ...news, status: 'sending', remaining: 3, sent: 1, failed: 0, retryable: 0, unsure: 0 }; return json(r, { ok: true, id: 1, total: 5 }); }
      if (p === '/api/newsletter/schedule') return json(r, { ok: true, id: 2 });
      if (p === '/api/newsletter/1/retry') { news = { ...news, status: 'sending', retryable: 0 }; return json(r, { ok: true, count: 1 }); }
      if (p === '/api/newsletter/1') { const now = news; if (news.status === 'sending') news = structuredClone(MOCK['/api/newsletter/1']); return json(r, now); }
      return r.fallback();
    };
    await page.route(CALLS, answers);
    const yes = name => page.getByRole('alertdialog').getByRole('button', { name });
    for (delay of [0, 300, 900]) {
      const slow = delay ? ` (réponses à ${delay} ms)` : '';
      await step(`le message part après confirmation du nombre, une seule fois, et la page suit l'envoi${slow}`, async () => {
        sent.length = 0; await go('/newsletter'); await page.getByRole('link', { name: 'Écrire un message' }).click({ timeout: 6000 });
        const send = page.getByRole('button', { name: 'Envoyer…' }); await send.waitFor({ timeout: 6000 }); await page.getByText('4 destinataire(s)').waitFor({ timeout: 6000 });
        if (!await send.isDisabled()) throw new Error('vide, mais envoyable');
        await page.getByLabel('Sujet (facultatif)').fill('Bonne année'); await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Merci à **tous**.');
        await page.getByRole('complementary').locator('strong', { hasText: 'tous' }).waitFor({ timeout: 4000 });
        await send.click(); await page.getByText('Envoyer ce message maintenant à 4 personne(s) ?').waitFor({ timeout: 4000 }); await page.keyboard.press('Escape');
        await page.getByRole('alertdialog').waitFor({ state: 'detached', timeout: 4000 }); if (sent.length) throw new Error('parti sans accord');
        await send.click(); await yes('Envoyer').click();
        await page.getByText('Envoi en cours : 2 sur 5').waitFor({ timeout: 8000 });
        await page.getByRole('button', { name: 'Reprendre les échecs (1)' }).waitFor({ timeout: 8000 });
        return sent.length === 1 && sent[0][1] === '/api/newsletter/send' && sent[0][2].subject === 'Bonne année' && sent[0][2].background === true;
      });
      await step(`reprise des échecs seulement${slow}`, async () => {
        sent.length = 0; await page.getByRole('button', { name: 'Reprendre les échecs (1)' }).click(); await yes('Renvoyer').click();
        await page.getByText(/^Envoi en cours/).waitFor({ timeout: 8000 }); await page.getByRole('button', { name: 'Reprendre les échecs (1)' }).waitFor({ timeout: 8000 });
        return sent.length === 1 && sent[0][1] === '/api/newsletter/1/retry';
      });
      await step(`essai à soi, puis programmé pour plus tard${slow}`, async () => {
        sent.length = 0; await page.getByRole('link', { name: 'Réutiliser' }).click(); const box = page.getByRole('textbox', { name: 'Message', exact: true }); await box.waitFor({ timeout: 8000 });
        if (!(await box.inputValue()).startsWith('À partir de janvier')) throw new Error('texte non repris');
        await page.getByRole('button', { name: 'M\'envoyer un essai' }).click(); await page.getByText('Essai envoyé').first().waitFor({ timeout: 8000 });
        await page.getByLabel('Plus tard').check(); await page.getByRole('button', { name: 'Demain 9 h' }).click(); await page.getByRole('button', { name: 'Programmer', exact: true }).click();
        await page.getByRole('link', { name: 'Modifier' }).waitFor({ timeout: 8000 });
        return sent.map(x => x[1]).join() === '/api/newsletter/try,/api/newsletter/schedule' && new Date(sent[1][2].sendAt) > new Date();
      });
      await step(`appels : le filtre est dans l'adresse et demandé au serveur ; la fiche montre les autres appels du numéro${slow}`, async () => {
        asked.length = 0; await go('/appels'); await page.getByRole('link', { name: 'Voir ces appels' }).click({ timeout: 6000 }); await page.waitForURL(/filter=todo/, { timeout: 4000 });
        for (let n = 0; n < 50 && !asked.some(x => x.includes('filter=todo') && x.includes('limit=50')); n++) await page.waitForTimeout(100);
        if (!asked.some(x => x.includes('filter=todo') && x.includes('limit=50'))) throw new Error('filtre non demandé');
        await page.getByRole('link', { name: 'Léa Martin' }).first().click({ timeout: 6000 }); await page.getByLabel('Sujet de l\'appel').waitFor({ timeout: 8000 });
        return await page.getByRole('link', { name: '#8' }).isVisible() && await page.getByText('5:12').isVisible();
      });
    }
    delay = 0;
    await step('trop long pour Discord : dit, et rien ne peut partir', async () => {
      await go('/newsletter/nouveau'); await page.getByRole('textbox', { name: 'Message', exact: true }).fill('x'.repeat(1990)); await page.getByText(/^Trop long pour Discord/).waitFor({ timeout: 4000 });
      return await page.getByRole('button', { name: 'Envoyer…' }).isDisabled() && await page.getByRole('button', { name: 'M\'envoyer un essai' }).isDisabled();
    });
    await step('connexions : l\'inhabituel mène à ses lignes, l\'adresse IP n\'est montrée que demandée', async () => {
      await go('/login-logs'); if (await page.getByText('192.0.2.77').count()) return false;
      await page.getByRole('listitem').filter({ hasText: 'Connexions depuis un nouvel appareil' }).getByRole('link').click({ timeout: 4000 });
      await page.getByText('Chrome sur Windows').first().waitFor({ state: 'detached', timeout: 4000 });
      return await page.getByText('Safari sur iPhone').isVisible() && page.url().includes('inhabituel=device');
    });
    await page.unroute(CALLS, answers);
    for (const w of wrong) failures.push(`[${theme}] suivi : ${w}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} appels, connexions et messages à l'équipe`);
  }

  // v22.0: the settings. Only what changed is sent, with the value shown; what changes is read first and can be
  // undone line by line; somebody else changed the same thing: both values, one to choose. Slow answers included.
  if (!engine && (!SOME.length || SOME.some(x => 'reglages-parcours'.startsWith(x)))) {
    state.anonymous = false; state.me = null; state.expect409 = true;
    const wrong = [], sent = [];
    let delay = 0, store = null, rules = null, other = null; page.setDefaultTimeout(8000);
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) wrong.push(label); };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    const CALLS = u => ['/api/config', '/api/notifications', '/api/notifications/rules'].includes(u.pathname);
    const answers = async r => {
      const q = r.request(), p = new URL(q.url()).pathname, b = q.method() === 'GET' ? null : q.postDataJSON();
      if (b) sent.push([q.method(), p, b]);
      if (delay) await new Promise(ok => setTimeout(ok, delay));
      if (p === '/api/config' && !b) return json(r, store);
      if (p === '/api/notifications') return json(r, { ...MOCK[p], rules });
      if (p === '/api/config') {
        if (other) { Object.assign(store, other); other = null; }
        const { expected = {}, ...change } = b, items = Object.keys(change).filter(k => JSON.stringify(store[k] ?? null) !== JSON.stringify(expected[k] ?? null)).map(k => ({ field: k, current: store[k] ?? null, by: 'Sacha', at: '2026-12-27T10:00:00Z' }));
        if (items.length) return json(r, { error: 'Changé entre-temps', conflict: { items } }, 409);
        Object.assign(store, change); return json(r, { ok: true, config: store });
      }
      if (other) { rules = other; other = null; }
      if (JSON.stringify(b.expected) !== JSON.stringify(rules)) return json(r, { error: 'Changé entre-temps', conflict: { current: rules, by: 'Sacha', at: '2026-12-27T10:00:00Z' } }, 409);
      rules = b.rules.map((x, i) => ({ id: i + 1, ...x })); return json(r, { ok: true, rules });
    };
    await page.route(CALLS, answers);
    const ALL_BUTTONS = MOCK['/api/config'].ticketButtons;
    const patches = () => sent.filter(x => x[1] === '/api/config').map(x => x[2]);
    const part = name => page.getByRole('button', { name }).and(page.locator('[aria-expanded]')).first();
    const review = () => page.getByRole('button', { name: 'Relire et enregistrer' });
    for (delay of [0, 300, 900]) {
      const slow = delay ? ` (réponses à ${delay} ms)` : '';
      store = structuredClone(MOCK['/api/config']); rules = structuredClone(MOCK['/api/notifications'].rules); other = null;
      await step(`une partie ouverte à la fois, gardée dans l'adresse${slow}`, async () => {
        await go('/reglages/general'); await part(/^Préfixe des tickets/).click({ timeout: 6000 }); await page.locator('#contenu-prefixe input').waitFor({ timeout: 4000 });
        if (!page.url().includes('partie=prefixe') || !await review().isDisabled()) return false;
        await part(/^Couleurs des messages/).click(); await page.getByLabel('Imposer ces couleurs à toute l\'équipe').waitFor({ timeout: 4000 });
        return await page.locator('main section > h2 > [aria-expanded="true"]').count() === 1;
      });
      await step(`seul ce qui a changé part, avec la valeur affichée ; une ligne annulée ne part pas${slow}`, async () => {
        sent.length = 0;
        await page.getByLabel('Imposer ces couleurs à toute l\'équipe').check();
        await part(/^Préfixe des tickets/).click(); await page.locator('#contenu-prefixe input').fill('aide');
        await page.getByText('2 modification(s) non enregistrée(s)').waitFor({ timeout: 4000 });
        await review().click(); const box = page.getByRole('dialog'); await box.getByText('Ce qui va changer').waitFor({ timeout: 4000 });
        if (sent.length || await box.getByRole('listitem').count() !== 2) throw new Error('résumé');
        if (!delay && (theme === 'dark' || mobile)) { await axe(page, `[${theme}] ce qui va changer`); await page.screenshot({ path: path.join(OUT, `${theme}-reglages-resume.png`) }); }
        await box.getByRole('button', { name: 'Annuler : Couleurs des messages' }).click(); await box.getByRole('listitem').nth(1).waitFor({ state: 'detached', timeout: 4000 });
        await box.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.getByText('Tout est enregistré').waitFor({ timeout: 8000 });
        return JSON.stringify(patches()) === JSON.stringify([{ ticketPrefix: 'aide', expected: { ticketPrefix: 'ticket' } }]);
      });
      await step(`boutons du ticket sur Discord : un choix prêt, un bouton de moins, l'aperçu suit${slow}`, async () => {
        sent.length = 0; await go('/reglages/salons'); await part(/^Boutons du ticket/).click(); const box = page.locator('#contenu-boutons'), seen = box.getByRole('img', { name: 'Aperçu du message d\'ouverture et de ses boutons' });
        await box.getByRole('button', { name: /^Tout/ }).and(page.locator('[aria-pressed="true"]')).waitFor({ timeout: 8000 }); if (await box.getByRole('checkbox', { checked: true }).count() !== 8) throw new Error('départ');
        await box.getByRole('button', { name: /^L'essentiel/ }).click(); await box.getByRole('checkbox', { name: 'Note' }).uncheck();
        await seen.getByText('Priorité').nth(1).waitFor({ state: 'detached', timeout: 4000 }); if (await seen.getByText('Note', { exact: true }).count() || !await seen.getByText('Plus', { exact: true }).count()) throw new Error('aperçu');
        await review().click(); await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.getByText('Tout est enregistré').waitFor({ timeout: 8000 });
        await go('/reglages/general');
        return JSON.stringify(patches()) === JSON.stringify([{ ticketButtons: ['take', 'reply', 'stage', 'more'], expected: { ticketButtons: ALL_BUTTONS } }]);
      });
      await step(`les couleurs imposées sont envoyées${slow}`, async () => {
        sent.length = 0; await part(/^Couleurs des messages/).click(); await page.getByLabel('Imposer ces couleurs à toute l\'équipe').check(); await page.getByRole('radiogroup').first().getByRole('radio').nth(4).click();
        await review().click(); await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.getByText('Tout est enregistré').waitFor({ timeout: 8000 });
        return Object.keys(patches()[0]).join() === 'messageColors,expected' && !!store.messageColors?.user;
      });
      for (const [kept, title, value] of [['theirs', 'La valeur actuelle', 'assistance'], ['mine', 'Ta valeur', 'sav']]) {
        await step(`changé par quelqu'un d'autre : « ${title} » gardée${slow}`, async () => {
          sent.length = 0; other = { ticketPrefix: 'assistance' + (kept === 'mine' ? '2' : '') };
          if (!await page.locator('#contenu-prefixe input').isVisible().catch(() => false)) await part(/^Préfixe des tickets/).click();
          await page.locator('#contenu-prefixe input').fill('sav'); await review().click(); await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }).click();
          const box = page.getByRole('dialog'); await box.getByText('Quelqu\'un a changé la même chose').waitFor({ timeout: 8000 }); await box.getByText('Sacha').waitFor({ timeout: 4000 });
          if (!await box.getByRole('button', { name: 'Garder ces choix' }).isDisabled()) throw new Error('rien n\'est choisi');
          if (!delay && kept === 'mine' && (theme === 'dark' || mobile)) { await axe(page, `[${theme}] deux valeurs`); await page.screenshot({ path: path.join(OUT, `${theme}-reglages-conflit.png`) }); }
          await box.getByRole('radio', { name: new RegExp(`^${title}`) }).check(); await box.getByRole('button', { name: 'Garder ces choix' }).click();
          await page.getByText('Tout est enregistré').waitFor({ timeout: 8000 }); await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 8000 });
          return store.ticketPrefix === value && await page.locator('#contenu-prefixe input').inputValue() === value && patches().length === (kept === 'mine' ? 2 : 1);
        });
      }
      await step(`un lien de la page demande avant de perdre une modification${slow}`, async () => {
        await go('/reglages/tickets?partie=inactivite'); await page.locator('#contenu-inactivite input').first().fill('30');
        await page.locator('#contenu-inactivite').getByRole('link').first().click(); await page.getByRole('alertdialog').waitFor({ timeout: 4000 }); await page.keyboard.press('Escape');
        return page.url().includes('/reglages/tickets');
      });
      await step(`notifications : un modèle ajouté, puis la liste changée par quelqu'un d'autre${slow}`, async () => {
        sent.length = 0; await go('/reglages/notifications?partie=ticket_created'); const save = page.getByRole('button', { name: 'Enregistrer les notifications' });
        await page.locator('#contenu-ticket_created').getByRole('button', { name: /^L'équipe du ticket/ }).first().click({ timeout: 8000 }); await save.click(); await page.getByText('Tout est enregistré').waitFor({ timeout: 8000 });
        if (rules.length !== 4 || sent[0][2].expected.length !== 3) throw new Error('ajout');
        other = rules.slice(1); await page.locator('#contenu-ticket_created').getByLabel('Active').uncheck(); await save.click();
        const box = page.getByRole('alert', { name: 'Changées entre-temps' }); await box.waitFor({ timeout: 8000 });
        if (!delay && (theme === 'dark' || mobile)) await axe(page, `[${theme}] notifications changées entre-temps`);
        await box.getByRole('button', { name: 'Garder ma liste' }).click(); await box.waitFor({ state: 'detached', timeout: 8000 });
        return rules.length === 4 && rules.at(-1).active === false;
      });
    }
    delay = 0;
    await step('accueil : ce qui mérite un coup d\'œil mène à sa partie', async () => {
      await go('/reglages'); await page.getByRole('button', { name: '5 réglage(s) à regarder' }).click({ timeout: 4000 }); await page.getByRole('link', { name: 'Choisir un salon' }).click();
      await page.locator('#contenu-journaux').waitFor({ timeout: 6000 }); return page.url().endsWith('/reglages/salons?partie=journaux');
    });
    await page.unroute(CALLS, answers); state.expect409 = false; page.setDefaultTimeout(30000);
    for (const w of wrong) failures.push(`[${theme}] réglages : ${w}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} réglages, de la partie ouverte à l'enregistrement`);
  }

  // v22.1: a message sent: its text, its variables, what each way makes of it, a trial, somebody else on the
  // same text, an earlier version. Slow answers included.
  if (!engine && (!SOME.length || SOME.some(x => 'reglages-messages-parcours'.startsWith(x)))) {
    state.anonymous = false; state.me = null; state.expect409 = true;
    const wrong = [], sent = []; let delay = 0, store = null, other = null; page.setDefaultTimeout(8000);
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) wrong.push(label); };
    const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    const CALLS = u => u.pathname.startsWith('/api/outgoing/welcome');
    const answers = async r => {
      const q = r.request(), p = new URL(q.url()).pathname, b = q.method() === 'GET' ? null : q.postDataJSON();
      if (b) sent.push([q.method(), p, b]);
      if (delay) await new Promise(ok => setTimeout(ok, delay));
      if (p.endsWith('/preview')) return json(r, outgoingSeen('welcome', b));
      if (p.endsWith('/try')) return json(r, b.way === 'discord' ? { sent: true } : { sent: false, why: 'my-email' });
      if (b) {
        if (other) { store.state.texts.fr['welcome.default'] = other; other = null; }
        const now = store.state.texts.fr?.['welcome.default'] || null, was = b.expected.texts?.fr?.['welcome.default'];
        if (was !== undefined && was !== now) return json(r, { error: 'Ce message a changé entre-temps', conflict: { items: [{ lang: 'fr', key: 'welcome.default', current: now }], state: store.state, by: 'Sacha', at: '2026-12-27T10:00:00Z' } }, 409);
        for (const [l, set] of Object.entries(b.texts || {})) for (const [k, v] of Object.entries(set)) { store.state.texts[l] = store.state.texts[l] || {}; if (v) store.state.texts[l][k] = v; else delete store.state.texts[l][k]; }
      }
      return json(r, store);
    };
    await page.route(CALLS, answers);
    const saves = () => sent.filter(x => x[0] === 'PUT').map(x => x[2]);
    const body = () => page.getByRole('tabpanel').getByRole('textbox', { name: 'Texte', exact: true }), save = () => page.getByRole('button', { name: 'Enregistrer', exact: true });
    const seen = text => page.getByText(text, { exact: true }).and(page.locator('p')).first().waitFor({ timeout: 6000 });
    for (delay of [0, 300, 900]) {
      const slow = delay ? ` (réponses à ${delay} ms)` : '';
      store = structuredClone(OUTGOING.sheets.welcome); other = null;
      await step(`de la liste à la fiche, l'aperçu suit le texte et ses variables${slow}`, async () => {
        await page.goto(base + '/reglages/messages-envoyes', { waitUntil: 'networkidle' }); await page.getByRole('link', { name: /^Bienvenue/ }).first().click();
        await body().fill('Bonjour depuis '); await page.getByRole('tabpanel').getByRole('button', { name: 'Nom de l\'espace' }).nth(1).click();
        if (await body().inputValue() !== 'Bonjour depuis {guild}') throw new Error(await body().inputValue());
        await seen('Bonjour depuis Serveur Test'); return true;
      });
      await step(`une variable inconnue est dite, et bloque l'enregistrement${slow}`, async () => {
        const good = await body().inputValue(); await body().fill('Bonjour {prenom}'); await page.getByRole('alert').filter({ hasText: '{prenom}' }).waitFor();
        const shut = await save().isDisabled() && await page.getByRole('button', { name: 'Sur Discord' }).isDisabled(); await body().fill(good); return shut;
      });
      await step(`un essai part à moi seul ; sans adresse confirmée, la page le dit${slow}`, async () => {
        await page.getByRole('button', { name: 'Sur Discord' }).click(); await page.getByText('Essai envoyé').waitFor();
        await page.getByRole('button', { name: 'Par e-mail' }).click(); await page.getByText('Ton compte n\'a pas d\'adresse e-mail confirmée.').waitFor();
        return sent.find(x => x[1].endsWith('/try'))[2].draft.texts.fr['welcome.default'] === 'Bonjour depuis {guild}';
      });
      await step(`seul le texte changé part ; changé par quelqu'un d'autre, les deux sont montrés${slow}`, async () => {
        sent.length = 0; other = 'Le texte de Sacha'; await save().click();
        const box = page.getByRole('alert', { name: 'Changé entre-temps' }); await box.getByText('Le texte de Sacha').waitFor();
        if (!await box.evaluate(e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight - 60 && document.activeElement === e; })) throw new Error('avis hors de l\'écran');
        if (JSON.stringify(saves()[0]) !== JSON.stringify({ texts: { fr: { 'welcome.default': 'Bonjour depuis {guild}' } }, expected: { texts: { fr: { 'welcome.default': 'Merci, on lit ta demande.' } } } })) throw new Error(JSON.stringify(saves()[0]));
        if (!delay && (theme === 'dark' || mobile)) { await axe(page, `[${theme}] message changé entre-temps`); await page.screenshot({ path: path.join(OUT, `${theme}-reglages-messages-conflit.png`) }); }
        await box.getByRole('button', { name: 'Garder le mien' }).click(); await box.waitFor({ state: 'detached' });
        return store.state.texts.fr['welcome.default'] === 'Bonjour depuis {guild}' && await body().inputValue() === 'Bonjour depuis {guild}';
      });
      await step(`une version reprise, puis le texte d'origine${slow}`, async () => {
        await page.getByRole('button', { name: /^Versions précédentes/ }).click(); await page.getByRole('button', { name: 'Reprendre', exact: true }).last().click();
        await page.getByLabel('Le même texte pour tout le monde').and(page.locator(':checked')).waitFor(); if (await page.getByRole('textbox', { name: 'Texte', exact: true }).inputValue() !== 'Bonjour et bienvenue.') throw new Error('version');
        await page.getByLabel('Un texte par langue').check(); await page.getByRole('button', { name: 'Annuler les modifications' }).click();
        await page.getByRole('button', { name: 'Revenir au texte d\'origine' }).click(); sent.length = 0; await save().click(); await body().fill('Écrit pendant l\'envoi'); await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Enregistrer' && !b.disabled));
        if (saves()[0].texts.fr['welcome.default'] !== '' || await body().inputValue() !== 'Écrit pendant l\'envoi') return false;
        await page.getByRole('button', { name: 'Annuler les modifications' }).click(); return await body().inputValue() === store.parts.find(x => x.role === 'body').standard.fr;
      });
      await step(`un modèle remplit les langues, une langue s'ouvre et reste dans l'adresse${slow}`, async () => {
        await page.getByRole('button', { name: 'Court', exact: true }).click(); await page.getByRole('tab', { name: /^Allemand/ }).click();
        await page.waitForURL(/langue=de/); const want = store.models.find(x => x.id === 'short').texts.de['welcome.default'];
        await page.getByRole('tabpanel', { name: /^Allemand/ }).waitFor(); if (await body().inputValue() !== want) throw new Error(`${await body().inputValue()} / ${want}`);
        await page.getByRole('link', { name: 'Messages envoyés' }).last().click(); await page.getByRole('alertdialog').waitFor(); await page.keyboard.press('Escape'); return page.url().includes('/welcome');
      });
    }
    await page.unroute(CALLS, answers); state.expect409 = false; page.setDefaultTimeout(30000);
    for (const w of wrong) failures.push(`[${theme}] messages envoyés : ${w}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} messages envoyés, du texte à l'essai`);
  }

  // v21.2: the profile, one part at a time; what is missing leads to what repairs it; codes shown once and
  // kept until they are saved; where a notification arrives, a way turned off, a trial. Slow answers included.
  if (!engine && (!SOME.length || 'profil-parcours'.startsWith(SOME.find(x => x.startsWith('profil')) || '-'))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [];
    let delay = 0, late = '', delivery = structuredClone(MOCK['/api/notifications/delivery']);
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) wrong.push(label); };
    const go = async p => { await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const part = name => page.getByRole('navigation', { name: 'Parties du profil' }).getByRole('button', { name, exact: true });
    const fold = name => page.getByRole('button', { name }).and(page.locator('[aria-expanded]')).locator('visible=true').first();
    const CALLS = u => /^\/api\/(profile|sessions|notifications)(\/|$)/.test(u.pathname) && u.pathname !== '/api/profile/prefs';
    const json = (r, b, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    const answers = async r => {
      const q = r.request(), p = new URL(q.url()).pathname, b = q.method() === 'GET' ? null : q.postDataJSON();
      if (b !== null || q.method() !== 'GET') sent.push([q.method(), p, b]);
      if (delay || (late && p.endsWith(late) && !q.url().includes('quiet=1'))) await new Promise(ok => setTimeout(ok, delay || 1000));
      if (p === '/api/notifications/delivery') return json(r, new URL(q.url()).searchParams.get('quiet') === '1' ? { ...delivery, quiet: true, events: delivery.events.map(e => ({ ...e, ways: { ...e.ways, discord: e.ways.discord.state === 'on' ? { ...e.ways.discord, state: 'quiet' } : e.ways.discord } })) } : delivery);
      if (p === '/api/notifications/prefs' && b) { const d = delivery.events.find(e => e.id === 'assigned').ways.discord; d.state = b.prefs.assigned.discord ? 'on' : 'off'; d.why = b.prefs.assigned.discord ? undefined : 'mine'; return json(r, { prefs: b.prefs }); }
      if (p === '/api/notifications/try') return json(r, { results: b.ways.map(way => (way === 'email' ? { way, state: 'missing', why: 'my-email' } : { way, state: 'on', sent: true })) });
      if (p === '/api/profile/2fa/recovery-codes') return b.code === '123456' ? json(r, { ok: true, recoveryCodes: ['aaaaa-11111', 'bbbbb-22222'] }) : json(r, { error: 'Code invalide — 4 tentatives restantes' }, 400);
      return r.fallback();
    };
    await page.route(CALLS, answers);
    for (delay of [0, 300, 900]) {
      const slow = delay ? ` (réponses à ${delay} ms)` : '';
      await step(`le conseil mène au volet qui le règle${slow}`, async () => {
        await go('/profile');
        await page.getByRole('listitem').filter({ hasText: 'Presque plus de codes de secours' }).getByRole('link', { name: 'Créer des codes' }).click({ timeout: 6000 });
        await page.waitForURL(/partie=securite&volet=2fa$/, { timeout: 4000 });
        await page.getByRole('button', { name: 'Nouveaux codes de secours' }).waitFor({ timeout: 6000 });
        return await page.locator('main [aria-expanded="true"][aria-controls]').and(page.getByRole('button', { name: /^(Moyens|Double|Passkeys|Sessions)/ })).count() === 1;
      });
      await step(`les nouveaux codes restent affichés d'une partie à l'autre, jusqu'à « J'ai sauvegardé »${slow}`, async () => {
        await page.getByRole('button', { name: 'Nouveaux codes de secours' }).click();
        await page.getByLabel('Code 2FA').fill('123456'); await page.getByRole('button', { name: 'Générer' }).click();
        await page.getByText('aaaaa-11111').waitFor({ timeout: 6000 });
        await part('Identité').click(); await page.getByLabel('Bio').waitFor({ timeout: 6000 });
        if (!await page.getByText('bbbbb-22222').isVisible()) throw new Error('codes perdus');
        await page.getByRole('button', { name: 'J\'ai sauvegardé mes codes' }).click();
        await page.getByText('aaaaa-11111').waitFor({ state: 'detached', timeout: 4000 }); return true;
      });
      await step(`un brouillon survit au changement de partie, et quitter la page demande${slow}`, async () => {
        await page.getByLabel('Bio').fill('Nouvelle bio'); await part('Absences').click(); await page.getByRole('switch', { name: 'Mode vacances' }).waitFor({ timeout: 6000 });
        await part(/^Identité/).click();
        if (await page.getByLabel('Bio').inputValue() !== 'Nouvelle bio') throw new Error('brouillon perdu');
        await page.getByRole('link', { name: 'Tous les réglages' }).click(); await page.getByRole('alertdialog').waitFor({ timeout: 4000 }); await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Sauvegarder' }).click();
        await page.getByText('Profil sauvegardé').first().waitFor({ timeout: 8000 });
        const c = sent.filter(x => x[0] === 'PATCH' && x[1] === '/api/profile').at(-1)?.[2];
        return c?.bio === 'Nouvelle bio' && !('vacationMode' in c) && !('notifyAssignDm' in c);
      });
      await step(`un moyen coupé : la page dit aussitôt qu'il n'arrive plus${slow}`, async () => {
        await go('/reglages/profil?partie=notifications'); await fold(/^Attribution/).click({ timeout: 6000 });
        const line = page.getByRole('listitem').filter({ has: page.getByRole('switch', { name: 'MP Discord' }) }).last();
        await line.getByText('Arrive', { exact: true }).waitFor({ timeout: 6000 }); await line.getByRole('switch').click();
        await line.getByText('Tu l\'as coupé.').waitFor({ timeout: 8000 });
        const off = sent.at(-1)?.[2]?.prefs?.assigned?.discord === false; await line.getByRole('switch').click(); await line.getByText('Arrive', { exact: true }).waitFor({ timeout: 8000 });
        return off && await page.getByRole('switch', { name: 'Dashboard' }).isDisabled(); // the space keeps it on
      });
      await step(`essai : seulement ce qui arrive est coché, et le résultat est dit${slow}`, async () => {
        const box = page.getByRole('group', { name: 'Essayer' });
        if (await box.getByLabel('E-mail').isChecked() || !await box.getByLabel('MP Discord').isChecked()) throw new Error('cases');
        await box.getByLabel('E-mail').check(); await box.getByRole('button', { name: 'M\'envoyer un essai' }).click();
        await box.getByText('Envoyé', { exact: true }).first().waitFor({ timeout: 8000 });
        const [m, p, b] = sent.filter(x => x[1].endsWith('/try')).at(-1);
        return m === 'POST' && p === '/api/notifications/try' && b.event === 'assigned' && b.ways.sort().join() === 'dashboard,discord,email' && await box.getByText('Ton compte n\'a pas d\'adresse e-mail confirmée.').isVisible();
      });
    }
    delay = 0;
    if (theme === 'dark' || mobile) { await axe(page, `[${theme}] essai de notification`); await page.screenshot({ path: path.join(OUT, `${theme}-profil-essai.png`), fullPage: true }); }
    await step('comme pendant les heures calmes : le message privé est en pause', async () => { await page.getByLabel('Voir comme pendant mes heures calmes').check(); await page.getByText('Retenu tant que tu n\'es pas à déranger').first().waitFor({ timeout: 4000 }); return true; });
    for (late of ['/delivery', '/try']) await step(`essai dont la réponse tarde (${late}) : les heures calmes restent montrées`, async () => {
      const quiet = page.getByLabel('Voir comme pendant mes heures calmes'), held = page.getByText('Retenu tant que tu n\'es pas à déranger').first();
      await quiet.uncheck(); await held.waitFor({ state: 'hidden', timeout: 8000 });
      const asked = page.waitForRequest(q => q.url().includes(`/api/notifications${late}`));
      await page.getByRole('group', { name: 'Essayer' }).getByRole('button', { name: 'M\'envoyer un essai' }).click(); await asked;
      await quiet.check(); await held.waitFor({ timeout: 8000 }); await page.waitForTimeout(1400);
      return held.isVisible();
    });
    late = '';
    await step('la raison mène à la réparation', async () => {
      await page.getByRole('button', { name: 'Activer ce navigateur' }).click(); await page.getByText('Notifications navigateur').waitFor({ timeout: 4000 });
      return page.url().includes('volet=appareils') && !await page.getByLabel('Voir comme pendant mes heures calmes').isVisible();
    });
    await step('passkey retirée et sessions fermées : demandé d\'abord', async () => {
      await go('/reglages/profil?partie=securite&volet=sessions'); await page.getByRole('button', { name: 'Révoquer toutes les autres' }).click({ timeout: 4000 });
      await page.getByRole('alertdialog').waitFor({ timeout: 4000 }); if (sent.some(x => x[0] === 'DELETE' && x[1] === '/api/sessions')) return false;
      await page.getByRole('button', { name: 'Fermer les sessions' }).click(); await page.getByRole('button', { name: /^Révoquer Safari/ }).waitFor({ state: 'detached', timeout: 4000 }); return sent.some(x => x[0] === 'DELETE' && x[1] === '/api/sessions');
    });
    await step('retour d\'un lien de confirmation : le bon volet, et l\'adresse nettoyée', async () => { await go('/profile?email=verified'); await page.getByText('Adresse e-mail confirmée').first().waitFor({ timeout: 4000 }); await page.waitForURL(/profil\?partie=securite&volet=connexion$/, { timeout: 4000 }); return true; });
    // Mandatory 2FA: every page of the space answers « 403 2fa_required » but the profile stays put, without reloading for ever
    await step('double authentification obligatoire : le profil reste ouvert sur l\'activation', async () => {
      let loads = 0; const count = () => { loads++; }; page.on('load', count); state.expect403 = true;
      const refused = r => json(r, { error: 'Cet espace demande la double authentification', code: '2fa_required' }, 403), CENTER = u => u.pathname.startsWith('/api/notifications/');
      const bare = r => json(r, { ...MOCK['/api/profile/security'], totp: false, recoveryCodes: 0, required: true, items: [{ id: '2fa-required', level: 'error' }] }), SEC = u => u.pathname === '/api/profile/security';
      await page.route(CENTER, refused); await page.route(SEC, bare);
      await page.goto(base + '/tickets'); await page.getByRole('button', { name: 'Activer le 2FA' }).waitFor({ timeout: 8000 });
      const before = loads; await page.waitForLoadState('networkidle'); await page.waitForTimeout(1200);
      const good = loads === before && page.url().includes('volet=2fa') && await page.getByRole('alert').filter({ hasText: 'Cet espace impose' }).isVisible();
      await page.unroute(CENTER, refused); await page.unroute(SEC, bare); page.off('load', count); state.expect403 = false; return good;
    });
    await page.unroute(CALLS, answers);
    if (wrong.length) { failures.push(`[${theme}] profil : ${wrong.join(' ; ')}`); await page.screenshot({ path: path.join(OUT, 'echec-profil.png') }); }
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} profil : sécurité, brouillon, notifications expliquées, essai`);
  }

  // v23.4: the tasks page and the contracts, against a small server that keeps what is written, answers late and
  // refuses a version already replaced
  if (!engine && (!SOME.length || SOME.some(x => x.startsWith('taches') || x.startsWith('contrats')))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [], LATE = Number(process.env.LENT || 300);
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `${theme}-taches-echec-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { sent.length = 0; await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: typeof n === 'string' }).locator('visible=true').first().click({ timeout: 6000 });
    const see = t => page.getByText(t, { exact: true }).locator('visible=true').first().waitFor({ timeout: 6000 });
    const gone = t => page.getByRole('main').getByText(t, { exact: true }).locator('visible=true').first().waitFor({ state: 'detached', timeout: 6000 });
    const json = async (r, b, status = 200) => { await new Promise(ok => setTimeout(ok, LATE)); return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {}); };
    let tasks = MOCK.TASKS.map(t => ({ ...t })), contract = { ...MOCK['/api/contracts/1'], contract: { ...MOCK['/api/contracts/1'].contract } }, asked = [];
    const CALLS = u => u.pathname === '/api/tasks' || u.pathname.startsWith('/api/contracts') || u.pathname === '/api/organizations/1/contracts' || u.pathname === '/api/organizations/1/contracts/1' || /^\/api\/tickets\/\d+\/tasks/.test(u.pathname);
    const answers = r => {
      const q = r.request(), u = new URL(q.url()), p = u.pathname;
      if (p === '/api/tasks') { asked.push(Object.fromEntries(u.searchParams)); return json(r, MOCK.taskBoard(tasks, u.searchParams)); }
      if (q.method() === 'GET') return p === '/api/contracts/1' ? json(r, contract) : r.fallback();
      const b = q.postDataJSON(); sent.push([q.method(), p, b]);
      const id = Number(/tasks\/(\d+)$/.exec(p)?.[1]);
      if (id) {
        const t = tasks.find(x => x.id === id);
        if (t && b.version !== t.version) return json(r, { error: 'Cette tâche a été modifiée entre-temps', conflict: { field: 'task' } }, 409);
        tasks = tasks.map(x => (x.id !== id ? (b.state === 'done' && x.afterTitle === t?.title ? { ...x, blocked: false } : x) : { ...x, ...b, assigneeName: 'assigneeId' in b ? { 1: 'Daryu', 2: 'Lina' }[b.assigneeId] || null : x.assigneeName, late: false, version: x.version + 1 }));
        return json(r, MOCK['/api/tickets/1/tasks']);
      }
      if (p === '/api/organizations/1/contracts/1') {
        if (b.version !== contract.contract.version) return json(r, { error: 'Ce contrat a été modifié entre-temps', conflict: { field: 'contract' } }, 409);
        contract = { ...contract, contract: { ...contract.contract, ...b, version: b.version + 1 } }; return json(r, { contracts: [contract.contract] });
      }
      if (p === '/api/organizations/1/contracts') return json(r, { contracts: [{ ...b, id: 1 }] });
      if (p === '/api/contracts/1/renew') return json(r, { ok: true, id: 5 });
      return r.fallback();
    };
    await page.route(CALLS, answers); state.expect409 = true;
    await step('les vues et leurs nombres', async () => { await go('/taches'); await page.getByRole('link', { name: 'Les miennes 2' }).waitFor({ timeout: 6000 }); await page.getByRole('link', { name: 'Bloquées 1' }).click(); await page.waitForURL(/vue=bloquees/); await see('Prévenir la cliente du remboursement'); return asked.at(-1).view === 'blocked'; });
    await step('une tâche bloquée ne se termine pas', async () => await page.getByRole('button', { name: 'Terminer « Prévenir la cliente du remboursement »' }).count() === 0 && await page.getByRole('button', { name: 'Prendre « Prévenir la cliente du remboursement »' }).isVisible());
    await step('terminer en un geste, avec la version vue', async () => {
      await go('/taches'); await see('Rembourser la commande en double'); await press('Terminer « Rembourser la commande en double »'); await gone('Rembourser la commande en double');
      await page.getByRole('link', { name: 'Bloquées 0' }).waitFor({ timeout: 6000 });
      return JSON.stringify(sent) === JSON.stringify([['PATCH', '/api/tickets/1/tasks/11', { state: 'done', version: 1 }]]);
    });
    await step('confier depuis la liste', async () => {
      await go('/taches?vue=sans-personne'); await press(/^Confier « Vérifier les droits hérités/);
      await page.getByRole('combobox', { name: /^Personne de « Vérifier/ }).selectOption('2'); await see('Chaque tâche a quelqu\'un.');
      return sent[0]?.[2].assigneeId === '2' && sent[0][2].version === 1;
    });
    await step('changer une échéance depuis la liste', async () => {
      await go('/taches'); await press(/^Changer l'échéance de « Ouvrir l'accès au dossier »/); await page.getByLabel('Échéance de « Ouvrir l\'accès au dossier »').fill('2099-05-04'); await press('OK');
      await page.getByText(/04\/05\/2099/).locator('visible=true').first().waitFor({ timeout: 6000 }); return /^2099-05-0[345]T/.test(sent[0]?.[2].dueAt);
    });
    await step('modifiée ailleurs : refusée, puis relue', async () => {
      await go('/taches'); await see('Ouvrir l\'accès au dossier'); tasks = tasks.map(t => (t.id === 13 ? { ...t, version: 9, title: 'Ouvrir l\'accès en lecture' } : t));
      await press('Terminer « Ouvrir l\'accès au dossier »'); await see('Cette tâche a été modifiée entre-temps'); await see('Ouvrir l\'accès en lecture'); return tasks.find(t => t.id === 13).state === 'todo';
    });
    await step('les filtres sont dans l\'adresse', async () => { await go('/taches?vue=toutes&personne=2&echeance=none'); await see('Prévenir la cliente du remboursement'); return asked.at(-1).person === '2' && asked.at(-1).due === 'none'; });
    await step('sans le droit de répondre : lecture seule', async () => { state.me = { role: 'support', permissions: ['view_tickets'] }; await go('/taches?vue=toutes'); await see('Prévenir la cliente du remboursement'); const n = await page.getByRole('main').getByRole('button', { name: /^(Terminer|Prendre|Confier|Changer l'échéance)/ }).count(); state.me = null; return n === 0; });
    await step('modèle : aperçu avant de poser', async () => {
      await go('/tickets/1?onglet=travail'); await page.getByLabel('Appliquer un modèle de tâches').locator('visible=true').first().selectOption('1'); await see('Ce qui sera ajouté'); await see('attend « Préparer le poste »');
      if (sent.length) return false;
      await press('Ajouter ces tâches'); await see('Tâches ajoutées'); return JSON.stringify(sent[0]) === JSON.stringify(['POST', '/api/tickets/1/tasks', { templateId: 1, last: 3, version: 1 }]);
    });
    await step('ancienne liste des contrats du parc : la nouvelle page', async () => { await go('/parc?vue=licences&quoi=contrats&etat=ended'); await page.waitForURL(/\/contrats\?vue=termines$/, { timeout: 6000 }); await see('Support Or 2026'); return true; });
    await step('contrat : renouveler après l\'aperçu', async () => {
      await go('/contrats/1'); await press('Renouveler'); const box = page.getByRole('dialog', { name: 'Renouveler ce contrat' }); await box.getByText('Il recouvre d\'autres contrats', { exact: false }).waitFor({ timeout: 6000 });
      const button = box.getByRole('button', { name: 'Créer le contrat suivant' }); await box.getByLabel('Heures du forfait').fill('12'); if (await button.isEnabled()) return false; // not before what was typed is shown
      await box.getByText('12 h', { exact: true }).waitFor({ timeout: 6000 }); await button.click({ timeout: 6000 }); await page.waitForURL(/\/contrats\/5$/, { timeout: 6000 });
      const b = sent.find(x => x[1].endsWith('/renew'))[2]; return b.quota === 720 && b.version === 3;
    });
    await step('contrat changé ailleurs : la saisie reste, on confirme', async () => {
      await go('/contrats/1'); await press('Modifier'); await page.getByLabel('Nom du contrat').fill('Support Platine'); contract = { ...contract, contract: { ...contract.contract, version: 7 } };
      await press('Enregistrer le contrat'); await see('Ce contrat a été modifié entre-temps. Enregistrer quand même ce que tu as écrit ?'); await press('Remplacer'); await see('Contrat enregistré');
      return sent.filter(x => x[0] === 'PUT').map(x => x[2].version).join() === '3,7' && contract.contract.name === 'Support Platine';
    });
    await step('nouveau contrat : dit en clair, puis créé', async () => {
      await go('/contrats/nouveau?organisation=1'); await page.getByRole('radio', { name: /^Un nombre de tickets/ }).check(); await page.getByLabel('Nombre de tickets du contrat').fill('25'); await see('25 ticket(s)');
      await press('Créer le contrat'); await page.waitForURL(/\/contrats\/1$/, { timeout: 6000 }); const b = sent[0][2]; return b.kind === 'tickets' && b.quota === 25 && b.autoRenew === true && !!b.endsOn;
    });
    await step('lecture seule : ni bouton ni historique', async () => { contract = { ...contract, history: null }; await go('/contrats/1'); await see('Ce qui reste'); return await page.getByRole('button', { name: /^(Modifier|Renouveler|Supprimer)$/ }).count() === 0 && await page.getByRole('tab', { name: 'Historique' }).count() === 0; });
    await page.unroute(CALLS, answers); state.expect409 = false;
    if (wrong.length) failures.push(`[${theme}] tâches et contrats : ${wrong.join(', ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} tâches et contrats${wrong.length ? ` : ${wrong.join(', ')}` : ''}`);
  }

  // v23.5: the requests of people about their data. The answers come late, and change as a server's would
  if (!engine && (!SOME.length || SOME.some(x => x.startsWith('donnees-perso') || x === 'espace-mes-donnees'))) {
    state.anonymous = false; state.me = null;
    const wrong = [], sent = [], looked = [], LATE = Number(process.env.LENT || 300), HOME = '/reglages/donnees-personnelles';
    const step = async (label, fn) => { let ok = false; try { ok = await fn(); } catch (e) { console.log(`      ${label} : ${e.message.split('\n')[0]}`); } if (!ok) { wrong.push(label); await page.screenshot({ path: path.join(OUT, `${theme}-donnees-perso-echec-${wrong.length}.png`) }).catch(() => {}); } };
    const go = async p => { sent.length = 0; looked.length = 0; await page.goto(base + p, { waitUntil: 'networkidle' }); };
    const press = n => page.getByRole('button', { name: n, exact: typeof n === 'string' }).locator('visible=true').first().click({ timeout: 6000 });
    const see = t => page.getByText(t, { exact: true }).locator('visible=true').first().waitFor({ timeout: 6000 });
    const json = async (r, b, status = 200) => { await new Promise(ok => setTimeout(ok, LATE)); return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {}); };
    const ONE = '/api/privacy/requests/1';
    let data, preview, settings, keeping, member;
    const reset = () => { data = structuredClone(MOCK[ONE]); preview = structuredClone(MOCK[`${ONE}/preview`]); settings = { ...MOCK['/api/privacy/settings'] }; keeping = structuredClone(MOCK['/api/privacy/keeping']); member = { on: true, requests: [] }; };
    const change = more => { data = { ...data, request: { ...data.request, ...more, version: data.request.version + 1 } }; return data; };
    const CALLS = u => u.pathname.startsWith('/api/privacy/') || u.pathname === '/api/member/guilds/123456789012345678/privacy' || u.pathname === '/api/gdpr-register';
    const answers = r => {
      const q = r.request(), u = new URL(q.url()), p = u.pathname, b = q.method() === 'GET' ? null : q.postDataJSON();
      if (!b) {
        looked.push(p + u.search);
        if (p === ONE) return json(r, data);
        if (p === `${ONE}/preview`) return json(r, preview);
        if (p === '/api/privacy/requests') return json(r, { ...MOCK[p], settings });
        if (p === '/api/privacy/keeping') return json(r, keeping);
        if (p.startsWith('/api/member/')) return json(r, member);
        return r.fallback();
      }
      sent.push([q.method(), p, b]);
      if (p.startsWith(ONE)) {
        if (b.version !== undefined && b.version !== data.request.version) return json(r, { error: 'Cette demande a changé entre-temps', conflict: { field: 'request' } }, 409);
        if (p.endsWith('/identity')) return json(r, change({ identity: b.verified === false ? null : { at: new Date().toISOString(), how: b.how, by: 'Daryu' } }));
        if (p.endsWith('/extend')) return json(r, change({ extendedMonths: b.months, extensionReason: b.reason }));
        if (p.endsWith('/close')) return json(r, change({ state: b.state, answerChannel: b.channel, answeredOn: b.answeredOn, answer: b.answer || null }));
        if (p.endsWith('/erase')) {
          if (JSON.stringify(b.expected) !== JSON.stringify(Object.fromEntries(preview.identities.filter(i => b.ids.includes(i.id)).map(i => [i.id, i.counts])))) return json(r, { error: 'Les données de cette personne ont changé depuis l\'aperçu : relis-le avant de confirmer', conflict: { field: 'preview', identities: preview.identities } }, 409);
          change({ subjectId: null, subjectName: null, message: null, identity: null, erasedAt: new Date().toISOString(), handledAt: new Date().toISOString() }); return json(r, { ok: true, ticketsDeleted: 5, messagesElsewhere: 2 });
        }
        return json(r, change(b.handledNote === undefined ? b : { ...b, handledAt: new Date().toISOString() }));
      }
      if (p === '/api/privacy/requests') return json(r, { id: 1 }, 201);
      if (p === '/api/privacy/settings') { if ('alertDays' in b && b.expected.alertDays !== settings.alertDays) return json(r, { error: 'Ces réglages ont changé entre-temps', conflict: { current: settings } }, 409); settings = { ...settings, ...b, expected: undefined }; return json(r, settings); }
      if (p === '/api/privacy/files') { if (b.expected !== keeping.files.days) return json(r, { error: 'La conservation des pièces jointes a été changée entre-temps', conflict: { current: keeping.files.days } }, 409); keeping.files.days = Number(b.days); return json(r, keeping.files); }
      if (p.startsWith('/api/member/')) { member = { on: true, requests: [{ id: 9, kind: b.kind, state: 'open', receivedOn: '2026-11-02', dueOn: '2026-12-02', answeredOn: null, message: b.message, answer: null, extensionReason: null }] }; return json(r, member, 201); }
      return r.fallback();
    };
    await page.route(CALLS, answers); state.expect409 = true;
    await step('les anciennes adresses mènent à leur partie', async () => {
      const out = [];
      for (const [from, to] of [['/reglages/membres?id=200000000000000005', 'partie=personne'], ['/reglages/registre', 'partie=registre'], ['/reglages/cloture?partie=retention', 'partie=conservation']]) { await go(from); await page.waitForURL(u => u.pathname === HOME && u.search.includes(to), { timeout: 6000 }); out.push(new URL(page.url()).searchParams.get('id')); }
      return out[0] === '200000000000000005';
    });
    await step('les vues et leurs nombres', async () => { reset(); await go(HOME); await page.getByRole('link', { name: 'À traiter 3' }).waitFor({ timeout: 6000 }); await page.getByRole('link', { name: 'Dépassées 1', exact: true }).click(); await page.waitForURL(/vue=depassees/, { timeout: 6000 }); await page.getByRole('main').getByText('Nadia Benali').first().waitFor({ state: 'detached', timeout: 6000 }); await see('Paul Durand'); return true; });
    await step('effacer : rien avant l\'identité', async () => { reset(); data.request.identity = null; await go(`${HOME}/demandes/1`); await see('Vérifie d\'abord son identité.'); if (await page.getByRole('button', { name: 'Voir ce qui serait effacé' }).isEnabled()) return false;
      await page.getByLabel('Comment l\'identité a été vérifiée').fill('Rappel au numéro connu'); await press('Identité vérifiée'); await see('Rappel au numéro connu'); return await page.getByRole('button', { name: 'Voir ce qui serait effacé' }).isEnabled() && sent[0][2].version === 3; });
    await step('effacer : l\'aperçu, l\'identifiant recopié, puis le geste', async () => {
      reset(); await go(`${HOME}/demandes/1`); await press('Voir ce qui serait effacé'); const box = page.getByRole('dialog', { name: 'Effacer les données de cette personne' }), button = box.getByRole('button', { name: 'Effacer définitivement' });
      await box.getByText('nadia@acme.example').waitFor({ timeout: 6000 }); await axe(page, `[${theme}] aperçu d'un effacement`); await page.screenshot({ path: path.join(OUT, `${theme}-donnees-perso-effacer.png`) });
      if (await button.isEnabled()) return false;
      await box.getByLabel(/^Pour confirmer, recopie/).fill('200000000000000005'); preview.identities[0].counts.tickets = 4; await button.click(); await box.getByText('Les données de cette personne ont changé', { exact: false }).waitFor({ timeout: 6000 });
      if (await button.isEnabled() || data.request.erasedAt) return false; // read again, then confirmed again
      await box.getByLabel(/^Pour confirmer, recopie/).fill('200000000000000005'); await button.click(); await page.getByText('La demande ne garde plus rien de cette personne.', { exact: false }).waitFor({ timeout: 6000 });
      const last = sent.at(-1)[2]; return sent.length === 2 && last.ids.length === 2 && last.confirm === '200000000000000005' && last.expected['200000000000000005'].tickets === 4 && await page.getByRole('main').getByText('Nadia Benali').count() === 0;
    });
    await step('une identité laissée de côté est dite, et n\'est pas envoyée', async () => {
      reset(); await go(`${HOME}/demandes/1`); await press('Voir ce qui serait effacé'); const box = page.getByRole('dialog'); await box.getByRole('checkbox', { name: /nadia@acme\.example/ }).uncheck({ timeout: 6000 }); await see('Une identité est laissée de côté : ses données resteront dans l\'espace.');
      await box.getByLabel(/^Pour confirmer, recopie/).fill('200000000000000005'); await box.getByRole('button', { name: 'Effacer définitivement' }).click(); await box.waitFor({ state: 'detached', timeout: 6000 }); return sent[0][2].ids.join() === '200000000000000005';
    });
    await step('prolonger : un motif, une seule fois', async () => {
      reset(); await go(`${HOME}/demandes/1`); await press('Prolonger l\'échéance'); const box = page.getByRole('dialog', { name: 'Prolonger l\'échéance' }); if (await box.getByRole('button', { name: 'Prolonger', exact: true }).isEnabled()) return false;
      await box.getByLabel('Motif').fill('Beaucoup de tickets à relire'); await box.getByRole('button', { name: 'Prolonger', exact: true }).click(); await box.waitFor({ state: 'detached', timeout: 6000 }); await see('Beaucoup de tickets à relire'); return sent[0][2].months === 2 && await page.getByRole('button', { name: 'Prolonger l\'échéance' }).count() === 0;
    });
    await step('répondre : pas avant d\'avoir fait, puis terminée', async () => {
      reset(); await go(`${HOME}/demandes/1`); await see('Fais d\'abord ce qui est demandé, ou note ce qui a été fait.'); const end = page.getByRole('button', { name: 'Terminer la demande' });
      await page.getByLabel('Moyen de la réponse').selectOption('email'); if (await end.isEnabled()) return false;
      await page.getByRole('radio', { name: 'Refusée' }).check({ timeout: 6000 }); if (await end.isEnabled()) return false; // a refusal says why
      await page.getByLabel('Motif du refus').fill('Facture à garder dix ans'); await end.click(); await see('Rouvrir'); return sent[0][2].state === 'refused' && sent[0][2].answer === 'Facture à garder dix ans' && sent[0][2].version === 3;
    });
    await step('changée ailleurs : rien n\'est écrit, la page se relit', async () => {
      reset(); await go(`${HOME}/demandes/1`); await see('Je quitte l\'association, efface mes données.'); change({ message: 'Finalement, seulement mon numéro.' }); await page.getByRole('combobox', { name: 'Personne en charge' }).locator('visible=true').first().selectOption('2');
      await see('Cette demande a changé entre-temps : relis-la, puis recommence'); await see('Finalement, seulement mon numéro.'); return data.request.assigneeId === '1';
    });
    await step('nouvelle demande : depuis un ticket, son échéance dite avant', async () => {
      reset(); await go(`${HOME}/demandes/nouvelle?ticket=1`); await page.getByRole('radio', { name: /^Portabilité/ }).check({ timeout: 6000 }); await page.getByLabel('Reçue le').fill('2026-01-31'); await page.getByText(/^Reçue le .*31\/01\/2026.*28\/02\/2026/).locator('visible=true').first().waitFor({ timeout: 6000 });
      await press('Noter la demande'); await page.waitForURL(/demandes\/1$/, { timeout: 6000 }); const b = sent[0][2]; return b.kind === 'portability' && b.ticketId === 1 && b.origin === 'ticket' && b.subjectId === '200000000000000005' && b.receivedOn === '2026-01-31';
    });
    await step('réglages : changés ailleurs, montrés puis enregistrés', async () => {
      reset(); await go(HOME); await press(/^Alertes et espace client/); await page.getByLabel('Prévenir combien de jours avant l\'échéance').fill('10'); settings.alertDays = 3; await press('Enregistrer'); await see('Ces réglages ont changé entre-temps : la page montre ceux de maintenant');
      if (await page.getByLabel('Prévenir combien de jours avant l\'échéance').inputValue() !== '3') return false;
      await page.getByRole('checkbox', { name: /^Une personne peut faire sa demande/ }).check(); await press('Enregistrer'); await page.getByRole('button', { name: /Demandes ouvertes aux clients/ }).waitFor({ timeout: 6000 }); return settings.memberRequests === true && settings.alertDays === 3;
    });
    await step('conservation : l\'effet avant d\'enregistrer, puis une question', async () => {
      reset(); await go(`${HOME}?partie=conservation`); const card = page.getByRole('region', { name: 'Pièces jointes' }); await card.getByRole('spinbutton').fill('365'); await card.getByText('7 fichier(s) concerné(s) aujourd\'hui', { exact: false }).waitFor({ timeout: 6000 }); if (sent.length) return false;
      await card.getByRole('button', { name: 'Enregistrer' }).click(); await see('7 fichier(s) seront supprimés cette nuit. Continuer ?'); if (sent.length) return false;
      await page.locator('form[aria-labelledby="ask-message"] button[type="submit"]').click(); await see('Conservation enregistrée'); await page.waitForTimeout(LATE + 300);
      return JSON.stringify(sent.map(x => x[2])) === JSON.stringify([{ days: 365, expected: 0 }]) && looked.some(x => x.endsWith('?files=365')) && await page.getByRole('region', { name: 'Réglées pour toute l\'instance' }).getByRole('textbox').count() === 0;
    });
    await step('registre changé ailleurs : la saisie reste', async () => {
      await go(`${HOME}?partie=registre`); const field = page.getByLabel('Adresse', { exact: true }).locator('visible=true').first(); await field.fill('1 rue du Port', { timeout: 6000 });
      const late = r => (r.request().method() === 'PUT' ? json(r, { error: 'Le registre a été changé entre-temps', conflict: { current: MOCK['/api/gdpr-register'].identity } }, 409) : r.fallback());
      await page.route('**/api/gdpr-register', late); await press('Enregistrer'); await page.getByText('Le registre a été changé entre-temps', { exact: false }).first().waitFor({ timeout: 6000 }); await page.unroute('**/api/gdpr-register', late); return await field.inputValue() === '1 rue du Port';
    });
    await step('espace client : la demande envoyée se suit', async () => {
      reset(); await go('/espace/mes-donnees'); await page.getByRole('link', { name: 'Mes données' }).waitFor({ timeout: 6000 }); await page.getByRole('radio', { name: /^Effacer mes données/ }).check({ timeout: 6000 }); await page.getByLabel('Précisions (facultatif)').fill('Tout'); await press('Envoyer ma demande');
      await page.getByText('Ta demande est envoyée.', { exact: false }).waitFor({ timeout: 6000 }); await page.getByRole('heading', { name: 'Mes demandes' }).waitFor({ timeout: 6000 }); await see('Tu as déjà une demande de ce type en cours.'); await page.keyboard.press('Escape'); return sent.length === 1 && sent[0][2].kind === 'erasure' && sent[0][2].message === 'Tout' && await page.getByRole('button', { name: 'Envoyer ma demande' }).isDisabled();
    });
    await page.unroute(CALLS, answers); state.expect409 = false;
    if (wrong.length) failures.push(`[${theme}] données personnelles : ${wrong.join(', ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} données personnelles${wrong.length ? ` : ${wrong.join(', ')}` : ''}`);
  }

  if ((SOME.length && theme !== 'dark') || engine) { await page.close(); return; }

  // v13 (WCAG 4.1.3): what happens is said to a screen reader — the message sits in a live region,
  // an error in one that interrupts
  if (theme === 'dark') {
    state.anonymous = false;
    const said = async (text, urgent) => {
      const el = page.getByText(text, { exact: true }).locator('visible=true').last();
      if (!await el.waitFor({ timeout: 4000 }).then(() => true, () => false)) return 'absent';
      return el.evaluate((e, u) => { const r = e.closest('[role="status"], [role="alert"], [role="log"], [aria-live]'); return !r ? `sans annonce ${e.outerHTML.slice(0, 200)}` : u && r.getAttribute('role') !== 'alert' ? 'annonce non prioritaire' : ''; }, urgent);
    };
    // One event, once the page listens; the stream then ends, and the dashboard asks again 5 s later
    await page.route('**/api/events*', async r => { await new Promise(ok => setTimeout(ok, 1000)); return r.fulfill({ status: 200, contentType: 'text/event-stream', body: `retry: 600000\nevent: new_ticket\ndata: ${JSON.stringify({ id: 77, ownerTag: 'cliente', subject: 'Imprimante en panne' })}\n\n` }); });
    await page.goto(base + '/tickets/1', { waitUntil: 'load' });
    const results = { 'nouveau ticket': await said('cliente — Imprimante en panne') };
    await page.unroute('**/api/events*');
    await page.goto(base + '/reglages/tags', { waitUntil: 'networkidle' });
    await page.route('**/api/tags', r => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":9,"name":"Urgent","color":"#6366f1"}' }) : r.fallback()));
    await button('Nouveau tag')(page).catch(() => {});
    await page.getByLabel('Nom', { exact: true }).fill('Refusé').catch(() => {});
    await page.route('**/api/tags', r => (r.request().method() === 'POST' ? r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Ce tag existe déjà"}' }) : r.fallback()), { times: 1 });
    state.expect409 = true;
    await dialog(page).getByRole('button', { name: 'Créer' }).click({ timeout: 4000 }).catch(() => {});
    results.erreur = await said('Ce tag existe déjà', true);
    state.expect409 = false;
    await page.getByLabel('Nom', { exact: true }).fill('Urgent').catch(() => {});
    await dialog(page).getByRole('button', { name: 'Créer' }).click({ timeout: 4000 }).catch(() => {});
    results.enregistrement = await said('Tag créé');
    await page.unroute('**/api/tags');
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    await page.route('**/api/tickets/1/reply', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":99}' }));
    await page.locator('textarea').first().fill('Bonjour');
    await page.locator('textarea').first().press('Control+Enter');
    results.envoi = await said('Réponse envoyée');
    await page.unroute('**/api/tickets/1/reply');
    const bad = Object.entries(results).filter(([, v]) => v);
    if (bad.length) { failures.push(`[${theme}] messages d'état : ${bad.map(([k, v]) => `${k} ${v}`).join(', ')}`); await page.screenshot({ path: path.join(OUT, 'echec-annonces.png') }); }
    console.log(`${bad.length ? 'FAIL' : 'PASS'}  ${theme} messages d'état annoncés : ${Object.keys(results).join(', ')}`);
  }
  // v15.3: the lists cut by the server (what is asked of it), handing over and giving back, an owner
  // found by name, one value at a time on an element, an object and a contact
  if (theme === 'dark' && (!SOME.length || SOME.some(x => 'gestes-parc'.startsWith(x)))) {
    state.anonymous = false;
    const wrong = [], calls = [];
    const step = async (name, fn) => { try { if (await fn() === false) wrong.push(name); } catch (e) { wrong.push(`${name} (${e.message.split('\n')[0]})`); } };
    const spy = async r => {
      const m = r.request().method(), u = new URL(r.request().url());
      calls.push({ m, path: u.pathname, query: Object.fromEntries(u.searchParams), body: m === 'GET' ? null : r.request().postDataJSON() });
      if (m === 'GET') return u.pathname === '/api/assets' && !u.searchParams.has('contact') ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/assets'], total: 120 }) }) : r.fallback();
      const back = u.pathname === '/api/assets/bulk' ? { done: 2, errors: [] } : MOCK[u.pathname.replace(/\/(hand-over|take-back|contact|repair|repaired|retire)$/, '')] || { ok: true };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(back) });
    };
    await page.route(API, spy);
    const asked = (m, p, test) => calls.some(c => c.m === m && c.path === p && test(c));
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y), wait = () => page.waitForTimeout(500);
    const press = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).first().click({ timeout: 4000 });
    const go = async p => { calls.length = 0; await page.goto(base + p, { waitUntil: 'networkidle' }); };
    await go('/parc');
    await step('le serveur coupe la liste', async () => asked('GET', '/api/assets', c => c.query.limit === '50' && c.query.offset === '0' && c.query.sort === 'name') && await page.getByText('120 résultat(s)').isVisible());
    await step('page suivante', async () => { await press('Page suivante'); await wait(); return asked('GET', '/api/assets', c => c.query.offset === '50'); });
    await step('recherche et filtre envoyés au serveur', async () => { await page.getByLabel('Nom, n° de série, lieu, personne…').fill('compta'); await press('Filtrer'); await press('Statut'); await page.getByRole('dialog').getByRole('button', { name: 'En stock', exact: true }).click({ timeout: 4000 }); await wait(); return asked('GET', '/api/assets', c => c.query.q === 'compta' && c.query.status === 'in_stock' && c.query.offset === '0'); });
    await step('tri par le serveur', async () => { await page.getByRole('columnheader', { name: 'Lieu' }).getByRole('button').click(); await wait(); return asked('GET', '/api/assets', c => c.query.sort === 'location' && c.query.dir === 'asc'); });
    await go('/parc');
    await step('plusieurs éléments remis à une personne', async () => {
      await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check(); await press('Remettre à'); await page.getByLabel('À qui les remettre').fill('nadia'); await page.getByRole('button', { name: /^Nadia Benali/ }).click({ timeout: 4000 }); await wait();
      return asked('POST', '/api/assets/bulk', c => same(c.body, { ids: [1, 2], action: 'person', value: 3 }));
    });
    await step('plusieurs éléments rendus', async () => { await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check(); await press('Rendre'); await wait(); return asked('POST', '/api/assets/bulk', c => same(c.body, { ids: [1, 2], action: 'return' })); });
    await go('/parc/1');
    await step('le propriétaire se cherche par son nom', async () => { await press('Modifier : Propriétaire'); await page.getByLabel('Propriétaire', { exact: true }).fill('nadia'); await page.getByRole('button', { name: /^Nadia Benali/ }).click({ timeout: 4000 }); await wait(); return asked('PATCH', '/api/assets/1', c => same(c.body, { ownerContactId: 3 })); });
    await step('un seul champ du type envoyé', async () => { await page.getByLabel('Système', { exact: true }).selectOption('macOS'); await wait(); return asked('PATCH', '/api/assets/1', c => same(c.body, { fields: { systeme: 'macOS' } })); });
    await step('rendre en un geste', async () => { await press('Rendre'); await wait(); return asked('POST', '/api/assets/1/take-back', () => true); });
    await go('/parc/2');
    await step('remettre en prêt', async () => { await press('Remettre'); await page.getByLabel('À qui le remettre').fill('ali'); await page.getByRole('button', { name: /^Alice/ }).click({ timeout: 4000 }); await press('Remettre maintenant'); await wait(); return asked('POST', '/api/assets/2/hand-over', c => c.body.staffId === '2' && /^\d{4}-\d{2}-\d{2}$/.test(c.body.dueOn)); });
    // v19.4: what waits is settled on the spot, repairs, leaving the inventory
    await go('/parc');
    await step('le bandeau mène au sujet', async () => { await page.getByRole('region', { name: 'À traiter' }).getByRole('link', { name: /^Garanties qui finissent/ }).click({ timeout: 4000 }); await wait(); return new URL(page.url()).search === '?vue=a-traiter&quoi=warranty' && asked('GET', '/api/assets/attention/warranty', () => true); });
    await step('nouvelle date sur place', async () => { await press('Nouvelle date : PC-ACCUEIL'); await page.getByLabel('Nouvelle date de fin').fill('2030-01-31'); await press('Enregistrer la date'); await wait(); return asked('PATCH', '/api/assets/5', c => same(c.body, { warrantyEndsOn: '2030-01-31' })); });
    await step('mettre de côté', async () => { await press('Mettre de côté : PC-ACCUEIL'); await press('Me le redire dans 30 jours'); await wait(); return asked('POST', '/api/assets/attention/warranty/5/aside', c => same(c.body, { days: 30 })); });
    await go('/parc/2');
    await step('mettre en réparation', async () => { await press('Mettre en réparation'); await page.getByLabel('Ce qui est en panne').fill('Lampe'); await page.locator('form').getByRole('button', { name: 'Mettre en réparation' }).click(); await wait(); return asked('POST', '/api/assets/2/repair', c => c.body.reason === 'Lampe' && c.body.ticketId === null) && !(await page.getByLabel('Ce qui est en panne').count()); });
    await go('/parc/3');
    await step('irréparable, sorti du parc en une fois', async () => { await press('Retour de réparation'); await page.getByRole('radio', { name: 'Non réparé' }).check(); await page.getByLabel('Irréparable : le sortir du parc').check(); await press('Enregistrer le retour'); await wait(); return asked('POST', '/api/assets/3/repaired', c => c.body.outcome === 'unfixed' && c.body.retire === true && c.body.cost === null); });
    await step('sortir du parc demande pourquoi', async () => { await page.getByLabel('Statut', { exact: true }).selectOption('retired'); await page.getByLabel('Pourquoi').selectOption('lost'); await page.locator('form').getByRole('button', { name: 'Sortir du parc' }).click(); await wait(); return asked('POST', '/api/assets/3/retire', c => c.body.reason === 'lost') && !asked('PATCH', '/api/assets/3', () => true); });
    await go('/parc');
    await step('plusieurs éléments sortis du parc', async () => { await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check(); await press('Sortir du parc'); await page.getByRole('dialog').getByLabel('Pourquoi').selectOption('recycled'); await page.getByRole('dialog').getByRole('button', { name: 'Sortir du parc' }).click(); await wait(); return asked('POST', '/api/assets/bulk', c => same(c.body, { ids: [1, 2], action: 'retire', value: { reason: 'recycled', note: '' } })); });
    // v19.4: the import, its columns then its preview, and undoing it; ready types
    await go('/parc?vue=csv');
    await step('import : rien n\'est écrit avant l\'aperçu', async () => {
      await page.getByLabel('Fichier CSV à importer').setInputFiles({ name: 'vieux.csv', mimeType: 'text/csv', buffer: Buffer.from('type;nom;Syst\xe8me\nPortable;PC-\xc9T\xc9;Windows', 'latin1') });
      await press('Continuer'); await page.getByLabel('Colonne N° série').selectOption('serial'); await page.getByLabel('Type pour Laptop').selectOption('1'); await page.getByLabel('Importer l\'élément sans cette information').check(); await press('Voir l\'aperçu'); await wait();
      return asked('POST', '/api/assets/import/preview', c => c.body.csv.includes('Système\nPortable;PC-ÉTÉ') && c.body.mapping?.['N° série'] === 'serial' && same(c.body.options, { types: { Laptop: 1 }, unknown: 'without' })) && !asked('POST', '/api/assets/import', () => true);
    });
    await step('import : puis il écrit la même chose', async () => { await press('Importer 3 ligne(s)'); await wait(); return asked('POST', '/api/assets/import', c => c.body.mapping['N° série'] === 'serial' && c.body.options.unknown === 'without' && c.body.fileName === 'vieux.csv') && await page.getByRole('link', { name: 'Voir ces éléments' }).getAttribute('href') === '/parc?import=7'; });
    await step('défaire un import, après question', async () => { await page.getByRole('button', { name: /^Défaire l'import/ }).click(); const box = page.getByRole('alertdialog'); await box.getByText(/^Supprimer 40 élément/).waitFor({ timeout: 4000 }); await box.getByRole('button', { name: 'Défaire' }).click(); await wait(); return asked('POST', '/api/assets/imports/7/undo', () => true); });
    await go('/parc?import=7');
    await step('les éléments d\'un import', async () => asked('GET', '/api/assets', c => c.query.import === '7'));
    await go('/parc?vue=types');
    await step('deux types prêts en une fois', async () => { await press('Types prêts'); await page.getByLabel(/^💻 Ordinateur portable/).check(); await page.getByLabel(/Serveur/).check(); await press('Ajouter 2 type(s)'); await wait(); const sent = calls.filter(c => c.m === 'POST' && c.path === '/api/assets/types').map(c => c.body); return sent.length === 2 && sent[0].ownerRule === 'person' && sent[1].name === 'Serveur' && sent[1].fields[3].options.length === 3; });
    await go('/objets');
    await step('colonnes du type', async () => await page.getByRole('columnheader', { name: 'Montant' }).isVisible() && await page.getByRole('columnheader', { name: 'État de la commande' }).isVisible());
    await step('filtre sur un champ du type', async () => { await press('Filtrer'); await press('État de la commande'); await page.getByRole('dialog').getByRole('button', { name: 'Payée', exact: true }).click({ timeout: 4000 }); await wait(); return asked('GET', '/api/objects', c => c.query.f_etat === 'Payée' && c.query.type === '1'); });
    await go('/objets/1');
    await step('un champ de l\'objet', async () => { await page.getByRole('checkbox', { name: 'Urgent' }).click(); await wait(); return asked('PUT', '/api/objects/1', c => same(c.body, { fields: { urgent: false }, expected: { fields: { urgent: true } } })); });
    // v22.4: what waits, someone who wrote in between, the import seen first, the type and its record, from the ticket
    await go('/objets');
    await step('objets : le bandeau mène au sujet, la date se change sur place', async () => {
      await page.getByRole('region', { name: 'À traiter' }).getByRole('link', { name: /Livrée le/ }).click({ timeout: 4000 }); await press('Nouvelle date : CMD-1042'); await page.getByLabel('Livrée le *').fill('2030-01-31'); await press('Enregistrer'); await wait();
      return new URL(page.url()).searchParams.get('quoi') === '1-date-livree_le' && asked('PUT', '/api/objects/1', c => c.body.fields.livree_le === '2030-01-31' && /^\d{4}-/.test(c.body.expected.fields.livree_le));
    });
    await step('objets : modifié par quelqu\'un d\'autre, dit avec son nom', async () => {
      const stop = r => (r.request().method() === 'PUT' ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Cette fiche a changé entre-temps', conflict: { field: 'Urgent', current: false, by: 'Lina' } }) }) : r.fallback());
      state.expect409 = true; await page.route('**/api/objects/1', stop); await go('/objets/1'); await page.getByRole('checkbox', { name: 'Urgent' }).click(); await page.getByText('Lina a modifié cette fiche entre-temps').waitFor({ timeout: 4000 }); await page.unroute('**/api/objects/1', stop); state.expect409 = false; return true;
    });
    await step('objets : import, rien n\'est écrit avant l\'aperçu', async () => {
      await go('/objets?type=1&vue=importer'); await page.getByRole('textbox', { name: 'Éléments à importer (CSV)' }).fill('Commande;Prix;E-mail\nCMD-2001;59,90;claire@ext.test'); await press('Continuer'); await page.getByLabel('Colonne Prix').selectOption('field:montant'); await page.getByLabel('Importer l\'objet sans cette information').check(); await press('Voir l\'aperçu'); await wait();
      const seen = asked('POST', '/api/objects/types/1/import/preview', c => c.body.mapping?.Prix === 'field:montant' && c.body.options.unknown === 'without') && !asked('POST', '/api/objects/types/1/import', () => true);
      await press('Importer 3 ligne(s)'); await page.getByRole('link', { name: 'Voir la liste' }).waitFor({ timeout: 4000 }); return seen && asked('POST', '/api/objects/types/1/import', c => c.body.mapping.Prix === 'field:montant');
    });
    await step('objets : la fiche se dessine pendant qu\'on écrit le type', async () => {
      await go('/reglages/objets/2'); await press('Ajouter un champ'); await page.getByLabel('Nom du champ').last().fill('Assurance'); await page.getByLabel('Type du champ').last().selectOption('date'); await page.getByLabel('À surveiller').last().check();
      const drawn = await page.getByRole('complementary', { name: 'Aperçu de la fiche' }).getByText('Assurance').count() === 2; await press('Enregistrer'); await wait();
      return drawn && asked('PUT', '/api/objects/types/2', c => c.body.expected === 'b2' && c.body.fields.length === 3 && c.body.fields[2].watch === 30 && c.body.fields[2].label === 'Assurance');
    });
    await step('objets : types prêts', async () => { await go('/reglages/objets'); await press('Types prêts'); await page.getByLabel(/Badge/).check(); await press('Ajouter 1 type(s)'); await wait(); return asked('POST', '/api/objects/types', c => c.body.name === 'Badge' && c.body.fields.some(f => f.watch === 30)); });
    await step('objets : créé depuis le ticket', async () => { await go('/tickets/1?onglet=liens'); await press('Créer un objet pour ce ticket'); const f = page.getByRole('form', { name: 'Nouvel objet' }); await f.getByLabel('Nom').fill('CMD-3000'); await f.getByLabel('Montant *').fill('12'); await f.getByRole('button', { name: 'Créer' }).click(); await wait(); return asked('POST', '/api/objects', c => c.body.ticketId && c.body.name === 'CMD-3000' && c.body.fields.montant === '12'); });
    await go('/profils/200000000000000005');
    await step('une valeur du contact', async () => { await press('Modifier : E-mail membre1@example.com'); await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('nouveau@example.com'); await page.getByRole('textbox', { name: 'E-mail', exact: true }).press('Enter'); await wait(); return asked('PATCH', '/api/profiles/200000000000000005/contact', c => same(c.body, { email: 'nouveau@example.com' })); });
    await go('/profils');
    const csv = () => page.getByRole('button', { name: 'CSV', exact: true }).count();
    await step('export des contacts pour qui gère l\'espace', async () => await csv() === 1);
    state.me = { role: 'support', isOwner: false, permissions: ['view_tickets', 'reply_ticket'] };
    await go('/profils');
    await step('pas d\'export des contacts sans ce droit', async () => await page.getByRole('heading', { name: 'Contacts', level: 1 }).isVisible() && await csv() === 0);
    state.me = null;
    await page.unroute(API, spy);
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    if (wrong.length) failures.push(`[${theme}] parc, objets, contacts : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} parc, objets, contacts`);
  }

  // v15.4: a change planned in a blocked period, its risk and an update of an incident — what is really sent
  if (theme === 'dark' && (!SOME.length || SOME.some(x => 'gestes-changements'.startsWith(x)))) {
    const before = failures.length, ko = m => failures.push(`[${theme}] gestes changements : ${m}`);
    const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const sent = [];
    const capture = async (glob, answer) => { await page.route(glob, r => { if (r.request().method() === 'GET') return r.fallback(); const b = r.request().postDataJSON(); sent.push(b); return answer(r, b); }); };
    const shows = (loc, what) => loc.waitFor({ timeout: 4000 }).catch(() => ko(what));
    const draft = MOCK['/api/changes/4'];
    state.anonymous = false;
    await page.goto(base + '/changements/4', { waitUntil: 'networkidle' });
    await capture('**/api/changes/4', (r, b) => (b.startsAt && !b.blackoutReason ? json(r, 409, { error: 'Période bloquée', blackout: { id: 1, title: 'Clôture comptable' } }) : json(r, 200, { ...draft, ...b, ...(b.riskAnswers ? { risk: 'high', riskSuggested: 'high' } : {}) })));
    state.expect409 = true;
    await button(/^Modifier le créneau/)(page).catch(() => ko('créneau non modifiable'));
    await page.getByLabel('Début du créneau').fill('2027-01-04T20:00');
    await page.getByLabel('Fin du créneau').fill('2027-01-04T22:00');
    await page.getByRole('group', { name: 'Créneau' }).getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByLabel('Pourquoi faire une exception ?').fill('Faille de sécurité').catch(() => ko('exception non demandée'));
    await button('Continuer avec cette exception')(page).catch(() => ko('exception impossible à envoyer'));
    await shows(page.getByRole('button', { name: /^Modifier le créneau.*2027/ }), 'créneau non enregistré');
    state.expect409 = false;
    if (sent.length !== 2 || !sent[1].startsAt || !sent[1].endsAt || sent[1].blackoutReason !== 'Faille de sécurité') ko(`créneau envoyé : ${JSON.stringify(sent)}`);
    sent.length = 0;
    await button('Évaluer en 5 questions')(page);
    if (await page.getByRole('button', { name: 'Proposer un niveau' }).isEnabled()) ko('questionnaire envoyable sans réponse');
    for (const label of ['Tout le monde, ou des clients', 'Plus longue', 'Non, ou on ne sait pas', 'En partie', 'Jamais']) await page.getByLabel(label, { exact: true }).check();
    await button('Proposer un niveau')(page);
    await shows(page.getByText('C\'est le niveau proposé par le questionnaire.'), 'niveau non proposé');
    if (JSON.stringify(sent) !== '[{"riskAnswers":{"reach":2,"downtime":2,"rollback":2,"tested":1,"known":2}}]') ko(`réponses envoyées : ${JSON.stringify(sent)}`);
    await page.unroute('**/api/changes/4');
    sent.length = 0;
    await page.goto(base + '/comite', { waitUntil: 'networkidle' });
    await capture('**/api/cab/meetings/1/agenda/3/vote', r => json(r, 200, MOCK['/api/cab/meetings/1']));
    await page.getByRole('region', { name: 'En attente de ton avis' }).getByRole('button', { name: 'Pour', exact: true }).click();
    await shows(page.getByText('Avis enregistré').first(), 'avis non donné depuis la liste');
    if (sent[0]?.vote !== 'for') ko(`avis envoyé : ${JSON.stringify(sent)}`);
    await page.unroute('**/api/cab/meetings/1/agenda/3/vote');
    sent.length = 0;
    await page.goto(base + '/incidents?incident=1', { waitUntil: 'networkidle' });
    await capture('**/api/incidents/1/updates', r => json(r, 200, { ok: true, tickets: 5, members: 5, subscribers: 12 }));
    await page.getByLabel('Texte de la mise à jour').fill('Retour à la normale en cours.');
    await page.getByLabel('Texte de la mise à jour').press('Control+Enter');
    // v19.5: read first; nothing has left before « Diffuser »
    const preview = page.getByRole('region', { name: 'Aperçu du message' });
    await shows(preview.getByText('5 demandeur(s), sur 5 ticket(s) ouverts'), 'aperçu de la mise à jour');
    if (sent.length) ko('mise à jour partie avant d\'avoir été relue');
    await preview.getByRole('button', { name: 'Diffuser', exact: true }).click().catch(() => ko('« Diffuser » absent de l\'aperçu'));
    await shows(page.getByText(/^Mise à jour diffusée/).first(), 'mise à jour non diffusée');
    if (JSON.stringify(sent) !== '[{"message":"Retour à la normale en cours.","state":"identified","toTickets":true,"toStatusPage":true,"componentStates":{"3":"partial_outage"}}]') ko(`mise à jour envoyée : ${JSON.stringify(sent)}`);
    await page.unroute('**/api/incidents/1/updates');
    console.log(`${failures.length > before ? 'FAIL' : 'PASS'}  ${theme} gestes changements, comité, incidents`);
  }

  // v23.3: the status page — order, a state read then told, a maintenance planned, read, published, prolonged,
  // cancelled, two people at once, what waits; then an incident that gives a state and gives it back
  if (!engine && !lang && (!SOME.length || SOME.some(x => 'page-de-statut-parcours'.startsWith(x)))) {
    state.anonymous = false; state.me = null; state.expect409 = true;
    const wrong = [], calls = [], SLOW = 9000, copy = x => JSON.parse(JSON.stringify(x)), late = () => new Promise(ok => setTimeout(ok, Number(process.env.LENT || 300)));
    const step = async (name, fn) => { try { if (await fn() === false) wrong.push(name); } catch (e) { wrong.push(`${name} (${e.message.split('\n')[0]})`); } if (wrong.at(-1)?.startsWith(name)) await page.screenshot({ path: path.join(OUT, `${theme}-statut-echec-${wrong.length}.png`) }).catch(() => {}); };
    let now = copy(MOCK['/api/status-page']), refuse = false;
    const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
    const spy = async r => {
      const q = r.request(), m = q.method(), u = new URL(q.url()), p = u.pathname, b = m === 'GET' ? null : q.postDataJSON();
      await late();
      if (p === '/api/status-page' && m === 'GET') return json(r, 200, now);
      if (m === 'GET' || p.endsWith('/preview')) return r.fallback();
      calls.push([m, p.replace('/api', ''), b]);
      if (!p.startsWith('/api/status-page')) return json(r, 200, { ok: true, id: 1 });
      if (refuse) return json(r, 409, { error: 'Quelqu\'un vient de changer cela : relis la page, puis recommence' });
      if (p.endsWith('/order')) now.components = b.ids.map(id => now.components.find(c => c.id === id));
      if (p.endsWith('/status')) Object.assign(now.components.find(c => c.id === Number(p.split('/').at(-2))), { status: b.status, base: b.status });
      if (p.endsWith('/maintenances')) now.maintenances.push({ id: 9, startedAt: null, endedAt: null, endMessage: '', change: null, version: 1, ...b, status: b.publish ? 'planned' : 'draft' });
      if (p.endsWith('/cancel')) now.maintenances.find(x => x.id === Number(p.split('/').at(-2))).status = 'cancelled';
      return json(r, 200, { ...now, told: (b?.tell || b?.publish) && !b.quiet ? 12 : 0 });
    };
    const FROM = '**/api/{status-page,status-page/**,incidents/1,incidents/1/**}', last = () => calls.at(-1);
    await page.route(FROM, spy);
    const press = (name, o = {}) => page.getByRole('main').getByRole('button', { name, exact: true, ...o }).first().click({ timeout: SLOW }), see = (t, o = {}) => page.getByText(t, o).first().waitFor({ timeout: SLOW });
    const list = page.getByRole('list', { name: 'Services de la page' });
    await page.goto(base + '/incidents?vue=page-de-statut', { waitUntil: 'networkidle' });
    await step('ce qui attend mène au bon endroit', async () => { const todo = page.getByRole('region', { name: 'À faire' }); await todo.getByRole('listitem').nth(3).waitFor({ timeout: SLOW }); await todo.getByRole('button', { name: 'Voir les envois' }).click(); await see('Renvoyer ceux d\'aujourd\'hui en échec'); return page.url().includes('partie=abonnes'); });
    await step('un service descendu au clavier, enregistré', async () => { await press(/^Services/, { exact: false }); const down = page.getByRole('button', { name: 'Descendre : Site web' }); await down.focus({ timeout: SLOW }); await page.keyboard.press('Enter'); await list.getByRole('listitem').nth(1).getByText('Site web', { exact: true }).waitFor({ timeout: SLOW }); await page.waitForTimeout(Number(process.env.LENT || 300) + 200); return JSON.stringify(last()) === '["PUT","/status-page/components/order",{"ids":[2,1,3]}]'; });
    await step('un état : relu, puis changé et dit', async () => {
      await page.getByLabel('État de « Site web »').selectOption('major_outage'); if (last()[1].endsWith('/status')) return false;
      await page.getByLabel('Prévenir les abonnés par e-mail').check(); await page.getByLabel('Message (facultatif)').fill('Le site ne répond plus.'); await see('12 abonné(s) le recevront'); await press('Changer et prévenir'); await see('État changé · 12 abonné(s) prévenu(s)');
      return JSON.stringify(last()[2]) === '{"status":"major_outage","expected":"operational","tell":true,"message":"Le site ne répond plus."}';
    });
    await step('l\'état tenu par un incident le dit', async () => await list.getByRole('link', { name: 'Paiements par carte indisponibles' }).getAttribute('href') === '/incidents/1');
    await step('quelqu\'un d\'autre vient de changer : dit, rien d\'écrasé', async () => { refuse = true; await press('Modifier « Messagerie »'); await page.getByLabel('Nom', { exact: true }).fill('Mail'); await press('Enregistrer'); await see(/^Quelqu'un vient de changer cela/); refuse = false; return await page.getByLabel('Nom', { exact: true }).inputValue() === 'Mail' && JSON.stringify(last()[2].expected) === '{"name":"Messagerie","group":"Interne","description":""}'; });
    await step('une maintenance : exemple, services, aperçu, puis annoncée', async () => {
      await press(/^Maintenances/, { exact: false }); await press('Planifier une maintenance'); await press('Mise à jour'); const n = calls.length;
      await page.getByRole('button', { name: 'Site web', exact: true }).click(); await press('Voir l\'aperçu'); await see('12 abonné(s) le recevront'); if (calls.length !== n) return false;
      await press('Modifier'); if (await page.getByLabel('Titre', { exact: true }).inputValue() !== 'Mise à jour prévue') return false;
      await press('Voir l\'aperçu'); await press('Annoncer la maintenance'); await see('Enregistré · 12 abonné(s) prévenu(s)'); await page.getByRole('heading', { name: 'Mise à jour prévue' }).waitFor({ timeout: SLOW });
      const b = last()[2]; return b.publish === true && b.componentIds.join() === '1' && b.remindMinutes === 1440 && b.tell === true && /Z$/.test(b.startsAt);
    });
    await step('modifiée sans prévenir', async () => { await press('Modifier Mise à jour du site'); await page.getByLabel('Titre', { exact: true }).fill('Mise à jour du site (2)'); await press('Voir l\'aperçu'); await page.getByLabel('Prévenir les abonnés de ce changement').uncheck({ timeout: SLOW }); await see('Personne n\'est prévenu.'); await press('Enregistrer les changements'); await see('Enregistré', { exact: true }); const [m, p, b] = last(); return m === 'PUT' && p.endsWith('/4') && b.quiet === true && b.version === 2 && b.publish === undefined; });
    await step('en cours : seuls le texte et la fin', async () => { await press('Prolonger Remplacement des onduleurs'); const open = await page.getByLabel('Fin du créneau').count() === 1 && !await page.getByLabel('Début du créneau').count(); await press('Fermer'); return open; });
    await step('annulée avec un mot', async () => { await press('Annuler Mise à jour du site'); await page.getByLabel('Un mot pour le public (facultatif)').fill('Reportée.'); await press('Confirmer l\'annulation'); await page.getByRole('region', { name: 'Passées' }).getByRole('heading', { name: 'Mise à jour du site' }).waitFor({ timeout: SLOW }); return JSON.stringify(last()) === '["POST","/status-page/maintenances/4/cancel",{"version":2,"message":"Reportée.","quiet":false}]'; });
    await step('historique, avec la suite', async () => { await press(/^Historique/, { exact: false }); await press('Voir la suite'); await page.getByRole('region', { name: 'Historique' }).getByRole('listitem').nth(4).waitFor({ timeout: SLOW }); });
    await step('sans la permission : la page reste fermée, comme avant', async () => { const n = calls.length; state.me = { role: 'support', permissions: ['view_tickets'] }; try { await page.goto(base + '/incidents?vue=page-de-statut', { waitUntil: 'networkidle' }); await page.getByRole('heading', { name: 'Accueil', exact: true }).waitFor({ timeout: SLOW }); return !await page.getByText('Page de statut publique').count() && calls.length === n; } finally { state.me = null; } });
    await step('incident résolu : retour à la normale proposé, modifiable', async () => {
      await page.goto(base + '/incidents/1', { waitUntil: 'networkidle' }); await press('Résoudre'); const pick = page.getByRole('group', { name: 'État des services après l\'incident' }).getByRole('combobox');
      if (await pick.inputValue({ timeout: SLOW }) !== 'operational') return false; await see('Lenteurs chez l’hébergeur'); await pick.selectOption('degraded'); await press('Voir l\'aperçu'); await press('Marquer comme résolu'); await see(/^Incident résolu/);
      return JSON.stringify(calls.find(c => c[1] === '/incidents/1/resolve')?.[2]) === '{"message":"","componentStates":{"3":"degraded"}}';
    });
    await step('états donnés depuis « Annonce »', async () => { await page.goto(base + '/incidents/1?onglet=annonce', { waitUntil: 'networkidle' }); await page.getByRole('group', { name: 'État des services sur la page de statut' }).getByRole('combobox').selectOption('major_outage'); await press('Enregistrer les états'); await see('Enregistré'); return JSON.stringify(calls.at(-1)) === '["PATCH","/incidents/1",{"componentStates":{"3":"major_outage"}}]'; });
    state.me = null; state.expect409 = false; await page.unroute(FROM, spy);
    if (wrong.length) failures.push(`[${theme}] page de statut : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} page de statut : services, maintenances, incident`);
  }

  // v19.5: the overview filtered, a new incident written from a start and read before it opens, a problem
  // and a change created with the lines of their start and linked, an incident linked, a record kept as a start
  if (theme === 'dark' && (!SOME.length || SOME.some(x => 'gestes-services'.startsWith(x)))) {
    state.anonymous = false;
    const wrong = [], calls = [];
    const step = async (name, fn) => { try { if (await fn() === false) wrong.push(name); } catch (e) { wrong.push(`${name} (${e.message.split('\n')[0]})`); } };
    const spy = async r => { const m = r.request().method(), p = new URL(r.request().url()).pathname; if (m === 'GET') return r.fallback(); calls.push([m, p, r.request().postDataJSON()]); if (p === '/api/services/settings') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ silence: 30, causeDays: 7 }) }); if (['/api/incidents', '/api/problems', '/api/changes', '/api/releases'].includes(p)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":1}' }); return p === '/api/incidents/1/links' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK['/api/services/links/incident/1']) }) : r.fallback(); };
    const body = path => calls.find(([m, p]) => m !== 'GET' && p === path)?.[2];
    const click = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).first().click({ timeout: 4000 });
    await page.route(API, spy);
    await page.goto(base + '/services', { waitUntil: 'networkidle' });
    const wait = page.getByRole('region', { name: 'Ce qui attend une action' });
    await step('tout ce qui attend, l\'urgent d\'abord', async () => await wait.getByRole('listitem').count() === 7 && (await wait.getByRole('listitem').first().innerText()).includes('Incident sans nouvelle'));
    await step('« Pour moi »', async () => { await wait.getByRole('button', { name: /^Pour moi/ }).click(); await page.waitForTimeout(200); return await wait.getByRole('listitem').count() === 4 && page.url().includes('filtre=moi'); });
    await step('un seul type', async () => { await wait.getByRole('button', { name: /^Mises en production/ }).click(); await page.waitForTimeout(200); return await wait.getByRole('listitem').count() === 1; });
    await step('la ligne mène à la fiche', async () => { await wait.getByRole('link', { name: /^Voir ce qui bloque/ }).click(); await page.waitForURL(/\/mises-en-production\/1$/, { timeout: 4000 }); });
    await page.goto(base + '/services', { waitUntil: 'networkidle' });
    await step('délai réglé', async () => { await page.getByText('Régler les délais d\'alerte').click(); await page.getByLabel(/^Incident sans nouvelle après/).fill('30'); await click('Enregistrer'); await page.waitForTimeout(200); return JSON.stringify(body('/api/services/settings')) === '{"silence":30,"causeDays":7}'; });
    await step('modèle ouvert depuis la page des modèles', async () => { await page.goto(base + '/services?vue=modeles', { waitUntil: 'networkidle' }); await page.getByRole('link', { name: /^Incident majeur/ }).click(); await page.getByLabel('Titre', { exact: true }).waitFor({ timeout: 4000 }); return await page.getByLabel('Titre', { exact: true }).inputValue() === '[Service] indisponible'; });
    await step('blancs à compléter avant d\'ouvrir', async () => page.getByRole('button', { name: 'Voir l\'aperçu' }).isDisabled());
    await step('relu, puis ouvert', async () => {
      await page.getByLabel('Titre', { exact: true }).fill('Messagerie indisponible');
      await page.getByLabel('Message aux membres').fill('La messagerie ne répond plus depuis 9 h. [INFO]'); // brackets of the person are not a blank
      await page.getByLabel('Pilote').selectOption({ index: 1 });
      await click('Voir l\'aperçu'); await click('Modifier le texte');
      if (body('/api/incidents')) return false; // nothing opened by the preview
      await click('Voir l\'aperçu'); await click('Ouvrir l\'incident'); await page.waitForURL(/\/incidents\/1$/, { timeout: 4000 });
      const b = body('/api/incidents'); return b.title === 'Messagerie indisponible' && b.public === true && !!b.leadId;
    });
    await step('fiche reliée à l\'incident', async () => { await click('Relier une fiche'); await page.getByLabel('Le changement qui l\'a causé').check(); await page.getByPlaceholder('Titre ou numéro').fill('pare-feu'); await page.getByText('#2 Remplacement du pare-feu').click({ timeout: 4000 }); await page.waitForTimeout(200); return JSON.stringify(body('/api/incidents/1/links')) === '{"relation":"cause","targetId":2}'; });
    await step('gardée comme modèle', async () => { await click('En faire un modèle'); await page.getByRole('dialog').getByRole('textbox').fill('Panne de paiement'); await page.getByRole('dialog').getByRole('button', { name: 'Valider' }).click(); await page.waitForTimeout(200); return JSON.stringify(body('/api/services/templates')) === '{"kind":"incident","id":1,"name":"Panne de paiement"}'; });
    await step('problème créé depuis l\'incident, avec les tâches du modèle', async () => { await page.getByRole('link', { name: 'Créer un problème' }).click(); await page.getByRole('button', { name: /^Analyse des causes/ }).click({ timeout: 4000 }); await page.getByLabel('Titre du nouveau problème').fill('Prestataire instable'); await click('Créer le problème'); await page.waitForURL(/\/problemes\/1$/, { timeout: 4000 }); const b = body('/api/problems'); return b.incidentId === 1 && b.tasks.length === 5 && b.cause === undefined; });
    await step('de l\'étape du problème au changement qui le corrige', async () => { await page.getByRole('region', { name: 'Prochaine action' }).getByRole('link', { name: 'Préparer un changement' }).click(); await page.getByRole('button', { name: /^Changement standard/ }).click({ timeout: 4000 }); await page.getByLabel('Titre du nouveau changement').fill('Plus de licences'); await click('Créer le changement'); await page.waitForURL(/\/changements\/1$/, { timeout: 4000 }); const b = body('/api/changes'); return b.problemId === 1 && b.risk === 'low' && /^1\. /.test(b.rollbackPlan) && b.tasks.length === 2; });
    await step('ce qui manque s\'ouvre au bon endroit', async () => { await page.goto(base + '/changements/4?onglet=taches', { waitUntil: 'networkidle' }); await page.getByRole('region', { name: 'Prochaine action' }).getByRole('button', { name: 'Compléter' }).click(); await page.getByRole('textbox', { name: 'Plan de déploiement' }).waitFor({ timeout: 4000 }); });
    await step('historique avec les fiches reliées', async () => { await page.goto(base + '/incidents/1?onglet=activite', { waitUntil: 'networkidle' }); const asked = page.waitForRequest(q => /\/api\/services\/history\?.*linked=1/.test(q.url()), { timeout: 4000 }); await click('Avec les fiches reliées'); await asked; });
    await page.unroute(API, spy);
    if (wrong.length) failures.push(`[${theme}] services : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} gestes services`);
  }

  const wants = n => !SOME.length || SOME.some(x => x.startsWith(n));
  // v15.5: an article written on its page — « / », table, alert, draft kept, preview, only the changes sent —
  // then its versions compared, and an article from the category tree
  if (theme === 'dark' && wants('faq')) {
    const ko = m => failures.push(`[${theme}] article : ${m}`), count = failures.length;
    state.anonymous = false;
    const sent = [];
    await page.route('**/api/faq/3', r => { if (r.request().method() !== 'PATCH') return r.fallback(); sent.push(r.request().postDataJSON()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK['/api/faq'].entries.find(e => e.id === 3)) }); });
    await page.evaluate(() => { localStorage.removeItem('kbEditor'); });
    await page.goto(base + '/faq/3/modifier', { waitUntil: 'networkidle' });
    const box = page.getByRole('textbox', { name: 'Texte de l\'article' });
    if (await box.locator('table tr').count() !== 3) ko('le tableau n\'est pas repris dans l\'éditeur');
    if (await box.locator('[data-alert="WARNING"]').count() !== 1) ko('le bloc d\'alerte n\'est pas repris dans l\'éditeur');
    await page.waitForTimeout(700);
    if (await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('draft:kb:')))) ko('un brouillon est gardé sans rien écrire');
    await box.getByText('Il arrive').click();
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    const menu = page.getByRole('listbox', { name: 'Insérer un bloc' });
    await page.keyboard.type('/ta');
    await menu.getByRole('option', { name: 'Tableau', selected: true }).waitFor({ timeout: 4000 }).catch(() => ko('« /ta » ne propose pas le tableau en premier'));
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await page.keyboard.type('ast');
    await menu.getByRole('option', { name: 'Bloc « Astuce »', selected: true }).waitFor({ timeout: 4000 }).catch(() => ko('« /ast » ne propose pas le bloc Astuce'));
    await page.keyboard.press('Enter');
    await page.keyboard.type('Garde cet e-mail');
    if (!/Garde cet e-mail/.test(await box.locator('[data-alert="TIP"]').innerText().catch(() => ''))) ko('le texte ne va pas dans le bloc inséré');
    if (!await box.getByText('Il arrive').isVisible() || /\/ast/.test(await box.innerText())) ko('« /ast » reste dans le texte, ou le texte d\'avant est perdu');
    await page.waitForTimeout(700);
    await page.reload({ waitUntil: 'networkidle' });
    if (!await page.getByText(/Texte non enregistré du/).isVisible().catch(() => false) || !await box.getByText('Garde cet e-mail').isVisible().catch(() => false)) ko('le brouillon n\'est pas repris après rechargement');
    await page.getByRole('button', { name: 'Aperçu', exact: true }).click();
    if (!await page.getByRole('note').filter({ hasText: 'Astuce' }).isVisible().catch(() => false)) ko('l\'aperçu ne montre pas le bloc');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    if (!/> \[!TIP\]\n> Garde cet e-mail/.test(await box.inputValue())) ko('le Markdown du bloc n\'est pas celui attendu');
    await page.keyboard.press('Control+s');
    await page.waitForURL(/\/faq\/3$/, { timeout: 5000 }).catch(() => ko('Ctrl + S n\'enregistre pas'));
    if (sent.length !== 1 || Object.keys(sent[0] || {}).join() !== 'answer' || !sent[0].answer.includes('| Chronopost | 24 h |')) ko(`envoyé : ${JSON.stringify(sent)}`);
    if (await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('draft:kb:')))) ko('le brouillon reste après l\'enregistrement');
    await page.getByRole('tab', { name: 'Versions' }).click();
    await page.locator('del', { hasText: 'courrier' }).waitFor({ timeout: 4000 }).catch(() => ko('le mot retiré n\'est pas marqué'));
    if (!await page.locator('ins', { hasText: 'e' }).first().isVisible().catch(() => false)) ko('ce qui est ajouté n\'est pas marqué');
    if (!await page.getByText('Retiré :').count() || !await page.getByText('Ajouté :').count()) ko('retraits et ajouts ne sont dits que par la couleur');
    await page.goto(base + '/faq', { waitUntil: 'networkidle' });
    await page.getByRole('navigation', { name: 'Catégories' }).getByRole('button', { name: /^Livraison/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('main tbody tr').length === 1, null, { timeout: 4000 }).catch(() => ko('la catégorie ne filtre pas la liste'));
    await page.getByRole('checkbox', { name: 'Tout sélectionner' }).check();
    if (!await page.getByRole('region', { name: 'Actions sur la sélection' }).getByRole('button', { name: 'Marquer comme relu' }).isVisible().catch(() => false)) ko('aucune action sur la sélection');
    await page.unroute('**/api/faq/3');
    if (failures.length > count) await page.screenshot({ path: path.join(OUT, 'echec-article.png') });
    console.log(`${failures.length > count ? 'FAIL' : 'PASS'}  ${theme} article : menu « / », brouillon, aperçu, versions, catégories`);
  }

  // v15.5: member space — one search for services and answers, the steps of a request, what is left to do
  // v20.1: what waits among the clients is done from the overview; the member space, its settings and the pages of a client
  if (theme === 'dark' && wants('clients')) {
    const ko = m => failures.push(`[${theme}] clients : ${m}`), count = failures.length, calls = [];
    state.anonymous = false;
    const watch = r => { const q = r.request(); if (q.method() !== 'GET') calls.push([q.method(), decodeURIComponent(new URL(q.url()).pathname), q.postDataJSON()]); return r.fallback(); };
    await page.route('**/api/**', watch);
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p)?.[2];
    const until = async (f, m) => { for (let i = 0; i < 40; i++) { if (await f()) return; await page.waitForTimeout(100); } ko(m); };
    await page.goto(base + '/clients', { waitUntil: 'networkidle' });
    const todo = page.getByRole('region', { name: 'À regarder' });
    await todo.getByRole('button', { name: 'Garder cette fiche' }).first().click();
    await page.getByRole('button', { name: 'Réunir', exact: true }).click();
    await until(() => sent('POST', '/api/profiles/200000000000000005/merge')?.other === 'mail:0123456789abcdef01234569', 'la fiche gardée ne reçoit pas l\'autre');
    await todo.getByRole('button', { name: 'Ce sont deux personnes' }).click();
    await until(() => sent('PUT', '/api/clients/apart')?.apart === true, 'deux personnes : rien n\'est envoyé');
    await todo.getByRole('button', { name: /^Organisations sans responsable/ }).click();
    if (await todo.getByRole('button', { name: 'Garder cette fiche' }).count()) ko('deux sujets ouverts à la fois');
    await todo.getByLabel('Responsable de Globex').selectOption({ index: 1 });
    await until(() => !!sent('PATCH', '/api/organizations/3')?.managerId, 'responsable non désigné');
    await todo.getByRole('button', { name: /^Contacts d'une même société/ }).click();
    if (await todo.getByLabel('Nom de l\'organisation pour initech.example').inputValue() !== 'Initech') ko('pas de nom proposé');
    await todo.getByRole('button', { name: 'Créer l\'organisation' }).click();
    await until(() => sent('POST', '/api/organizations')?.domains === 'initech.example', 'organisation non créée');
    await page.goto(base + '/organisations/1', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Modifier les domaines' }).click();
    await page.getByLabel('Domaines', { exact: true }).fill('acme.example, acme.test');
    await page.getByText('4 contact(s) rejoindront l\'organisation.').waitFor({ timeout: 4000 }).catch(() => ko('l\'effet des domaines n\'est pas annoncé'));
    if (sent('PATCH', '/api/organizations/1')) ko('domaines enregistrés avant de le demander');
    // The look of the member space: seen before it is saved, and only what changed is sent
    await page.goto(base + '/reglages/apparence-clients', { waitUntil: 'networkidle' });
    const seen = page.getByRole('region', { name: 'Aperçu' });
    await page.getByLabel('Nom affiché').fill('Support Sunset');
    await until(async () => await seen.getByText('Support Sunset').count() >= 2, 'le nom tapé n\'est pas dans l\'aperçu');
    if (sent('PATCH', '/api/config')) ko('apparence envoyée avant « Enregistrer »');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await until(() => JSON.stringify(sent('PATCH', '/api/config')) === JSON.stringify({ portalName: 'Support Sunset', expected: { portalName: null } }), 'l\'apparence n\'envoie pas la seule valeur changée');
    // A reply never seen on this device, then seen
    await page.evaluate(() => localStorage.setItem('member-seen', JSON.stringify({ since: 0, at: {} })));
    await page.goto(base + '/espace/tickets', { waitUntil: 'networkidle' });
    if (await page.getByText('Nouvelle réponse').count() !== 1) ko('la nouvelle réponse n\'est pas marquée');
    await page.goto(base + '/espace/123456789012345678/1', { waitUntil: 'networkidle' });
    await page.goto(base + '/espace/tickets', { waitUntil: 'networkidle' });
    if (await page.getByText('Nouvelle réponse').count()) ko('la réponse lue reste marquée');
    await page.goto(base + '/espace/organisation', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: /^En bref/ }).press('ArrowRight');
    await page.getByRole('button', { name: 'Terminés', exact: true }).click();
    if (await page.getByRole('tabpanel').getByRole('link').count() !== 2) ko('le filtre des tickets de l\'organisation');
    await page.unroute('**/api/**', watch);
    if (failures.length > count) await page.screenshot({ path: path.join(OUT, 'echec-clients.png') });
    console.log(`${failures.length > count ? 'FAIL' : 'PASS'}  ${theme} clients : doublons, responsables, domaines, apparence, réponse lue`);
  }
  if (theme === 'dark' && wants('espace')) {
    const ko = m => failures.push(`[${theme}] espace, à faire et recherche : ${m}`), count = failures.length;
    state.anonymous = false;
    await page.goto(base + '/espace/tickets', { waitUntil: 'networkidle' });
    const todo = page.getByRole('region', { name: /À faire de ton côté/ });
    if (!await todo.getByRole('link', { name: /Problème de paiement.*Répondre/ }).isVisible().catch(() => false)) ko('la réponse attendue n\'est pas en tête');
    const said = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/member/guilds/123456789012345678/approvals/4/decide'), { timeout: 5000 }).catch(() => null);
    await todo.getByRole('button', { name: 'Donner mon accord' }).click();
    if ((await said)?.postDataJSON()?.decision !== 'approved') ko('accord non envoyé');
    await page.getByRole('searchbox').fill('paiement');
    await page.getByText('Réponses', { exact: true }).waitFor({ timeout: 4000 }).catch(() => ko('la recherche ne trouve pas les articles'));
    await page.getByRole('searchbox').fill('panne');
    await page.getByRole('link', { name: /Signaler une panne/ }).waitFor({ timeout: 4000 }).catch(() => ko('la recherche ne trouve pas les services'));
    await page.goto(base + '/espace/123456789012345678/1', { waitUntil: 'networkidle' });
    const steps = page.getByRole('region', { name: 'Où en est ta demande' }).getByRole('listitem');
    if ((await steps.allInnerTexts()).map(x => x.split('(')[0].trim()).join('|') !== 'Reçue|Prise en charge|Résolue') ko(`étapes : ${JSON.stringify(await steps.allInnerTexts())}`);
    if (await page.locator('[aria-current="step"]').innerText().catch(() => '') !== 'Résolue') ko('l\'étape du moment n\'est pas dite');
    if (failures.length > count) await page.screenshot({ path: path.join(OUT, 'echec-espace.png') });
    console.log(`${failures.length > count ? 'FAIL' : 'PASS'}  ${theme} espace : à faire, étapes, recherche unique`);
  }

  // v16.3: who gains and loses what is said before a grade is saved; « Fondateur » is only given after a
  // confirmation; the rights of a person with the grade each comes from; /staff leads to the statistics
  if (theme === 'dark' && wants('equipe')) {
    state.anonymous = false;
    const calls = [], wrong = [], asked = [];
    const step = async (what, fn) => { calls.length = 0; asked.length = 0; if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v163-${wrong.length}.png`) }).catch(() => {}); } };
    const record = r => { const q = r.request(); if (q.method() !== 'GET') calls.push([q.method(), new URL(q.url()).pathname, q.postDataJSON()]); return r.fallback(); };
    let yes = false;
    const answer = d => d.accept(), quiet = answering(page, m => { asked.push(m); return yes; });
    await page.route(API, record); page.on('dialog', answer);
    await page.goto(base + '/reglages/grades/2', { waitUntil: 'networkidle' });
    await step('grade : qui gagne et qui perd quoi, avant d\'enregistrer', async () => {
      await page.getByLabel('Répondre aux utilisateurs').uncheck();
      const side = page.getByRole('complementary', { name: 'Qui est concerné' });
      await side.getByText('Lina').waitFor({ timeout: 4000 });
      const text = await side.innerText(), q = calls.find(c => c[1] === '/api/grades/2/impact');
      return /Perd[^]*Répondre aux utilisateurs/.test(text) && !q[2].permissions.includes('reply_ticket') && !calls.some(c => c[0] === 'PUT');
    });
    await step('modèle de départ et copie', async () => {
      yes = true; await page.getByRole('link', { name: 'Grades', exact: true }).first().click({ timeout: 4000 }); await page.waitForURL(u => u.pathname === '/reglages/grades', { timeout: 4000 }); yes = false;
      await page.getByRole('link', { name: 'Nouveau grade' }).click({ timeout: 4000 });
      await page.getByRole('button', { name: /^Lecture seule/ }).click({ timeout: 4000 });
      return await page.getByLabel('Nom du grade').inputValue() === 'Lecture seule' && await page.getByLabel('Voir les transcripts').isChecked() && !await page.getByLabel('Fermer les tickets').isChecked();
    });
    await page.goto(base + '/reglages/equipe/2', { waitUntil: 'networkidle' });
    await step('« Fondateur » : demandé, rien ne part sans confirmation', async () => {
      await page.getByLabel('Rôle', { exact: true }).selectOption('fondateur'); await page.waitForTimeout(200);
      const refused = !calls.some(c => c[1] === '/api/users/2/role') && asked.length === 1 && /tous les droits/.test(asked[0]);
      yes = true; await page.getByLabel('Rôle', { exact: true }).selectOption('fondateur'); await page.waitForTimeout(200);
      return refused && calls.find(c => c[1] === '/api/users/2/role')?.[2].role === 'fondateur';
    });
    await step('droits réels, avec le grade d\'où vient chacun', async () => {
      await page.getByRole('tab', { name: 'Ce que voit cette personne' }).click({ timeout: 4000 });
      const line = name => page.getByRole('listitem').filter({ hasText: name });
      return (await line('Prendre en charge').innerText()).includes('Support') && (await line('Gérer les grades').textContent()).startsWith('Non') && (await line('réservés au grade Responsable').textContent()).startsWith('Non');
    });
    await step('/staff mène aux statistiques, comparées au mois d\'avant', async () => {
      await page.goto(base + '/staff', { waitUntil: 'networkidle' });
      const row = page.getByRole('row', { name: /Collègue/ });
      return page.url().includes('/reglages/equipe?tab=stats') && (await row.textContent()).includes('avant : 9') && await page.getByText('Comparé aux mêmes jours du mois d\'avant.').isVisible();
    });
    quiet(); page.off('dialog', answer); await page.unroute(API, record);
    if (wrong.length) failures.push(`[${theme}] équipe et droits : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} équipe et droits : conséquences d'un grade, fondateur confirmé, droits réels, mois d'avant`);
  }

  // v20.2: what waits in the team is done from the overview; a grade and a group are tried before they are
  // given; why a ticket is not seen; ready grades; several numbers for a guest
  if (theme === 'dark' && wants('equipe')) {
    const ko = m => failures.push(`[${theme}] équipe et accès : ${m}`), count = failures.length, calls = [], asked = [];
    state.anonymous = false;
    const watch = r => { const q = r.request(); if (q.method() !== 'GET') calls.push([q.method(), new URL(q.url()).pathname, q.postDataJSON()]); return r.fallback(); };
    await page.route(API, watch);
    const quiet = answering(page, m => { asked.push(m); return true; });
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    const until = async (f, m) => { for (let i = 0; i < 40; i++) { if (await f()) return; await page.waitForTimeout(100); } ko(m); };
    await page.goto(base + '/reglages/equipe?tab=ensemble', { waitUntil: 'networkidle' });
    const todo = page.getByRole('region', { name: 'À regarder' });
    await todo.getByRole('button', { name: 'Accepter' }).click();
    await until(() => sent('PATCH', '/api/users/4/role')?.[2].role === 'support' && /sans aucun droit/.test(asked[0]), 'la personne en attente n\'est pas acceptée');
    await todo.getByRole('button', { name: /^Invitations restées sans réponse/ }).click();
    if (await todo.getByRole('button', { name: 'Accepter' }).count()) ko('deux sujets ouverts à la fois');
    await todo.getByRole('button', { name: 'Renvoyer' }).click();
    await until(() => !!sent('POST', '/api/invitations/5/resend'), 'l\'invitation n\'est pas renvoyée');
    await todo.getByRole('button', { name: /^Comptes sans double authentification/ }).click();
    if (!await todo.getByText('bloqué jusqu\'à ce qu\'elle soit activée').isVisible()) ko('compte bloqué non signalé');
    await page.goto(base + '/reglages/equipe/2', { waitUntil: 'networkidle' });
    calls.length = 0;
    await page.getByLabel('Attribuer un grade').selectOption({ label: 'Responsable' });
    await page.getByRole('button', { name: 'Retirer le grade « Support »' }).click();
    const draft = page.getByRole('region', { name: 'Avant d\'appliquer' });
    await until(() => JSON.stringify(calls.filter(c => c[2]?.grades).at(-1)?.[2].grades) === '[1]', 'l\'aperçu ne porte pas sur les grades voulus');
    await until(async () => /Ne pourra plus[^]*Répondre aux utilisateurs/.test(await draft.innerText()), 'ce que la personne perd n\'est pas dit');
    if (calls.some(c => c[1].startsWith('/api/users/'))) ko('un grade change avant « Appliquer »');
    await page.screenshot({ path: path.join(OUT, 'dark-personne-apercu.png') });
    await draft.getByRole('button', { name: 'Appliquer' }).click();
    await until(() => !!sent('DELETE', '/api/users/2/grades/2'), 'grade non retiré');
    const order = calls.filter(c => c[1].startsWith('/api/users/')).map(c => c[0]).join();
    if (order !== 'POST,DELETE') ko(`ordre des changements : ${order}`);
    await page.getByRole('tab', { name: 'Ce que voit cette personne' }).click();
    await page.getByLabel('Chercher un ticket').fill('paiement');
    await page.getByRole('button', { name: /^#8 / }).click();
    await until(async () => await page.getByText('Non, cette personne ne voit pas').isVisible() && await page.getByText('Ce ticket est réservé à un grade que cette personne n\'a pas :').isVisible(), 'la raison n\'est pas dite');
    await page.goto(base + '/reglages/roles/1', { waitUntil: 'networkidle' });
    calls.length = 0;
    await page.getByRole('group', { name: 'Personnes' }).getByRole('button', { name: 'Malo' }).click();
    await until(() => page.getByRole('complementary', { name: 'Qui verra quoi' }).getByText('Ne verra plus 5 ticket(s) ouvert(s)').isVisible(), 'groupe : la conséquence n\'est pas dite');
    if (calls.some(c => c[1].startsWith('/api/roles'))) ko('groupe changé avant d\'enregistrer');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await until(() => sent('PUT', '/api/roles/1/members')?.[2].userIds.join() === '2,3', 'groupe non enregistré');
    if (sent('PUT', '/api/roles/1/tags')) ko('tags renvoyés sans changement');
    await page.goto(base + '/reglages/invites', { waitUntil: 'networkidle' });
    await page.getByLabel('Nom de l\'invité').fill('Cabinet Exemple');
    await page.getByLabel('Chercher un ticket').fill('12, 45');
    await page.getByRole('button', { name: '#12, #45' }).click();
    if (!await page.getByText('2 ticket(s), et aucun autre').isVisible()) ko('accès invité : ce qui sera vu n\'est pas dit');
    await page.getByRole('button', { name: 'Créer le lien' }).click();
    await until(() => sent('POST', '/api/guest-invites')?.[2].ticketIds.join() === '12,45', 'accès invité non créé');
    await page.route('**/api/grades', r => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await page.goto(base + '/reglages/grades', { waitUntil: 'networkidle' });
    calls.length = 0;
    await page.getByRole('checkbox', { name: /^Responsable d'équipe/ }).uncheck();
    await page.getByRole('button', { name: 'Créer ces grades' }).click();
    await until(() => calls.filter(c => c[1] === '/api/grades').map(c => c[2].name).join() === 'Lecture seule,Support', 'grades de départ non créés');
    await page.screenshot({ path: path.join(OUT, 'dark-grades-depart.png') });
    await page.unroute('**/api/grades'); quiet(); await page.unroute(API, watch);
    if (failures.length > count) await page.screenshot({ path: path.join(OUT, 'echec-equipe-acces.png') });
    console.log(`${failures.length > count ? 'FAIL' : 'PASS'}  ${theme} équipe et accès : à regarder, aperçu d'un grade et d'un groupe, pourquoi un ticket, grades de départ, invité`);
  }

  // v16.2: a form tried as on Discord and as on the site without opening a ticket, what Discord does not have
  // refused before saving, a copy; a panel shown as a list, its message known to be behind
  if (theme === 'dark' && wants('formulaires')) {
    state.anonymous = false;
    const calls = [], wrong = [];
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v162-${wrong.length}.png`) }).catch(() => {}); } };
    const answer = (p, reply) => page.route(`**/api/${p}`, r => { const q = r.request(); if (q.method() === 'GET') return r.fallback(); calls.push([q.method(), p, q.postDataJSON()]); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) }); });
    await answer('forms/try', { ok: true, text: '**Pseudo** : Léa' }); await answer('forms/1/copy', { ...MOCK['/api/forms'][1], name: 'Signaler un problème (copie)' });
    await answer('panels/1', { ...MOCK['/api/panels'][0], display: 'select', outdated: false, discord: { ok: true } });
    await page.goto(base + '/reglages/formulaires/1', { waitUntil: 'networkidle' });
    const save = page.getByRole('button', { name: 'Enregistrer', exact: true });
    await step('types inconnus de Discord : montrés, non proposés, avec la raison', async () => {
      const o = page.getByLabel('Type du champ').first().locator('option[value="asset"]');
      return await o.isDisabled() && (await o.textContent()).includes('inconnu de Discord');
    });
    await step('essai dans la fenêtre Discord : réponses jugées, rien d\'enregistré', async () => {
      if (await page.getByLabel(/^Sujet du ticket/).count()) return false; // the button gives it
      await page.getByRole('textbox', { name: /^Pseudo/ }).fill('Léa'); await page.getByRole('radio', { name: 'PayPal' }).check();
      await page.getByRole('button', { name: /^Essayer/ }).click({ timeout: 4000 });
      await page.getByText('Accepté. Le ticket commencerait par').waitFor({ timeout: 4000 });
      return calls.length === 1 && calls[0][1] === 'forms/try' && calls[0][2].answers.q1 === 'Léa' && calls[0][2].answers.q2 === 'PayPal' && await save.isDisabled();
    });
    await step('même formulaire vu dans l\'espace membre', async () => {
      await page.getByRole('button', { name: 'Espace membre', exact: true }).click({ timeout: 4000 });
      return page.getByRole('radio', { name: 'Carte' }).isVisible();
    });
    await step('copie ouverte sur sa page', async () => { await page.getByRole('button', { name: 'Copier', exact: true }).click({ timeout: 4000 }); await page.waitForURL(/formulaires\/2$/, { timeout: 4000 }); return true; });
    await page.goto(base + '/reglages/formulaires/1', { waitUntil: 'networkidle' });
    await step('choix manquants : dits avant d\'enregistrer', async () => {
      await page.getByRole('button', { name: /Boutons, un seul choix/ }).click({ timeout: 4000 });
      await page.getByLabel('Choix (un par ligne)').fill('Carte');
      return await page.getByRole('alert').filter({ hasText: 'il faut de 2 à 25 choix' }).isVisible() && await save.isDisabled();
    });
    page.once('dialog', d => d.accept());
    await page.goto(base + '/reglages/panels/1', { waitUntil: 'networkidle' });
    await step('panel en liste déroulante : aperçu, enregistrement, message à jour', async () => {
      const late = page.getByText('Le panel a changé depuis sa publication'), before = await late.isVisible();
      await page.getByRole('radio', { name: 'Liste déroulante' }).check();
      const shown = await page.getByLabel('Liste du panel').locator('option').count() === 3 && !await page.getByLabel('Couleur du bouton').count();
      await save.click({ timeout: 4000 }); await late.waitFor({ state: 'detached', timeout: 4000 });
      return before && shown && calls[0]?.[2].display === 'select' && calls[0][2].buttons.map(b => b.id).join() === '1,2';
    });
    for (const p of ['forms/try', 'forms/1/copy', 'panels/1']) await page.unroute(`**/api/${p}`);
    if (wrong.length) failures.push(`[${theme}] formulaires et panels : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} formulaires et panels : essai, limites de Discord, copie, liste déroulante`);
  }

  // v16.4: the types of the fields and their order, the steps put in order with the keyboard, the panel of a
  // transition, the ticket of a simulation found by its subject
  if (theme === 'dark' && wants('parcours')) {
    state.anonymous = false;
    const calls = [], wrong = [];
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v164-${wrong.length}.png`) }).catch(() => {}); } };
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const record = r => { const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'GET' || p.endsWith('/presence')) return r.fallback(); calls.push([q.method(), p, q.postDataJSON()]); return r.fallback(); };
    const accept = d => d.accept().catch(() => {}), quiet = answering(page);
    await page.route(API, record); page.on('dialog', accept);
    const patched = r => (r.request().method() === 'PATCH' ? calls.push(['PATCH', '/api/fields/3', r.request().postDataJSON()]) && r.fulfill(json({ ...MOCK['/api/fields'][2], ...r.request().postDataJSON() })) : r.fallback());
    await page.route('**/api/fields/3', patched);
    await page.goto(base + '/reglages/champs', { waitUntil: 'networkidle' });
    await step('ordre des champs au clavier : la flèche garde le focus, l\'ordre entier est envoyé', async () => {
      await page.getByRole('button', { name: 'Monter : Site' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
      const kept = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      await page.keyboard.press('Enter'); await page.waitForTimeout(150);
      return kept === 'Monter : Site' && calls.map(c => c[2].ids.join()).join('|') === '1,3,2,4|3,1,2,4' && calls[0][1] === '/api/fields/order' && await page.getByText('Site : place 1 sur 4').count() === 1;
    });
    await step('ordre des champs à la souris', async () => {
      await page.goto(base + '/reglages/champs', { waitUntil: 'networkidle' });
      const lines = page.getByRole('list', { name: 'Champs personnalisés' }).getByRole('listitem');
      await lines.nth(0).locator('[draggable]').dragTo(lines.nth(2)); await page.waitForTimeout(150);
      return calls.at(-1)?.[2].ids.join() === '2,3,1,4';
    });
    await page.goto(base + '/reglages/champs/3', { waitUntil: 'networkidle' });
    await step('aperçu d\'une liste, choix retiré annoncé, enregistrement', async () => {
      const preview = page.getByRole('complementary', { name: 'Aperçu' });
      const three = await preview.getByRole('combobox').first().locator('option').count() === 4;
      await page.getByLabel('Choix (un par ligne)').fill('Paris\nLyon'); await page.getByText('12 ticket(s) ont déjà une valeur').waitFor({ timeout: 3000 });
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.getByText('Modifications non enregistrées').waitFor({ state: 'detached', timeout: 4000 });
      return three && calls[0]?.[2].choices.join() === 'Paris,Lyon';
    });
    await step('liste avec un seul choix : dite avant d\'enregistrer', async () => {
      await page.getByLabel('Choix (un par ligne)').fill('Paris');
      return await page.getByText('Il faut au moins deux choix.').isVisible() && await page.getByRole('button', { name: 'Enregistrer', exact: true }).isDisabled();
    });
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    await step('fiche du ticket : ancienne valeur montrée, choix multiple, case', async () => {
      const site = page.getByRole('combobox', { name: 'Site' });
      const old = (await site.locator('option:checked').textContent()).includes("Marseille (n'existe plus)");
      await site.selectOption('Lyon'); await page.getByRole('group', { name: 'Matériel remis' }).getByRole('checkbox', { name: 'Casque' }).check(); await page.getByRole('checkbox', { name: 'Vérifié' }).check();
      await page.locator('div', { has: page.getByRole('combobox', { name: 'Site' }) }).getByRole('button', { name: 'Enregistrer', exact: true }).last().click(); await page.waitForTimeout(300);
      const sent = calls.find(c => c[1] === '/api/tickets/1/fields')?.[2];
      return old && JSON.stringify(sent?.values) === JSON.stringify({ 3: 'Lyon', 4: 'Portable, Casque', 6: 'oui' }) && sent.expected[3] === 'Marseille';
    });
    await page.goto(base + '/procedures/1', { waitUntil: 'networkidle' });
    await step('étapes d\'une procédure remises en ordre, numéros gardés', async () => {
      await page.getByRole('button', { name: /^Descendre : Demander la capture/ }).click();
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.waitForTimeout(300);
      return calls.find(c => c[0] === 'PATCH')?.[2].steps.map(s => s.id).join() === 'b2c3d4e5,a1b2c3d4';
    });
    await page.goto(base + '/reglages/workflow', { waitUntil: 'networkidle' });
    await step('transition choisie dans la liste, réglée dans son panneau, montrée dans la liste', async () => {
      const line = page.getByRole('list', { name: 'Transitions' }).getByRole('button').nth(1); await line.click();
      const panel = page.getByRole('region', { name: 'Réglage de la transition' });
      const focus = await panel.evaluate(async e => { for (let i = 0; i < 80 && e !== document.activeElement; i++) await new Promise(r => setTimeout(r, 50)); return e === document.activeElement; });
      await panel.getByLabel('Permission demandée').selectOption('close_ticket');
      return focus && await panel.getByLabel('Vers').inputValue() === 'waiting' && (await line.textContent()).includes('Fermer') && await line.getAttribute('aria-pressed') === 'true';
    });
    await step('statut ouvert : délai enregistré tout de suite, sans toucher aux transitions', async () => {
      const line = page.getByRole('list', { name: 'Statuts', exact: true }).getByRole('button', { name: /^Attente fournisseur/ }); await line.click();
      const panel = page.getByRole('region', { name: 'Fiche du statut' });
      const focus = await panel.evaluate(async e => { for (let i = 0; i < 80 && e !== document.activeElement; i++) await new Promise(r => setTimeout(r, 50)); return e === document.activeElement; });
      await panel.getByLabel(/^Délai dans ce statut/).fill('72'); const waits = (await line.textContent()).includes('À enregistrer');
      await panel.getByRole('button', { name: 'Enregistrer le statut' }).click(); await page.waitForTimeout(300);
      const sent = calls.find(c => c[0] === 'PUT' && c[1] === '/api/stages/1')?.[2];
      return focus && waits && sent?.slaHours === 72 && sent.label === 'Attente fournisseur' && !calls.some(c => c[1].startsWith('/api/workflow') && c[0] === 'PUT');
    });
    await step('statut de base : son délai seul, par les réglages de l\'espace', async () => {
      await page.getByRole('list', { name: 'Statuts', exact: true }).getByRole('button', { name: /^En cours/ }).click();
      const panel = page.getByRole('region', { name: 'Fiche du statut' });
      await panel.getByLabel(/^Délai dans ce statut/).fill('10'); await panel.getByRole('button', { name: 'Enregistrer le statut' }).click(); await page.waitForTimeout(300);
      return !await panel.getByLabel('Nom du statut').count() && JSON.stringify(calls.find(c => c[0] === 'PATCH' && c[1] === '/api/config')?.[2]) === '{"slaInProgressHours":10,"expected":{"slaInProgressHours":8}}';
    });
    await step('transition ouverte depuis la fiche d\'un statut', async () => {
      await page.getByRole('region', { name: 'Fiche du statut' }).getByRole('button', { name: /^En attente/ }).first().click();
      return page.getByRole('region', { name: 'Réglage de la transition' }).getByLabel('Vers').inputValue().then(v => v === 'waiting');
    });
    await step('essai : ticket trouvé par son sujet', async () => {
      await page.route('**/api/search?*', r => r.fulfill(json({ tickets: [{ id: 7, subject: 'Commande perdue', owner_tag: 'membre1' }] })));
      await page.getByLabel("Ticket de l'essai").fill('commande'); await page.getByRole('button', { name: /#7 Commande perdue/ }).click({ timeout: 4000 });
      await page.getByRole('button', { name: 'Simuler', exact: true }).click(); await page.waitForTimeout(300);
      await page.unroute('**/api/search?*');
      return calls.find(c => c[1] === '/api/workflow/simulate')?.[2].ticketId === 7;
    });
    await page.unroute('**/api/fields/3', patched); await page.unroute(API, record); quiet(); page.off('dialog', accept);
    if (wrong.length) failures.push(`[${theme}] parcours du ticket : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} parcours du ticket : champs, ordre, procédures, workflow`);
  }

  // v16.5: the journal and its filters in the address, a key and its rights, a tag merged with its number
  // of tickets announced, a person blocked by name, the data of a member found by name
  if (theme === 'dark' && wants('administration')) {
    state.anonymous = false;
    const calls = [], wrong = [], asked = [];
    const step = async (what, fn) => { calls.length = 0; asked.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v165-${wrong.length}.png`) }).catch(() => {}); } };
    const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const record = r => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === 'GET' || u.pathname.endsWith('/presence')) { if (u.pathname === '/api/audit') asked.push(u.search); return r.fallback(); }
      calls.push([q.method(), u.pathname, q.postDataJSON()]);
      return u.pathname === '/api/tags/2/merge' ? r.fulfill(json({ ...MOCK['/api/tags/2/merge'], ok: true })) : u.pathname === '/api/api-keys' ? r.fulfill(json({ ok: true, id: 1, key: 'dtk_secret_montre_une_fois' })) : r.fallback();
    };
    const accept = d => d.accept().catch(() => {});
    await page.route(API, record); page.on('dialog', accept);
    const go = url => page.goto(base + url, { waitUntil: 'networkidle' });
    const last = method => calls.filter(c => c[0] === method).at(-1);
    const yes = async () => { await page.getByRole('button', { name: 'Confirmer', exact: true }).last().click({ timeout: 4000 }); await page.waitForTimeout(300); };
    await step('journal : personne choisie par son nom, dans l\'adresse, la demande et l\'export', async () => {
      await go('/audit'); await button('Filtrer', true)(page); await button('Personne', true)(page);
      await page.getByLabel('Personne', { exact: true }).fill('dar'); await page.getByRole('dialog', { name: 'Personne' }).or(page.getByRole('dialog').last()).getByRole('button', { name: /^Daryu/ }).first().click({ timeout: 4000 }); await page.waitForTimeout(400);
      const csv = await page.getByRole('link', { name: 'CSV' }).getAttribute('href');
      return new URL(page.url()).searchParams.get('actorId') === '1' && asked.at(-1).includes('actorId=1') && csv.includes('actorId=1');
    });
    await step('journal : adresse ouverte avec ses filtres, retirés d\'un clic', async () => {
      await go('/audit?actorId=1&ticket=42');
      if (!asked[0].includes('actorId=1') || !asked[0].includes('ticket=42')) return false;
      await page.getByRole('button', { name: 'Retirer le filtre Ticket' }).click({ timeout: 4000 }); await page.waitForTimeout(400);
      return !new URL(page.url()).searchParams.has('ticket') && new URL(page.url()).searchParams.get('actorId') === '1';
    });
    await step('clé : droits changés', async () => {
      await go('/reglages/api/4'); await button('Modifier les droits', true)(page);
      await page.getByRole('checkbox', { name: /^Lire les statistiques/ }).check({ timeout: 4000 }); await page.getByRole('button', { name: 'Enregistrer', exact: true }).click(); await page.waitForTimeout(300);
      return last('PATCH')?.[1] === '/api/api-keys/4' && last('PATCH')[2].permissions.sort().join() === 'read_reports,read_stats';
    });
    await step('clé créée : montrée une fois, plus au rechargement', async () => {
      await go('/reglages/api/nouvelle'); await page.getByLabel('Nom de la clé').fill('Site web'); await page.getByRole('checkbox', { name: /^Lire les tickets/ }).check(); await page.getByRole('button', { name: 'Créer la clé' }).click();
      await page.getByText('dtk_secret_montre_une_fois').waitFor({ timeout: 4000 });
      await page.reload({ waitUntil: 'networkidle' });
      return calls.find(c => c[1] === '/api/api-keys')?.[2].name === 'Site web' && await page.getByText('dtk_secret_montre_une_fois').count() === 0;
    });
    await step('tag : fusion annoncée avec son nombre de tickets, puis confirmée', async () => {
      await go('/reglages/tags/2'); await page.getByLabel('Tag à garder').selectOption('1');
      await page.getByText('6 ticket(s) touché(s)').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] fusion de tags`);
      await page.getByRole('button', { name: 'Fusionner', exact: true }).click(); await page.getByText(/^Fusionner « Contestation » dans « Litige » \? 6 ticket/).waitFor({ timeout: 4000 });
      if (calls.some(c => c[1].endsWith('/merge'))) return false;
      await yes();
      return last('POST')?.[1] === '/api/tags/2/merge' && last('POST')[2].into === 1 && page.url().endsWith('/reglages/tags/1');
    });
    await step('tag : son nombre mène à ses tickets, fermés compris', async () => {
      const seen = [], see = r => { seen.push(new URL(r.url())); };
      page.on('request', see); await go('/tickets?tag=2'); page.off('request', see);
      const q = seen.filter(u => u.pathname === '/api/tickets').at(-1)?.searchParams;
      return q?.get('tag') === '2' && !q.get('status') && q.get('archived') === 'all';
    });
    await step('blacklist : personne trouvée par son nom, bloquée partout où elle écrit', async () => {
      await go('/reglages/blacklist'); await button('Bloquer une personne', true)(page); await page.getByLabel('Personne à bloquer').fill('membre'); await page.getByRole('main').getByRole('button', { name: /^membre1/ }).first().click({ timeout: 4000 });
      await page.getByRole('heading', { name: 'Ses derniers tickets' }).waitFor({ timeout: 4000 }); await page.getByText('#7 Facture introuvable').waitFor({ timeout: 4000 }); await axe(page, `[${theme}] blocage`);
      await page.getByLabel('Raison du blocage').fill('Insultes'); await page.getByRole('button', { name: 'Bloquer', exact: true }).click(); await page.waitForTimeout(300);
      return last('POST')?.[1] === '/api/blacklist' && last('POST')[2].userIds.length === 2 && last('POST')[2].reason === 'Insultes';
    });
    await step('blacklist : adresse qui n\'a jamais écrit', async () => {
      await go('/reglages/blacklist'); await button('Bloquer une personne', true)(page); await page.getByLabel('Personne à bloquer').fill('pub@spam.test'); await page.getByRole('main').getByRole('button', { name: /^pub@spam\.test/ }).first().click({ timeout: 4000 });
      await page.getByRole('button', { name: 'Bloquer', exact: true }).click({ timeout: 4000 }); await page.waitForTimeout(300);
      return last('POST')?.[2].email === 'pub@spam.test';
    });
    await step('données : personne trouvée par son nom, puis ses données', async () => {
      await go('/reglages/membres'); await page.getByLabel('Personne à retrouver').fill('mem'); await page.keyboard.press('Enter');
      await page.getByRole('button', { name: /^membre1/ }).click({ timeout: 4000 }); await page.getByRole('heading', { name: /200000000000000005/ }).waitFor({ timeout: 4000 }); await axe(page, `[${theme}] données d'une personne`);
      return new URL(page.url()).searchParams.get('id') === '200000000000000005' && await page.getByRole('group', { name: 'Identités de ce demandeur' }).getByRole('button').count() === 2;
    });
    await page.unroute(API, record); page.off('dialog', accept);
    if (wrong.length) failures.push(`[${theme}] administration : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} administration : journal, clés, tags, blacklist, données`);
  }

  // v17.1: the questions before an action, in a window of Datick: Escape gives up, the focus comes back, the
  // changes not saved are kept or left, a name is typed
  if (theme === 'dark' && wants('questions')) {
    state.anonymous = false;
    const calls = [], wrong = [], box = page.locator('form[aria-labelledby="ask-message"]');
    const record = r => { const q = r.request(), p = new URL(q.url()).pathname; if (q.method() !== 'GET' && !p.endsWith('/presence') && !p.endsWith('/counts')) calls.push([q.method(), p, q.postDataJSON()]); return r.fallback(); };
    const accept = d => { wrong.push(`fenêtre du navigateur : ${d.type()}`); return d.accept().catch(() => {}); };
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(e => { console.log(`      ${what} : ${e.message.split('\n')[0]}`); return false; })) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v171-${wrong.length}.png`) }).catch(() => {}); } };
    await page.route(API, record);
    await page.goto(base + '/reglages/champs/3', { waitUntil: 'networkidle' }); page.on('dialog', accept);
    const remove = page.getByRole('button', { name: 'Supprimer', exact: true }).first();
    await step('suppression : Échap renonce et rend le focus', async () => {
      await remove.click({ timeout: 4000 }); await box.waitFor({ timeout: 4000 }); await axe(page, `[${theme}] question avant une action`);
      if (!await box.getByRole('button', { name: 'Annuler' }).evaluate(b => b === document.activeElement)) return false;
      await page.keyboard.press('Escape'); await box.waitFor({ state: 'detached', timeout: 4000 });
      return !calls.length && await remove.evaluate(b => b === document.activeElement);
    });
    await step('suppression confirmée', async () => { await remove.click(); await box.getByRole('button', { name: 'Supprimer' }).click({ timeout: 4000 }); await page.waitForTimeout(300); return calls.some(c => c[0] === 'DELETE' && c[1] === '/api/fields/3'); });
    page.off('dialog', accept); await page.goto(base + '/reglages/grades/2', { waitUntil: 'networkidle' }); page.on('dialog', accept);
    await step('modifications non enregistrées : rester, puis partir', async () => {
      await page.getByLabel('Nom du grade').fill('Autre nom'); const back = page.getByRole('main').getByRole('link', { name: 'Grades', exact: true }).first();
      await back.click({ timeout: 4000 }); await box.getByRole('button', { name: 'Annuler' }).click({ timeout: 4000 });
      if (!page.url().endsWith('/reglages/grades/2') || await page.getByLabel('Nom du grade').inputValue() !== 'Autre nom') return false;
      await back.click(); await box.getByRole('button', { name: 'Abandonner' }).click({ timeout: 4000 }); await page.waitForURL(u => u.pathname === '/reglages/grades', { timeout: 4000 }); return true;
    });
    await page.goto(base + '/tickets?priority=urgent', { waitUntil: 'networkidle' });
    await step('nom d\'une vue', async () => { await page.getByRole('button', { name: 'Enregistrer la vue' }).click({ timeout: 4000 }); await box.getByLabel('Nom de la vue').fill('Mes urgences'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); return calls.find(c => c[1] === '/api/ticket-views')?.[2].name === 'Mes urgences'; });
    page.off('dialog', accept); await page.unroute(API, record);
    if (wrong.length) failures.push(`[${theme}] questions : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} questions avant une action`);
  }

  // v16.1: a grade edited without being a founder, the real totals of the Kanban, a published panel whose
  // message could not be changed; on a phone, the panel editor in the width and the settings page before the menu
  if (theme === 'dark' && wants('defauts')) {
    const me = state.me;
    state.anonymous = false; state.me = { role: 'admin', isOwner: false, permissions: ['view_tickets', 'claim_ticket', 'reply_ticket', 'create_ticket', 'manage_grades', 'manage_settings'] };
    const calls = [], wrong = [];
    const record = r => { const q = r.request(), u = new URL(q.url()); calls.push([q.method(), u.pathname, u.search, q.postDataJSON()]); return r.fallback(); };
    await page.route(API, record);
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v161-${wrong.length}.png`) }).catch(() => {}); } };
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    const json = body => r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await page.goto(base + '/reglages/grades', { waitUntil: 'networkidle' });
    await step('grade modifié sans être fondateur : hiérarchie non envoyée', async () => {
      await page.getByRole('link', { name: /^Support/ }).first().click({ timeout: 4000 });
      await page.getByLabel('Nom du grade').fill('Support N1');
      if (!await page.getByLabel('Fermer les tickets').isDisabled()) return false; // a right one does not have
      await page.getByLabel('Ouvrir un ticket pour un membre').check();
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click({ timeout: 4000 }); await page.getByText('Grade mis à jour').first().waitFor({ timeout: 4000 });
      const b = sent('PATCH', '/api/grades/2')?.[3];
      return b?.name === 'Support N1' && !('parent_id' in b) && !!sent('PUT', '/api/grades/2/permissions');
    });
    state.me = null;
    const isMore = u => u.pathname === '/api/tickets/board' && u.searchParams.has('column');
    await page.route(isMore, r => { calls.push(['MORE', new URL(r.request().url()).search]); return json({ step: 50, columns: [{ key: 'open', total: 128, tickets: [{ ...MOCK['/api/tickets/board'].columns[0].tickets[0], id: 77 }] }] })(r); });
    await page.goto(base + '/kanban', { waitUntil: 'networkidle' });
    await step('Kanban : vrais totaux et suite d\'une colonne', async () => {
      const total = await page.getByText('640', { exact: true }).isVisible();
      await page.getByRole('button', { name: 'Afficher la suite (126)' }).click({ timeout: 4000 });
      await page.getByText('#77', { exact: true }).waitFor({ timeout: 4000 });
      return total && calls.some(c => c[0] === 'MORE' && c[1].includes('column=open') && c[1].includes('offset=2'));
    });
    await page.unroute(isMore);
    const panel = r => (r.request().method() === 'PATCH' ? calls.push(['PATCH', '/api/panels/1', '', r.request().postDataJSON()]) && json({ ...MOCK['/api/panels'][0], discord: { ok: false, reason: 'gone' } })(r) : r.fallback());
    await page.route('**/api/panels/1', panel);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/reglages/panels', { waitUntil: 'networkidle' });
    await step('réglages sur téléphone : la page d\'abord, le menu à la demande', async () => {
      const search = page.locator('#settings-menu input').first(), menu = page.getByRole('button', { name: 'Menu', exact: true });
      const hidden = !await search.isVisible(); await menu.click({ timeout: 4000 });
      const shown = await search.isVisible(); await menu.click({ timeout: 4000 });
      return hidden && shown && !await search.isVisible();
    });
    await step('panel sur téléphone : éditeur dans la largeur', async () => {
      await page.getByRole('main').getByRole('link', { name: 'Accueil' }).first().click({ timeout: 4000 }); // the panel, not the home page of the menu
      await page.getByLabel('Nom interne').waitFor({ timeout: 4000 });
      const box = await page.getByLabel('Nom interne').boundingBox(), label = await page.getByPlaceholder('Label du bouton').first().boundingBox();
      return box.width > 200 && label.width > 120 && box.x >= 0 && box.x + box.width <= 390;
    });
    await step('panel enregistré, message Discord disparu : dit', async () => {
      await page.getByLabel('Description').fill('Choisis ton sujet.');
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click({ timeout: 4000 });
      await page.getByText('son message n\'est plus sur Discord').first().waitFor({ timeout: 4000 });
      return sent('PATCH', '/api/panels/1')?.[3].buttons.map(b => b.id).join() === '1,2';
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.unroute('**/api/panels/1', panel); await page.unroute(API, record);
    state.me = me;
    if (wrong.length) failures.push(`[${theme}] grades, Kanban, panels, réglages sur téléphone : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} grades, Kanban, panels, réglages sur téléphone`);
  }

  // v14: a form of the catalogue — opened in the settings, then filled in step by step by the client
  if (theme === 'dark' && wants('catalogue')) {
    const ko = m => failures.push(`[${theme}] formulaire du catalogue : ${m}`);
    state.anonymous = false;
    await page.goto(base + '/reglages/catalogue', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: /Demander du matériel/ }).first().click();
    // v19.2: the form is one of the parts of the service, and one field opens at a time
    await page.getByRole('button', { name: /Ce qu'on lui demande/ }).click({ timeout: 4000 }).catch(() => ko('partie « Ce qu\'on lui demande » introuvable'));
    await page.getByRole('button', { name: /^Modèle souhaité/ }).click({ timeout: 4000 }).catch(() => ko('champ introuvable'));
    if (await page.getByLabel('Type du champ').count() !== 1) ko('plusieurs champs ouverts à la fois');
    await page.getByText('Afficher seulement si').first().waitFor({ timeout: 4000 }).catch(() => {});
    if (!await page.getByText('Afficher seulement si').first().isVisible().catch(() => false)) ko('conditions introuvables');
    if (!await page.getByText('Étape 1 sur 2').isVisible().catch(() => false)) ko('aperçu par étapes introuvable');
    await page.screenshot({ path: path.join(OUT, `${theme}-formulaire-editeur.png`) });
    await page.goto(base + '/espace/nouveau?guild=123456789012345678&service=1', { waitUntil: 'networkidle' });
    const next = page.getByRole('button', { name: 'Continuer' });
    if (await next.isEnabled()) ko('on peut continuer sans un champ obligatoire');
    if (await page.getByLabel('Modèle souhaité').count()) ko('champ sous condition montré trop tôt');
    await page.getByLabel('Portable').check();
    await page.getByLabel('Modèle souhaité').fill('ThinkPad');
    await page.addScriptTag({ content: AXE });
    const bad = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id));
    if (bad.length) ko(`accessibilité : ${bad.join(', ')}`);
    await next.click();
    if (!await page.getByText('Étape 2 sur 2').isVisible().catch(() => false)) ko('seconde étape introuvable');
    if (await page.getByRole('button', { name: 'Ouvrir le ticket' }).isEnabled()) ko('on peut envoyer sans la personne demandée');
    await page.getByLabel('Pour qui').selectOption({ label: 'Camille Martin' });
    const sent = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/tickets'));
    await page.getByRole('button', { name: 'Ouvrir le ticket' }).click();
    const body = (await sent).postDataJSON();
    if (body.serviceId !== 1 || body.catalog.kind !== 'Portable' || body.catalog.model !== 'ThinkPad' || body.catalog.who !== '4') ko(`réponses envoyées : ${JSON.stringify(body)}`);
    console.log(`${failures.some(f => f.includes('formulaire du catalogue')) ? 'FAIL' : 'PASS'}  ${theme} formulaire du catalogue`);
  }

  if (SOME.length) { await page.close(); return; }

  // v14: the home page of the clients is composed on the left and shown on the right; a request
  // chosen on the home page opens its own form
  if (theme === 'dark') {
    const ko = m => failures.push(`[${theme}] page d'accueil des clients : ${m}`);
    state.anonymous = false;
    await page.goto(base + '/reglages/accueil-clients', { waitUntil: 'networkidle' });
    const list = page.getByRole('list', { name: 'Blocs de la page' }).locator('> li'), preview = page.getByRole('region', { name: 'Aperçu' });
    const n = await list.count();
    await list.nth(1).getByRole('button', { name: 'Monter' }).click();
    if (!/Recherche/.test(await list.nth(0).innerText())) ko('la flèche ne déplace pas le bloc');
    await page.getByRole('button', { name: 'Ajouter un bloc' }).click();
    await page.getByRole('button', { name: 'Texte Une annonce' }).click();
    if (await list.count() !== n + 1) ko('bloc non ajouté');
    await list.nth(n).getByLabel('Titre').fill('Annonce du jour');
    if (!await preview.getByText('Annonce du jour').isVisible().catch(() => false)) ko('l\'aperçu ne suit pas la saisie');
    if (!await page.getByRole('button', { name: 'Enregistrer', exact: true }).isEnabled()) ko('impossible d\'enregistrer une modification');
    await page.goto(base + '/espace?guild=123456789012345678', { waitUntil: 'networkidle' });
    await page.getByRole('searchbox').fill('materiel');
    await page.getByRole('link', { name: /Demander du matériel/ }).first().click();
    await page.waitForURL(/service=1/).catch(() => ko('lien vers la demande'));
    await page.getByRole('button', { name: 'changer', exact: true }).waitFor({ timeout: 5000 }).catch(() => ko('formulaire non ouvert')); // the page has changed
    if (await page.getByText('Signaler une panne').count()) ko('la demande choisie n\'est pas ouverte directement');
    console.log(`${failures.some(f => f.includes('page d\'accueil des clients')) ? 'FAIL' : 'PASS'}  ${theme} page d'accueil des clients`);
  }


  // v14: the address of a form — open to all: filled without signing in; else straight to the member space
  if (theme === 'dark') {
    const ko = m => failures.push(`[${theme}] adresse de formulaire : ${m}`);
    state.anonymous = true;
    await page.goto(base + '/formulaire/123456789012345678/arrivee', { waitUntil: 'networkidle' });
    await page.getByLabel('Écran').check();
    await page.getByRole('button', { name: 'Continuer' }).click();
    const send = page.getByRole('button', { name: 'Envoyer la demande' });
    await page.getByLabel('Ta demande').fill('Elle arrive lundi.');
    if (await send.isEnabled()) ko('on peut envoyer sans adresse e-mail');
    await page.getByLabel('Adresse e-mail').fill('rh@example.com');
    await page.setInputFiles('input[type=file]', { name: 'devis.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
    await page.addScriptTag({ content: AXE });
    const bad = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id));
    if (bad.length) ko(`accessibilité : ${bad.join(', ')}`);
    const posted = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/form/123456789012345678/arrivee/tickets'));
    await send.click();
    const raw = (await posted).postDataBuffer()?.toString('utf8') || '';
    if (!raw.includes('{"kind":"Écran","quote":["devis.pdf"]}') || !raw.includes('["quote"]') || !raw.includes('filename="devis.pdf"') || !raw.includes('rh@example.com')) ko(`envoi : ${raw.slice(0, 600)}`);
    await page.getByText('Demande envoyée').waitFor({ timeout: 5000 }).catch(() => ko('aucune confirmation'));
    state.anonymous = false;
    await page.goto(base + '/formulaire/123456789012345678/interne', { waitUntil: 'networkidle' });
    await page.waitForURL(/espace\/nouveau\?guild=123456789012345678&service=1$/, { timeout: 5000 }).catch(() => ko('pas de renvoi vers l\'espace membre'));
    await page.getByRole('button', { name: 'changer', exact: true }).waitFor({ timeout: 5000 }).catch(() => ko('formulaire non ouvert après connexion'));
    // Signed in elsewhere (the link of the e-mail lands on /espace): back to the form, once
    await page.evaluate(() => localStorage.setItem('member-form', JSON.stringify({ guild: '123456789012345678', service: 1, at: Date.now() })));
    await page.goto(base + '/espace', { waitUntil: 'networkidle' });
    await page.waitForURL(/service=1$/, { timeout: 5000 }).catch(() => ko('formulaire oublié pendant la connexion'));
    await page.getByRole('button', { name: 'changer', exact: true }).waitFor({ timeout: 5000 }).catch(() => ko('formulaire non rouvert'));
    if (await page.evaluate(() => localStorage.getItem('member-form'))) ko('le retour au formulaire se répéterait');
    console.log(`${failures.some(f => f.includes('adresse de formulaire')) ? 'FAIL' : 'PASS'}  ${theme} adresse de formulaire`);
  }

  // Searching inside messages shows the matching excerpt
  if (theme === 'dark') {
    state.anonymous = false;
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Messages', exact: true }).click();
    await page.getByLabel('Rechercher dans les messages').fill('rembours');
    const found = await page.getByText('n’est pas arrivé').first().isVisible({ timeout: 3000 }).catch(() => false)
      || await page.getByText('n’est pas arrivé').first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
    if (!found) failures.push(`[${theme}] recherche dans les messages : extrait introuvable`);
    await page.screenshot({ path: path.join(OUT, `${theme}-search.png`) });
    await page.getByRole('button', { name: 'Sujets', exact: true }).click();
    console.log(`${found ? 'PASS' : 'FAIL'}  ${theme} recherche messages`);
  }

  // v13: the card of a call shows while it rings, goes when somebody else answers, and says nothing of a call already over
  if (theme === 'dark') {
    const { page: p2 } = await openPage(spec);
    await p2.addInitScript(() => { window.EventSource = class extends EventTarget { constructor() { super(); window.live = (type, d) => this.dispatchEvent(Object.assign(new Event(type), { data: JSON.stringify(d), lastEventId: '' })); } close() {} }; });
    const card = p2.getByRole('region', { name: 'Appels en cours' });
    const seen = async text => card.getByText(text, { exact: false }).first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
    const live = d => p2.evaluate(x => window.live('call', x), d);
    await p2.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await live({ id: 3, status: 'ringing', direction: 'in', agentId: null }); // the card says « missed »
    await live({ id: 4, status: 'ringing', direction: 'in', agentId: null });
    const rings = await seen('Paul Appelant'), over = await card.getByText('Léa Martin').count();
    await p2.screenshot({ path: path.join(OUT, `${theme}-appel-direct.png`) });
    // The card on a narrow screen, in a live region: a call is said without looking for it
    if (!await card.evaluate(e => ['polite', 'assertive'].includes(e.getAttribute('aria-live')))) failures.push(`[${theme}] fiche d'appel : non annoncée`);
    await p2.setViewportSize({ width: 320, height: 640 });
    await p2.waitForTimeout(150);
    await p2.screenshot({ path: path.join(OUT, `${theme}-appel-direct-320.png`) });
    const box = await card.boundingBox();
    if (!box || box.y < 0 || box.x < 0 || box.x + box.width > 320 || box.y + box.height > 640) failures.push(`[${theme}] fiche d'appel : sort de l'écran à 320 px ${JSON.stringify(box)}`);
    await adapted(p2, `[${theme}] fiche d'appel`);
    await p2.setViewportSize(spec.viewport);
    await live({ id: 4, status: 'answered', direction: 'in', agentId: '2' });
    await card.getByText('Paul Appelant').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
    const left = await card.getByText('Paul Appelant').count();
    // Opened by phone: the ticket says that a written answer reaches nobody
    await p2.route('**/api/tickets/1', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/tickets/1'], phoneCall: { phone: '+33611110004' } }) }));
    await p2.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const back = await p2.locator('a[href="tel:+33611110004"]').count();
    await p2.screenshot({ path: path.join(OUT, `${theme}-ticket-telephone.png`) });
    await axe(p2, `[${theme}] ticket ouvert par téléphone`);
    const ok = rings && !over && !left && back === 1;
    if (!ok) failures.push(`[${theme}] fiche d'appel : ${JSON.stringify({ rings, over, left, back })}`);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} fiche d'appel en direct`);
    await p2.close();
  }

  // v13: the banner of a test space, on every page, and nothing to compare from inside it
  if (theme === 'dark') {
    state.anonymous = false;
    await page.route('**/api/auth/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/auth/me'], testOf: '1' }) }));
    await page.goto(base + '/reglages/essai', { waitUntil: 'networkidle' });
    const banner = await page.getByRole('button', { name: 'Revenir à l\'espace réel et comparer' }).count();
    const inside = await page.getByText('Tu es dans l\'espace d\'essai.', { exact: false }).count();
    const apply = await page.getByRole('button', { name: /Appliquer à l'espace réel/ }).count();
    const ok = banner === 1 && inside === 1 && apply === 0;
    if (!ok) failures.push(`[${theme}] espace d'essai : bandeau ${banner}, message ${inside}, appliquer ${apply}`);
    await page.screenshot({ path: path.join(OUT, `${theme}-espace-essai.png`) });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} espace d'essai`);
    await page.unroute('**/api/auth/me');
  }

  // With and without a linked Discord server: the Discord features only show when there is one
  if (theme === 'dark') {
    state.anonymous = false;
    for (const discord of [true, false]) {
      const me = { ...MOCK['/api/auth/me'], discord };
      await page.route('**/api/auth/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }));
      await page.goto(base + '/settings', { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      // v10: the Discord pages are entries of Réglages, absent without a Discord server
      const panels = await page.locator('a[href="/reglages/panels"]').count();
      const salons = await page.locator('a[href="/reglages/salons"]').count();
      await page.goto(base + '/settings?tab=acces', { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      const roles = await page.getByText('Rôles d\'accès').count();
      await page.goto(base + '/settings?tab=tickets', { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      // v18.4: the time limit of a status is set on its page, reached from here
      await page.locator('main section > h2 > [aria-expanded="false"]').filter({ hasText: /^Statuts/ }).first().click({ timeout: SLOW }).catch(() => {}); // v22.0: one part open at a time
      await page.locator('a[href="/reglages/workflow?statut=open"]').click({ timeout: SLOW }).catch(() => {});
      const sla = await page.getByLabel(/^Délai dans ce statut/).waitFor({ timeout: SLOW }).then(() => 1, () => 0);
      await page.goto(base + '/panels', { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      const notice = new URL(page.url()).pathname === '/reglages/panels' ? 0 : 1; // without Discord: led elsewhere
      const ok = discord ? panels > 0 && salons > 0 && roles > 0 && sla > 0 && notice === 0 : panels === 0 && salons === 0 && roles === 0 && sla > 0 && notice > 0;
      if (!ok) failures.push(`[${theme}] ${discord ? 'avec' : 'sans'} Discord : panels ${panels}, onglet Salons ${salons}, rôles d'accès ${roles}, délais ${sla}, page Discord ${notice}`);
      await page.screenshot({ path: path.join(OUT, `${theme}-${discord ? 'avec' : 'sans'}-discord.png`) });
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} espace ${discord ? 'relié à Discord' : 'sans Discord'}`);
      await page.unroute('**/api/auth/me');
    }
  }

  // Sign-in: the owner of the instance gets the server list, anyone else with a single server goes
  // straight to its dashboard
  if (theme === 'dark') {
    state.anonymous = false;
    const one = [{ id: '1', name: 'Sunset FA', icon: null, iconUrl: null, status: 'active' }];
    for (const owner of [false, true]) {
      let selected = false;
      const me = { ...MOCK['/api/auth/me'], guildId: null, isOwner: owner };
      await page.route('**/api/auth/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }));
      await page.route('**/api/auth/guilds', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(owner ? [...one, { id: '2', name: 'Autre serveur', icon: null, status: 'not_added' }] : one) }));
      await page.route('**/api/auth/select-guild', r => { selected = true; me.guildId = '1'; r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
      await page.goto(base + '/select-guild', { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const listed = await page.getByText('Mes espaces').first().isVisible().catch(() => false);
      const ok = owner ? listed && !selected && await page.getByText('Inviter le bot').first().isVisible().catch(() => false) : selected && !page.url().includes('/select-guild');
      if (!ok) failures.push(`[${theme}] choix du serveur (${owner ? 'propriétaire : liste attendue' : 'utilisateur : connexion directe attendue'}) — url ${page.url()}, liste ${listed}, sélection ${selected}`);
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} choix du serveur ${owner ? 'propriétaire (liste)' : 'utilisateur (direct)'}`);
      await page.unroute('**/api/auth/me'); await page.unroute('**/api/auth/guilds'); await page.unroute('**/api/auth/select-guild');
    }
  }

  // /demo opens the demonstration straight away (link from the docs site)
  if (theme === 'dark') {
    state.anonymous = false;
    let started = false;
    await page.route('**/api/demo/start', r => { started = true; r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await page.goto(base + '/demo', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const ok = started && new URL(page.url()).pathname === '/';
    if (!ok) failures.push(`[${theme}] /demo : démonstration non ouverte (${page.url()})`);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} /demo ouvre la démonstration`);
    await page.unroute('**/api/demo/start');
    state.expect403 = true;
    await page.route('**/api/demo/start', r => r.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"La démonstration est désactivée"}' }));
    await page.goto(base + '/demo', { waitUntil: 'networkidle' });
    const off = await page.getByText('La démonstration est désactivée').isVisible().catch(() => false);
    if (!off) failures.push(`[${theme}] /demo désactivée : message absent`);
    console.log(`${off ? 'PASS' : 'FAIL'}  ${theme} /demo désactivée`);
    await page.unroute('**/api/demo/start');
    state.expect403 = false;
  }

  // A reply typed on a ticket is still there after leaving the page
  if (theme === 'dark') {
    state.anonymous = false;
    const DRAFT = 'Brouillon de test 42';
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    await page.locator('textarea').first().fill(DRAFT);
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const kept = await page.locator('textarea').first().inputValue().catch(() => '');
    if (kept !== DRAFT) failures.push(`[${theme}] brouillon perdu (« ${kept} »)`);
    console.log(`${kept === DRAFT ? 'PASS' : 'FAIL'}  ${theme} brouillon`);
  }

  // v12.1: the ticket in tabs (kept in the address), and the groups of its right column fold
  if (theme === 'dark') {
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Liens' }).click({ timeout: 4000 }).catch(() => {});
    const linked = await page.getByText('Passerelle VPN saturée').first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false) && /onglet=liens/.test(page.url());
    await page.getByRole('tab', { name: 'Liens' }).press('Home').catch(() => {});
    const back = await page.getByRole('tabpanel', { name: 'Conversation' }).waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false) && await page.getByRole('tab', { name: 'Conversation' }).getAttribute('aria-selected').catch(() => null) === 'true' && !/onglet=/.test(page.url());
    const group = page.getByRole('button', { name: 'Propriétés', exact: true });
    await group.click({ timeout: 4000 }).catch(() => {});
    const folded = await group.getAttribute('aria-expanded').catch(() => null) === 'false' && !(await page.getByText('Forcer la priorité').first().isVisible().catch(() => true));
    await group.click().catch(() => {});
    const tabsOk = linked && back && folded;
    if (!tabsOk) { failures.push(`[${theme}] fiche ticket : onglets et groupes ${JSON.stringify({ linked, back, folded })}`); await page.screenshot({ path: path.join(OUT, 'echec-onglets-ticket.png') }); }
    console.log(`${tabsOk ? 'PASS' : 'FAIL'}  ${theme} fiche ticket : onglets et groupes repliables`);
  }

  // v12.2: the ticket fits the screen (reply box visible without scrolling), the tab bar is always shown,
  // « + » finds a ticket and opens it side by side, a window closes; message colours come from the profile or the space
  if (theme === 'dark') {
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const bar = page.getByRole('navigation', { name: 'Onglets de tickets' });
    const barShown = await bar.isVisible().catch(() => false) && await bar.getByRole('link').count().catch(() => 0) >= 1;
    const box = await page.locator('textarea').first().boundingBox().catch(() => null);
    const fits = !!box && box.y >= 0 && box.y + box.height <= 900 && await page.evaluate(() => window.scrollY === 0 && document.querySelector('main').scrollTop === 0);
    await bar.getByRole('button', { name: 'Ouvrir un ticket' }).click({ timeout: 4000 }).catch(() => {});
    await page.getByPlaceholder('N°, sujet ou demandeur…').fill('8').catch(() => {});
    await page.getByRole('button', { name: 'Ouvrir #8 à côté' }).click({ timeout: 4000 }).catch(() => {});
    const two = await page.locator('section[data-pane]').nth(1).waitFor({ timeout: 4000 }).then(() => true).catch(() => false)
      && await page.locator('section[data-pane]').count() === 2 && /avec=8/.test(page.url());
    await page.getByRole('region', { name: 'Ticket #8' }).getByRole('button', { name: 'Fermer la fenêtre' }).click({ timeout: 4000 }).catch(() => {});
    const closed = await page.waitForFunction(() => document.querySelectorAll('section[data-pane]').length === 0, null, { timeout: 4000 }).then(() => true).catch(() => false) && !/avec=/.test(page.url());
    await page.route('**/api/tickets/1', r => r.request().method() !== 'GET' ? r.fallback() : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/tickets/1'], messageColors: { reply: 'violet', note: 'rose' } }) }));
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const imposed = await page.locator('.bg-violet-500\\/8, .bg-rose-500\\/8').first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    await page.unroute('**/api/tickets/1');
    let saved = null;
    await page.route('**/api/profile/prefs', r => { if (r.request().method() === 'PUT') saved = r.request().postDataJSON(); r.fallback(); });
    await page.goto(base + '/reglages/profil?partie=affichage', { waitUntil: 'networkidle' });
    await page.getByRole('radiogroup', { name: 'Notes internes' }).getByRole('radio', { name: 'Bleu ciel' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    const picked = saved?.display?.messageColors?.note === 'sky';
    await page.unroute('**/api/profile/prefs');
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    const ok = barShown && fits && two && closed && imposed && picked;
    if (!ok) { failures.push(`[${theme}] fiche ticket : fenêtres et couleurs ${JSON.stringify({ barShown, fits, two, closed, imposed, picked })}`); await page.screenshot({ path: path.join(OUT, 'echec-fenetres.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} fiche ticket : tient dans l'écran, onglets, fenêtres côte à côte, couleurs des messages`);
  }

  // v12.2: the comfort of the ticket view — tab state, badge and preview, day and « new messages » lines,
  // « Ticket suivant », a reply box that grows, « Envoyer et fermer », saved layouts, compact density
  if (theme === 'dark') {
    // Seen 20 minutes before the hour of the fixtures: the messages keep their dates, however long the pass takes
    await page.addInitScript(at => { if (!sessionStorage.getItem('vu-confort')) { sessionStorage.setItem('vu-confort', '1'); localStorage.setItem('ticket_seen_1', at); localStorage.removeItem('ticket_seen_8'); } }, String(now - 20 * 60000));
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    // the status badge says « Ouvert », not the raw « open »
    const badge = await page.getByRole('status').filter({ hasText: /^Ouvert$/ }).count() > 0 && await page.getByRole('status').filter({ hasText: /^open$/ }).count() === 0;
    const tab8 = page.getByRole('navigation', { name: 'Onglets de tickets' }).getByRole('link').filter({ hasText: '#8' });
    const tabText = await tab8.innerText().catch(() => '') + await tab8.textContent().catch(() => '');
    const signals = /SLA dépassé/.test(tabText) && /Nouveau message/.test(tabText);
    await tab8.hover().catch(() => {});
    const preview = await page.getByRole('tooltip').getByText('Toujours pas accès au partage Compta').waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    await page.keyboard.press('Escape');
    const gone = await page.getByRole('tooltip').waitFor({ state: 'detached', timeout: 3000 }).then(() => true).catch(() => false);
    await page.mouse.move(700, 600);
    const conv = await page.getByRole('tabpanel', { name: 'Conversation' }).innerText().catch(() => '');
    const lines = /Aujourd'hui|Hier/.test(conv) && /Nouveaux messages/.test(conv);
    const box = page.locator('textarea').first();
    const h0 = (await box.boundingBox().catch(() => null))?.height || 0;
    await box.fill(Array.from({ length: 9 }, (_, i) => `Ligne ${i + 1}`).join('\n')).catch(() => {});
    const h1 = (await box.boundingBox().catch(() => null))?.height || 0;
    const grows = h1 > h0 + 40;
    const calls = [];
    await page.route('**/api/tickets/1/reply', r => { calls.push('reply'); r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":99}' }); });
    await page.route('**/api/tickets/1/status', r => { calls.push(`status:${r.request().postDataJSON()?.status}`); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await page.getByRole('button', { name: 'Envoyer et fermer' }).click({ timeout: 4000 }).catch(() => {});
    await page.getByRole('button', { name: 'Confirmer' }).click({ timeout: 2000 }).catch(() => {}); // a procedure step is left
    await page.waitForTimeout(500);
    const sendClose = calls.join() === 'reply,status:closed';
    await page.unroute('**/api/tickets/1/reply'); await page.unroute('**/api/tickets/1/status');
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    let layouts = null;
    await page.route('**/api/profile/ui-prefs', r => { if (r.request().method() === 'PUT' && r.request().postDataJSON()?.ticketLayouts) layouts = r.request().postDataJSON().ticketLayouts; r.fallback(); });
    await page.getByRole('button', { name: 'Dispositions' }).click({ timeout: 4000 }).catch(() => {});
    await page.getByRole('textbox', { name: 'Nom de la disposition' }).fill('Matin').catch(() => {});
    await page.getByRole('button', { name: 'Enregistrer celle-ci' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    const saved = JSON.stringify(layouts) === '[{"name":"Matin","ids":[1]}]';
    await page.unroute('**/api/profile/ui-prefs');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ticket suivant' }).click({ timeout: 4000 }).catch(() => {});
    const next = await page.waitForURL(/\/tickets\/2\b/, { timeout: 4000 }).then(() => true).catch(() => false);
    await page.route('**/api/profile/prefs', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().method() === 'GET' ? { splitView: false, tourDone: 'v99', uiSkin: null, display: { density: 'compact' } } : { ok: true }) }));
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const compact = await page.locator('[data-density="compact"]').count().catch(() => 0) === 1;
    await page.unroute('**/api/profile/prefs');
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    const ok = badge && signals && preview && gone && lines && grows && sendClose && saved && next && compact;
    if (!ok) { failures.push(`[${theme}] fiche ticket : confort ${JSON.stringify({ badge, signals, preview, gone, lines, grows: [h0, h1], sendClose: calls, saved: layouts, next, compact })}`); await page.screenshot({ path: path.join(OUT, 'echec-confort.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} fiche ticket : état des onglets, aperçu, repères, ticket suivant, envoyer et fermer, dispositions, densité`);
  }

  // On a phone the right column of a ticket is a drawer behind « Infos »: the AI summary and the secrets are there
  if (mobile) {
    state.anonymous = false;
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Infos du ticket' }).click({ timeout: 4000 }).catch(() => {});
    const inDrawer = [];
    for (const text of ['Résumer le ticket', 'Mot de passe du routeur']) {
      if (await page.getByText(text, { exact: false }).locator('visible=true').first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false)) inDrawer.push(text);
    }
    const ok = inDrawer.length === 2;
    if (!ok) { failures.push(`[${theme}] fiche ticket sur téléphone : volet Infos ${JSON.stringify(inDrawer)}`); await page.screenshot({ path: path.join(OUT, 'echec-volet-infos.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} fiche ticket sur téléphone : résumé IA et secrets dans le volet Infos`);
  }

  // v12.2: on a phone the reply box starts folded (the conversation keeps the room), opens with « Répondre »
  // and folds back with « Réduire »; the header actions keep their names for screen readers
  if (theme === 'dark') {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const folded = !(await page.locator('textarea').first().isVisible().catch(() => false));
    const named = await page.getByRole('button', { name: 'Fermer le ticket' }).count() > 0;
    await page.getByRole('button', { name: 'Répondre', exact: true }).last().click({ timeout: 4000 }).catch(() => {});
    const opened = await page.locator('textarea').first().isVisible().catch(() => false);
    await page.getByRole('button', { name: 'Réduire' }).click({ timeout: 4000 }).catch(() => {});
    const refolded = !(await page.locator('textarea').first().isVisible().catch(() => false));
    await page.setViewportSize({ width: 1440, height: 900 });
    const ok = folded && named && opened && refolded;
    if (!ok) { failures.push(`[${theme}] fiche ticket sur téléphone ${JSON.stringify({ folded, named, opened, refolded })}`); await page.screenshot({ path: path.join(OUT, 'echec-telephone.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} fiche ticket sur téléphone : réponse repliée, ouverte, repliée`);
  }

  // v12.3: the visual editor writes Markdown, a reply can be called back for a few seconds; the ticket list
  // sorts by several columns, resizes with the keyboard and says when it corrected a word
  if (theme === 'dark') {
    const prefs = display => r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().method() === 'GET' ? { splitView: false, tourDone: 'v99', uiSkin: null, display } : { ok: true }) });
    await page.evaluate(() => { localStorage.removeItem('displayPrefs'); for (const k of Object.keys(localStorage)) if (/draft/i.test(k)) localStorage.removeItem(k); });
    await page.route('**/api/profile/prefs', prefs({ editor: 'visual', undoSend: 30 }));
    const replies = [];
    await page.route('**/api/tickets/1/reply', r => { replies.push(r.request().postDataJSON().content); r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":99}' }); });
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const ed = page.getByRole('textbox', { name: 'Répondre au demandeur' });
    await ed.click({ timeout: 5000 }).catch(() => {});
    await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
    await page.keyboard.type('Bonjour ');
    await page.keyboard.press('Control+B'); await page.keyboard.type('important'); await page.keyboard.press('Control+B');
    const bold = await ed.locator('strong').innerText().catch(() => '') === 'important' && await ed.locator('strong').evaluate(e => Number(getComputedStyle(e).fontWeight) >= 600).catch(() => false);
    await page.keyboard.press('Control+Enter');
    const waiting = await page.locator('[data-undo-send]').waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    if (waiting) await page.screenshot({ path: path.join(OUT, 'annuler-envoi.png') });
    await page.getByRole('button', { name: 'Annuler l\'envoi' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(200);
    const undone = replies.length === 0 && /Bonjour important/.test(await ed.innerText().catch(() => ''));
    await ed.click().catch(() => {});
    await page.keyboard.press('Control+Enter');
    await page.getByRole('button', { name: 'Envoyer maintenant' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(400);
    const sent = replies.join('|') === 'Bonjour **important**' && !/Bonjour/.test(await ed.innerText().catch(() => 'Bonjour'));
    await page.unroute('**/api/tickets/1/reply'); await page.unroute('**/api/profile/prefs');
    const okEd = bold && waiting && undone && sent;
    if (!okEd) { failures.push(`[${theme}] éditeur visuel et annulation d'envoi ${JSON.stringify({ bold, waiting, undone, sent, replies })}`); await page.screenshot({ path: path.join(OUT, 'echec-editeur-visuel.png') }); }
    console.log(`${okEd ? 'PASS' : 'FAIL'}  ${theme} éditeur visuel, annulation d'envoi`);

    const sorts = [], puts = [];
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    await page.route('**/api/profile/prefs', r => { if (r.request().method() === 'PUT') puts.push(r.request().postDataJSON().display); return prefs({ density: 'comfortable' })(r); });
    const isList = u => u.pathname === '/api/tickets';
    await page.route(isList, r => { sorts.push(new URL(r.request().url()).searchParams.get('sort')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/tickets'], corrected: 'imprimante' }) }); });
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    const corrected = await page.getByText('Résultats pour « imprimante »').isVisible().catch(() => false);
    const head = c => page.locator(`th[data-col="${c}"]`);
    await head('subject').getByRole('button').click({ timeout: 4000 }).catch(() => {});
    await head('priority').getByRole('button').click({ modifiers: ['Shift'], timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(500);
    const sorted = sorts.includes('subject:asc') && sorts.at(-1) === 'subject:asc,priority:desc' && await head('priority').getAttribute('aria-sort').catch(() => null) === 'descending';
    const w0 = (await head('subject').boundingBox().catch(() => null))?.width || 0;
    await page.getByRole('separator', { name: 'Largeur de la colonne Sujet' }).focus().catch(() => {});
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    const w1 = (await head('subject').boundingBox().catch(() => null))?.width || 0;
    const resized = w1 > w0 + 30 && puts.some(d => d?.colWidths?.subject >= Math.round(w0) + 38);
    await page.screenshot({ path: path.join(OUT, 'liste-triee.png') });
    await page.unroute(isList); await page.unroute('**/api/profile/prefs');
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    const okList = corrected && sorted && resized;
    if (!okList) { failures.push(`[${theme}] liste : tri, largeurs, correction ${JSON.stringify({ corrected, sorted, sorts, resized, w0, w1, puts })}`); await page.screenshot({ path: path.join(OUT, 'echec-liste-tri.png') }); }
    console.log(`${okList ? 'PASS' : 'FAIL'}  ${theme} liste : tri sur plusieurs colonnes, largeur au clavier, recherche corrigée`);
  }

  // v12 (ROADMAP 3.6): the account's display preferences (date order, panel width) apply; the panel resizes with the keyboard
  if (theme === 'dark') {
    const display = { dateFormat: 'ymd', clock: '24h', panels: { ticketSide: 400 } };
    await page.route('**/api/profile/prefs', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().method() === 'GET' ? { splitView: false, tourDone: 'v99', uiSkin: null, display } : { ok: true }) }));
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const bar = page.getByRole('separator', { name: 'Largeur du panneau du ticket' });
    const before = await bar.getAttribute('aria-valuenow', { timeout: 4000 }).catch(() => null);
    await bar.focus().catch(() => {});
    await page.keyboard.press('ArrowLeft');
    const after = await bar.getAttribute('aria-valuenow').catch(() => null);
    const iso = /\b20\d\d-\d\d-\d\d \d\d:\d\d\b/.test(await page.locator('main').innerText().catch(() => ''));
    const ok = before === '400' && after === '416' && iso;
    if (!ok) { failures.push(`[${theme}] préférences d'affichage : panneau ${before} → ${after}, date année-mois-jour ${iso}`); await page.screenshot({ path: path.join(OUT, 'echec-preferences.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} préférences d'affichage (format des dates, panneau redimensionnable)`);
    await page.unroute('**/api/profile/prefs');
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
  }

  // v15.1: the shared list (search, filter, order, columns, several rows at once), the shared record
  // page (one value sent at a time) and the ticket list (chips, a value changed from the row)
  if (theme === 'dark') {
    state.anonymous = false;
    const wrong = [], calls = [];
    const step = async (name, fn) => { try { if (await fn() === false) wrong.push(name); } catch (e) { wrong.push(`${name} (${e.message.split('\n')[0]})`); } };
    const patches = async r => { if (r.request().method() !== 'PATCH') return r.fallback(); calls.push([new URL(r.request().url()).pathname, r.request().postDataJSON()]); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ organizations: MOCK['/api/organizations'] }) }); };
    await page.route(API, patches);
    const rows = page.locator('tbody tr'), chip = id => page.locator(`[data-filter="${id}"]`);
    const has = (path, body) => calls.some(([p, b]) => p === path && JSON.stringify(b) === JSON.stringify(body));
    const press = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).first().click({ timeout: 4000 });
    await page.goto(base + '/problemes', { waitUntil: 'networkidle' });
    await step('trois problèmes, les ouverts d\'abord', async () => await rows.count() === 3 && (await rows.first().innerText()).includes('Impression bloquée'));
    await step('recherche sans accent', async () => { await page.getByLabel('Chercher un problème').fill('saturee'); await page.waitForTimeout(400); return await rows.count() === 1; });
    await step('filtre', async () => { await page.getByLabel('Chercher un problème').fill(''); await press('Filtrer'); await press('Statut', { }); await page.getByRole('dialog').getByRole('button', { name: 'Fermé', exact: true }).click({ timeout: 4000 }); await page.waitForTimeout(300); return await rows.count() === 1 && await chip('statut').innerText().then(t => t.includes('Fermé')) && page.url().includes('statut=closed'); });
    await step('filtre gardé au rechargement', async () => { await page.reload({ waitUntil: 'networkidle' }); return await rows.count() === 1 && await chip('statut').isVisible(); });
    await step('filtre retiré', async () => { await press('Retirer le filtre Statut'); await page.waitForTimeout(300); return await rows.count() === 3; });
    await step('tri', async () => { const h = page.getByRole('columnheader', { name: 'Problème' }); await h.getByRole('button').click(); await page.waitForTimeout(300); return await h.getAttribute('aria-sort') === 'ascending' && (await rows.first().innerText()).includes('Ancien certificat'); });
    await step('modification de deux lignes', async () => { await page.getByRole('checkbox', { name: /^Sélectionner/ }).nth(0).check(); await page.getByRole('checkbox', { name: /^Sélectionner/ }).nth(1).check(); await page.getByLabel('Changer le statut').selectOption('closed'); await page.waitForTimeout(600); return calls.filter(([, b]) => b.status === 'closed').length === 2; });
    const partly = r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/problems/1'], status: 'resolved', result: { ok: true, resolved: 1, skipped: 2 } }) });
    await page.route('**/api/problems/1/resolve', partly);
    await page.goto(base + '/problemes/1', { waitUntil: 'networkidle' });
    await step('résolution : les tickets qui n\'ont pas reçu la solution sont dits', async () => { await press('Résoudre'); await page.getByLabel('Solution du problème').fill('Licence étendue'); await page.locator('#onglet-contenu').getByRole('button', { name: 'Résoudre', exact: true }).click({ timeout: 4000 }); await page.getByText('Solution non envoyée sur 2 ticket(s)').waitFor({ timeout: 3000 }); });
    await page.unroute('**/api/problems/1/resolve', partly);
    calls.length = 0;
    await page.goto(base + '/organisations/1', { waitUntil: 'networkidle' });
    await step('une seule propriété envoyée', async () => { await page.getByLabel('Horaires', { exact: true }).selectOption(''); await page.waitForTimeout(400); return has('/api/organizations/1', { calendarId: null }); });
    calls.length = 0;
    // Without the priority matrix (with it, the priority is computed and the row only shows it)
    const plain = r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...MOCK['/api/tickets'], priorityMatrix: null }) });
    const isTickets = u => u.pathname === '/api/tickets';
    await page.route(isTickets, plain);
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await step('statut en pastille', async () => (await chip('status').innerText()).includes('Ouvert'));
    await step('vue « Non attribués » : son filtre est visible', async () => { await page.getByRole('button', { name: /^Non attribués/ }).click(); return chip('claimed').isVisible(); });
    await step('priorité depuis la ligne', async () => { await page.getByLabel('Priorité du ticket #1', { exact: true }).selectOption('urgent', { timeout: 4000 }); await page.waitForTimeout(400); return has('/api/tickets/1/priority', { priority: 'urgent', expected: 'normal' }); });
    await page.unroute(isTickets, plain);
    await page.unroute(API, patches);
    if (wrong.length) failures.push(`[${theme}] listes et fiches : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} listes et fiches`);
  }

  // v15.2: a list handled one ticket after the other, the signs « :: » and « ?? » in both editors, the
  // requester's other tickets read in place, the home page's lines
  if (theme === 'dark') {
    state.anonymous = false;
    const wrong = [], sent = [];
    const step = async (name, fn) => { try { if (await fn() === false) wrong.push(name); } catch (e) { wrong.push(`${name} (${e.message.split('\n')[0]})`); } };
    const bar = page.getByRole('region', { name: 'Traitement à la suite' });
    // The page has moved, and shows that ticket
    const at = n => page.waitForURL(new RegExp(`/tickets/${n}$`), { timeout: 4000 }).then(() => page.getByRole('heading', { name: { 2: 'Facture introuvable', 8: 'Accès au partage' }[n] }).first().waitFor({ timeout: 4000 })).then(() => true, () => false);
    const seen = l => l.waitFor({ timeout: 4000 }).then(() => true, () => false);
    const answers = async r => { sent.push(new URL(r.request().url()).pathname); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":99,"ok":true}' }); };
    await page.route(u => /\/tickets\/\d+\/(reply|status)$/.test(u.pathname), answers);
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Hors délai/ }).click();
    await page.getByRole('button', { name: 'Traiter à la suite', exact: true }).click();
    await step('le ticket ouvert par un collègue est passé, et c\'est dit', async () => await at(2) && await seen(page.getByText('#1 passé : ouvert par Collègue')));
    await step('position et nom de la liste', async () => (await bar.innerText()).includes('2 sur 3') && (await bar.innerText()).includes('Hors délai'));
    await step('un autre ticket : en pause, puis reprise', async () => { await page.getByRole('navigation', { name: 'Onglets de tickets' }).getByRole('link').filter({ hasText: '#8' }).click(); if (!await seen(bar.getByText('en pause'))) return false; await bar.getByRole('button', { name: 'Reprendre au ticket #2' }).click(); return at(2); });
    await step('réponse envoyée : ticket suivant', async () => { await page.locator('textarea').first().fill('Voici la facture.'); await page.locator('textarea').first().press('Control+Enter'); if (await at(8) && sent.join() === '/api/tickets/2/reply' && await seen(bar.getByText('3 sur 3'))) return true; throw new Error(`${page.url()} ${sent.join()} ${await bar.innerText()}`); });
    await step('gardé au rechargement', async () => { await page.reload({ waitUntil: 'networkidle' }); return bar.getByText('3 sur 3').isVisible(); });
    await step('retour au précédent', async () => { await bar.getByRole('button', { name: 'Précédent' }).click(); return await at(2) && await seen(bar.getByRole('button', { name: 'Suivant', exact: true })); });
    await step('touche . : le suivant de la liste', async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('.'); return at(8); });
    await step('suivant automatique coupé : on reste', async () => { await bar.getByLabel('Suivant automatique').uncheck(); await page.getByRole('button', { name: /^(Fermer le ticket)$/ }).first().click(); await page.getByRole('button', { name: 'Confirmer' }).click({ timeout: 4000 }); await page.waitForTimeout(500); return page.url().endsWith('/tickets/8') && sent.at(-1) === '/api/tickets/8/status' && await bar.getByRole('button', { name: 'Suivant', exact: true }).isVisible(); });
    await step('fin de liste : le compte', async () => { await bar.getByLabel('Suivant automatique').check(); await bar.getByRole('button', { name: 'Suivant', exact: true }).click(); return await seen(bar.getByText('2 traité(s), 1 passé(s)')) && await bar.getByRole('button', { name: 'Reprendre les 1 passé(s)' }).isVisible(); });
    await page.screenshot({ path: path.join(OUT, 'suite-fin.png') });
    await step('retour à la même vue', async () => { await bar.getByRole('button', { name: 'Revenir à la liste' }).click(); await page.waitForURL(/\/tickets$/, { timeout: 4000 }); return await seen(page.locator('[data-filter="sla"]')) && await bar.count() === 0; });
    // « :: » and « ?? », in the text area then in the visual editor
    const list = page.getByRole('listbox', { name: /à insérer$/ });
    for (const visual of [false, true]) {
      const name = visual ? 'éditeur visuel' : 'éditeur simple';
      if (visual) await page.route('**/api/profile/prefs', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ splitView: false, tourDone: 'v99', uiSkin: null, display: { editor: 'visual', undoSend: 0 } }) }));
      await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft|displayPrefs/.test(k)) localStorage.removeItem(k); });
      await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
      const box = page.getByRole('textbox', { name: 'Répondre au demandeur' });
      const text = () => (visual ? box.innerText() : box.inputValue());
      await box.click({ timeout: 4000 }).catch(() => wrong.push(`${name} : zone absente`));
      await step(`${name} : « :: » filtre les modèles`, async () => { await page.keyboard.type('Merci. ::rembour'); return await seen(list) && await list.getByRole('option').count() === 1 && await box.getAttribute('aria-activedescendant') === await list.getByRole('option').first().getAttribute('id'); });
      if (visual) await page.screenshot({ path: path.join(OUT, 'inserer-modele.png') });
      await axe(page, `[${theme}] ${name}, liste des modèles`);
      await step(`${name} : Échap ferme sans quitter`, async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); return await list.count() === 0 && (await text()).includes('::rembour') && page.url().endsWith('/tickets/1'); });
      await step(`${name} : Entrée insère à la place des signes`, async () => { for (let i = 0; i < 9; i++) await page.keyboard.press('Backspace'); await page.keyboard.type('::rem'); if (!await seen(list)) return false; await page.keyboard.press('Enter'); await page.waitForTimeout(200); const t = (await text()).trim(); if (t !== 'Merci. Bonjour membre1') throw new Error(t); });
      await step(`${name} : « ?? » propose les articles`, async () => { await page.keyboard.press('Enter'); await page.keyboard.type('??'); if (!await seen(list) || await list.getByRole('option').count() !== 2) return false; await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); return visual ? await box.locator('a[href="https://ticket.example/aide/123456789012345678/3"]').count() === 1 : (await text()).endsWith('[Comment suivre ma livraison ?](https://ticket.example/aide/123456789012345678/3)'); });
      await step(`${name} : « quoi ?? » reste une ponctuation`, async () => { await page.keyboard.type(' Pourquoi ??'); await seen(list); const chosen = await list.locator('[aria-selected="true"]').count(); await page.keyboard.press('Enter'); await page.waitForTimeout(150); return chosen === 0 && (await text()).includes('Pourquoi ??') && await list.count() === 0; });
      if (visual) await page.unroute('**/api/profile/prefs');
    }
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft|displayPrefs/.test(k)) localStorage.removeItem(k); });
    // The requester's other tickets
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    const others = page.locator('[data-requester-tickets]');
    await step('tickets du demandeur : lus sur place', async () => { await others.getByRole('button', { name: /Facture introuvable/ }).click(); return await seen(others.getByText('Je ne trouve plus la facture de novembre.')) && page.url().endsWith('/tickets/1'); });
    await others.scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: path.join(OUT, 'demandeur.png') });
    await step('tickets du demandeur : ouvrir à côté', async () => { await others.getByRole('button', { name: 'Ouvrir à côté' }).click(); await page.waitForURL(/\/tickets\/1\?avec=2$/, { timeout: 4000 }); return true; });
    // The home page
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const free = page.locator('[data-todo="unassigned"]');
    await step('accueil : à faire avant les chiffres de l\'espace', async () => { const [a, b] = await Promise.all(['À faire maintenant', 'Chiffres de l\'espace'].map(n => page.getByRole('heading', { name: n, exact: true }).boundingBox())); return a.y < b.y && await page.locator('[data-todo]').count() === 6; });
    await step('accueil : le reste d\'un groupe', async () => { if (await free.getByRole('listitem').count() !== 5) return false; await free.getByRole('button', { name: 'Afficher 2 de plus' }).click(); return await free.getByRole('listitem').count() === 7; });
    await step('accueil : une ligne mène au changement à valider', async () => { await page.getByRole('link', { name: /Migration de la base/ }).click(); await page.waitForURL(/\/changements\/1$/, { timeout: 4000 }); return true; });
    await page.unroute(u => /\/tickets\/\d+\/(reply|status)$/.test(u.pathname), answers);
    if (wrong.length) { failures.push(`[${theme}] traiter : ${wrong.join(' ; ')}`); await page.screenshot({ path: path.join(OUT, 'echec-traiter.png') }); }
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} traiter : à la suite, :: et ??, demandeur, à faire maintenant`);
  }

  // v16.0: rules (state, draft, try-out), SLA table, one period for the analytics, planning by day and
  // month, identity asked again before a sensitive setting
  if (theme === 'dark') {
    state.anonymous = false; state.me = null;
    const calls = [], wrong = [];
    const record = r => { const q = r.request(), u = new URL(q.url()); calls.push([q.method(), u.pathname, u.search, q.postDataJSON()]); return r.fallback(); };
    await page.route(API, record);
    page.on('dialog', d => d.accept());
    const step = async (what, fn) => { calls.length = 0; if (!await fn().catch(() => false)) { wrong.push(what); await page.screenshot({ path: path.join(OUT, `echec-v16-${wrong.length}.png`) }).catch(() => {}); } };
    const go = p => page.goto(base + p, { waitUntil: 'networkidle' });
    const press = name => page.getByRole('button', { name, exact: true }).locator('visible=true').first().click({ timeout: 4000 });
    const sent = (method, p) => calls.find(c => c[0] === method && c[1] === p);
    await go('/reglages/regles');
    await step('règle désactivée depuis la liste', async () => { await page.getByRole('switch', { name: 'Activer « Clients VIP »' }).click({ timeout: 4000 }); await page.waitForTimeout(300); return sent('PATCH', '/api/rules/1')?.[3].active === false; });
    await step('règle en phrase, échecs et dernier passage', async () => { const t = await page.getByRole('list', { name: 'Règles, dans l\'ordre où elles s\'appliquent' }).innerText(); return /Quand[\s\S]*Si[\s\S]*Alors/.test(t) && t.includes('2 échec(s)') && t.includes('Dernier passage'); });
    await step('règle ouverte sur sa page', async () => { await page.getByRole('link', { name: 'Clients VIP' }).first().click({ timeout: 4000 }); await page.waitForTimeout(500); return new URL(page.url()).pathname === '/reglages/regles/1'; });
    await step('brouillon enregistré à côté de la règle active', async () => { await page.getByLabel('Nom de la règle').fill('Clients VIP 2'); await press('Enregistrer le brouillon'); await page.waitForTimeout(400); return sent('PUT', '/api/rules/1/draft')?.[3].name === 'Clients VIP 2' && !sent('PUT', '/api/rules/1'); });
    await go('/reglages/regles/2');
    await step('brouillon publié', async () => { await press('Publier'); await page.waitForTimeout(400); const b = sent('PUT', '/api/rules/2')?.[3]; return b?.active === true && b.timer.minutes === 1440; });
    await go('/reglages/objectifs-sla');
    await step('délais par priorité : une ligne ajoutée, les autres intactes', async () => { await page.getByLabel('Basse — Résolution : heures').fill('72'); await press('Enregistrer le tableau'); await page.waitForTimeout(400); const b = sent('POST', '/api/sla-policies')?.[3]; return b?.ttrMinutes === 4320 && b.conditions.priorities.join() === 'low' && !calls.some(c => c[0] === 'PUT'); });
    await go('/analytics?tab=quality');
    await step('période choisie une fois, gardée d\'un onglet à l\'autre', async () => {
      await page.getByLabel('Période', { exact: true }).selectOption('90'); await page.waitForTimeout(300);
      const first = sent('GET', '/api/analytics/quality')?.[2];
      await page.getByRole('link', { name: 'Équipe', exact: true }).click({ timeout: 4000 }); await page.waitForTimeout(300);
      return first === '?days=90' && sent('GET', '/api/analytics/staff-compare')?.[2] === '?days=90' && page.url().includes('tab=staff') && page.url().includes('days=90');
    });
    await go('/analytics?tab=reports&days=0&from=2026-11-01&to=2026-11-30');
    await step('dates libres de l\'adresse', async () => await page.getByLabel('Du', { exact: true }).inputValue() === '2026-11-01' && await page.locator('a[href*="breakdown.csv"]').getAttribute('href').then(h => h.includes('from=2026-11-01&to=2026-11-30')));
    let moved = null;
    await page.route('**/api/tickets/1/tasks/1', r => { moved = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await go('/planning?vue=mois');
    await step('planning du mois, puis un jour', async () => { const range = sent('GET', '/api/planning'); await page.locator('[aria-current="date"]').click({ timeout: 4000 }); await page.waitForTimeout(400); return !range && page.url().includes('vue=jour') && await page.getByRole('region', { name: 'Jour', exact: true }).isVisible(); });
    await step('tâche replanifiée en écrivant sa date', async () => { await page.getByRole('button', { name: /^10:00 · Préparer le poste/ }).click({ timeout: 4000 }); await page.getByLabel('Date et heure').fill('2027-01-05T14:30'); await press('Replanifier'); await page.waitForTimeout(300); return new Date(moved?.dueAt).getTime() === new Date('2027-01-05T14:30').getTime(); });
    await step('jour suivant, aujourd\'hui', async () => { await press('Jour suivant'); await page.waitForTimeout(300); const next = page.url().includes('date='); await press('Aujourd\'hui'); await page.waitForTimeout(300); return next && !page.url().includes('date='); });
    await go('/planning');
    await step('tâche glissée à une autre heure', async () => { moved = null; const box = page.locator('[draggable=true]').first(); await box.dragTo(box.locator('xpath=ancestor::*[@role="group"][1]'), { sourcePosition: { x: 5, y: 1 }, targetPosition: { x: 5, y: 56 * 5 + 1 } }); await page.waitForTimeout(300); const d = new Date(moved?.dueAt); return d.getHours() === 13 && d.getMinutes() === 0; });
    await step('choix d\'une personne ou d\'une équipe', async () => { await page.getByLabel('Planning de').selectOption('team:1'); await page.waitForTimeout(400); return sent('GET', '/api/planning')?.[2].includes('team=1') && page.url().includes('de=team'); });
    await page.unroute('**/api/tickets/1/tasks/1');
    await go('/reglages/profil?partie=securite&volet=sessions');
    await step('sessions : l\'actuelle, et une autre révoquée', async () => { await page.getByText('Session actuelle').waitFor({ timeout: 4000 }); await page.getByRole('button', { name: /^Révoquer Safari/ }).click({ timeout: 4000 }); await page.waitForTimeout(300); return !!sent('DELETE', '/api/sessions/b'); });
    // The refused request opens the window, then goes again once the password is right
    state.expect403 = true;
    let known = false;
    const guarded = r => (known ? r.fallback() : r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Confirme ton identité pour continuer', code: 'identity_required', methods: ['password', 'totp', 'passkey'] }) }));
    const confirm = r => { if (r.request().method() !== 'POST') return r.fallback(); known = r.request().postDataJSON().password === 'bon'; return r.fulfill({ status: known ? 200 : 403, contentType: 'application/json', body: known ? '{"ok":true}' : '{"error":"Mot de passe ou code incorrect"}' }); };
    await page.route('**/api/api-keys', guarded); await page.route('**/api/identity', confirm);
    await go('/reglages/api');
    const ask = page.getByRole('dialog', { name: 'Confirme que c\'est toi' });
    await step('identité demandée', async () => { await ask.waitFor({ timeout: 4000 }); await page.screenshot({ path: path.join(OUT, `${theme}-identite.png`) }); await axe(page, `[${theme}] identité`); return true; });
    await step('identité : mauvaise réponse dite, bonne réponse et demande renvoyée', async () => { await ask.getByLabel('Mot de passe').fill('faux'); await page.keyboard.press('Enter'); await ask.getByRole('alert').waitFor({ timeout: 4000 }); await ask.getByLabel('Mot de passe').fill('bon'); await page.keyboard.press('Enter'); await ask.waitFor({ state: 'detached', timeout: 4000 }); return page.getByText('Intégration CRM').first().waitFor({ timeout: 4000 }).then(() => true); });
    await page.unroute('**/api/api-keys', guarded); await page.unroute('**/api/identity', confirm);
    state.expect403 = false;
    await page.unroute(API, record);
    if (wrong.length) failures.push(`[${theme}] règles, SLA, période, planning, identité : ${wrong.join(' ; ')}`);
    console.log(`${wrong.length ? 'FAIL' : 'PASS'}  ${theme} règles, SLA, période, planning, identité`);
  }

  // v12 (ROADMAP 3.8): keyboard checks axe cannot make — skip link (WCAG 2.4.1); on the first 30
  // stops of several pages, a visible focus ring (2.4.7) on an element not hidden by another (2.4.11);
  // a modal window keeps the focus, closes with Escape and gives the focus back (2.1.2, 2.4.3)
  if (theme === 'dark') {
    state.anonymous = false;
    const problems = [];
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Tab');
    const skip = await page.evaluate(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { text: a.textContent.trim(), visible: r.width > 20 && r.height > 10 }; });
    if (skip.text !== 'Aller au contenu' || !skip.visible) problems.push(`lien d'évitement : premier arrêt « ${skip.text} », visible ${skip.visible}`);
    await page.keyboard.press('Enter');
    const landed = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    if (landed !== 'contenu') problems.push(`lien d'évitement : focus sur ${landed}`);
    let stops = 0;
    for (const p of ['/', '/tickets', '/tickets/1', '/settings', '/analytics?tab=builder', '/planning', '/profile']) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await page.evaluate(() => document.activeElement?.blur());
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Tab');
        const r = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const transparent = c => c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
          const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1 && !transparent(cs.outlineColor)) || (cs.boxShadow && cs.boxShadow !== 'none');
          const b = el.getBoundingClientRect();
          const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2], [b.right - 2, b.bottom - 2]];
          const seen = b.width > 0 && b.height > 0 && pts.some(([x, y]) => { const h = document.elementFromPoint(x, y); return h && (h === el || el.contains(h) || h.contains(el)); });
          return { name: `${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)} »`, ring, seen };
        });
        if (!r) break;
        stops++;
        if (!r.ring) problems.push(`${p} : focus invisible sur ${r.name}`);
        if (!r.seen) problems.push(`${p} : élément focalisé caché par un autre, ${r.name}`);
      }
    }
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    const opener = page.getByRole('button', { name: 'Nouveau ticket', exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor({ timeout: 3000 }).catch(() => {});
    let inside = 0;
    for (let i = 0; i < 12; i++) {
      if (await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))) inside++;
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Escape');
    const closed = await page.getByRole('dialog').count() === 0;
    const back = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (inside !== 12 || !closed || back !== 'Nouveau ticket') problems.push(`fenêtre « Nouveau ticket » : focus dedans ${inside}/12, fermée par Échap ${closed}, focus rendu à « ${back} »`);
    // WCAG 2.5.7: a planned task moves to the next day without dragging; panel widths chosen without dragging
    let moved = null;
    await page.route('**/api/tickets/1/tasks/1', r => { if (r.request().method() === 'PATCH') moved = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    await page.goto(base + '/planning', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Décaler « Préparer le poste de Léa » au jour suivant' }).click().catch(() => {});
    await page.waitForTimeout(500);
    const nextDay = new Date(); nextDay.setDate(nextDay.getDate() + 1); nextDay.setHours(10, 0, 0, 0);
    if (!moved || new Date(moved.dueAt).getTime() !== nextDay.getTime()) problems.push(`planning : tâche décalée au jour suivant ${JSON.stringify(moved)}`);
    await page.unroute('**/api/tickets/1/tasks/1');
    let widths = null;
    await page.route('**/api/profile/prefs', r => { if (r.request().method() === 'PUT') widths = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().method() === 'GET' ? { splitView: false, tourDone: 'v99', uiSkin: null, display: {} } : { ok: true }) }); });
    await page.goto(base + '/reglages/profil?partie=affichage', { waitUntil: 'networkidle' });
    await page.getByLabel('Panneau d\'informations du ticket').selectOption('400').catch(() => {});
    await page.waitForTimeout(800);
    if (widths?.display?.panels?.ticketSide !== 400) problems.push(`préférences : largeur du panneau choisie sans glisser ${JSON.stringify(widths)}`);
    await page.unroute('**/api/profile/prefs');
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    // WCAG 2.1.4: single-key shortcuts turned off in the profile (« ? » no longer opens the help), back on by default
    const helpOpens = async () => {
      await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('?');
      const open = await page.getByRole('dialog', { name: 'Raccourcis clavier' }).waitFor({ timeout: 1500 }).then(() => true).catch(() => false);
      if (open) await page.keyboard.press('Escape');
      return open;
    };
    await page.evaluate(() => localStorage.setItem('displayPrefs', JSON.stringify({ singleKeys: false })));
    const offOpens = await helpOpens();
    await page.evaluate(() => localStorage.removeItem('displayPrefs'));
    const onOpens = await helpOpens();
    if (offOpens || !onOpens) problems.push(`raccourcis à une touche : aide ouverte par « ? » une fois coupés ${offOpens}, par défaut ${onOpens}`);
    const ok = problems.length === 0 && stops > 100;
    if (!ok) { failures.push(`[${theme}] clavier (${stops} arrêts) : ${problems.slice(0, 12).join(' | ')}${problems.length > 12 ? ` … (${problems.length})` : ''}`); await page.screenshot({ path: path.join(OUT, 'echec-clavier.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} clavier : lien d'évitement, focus visible et non masqué (${stops} arrêts), fenêtre modale, sans glisser (planning, largeur des panneaux), raccourcis à une touche désactivables`);
  }

  // v12 (ROADMAP 4.8): the examples of the API page in the chosen language, remembered after a reload
  if (theme === 'dark') {
    await page.goto(base + '/docs-api', { waitUntil: 'networkidle' });
    const code = () => page.locator('pre').allInnerTexts().then(t => t.join('\n'));
    const curl = (await code()).includes('curl -X POST');
    await page.getByRole('button', { name: 'PowerShell', exact: true }).click();
    const ps = (await code()).includes('Invoke-RestMethod -Method Post');
    await page.reload({ waitUntil: 'networkidle' });
    const kept = (await code()).includes('Invoke-RestMethod -Method Post') && await page.getByRole('button', { name: 'PowerShell', exact: true }).getAttribute('aria-pressed') === 'true';
    const ok = curl && ps && kept;
    if (!ok) { failures.push(`[${theme}] documentation API : langage des exemples ${JSON.stringify({ curl, ps, kept })}`); await page.screenshot({ path: path.join(OUT, 'echec-docs-api.png') }); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme} documentation API : langage des exemples`);
  }

  // v12 (ROADMAP 3.4): the bell groups a ticket's notifications; the centre's settings (do not disturb, digest)
  if (theme === 'dark') {
    await page.goto(base + '/tickets', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Notifications — 2 non lues/ }).first().click();
    const panel = page.locator('#notif-panel');
    const grouped = await panel.getByText('+1', { exact: true }).waitFor({ timeout: 4000 }).then(() => true).catch(() => false)
      && await panel.getByRole('link', { name: 'Tout voir' }).count() > 0 && await panel.getByText('Tout marquer comme lu').count() > 0;
    if (!grouped) { failures.push(`[${theme}] cloche : regroupement ou actions absents`); await page.screenshot({ path: path.join(OUT, 'echec-cloche.png') }); }
    console.log(`${grouped ? 'PASS' : 'FAIL'}  ${theme} cloche regroupée par ticket`);
    await page.goto(base + '/notifications', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Réglages' }).click();
    await page.getByRole('button', { name: /^Ne pas déranger et résumé/ }).click();
    const settings = await page.getByText('Heures calmes, chaque jour').waitFor({ timeout: 4000 }).then(() => true).catch(() => false)
      && await page.locator('input[type="time"]').first().inputValue() === '22:00' && await page.getByText('Résumé par e-mail').count() > 0;
    if (!settings) { failures.push(`[${theme}] centre de notifications : réglages absents`); await page.screenshot({ path: path.join(OUT, 'echec-notif-reglages.png') }); }
    console.log(`${settings ? 'PASS' : 'FAIL'}  ${theme} réglages du centre de notifications`);
  }

  // v12 (ROADMAP 3.3): typing « @Pai » in an internal note suggests the team « Paiements »
  if (theme === 'dark') {
    await page.goto(base + '/tickets/1', { waitUntil: 'networkidle' });
    // The compose toggle (exact name: a pinned note « Note interne : … » is a button too)
    await page.getByRole('button', { name: 'Note interne', exact: true }).click();
    const box = page.locator('textarea:visible').first();
    await box.fill('');
    await box.pressSequentially('Peux-tu voir @Pai');
    const sugg = page.getByRole('option', { name: /@Paiements/ });
    const shown = await sugg.waitFor({ timeout: 4000 }).then(() => true).catch(() => false) && /équipe/.test(await sugg.textContent().catch(() => ''));
    if (!shown) { failures.push(`[${theme}] mention d'équipe : suggestion absente`); await page.screenshot({ path: path.join(OUT, 'echec-mention-equipe.png') }); }
    console.log(`${shown ? 'PASS' : 'FAIL'}  ${theme} mention d'équipe suggérée`);
    await box.fill('');

    // v21.5.1: urgency changed by someone else meanwhile: the four values shown are sent, the person is told
    {
      let sent = null;
      state.expect409 = true;
      await page.route('**/api/tickets/1/priority-matrix', r => { sent = r.request().postDataJSON(); r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"x","conflict":{"field":"matrix","by":"Lina","current":{}}}' }); });
      await page.getByLabel('Urgence', { exact: true }).selectOption('1', { timeout: 4000 }).catch(() => {});
      const told = await page.getByText(/^Lina a modifié le ticket entre-temps/).waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
      const whole = ['urgency', 'impact', 'level', 'forced'].every(k => k in (sent?.expected || {}));
      if (!told || !whole) failures.push(`[${theme}] priorité changée entre-temps : ${JSON.stringify({ told, sent })}`);
      console.log(`${told && whole ? 'PASS' : 'FAIL'}  ${theme} priorité changée entre-temps`);
      await page.unroute('**/api/tickets/1/priority-matrix');
      state.expect409 = false;
    }

    // v12 (ROADMAP 4.10): a masked secret is read on demand; a reply holding one asks what to do, sends
    // nothing before the answer, and « Modifier le message » keeps the text
    await page.getByRole('button', { name: 'Voir : Mot de passe', exact: true }).first().click();
    const read = await page.getByText('Azerty12!').waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    const bodies = [];
    state.expect409 = true;
    await page.route('**/api/tickets/1/reply', r => {
      const b = r.request().postDataJSON(); bodies.push(b.secrets || null);
      r.fulfill(b.secrets ? { status: 200, contentType: 'application/json', body: '{"id":99}' } : { status: 409, contentType: 'application/json', body: '{"error":"x","secret":{"types":["password"]}}' });
    });
    await page.getByRole('button', { name: 'Répondre', exact: true }).first().click();
    await box.fill('Ton mot de passe : Azerty12!');
    const dialog = page.getByRole('dialog', { name: 'Secret dans le message' });
    await box.press('Control+Enter');
    const asked = await dialog.waitFor({ timeout: 4000 }).then(() => true).catch(() => false);
    if (asked) await page.screenshot({ path: path.join(OUT, 'secret-choix.png') });
    await dialog.getByRole('button', { name: 'Modifier le message' }).click({ timeout: 4000 }).catch(() => {});
    const kept = await box.inputValue() === 'Ton mot de passe : Azerty12!' && bodies.join() === '';
    await box.press('Control+Enter');
    await dialog.getByRole('button', { name: 'Remplacer par un lien à usage unique' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('textarea')?.value === '', null, { timeout: 4000 }).catch(() => {});
    const sentOk = bodies.at(-1) === 'link' && await box.inputValue() === '';
    await page.unroute('**/api/tickets/1/reply');
    state.expect409 = false;
    const secrets = read && asked && kept && sentOk;
    if (!secrets) { failures.push(`[${theme}] secrets du ticket : ${JSON.stringify({ read, asked, kept, sentOk, bodies })}`); await page.screenshot({ path: path.join(OUT, 'echec-secrets.png') }); }
    console.log(`${secrets ? 'PASS' : 'FAIL'}  ${theme} secrets du ticket : lire, choisir avant d'envoyer`);

    // v12 (ROADMAP 5.1): the AI writes in the composer, sends nothing, and the person's own text comes back
    const asks = [], sentReplies = [];
    await page.route('**/api/tickets/1/ai', r => {
      const b = r.request().postDataJSON(); asks.push(b);
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: b.task === 'summary' ? 'Paiement refusé, vérification en cours.' : 'Texte écrit par l\'IA', model: 'x', left: b.task === 'summary' ? 3 : 0 }) });
    });
    await page.route('**/api/tickets/1/reply', r => { sentReplies.push(1); r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":99}' }); });
    await box.fill('mon brouillon');
    await page.getByRole('button', { name: 'IA', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Corriger mon texte' }).click({ timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('textarea')?.value === 'Texte écrit par l\'IA', null, { timeout: 4000 }).catch(() => {});
    const written = await box.inputValue() === 'Texte écrit par l\'IA' && asks[0]?.text === 'mon brouillon' && await page.getByText('relis avant d\'envoyer').count() > 0;
    await page.screenshot({ path: path.join(OUT, 'ia-reponse.png') });
    await page.getByRole('button', { name: 'Revenir à mon texte' }).click({ timeout: 4000 }).catch(() => {});
    const back = await box.inputValue() === 'mon brouillon';
    await page.getByRole('button', { name: 'Résumer le ticket' }).click({ timeout: 4000 }).catch(() => {});
    const summed = await page.getByText('Paiement refusé, vérification en cours.').waitFor({ timeout: 4000 }).then(() => true).catch(() => false) && await page.getByText('3 message(s) plus ancien(s)').count() > 0;
    await page.getByRole('region', { name: 'Résumé par l\'IA' }).screenshot({ path: path.join(OUT, 'ia-resume.png') }).catch(() => {});
    await page.unroute('**/api/tickets/1/ai'); await page.unroute('**/api/tickets/1/reply');
    await box.fill('');
    const aiOk = written && back && summed && !sentReplies.length;
    if (!aiOk) { failures.push(`[${theme}] aide par IA : ${JSON.stringify({ written, back, summed, asks, sentReplies })}`); await page.screenshot({ path: path.join(OUT, 'echec-ia.png') }); }
    console.log(`${aiOk ? 'PASS' : 'FAIL'}  ${theme} aide par IA : écrire, revenir à son texte, résumer, sans rien envoyer`);

    // v12 (ROADMAP 5.2): the search of the knowledge base keeps the order of the server; a suggested article opens on the page
    // v15.5: in the list of the articles; the best first, whatever the order of the columns
    const titles = () => page.locator('main tbody tr a[href^="/faq/"]').evaluateAll(l => l.map(a => a.querySelector('[translate="no"]').textContent));
    await page.goto(base + '/faq', { waitUntil: 'networkidle' });
    const all = await titles();
    await page.getByRole('textbox', { name: 'Chercher un article' }).fill('réduction');
    await page.getByText('2 sur 4').waitFor({ timeout: 4000 }).catch(() => {});
    const hits = await titles();
    const seen = await page.locator('main tbody tr a').first().evaluate(e => e.getBoundingClientRect().bottom < innerHeight).catch(() => false);
    await page.screenshot({ path: path.join(OUT, 'faq-recherche.png') });
    await page.getByRole('button', { name: 'Effacer la recherche' }).click({ timeout: 4000 }).catch(() => {});
    await page.getByText('4 sur 4').waitFor({ timeout: 4000 }).catch(() => {});
    const again = await titles();
    await page.goto(base + '/faq?article=3', { waitUntil: 'networkidle' });
    const one = await page.locator('h1').allInnerTexts();
    const searchOk = seen && all.length === 4 && hits.join('|') === 'Code promo des membres|Comment suivre ma livraison ?' && again.length === 4 && one.length === 1 && one[0].includes('Comment suivre ma livraison ?') && page.url().endsWith('/faq/3');
    if (!searchOk) { failures.push(`[${theme}] recherche d'articles : ${JSON.stringify({ seen, all, hits, again, one })}`); await page.screenshot({ path: path.join(OUT, 'echec-recherche.png') }); }
    for (const [url, file] of [['/instance/health?partie=services', 'sens-instance'], ['/reglages/ia', 'sens-espace']]) {
      await page.goto(base + url, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Recherche par le sens' }).locator('xpath=ancestor::*[contains(@class,"rounded-2xl")][1]').screenshot({ path: path.join(OUT, `${file}.png`), timeout: 4000 }).catch(() => {});
    }
    console.log(`${searchOk ? 'PASS' : 'FAIL'}  ${theme} recherche d'articles : ordre du serveur, tout afficher, article suggéré`);
  }
  await page.close();
}

// The English pass is light: it runs beside the first of the others
const runs = RUNS.filter(r => !ONLY.length || ONLY.includes(r.run));
await Promise.all([
  (async () => { for (const r of runs.filter(x => !x.lang)) await pass(r); })(),
  (async () => { for (const r of runs.filter(x => x.lang)) await pass(r); })(),
]);

for (const b of Object.values(started)) await (await b).close();
await new Promise(r => server.httpServer.close(r));
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('Smoke test OK');
