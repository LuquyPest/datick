<div align="center">

# Datick

**Un centre de services complet, à héberger soi-même.**
E-mail, formulaire web, widget, Discord, API : chaque demande devient un ticket, avec ses délais (SLA), ses règles, son catalogue de services, sa base de connaissances, ses problèmes et changements — l'assistance de GLPI, Zendesk ou Freshdesk, sans la partie parc, installée chez toi en vingt minutes.

*Anciennement Ticket Bot : depuis la v4, Discord n'est plus qu'un canal parmi d'autres, et il est facultatif.*

![Licence AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue?style=flat-square)
![Docker](https://img.shields.io/badge/image-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/tests-3133_vérifications-2ea44f?style=flat-square)
![Accessibilité](https://img.shields.io/badge/accessibilité-WCAG_2.2_AA_visé-7c6ef3?style=flat-square)
![Langues](https://img.shields.io/badge/langues-6-ec4899?style=flat-square)

**[Documentation](https://docs.bot.daryu.xyz)** · **[English docs](https://docs.bot.daryu.xyz/en/)** · **[Installer](https://docs.bot.daryu.xyz/guide/installation)** · **[Démo](https://ticket.sunset-fa.fr/demo)** · **[Releases](https://github.com/LuquyPest/datick/releases)**

<img src="docs/public/images/dashboard.png" alt="Tableau de bord" width="100%">

</div>

## Pour qui

- Un **service informatique** (ou RH, services généraux) qui veut une assistance ITIL allégée — incidents et demandes, SLA en heures ouvrées, escalade, catalogue, problèmes et changements — avec la connexion par son **Active Directory**.
- Un **support client** qui traite ses e-mails, son formulaire et son widget au même endroit, avec organisations, rapports et enquête de satisfaction.
- Une **communauté Discord** qui veut un vrai outil de tickets derrière son serveur.

Tu viens d'un autre outil ? Les guides **[Venir de GLPI](https://docs.bot.daryu.xyz/guide/venir-de-glpi)** et **[Venir de Zendesk ou Freshdesk](https://docs.bot.daryu.xyz/guide/venir-de-zendesk)** reprennent tickets, contacts, organisations et articles.

## Comment ça marche

Les demandes arrivent par le canal que la personne préfère, et ton équipe les traite toutes au même endroit :

| Canal | La personne… | Elle reçoit les réponses… |
|---|---|---|
| **Discord** | écrit au bot en message privé, ou clique sur un panel | en MP |
| **E-mail** | écrit à ton adresse de support (plusieurs adresses possibles, chacune vers un sujet ou une équipe) | par e-mail, dans le même fil |
| **Web** | ouvre un ticket depuis l'espace membre ou le widget collé sur ton site | par e-mail, avec un lien pour suivre et répondre |
| **API** | — ton propre outil crée et lit les tickets (API REST documentée, webhooks) | selon ton intégration |

Côté équipe, tout se passe dans le **dashboard web temps réel** : files par équipe, attribution automatique, statuts personnalisés, délais (SLA), validations, base de connaissances, rapports. Une même personne qui écrit sur Discord puis par e-mail n'a qu'**une fiche contact**. Une instance sert plusieurs **espaces** (une marque, un client, un serveur Discord…), chacun avec sa base, ses réglages et son équipe — un espace peut exister **sans aucun serveur Discord**.

<table>
  <tr>
    <td width="50%"><img src="docs/public/images/ticket.png" alt="Fiche d'un ticket"><p align="center"><sub><b>Fiche ticket</b> — conversation, notes internes, attribution, suivi, temps passé</sub></p></td>
    <td width="50%"><img src="docs/public/images/split-view.png" alt="Vue fractionnée"><p align="center"><sub><b>Vue fractionnée</b> — la liste et le ticket côte à côte</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/instance.png" alt="Section Instance"><p align="center"><sub><b>Section Instance</b> — tes serveurs, la santé du bot, les erreurs</sub></p></td>
    <td width="50%"><img src="docs/public/images/member-portal.png" alt="Espace membre"><p align="center"><sub><b>Espace membre</b> — le membre suit et répond à ses tickets</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/dashboard-light.png" alt="Thème clair"><p align="center"><sub><b>Thème clair</b> — et une interface « Classique » au choix</sub></p></td>
    <td width="50%" align="center"><img src="docs/public/images/ticket-mobile.png" alt="Sur téléphone" width="45%"><p align="center"><sub><b>Sur téléphone</b></sub></p></td>
  </tr>
</table>

## Fonctionnalités

- **Canaux** : Discord (MP, panels, salons ou fils privés, ou aucun salon), e-mail (Gmail et Microsoft 365 par OAuth, IMAP/SMTP, ou réception par webhook Mailgun, Postmark, SendGrid, SES ; copies (Cc) gardées, réponses en HTML signées avec un modèle d'e-mail (logo, couleur, en-tête, pied de page), anti-spam et quarantaine ; plusieurs adresses routées vers un sujet ou une équipe, pièces jointes gardées), espace membre web (fichiers, capture et vidéo de l'écran, message vocal) (connexion Discord ou par lien e-mail), widget à coller sur un site (formulaire, chat en direct, arbre de questions), API publique (v1, v2 et v3 en écriture) et webhooks ; une fiche contact par personne, quel que soit le canal.
- **Tickets** : liens entre tickets (doublon, bloque, parent et enfants) et doublons ouverts signalés, tâches et sous-tâches (personne, durée prévue, temps passé, modèles) et planning par personne ou équipe avec flux iCal, éditeur de réponses avec mise en forme et raccourcis, colonnes et vues d'équipe, coûts (taux horaires, forfaits, frais, rapports par organisation), parc (CMDB : types, champs, relations, historique, liés aux tickets, problèmes et changements, impact, import CSV, API d'inventaire), problèmes (cause commune, contournement, résolution groupée) et changements (plans, risques, validations, créneau), mises en production (étapes, points à cocher, retour arrière, bilan), comité des changements (avis, décisions), catalogue de services (formulaires à champs conditionnels, gabarits), organisations (contacts regroupés par domaine, contrats — forfait d'heures ou de tickets, solde, alertes, renouvellement —, SLA et horaires propres, sous-organisations, leurs tickets visibles dans l'espace membre, rapport mensuel en PDF à leur responsable, accord du responsable avant une demande du catalogue), types (incident ou demande), résolution confirmée par le demandeur et clôture automatique, priorité urgence × impact, sujets en catégories et sous-catégories, formulaires d'ouverture, FAQ proposée avant d'ouvrir et base de connaissances publique, priorités, étapes et statuts personnalisés, Kanban, tags, notes internes, validations (accord du staff ou d'un responsable par e-mail), modèles de réponse (communs ou réservés à une organisation) et macros, articles de la base suggérés dans la fiche et insérés en un clic, fusion (plusieurs tickets cochés d'un coup) et découpage (dashboard ou `/decouper`), mise en attente jusqu'à une date, tickets épinglés, onglets des tickets ouverts et brouillons retrouvés, corbeille, workflows (changements de statut permis et leurs conditions, édités sur un schéma), incident majeur suivi de bout en bout, transcripts, enquête de satisfaction (délai, questions, NPS et CES, lien externe, taux de réponse) ; base de connaissances gérée (brouillons, visibilités, versions, traductions, avis des lecteurs, pages référencées sans JavaScript) ; sur Discord en salons, en fils privés, ou sans aucun salon (tout dans le dashboard).
- **Équipe** : grades et permissions fines, rôles rattachés à des tags (tickets visibles d'eux seuls), tickets confidentiels, équipes avec leur file et attribution automatique (tour à tour, selon la charge, par compétences et langue), niveaux de support et escalade, file personnelle, absences, objectifs, statistiques, rapports par équipe, catégorie et canal (export CSV), rapports PDF et statistiques publiques dans un salon.
- **Demandeurs** : réponses en MP, par e-mail ou sur l'espace web, dans leur langue — et le staff aussi dans la sienne (français, anglais, espagnol, allemand, italien, portugais) ; espace web pour suivre et ouvrir des tickets, avec notification du navigateur à chaque réponse. [Aider à traduire](https://docs.bot.daryu.xyz/guide/traduire).
- **Pilotage** : tableaux de bord personnels ou partagés (compteurs, courbes, listes, SLA, satisfaction, résolution au premier contact, filtres), vues partagées avec une équipe, un rôle ou tout le staff ; constructeur de rapports (lignes, colonnes, tableau croisé) ; rapports sur période libre, par organisation, personne, priorité, en CSV, XLSX ou PDF, programmés par e-mail.
- **Automatismes** : tickets récurrents (chaque jour, semaine ou mois), notifications configurables (événements, destinataires, canaux dont SMS, Slack et Microsoft Teams avec le bouton « Prendre », préférences de chacun, messages au demandeur par langue), règles automatiques (quand, si, alors, dans l'ordre, avec test et journal, y compris « quand le temps passe » en heures ouvrées), horaires d'ouverture et jours fériés (réponse hors horaires), rappels, escalade, inactivité, objectifs SLA en heures ouvrées (prise en charge, résolution, par priorité, type, sujet ou canal) avec escalade par niveaux, objectifs internes par équipe (OLA), délais par étape, messages programmés, rapport hebdomadaire et mensuel, incidents annoncés aux membres et sur une page de statut publique (abonnement par e-mail).
- **Intégrations** : CRM HubSpot ou Salesforce (fiche du demandeur, synchronisation), Jira, GitHub et GitLab (issues liées aux tickets), alertes de supervision (Alertmanager, Grafana, Uptime Kuma, Zabbix), extensions (panneau dans la fiche, clé API limitée, webhooks signés), webhooks sortants (chaque appel journalisé, renvoyé seul en cas d'échec, signé contre le rejeu), file d'envoi des e-mails qui réessaie seule, notifications push, export et import de configuration, reprise des tickets ouverts d'un autre bot Discord (Ticket Tool, Tickets…), import depuis Zendesk, Freshdesk, GLPI, osTicket, Zammad ou un CSV.
- **Aide par IA** (facultative, éteinte par défaut) : résumer un ticket, proposer une réponse, corriger ou traduire un texte, avec Claude ou un service compatible OpenAI, y compris local ; une personne relit toujours
- **Recherche par le sens** (facultative, éteinte par défaut) dans la base de connaissances : trouver un article même quand la question n'emploie pas les mêmes mots
- **Sécurité** : 2FA (exigée par rôle) et passkeys, antivirus ClamAV sur tous les fichiers (demandeurs, staff, Discord), transcripts et secrets chiffrés, journal de toutes les actions, dont la moindre modification se voit, envoyable vers un SIEM (syslog RFC 5424 ou webhook signé), clés API à durée de vie limitée, mots de passe et clés repérés dans les messages et partagés par un lien à usage unique, pages non intégrables dans un autre site (sauf le widget), alerte de nouvel appareil, allowlist IP, déconnexion après inactivité (plus courte pour les fondateurs si voulu) ; dashboard installable sur téléphone (PWA) ; RGPD : tickets clos anonymisés ou supprimés après N mois, archives, export et effacement des données d'un demandeur.
- **Instance** : réservée à son propriétaire — espaces (avec ou sans Discord), fondateurs, santé, erreurs et alertes, journal, sauvegardes vérifiées (d'un espace ou de l'instance entière, vers S3 ou SFTP, restauration d'un espace depuis la destination), mise à jour en un clic et réversible (sauvegarde avant, retour à la version précédente si le bot n'est pas sain), haute disponibilité active-passive, métriques Prometheus avec tableau Grafana et règles d'alerte fournis, moyens de connexion (Discord, Google, Microsoft, OpenID Connect, SAML 2.0, annuaire LDAP / Active Directory, e-mail et mot de passe, passkeys) ; chaque organisation cliente peut avoir son propre fournisseur OpenID Connect ou SAML (groupes → rôles et équipes, jeton SCIM, déconnexion unique, page de connexion à ses couleurs).

## Installer

Il faut un serveur avec Docker et un nom de domaine. Une [application Discord](https://discord.com/developers/applications) n'est utile que si tu veux le canal Discord.

```bash
git clone https://github.com/LuquyPest/datick.git && cd datick
scripts/setup.sh                              # quelques questions (FR ou EN) → .env complet, secrets générés
docker compose pull && docker compose up -d
```

Ensuite, ouvre ton domaine : connecte-toi avec le compte Discord propriétaire de l'application, ou, sans Discord, crée le compte propriétaire sur la page d'installation dont `setup.sh` t'a donné l'adresse. Crée un espace (Instance → Serveurs), branche une adresse e-mail ou colle le widget sur ton site ; avec Discord, invite le bot et le serveur est prêt dès son arrivée (`/setup` règle l'essentiel en trois clics). Avec Portainer, Coolify, Unraid ou CasaOS : [un seul fichier compose](https://docs.bot.daryu.xyz/guide/outils). Le guide pas à pas, du portail Discord au premier ticket : **[le guide d'installation](https://docs.bot.daryu.xyz/guide/installation)** (*[English](https://docs.bot.daryu.xyz/en/installation)*).

| | |
|---|---|
| Mise à jour | `docker compose pull && docker compose up -d`, ou un bouton dans le dashboard (sauvegarde avant, retour arrière automatique) — migrations automatiques ([Mises à jour](https://docs.bot.daryu.xyz/guide/mise-a-jour)) |
| Sauvegarde | chaque nuit dans `backups/`, **chiffrée** (AES-256 + contrôle d'intégrité), vérifiée chaque semaine, copiable hors du serveur (S3, B2, SFTP…) ; sauvegarde planifiée de l'instance entière, phrase de passe scellée hors de la base (`BACKUP_PASSPHRASE_KEY`) ; restauration de tout ou d'un seul espace, depuis le dashboard, la destination distante ou `scripts/restore.sh` |
| HTTPS | Caddy inclus (Let's Encrypt), ou ton Traefik, ou ton propre proxy |
| Configuration | tout dans `.env`, chaque variable est commentée dans [.env.example](.env.example) |

## Développer

Node 22, discord.js 14, Express 5, MariaDB 11 (une base par espace), Redis 7, React 19, Vite, Tailwind 4.

```bash
npm run test:integration                                  # 3133 vérifications sur MariaDB, Redis, OpenLDAP et Keycloak jetables
cd dashboard && npx vite build && node tests/smoke.mjs    # pages du dashboard + accessibilité (axe-core)
```

La CI rejoue les deux à chaque push ; un tag `vX.Y` (`scripts/release.sh`) publie l'image et la release. Règles du dépôt : [CONTRIBUTING.md](CONTRIBUTING.md). Faille de sécurité : [SECURITY.md](SECURITY.md).

## Licence

L'auteur fait tourner sa propre instance, démonstration comprise : [ticket.sunset-fa.fr/demo](https://ticket.sunset-fa.fr/demo). Ton installation ne lui parle jamais (seule la recherche de nouvelles versions interroge GitHub, et `UPDATE_CHECK=off` la coupe).

[AGPL-3.0](LICENSE) : libre d'installer, de modifier et d'héberger pour d'autres, à condition de publier ses modifications sous la même licence.
