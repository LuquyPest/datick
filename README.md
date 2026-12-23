<div align="center">

# Datick

**Un centre de services complet, à héberger soi-même.**
E-mail, formulaire web, messageries, téléphone, Discord, API : chaque demande devient un ticket, avec ses délais (SLA), ses règles, son catalogue de services et sa base de connaissances. Problèmes, changements et parc sont compris. Une alternative à GLPI, Zendesk ou Freshdesk, installée chez toi.

*Anciennement Ticket Bot : depuis la v4, Discord n'est plus qu'un canal parmi d'autres, et il est facultatif.*

![Licence AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue?style=flat-square)
![Docker](https://img.shields.io/badge/image-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/tests-3880_vérifications-2ea44f?style=flat-square)
![Accessibilité](https://img.shields.io/badge/accessibilité-WCAG_2.2_AA_visé-7c6ef3?style=flat-square)
![Langues](https://img.shields.io/badge/langues-6-ec4899?style=flat-square)

**[Documentation](https://docs.bot.daryu.xyz)** · **[English docs](https://docs.bot.daryu.xyz/en/)** · **[Installer](https://docs.bot.daryu.xyz/guide/installation)** · **[Démo](https://ticket.sunset-fa.fr/demo)** · **[Releases](https://github.com/LuquyPest/datick/releases)**

<img src="docs/public/images/dashboard.png" alt="Tableau de bord" width="100%">

</div>

## Pour qui

- Un **service informatique** (ou RH, services généraux) qui veut une assistance ITIL allégée — incidents et demandes, SLA en heures ouvrées, escalade, catalogue, problèmes, changements et parc — avec la connexion par son **Active Directory**.
- Un **support client** qui traite ses e-mails, ses formulaires, son widget et ses messageries au même endroit, avec une page d'accueil à ses couleurs, des organisations, des rapports et une enquête de satisfaction.
- Une **communauté Discord** qui veut un vrai outil de tickets derrière son serveur.

Tu viens d'un autre outil ? Les guides **[Venir de GLPI](https://docs.bot.daryu.xyz/guide/venir-de-glpi)** et **[Venir de Zendesk ou Freshdesk](https://docs.bot.daryu.xyz/guide/venir-de-zendesk)** reprennent tickets, contacts, organisations et articles.

## Comment ça marche

Les demandes arrivent par le canal que la personne préfère, et ton équipe les traite toutes au même endroit :

| Canal | La personne… | Elle reçoit les réponses… |
|---|---|---|
| **Discord** | écrit au bot en message privé, ou clique sur un panel | en MP |
| **E-mail** | écrit à ton adresse de support (plusieurs adresses possibles, chacune vers un sujet ou une équipe) | par e-mail, dans le même fil |
| **Web** | ouvre un ticket depuis l'espace membre ou le widget collé sur ton site | par e-mail, avec un lien pour suivre et répondre |
| **Formulaire ouvert à tous** | remplit un formulaire à sa propre adresse, sans compte | par e-mail, avec un lien de suivi personnel si tu le permets |
| **WhatsApp, Messenger, Instagram, Telegram, SMS** ¹ | écrit à ton numéro, ta page ou ton bot | par le même canal |
| **Téléphone** ¹ | appelle ; une fiche s'affiche pendant que ça sonne, et un appel manqué ou un message vocal peut ouvrir un ticket | selon ton équipe |
| **API** | — ton propre outil crée et lit les tickets (API REST documentée, webhooks) | selon ton intégration |

¹ Testés avec des serveurs qui imitent Meta, Telegram et Twilio, pas encore avec de vrais comptes.

Côté équipe, tout se passe dans le **dashboard web temps réel** : files par équipe, attribution automatique, statuts personnalisés, délais (SLA), validations, base de connaissances, rapports. Une même personne qui écrit sur Discord puis par e-mail n'a qu'**une fiche contact**. Une instance sert plusieurs **espaces** (une marque, un client, un serveur Discord…), chacun avec sa base, ses réglages et son équipe — un espace peut exister **sans aucun serveur Discord**.

<table>
  <tr>
    <td width="50%"><img src="docs/public/images/ticket.png" alt="Fiche d'un ticket"><p align="center"><sub><b>Fiche ticket</b> — conversation, notes internes, attribution, suivi, temps passé</sub></p></td>
    <td width="50%"><img src="docs/public/images/split-view.png" alt="Vue fractionnée"><p align="center"><sub><b>Vue fractionnée</b> — la liste et le ticket côte à côte</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/instance.png" alt="Section Instance"><p align="center"><sub><b>Section Instance</b> — tes espaces, la santé du bot, les erreurs</sub></p></td>
    <td width="50%"><img src="docs/public/images/member-portal.png" alt="Espace membre"><p align="center"><sub><b>Espace membre</b> — le membre suit et répond à ses tickets</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/accueil-clients.png" alt="Page d'accueil des clients"><p align="center"><sub><b>Accueil des clients</b> — une page à composer soi-même, par organisation si besoin</sub></p></td>
    <td width="50%"><img src="docs/public/images/regles-blocs.png" alt="Règles par blocs"><p align="center"><sub><b>Règles par blocs</b> — attendre, brancher, avancer en parallèle</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/parc-sources.png" alt="Sources du parc"><p align="center"><sub><b>Parc</b> — rempli par Microsoft Intune ou l'agent GLPI</sub></p></td>
    <td width="50%"><img src="docs/public/images/prevision.png" alt="Prévision de charge"><p align="center"><sub><b>Prévision</b> — les tickets à attendre, par équipe</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/public/images/dashboard-light.png" alt="Thème clair"><p align="center"><sub><b>Thème clair</b> — et une interface « Classique » au choix</sub></p></td>
    <td width="50%" align="center"><img src="docs/public/images/ticket-mobile.png" alt="Sur téléphone" width="45%"><p align="center"><sub><b>Sur téléphone</b></sub></p></td>
  </tr>
</table>

## Fonctionnalités

### Canaux

- **E-mail** : Gmail et Microsoft 365 par OAuth, IMAP/SMTP, ou webhook (Mailgun, Postmark, SendGrid, SES). Plusieurs adresses, chacune vers un sujet ou une équipe ; copies et pièces jointes gardées ; anti-spam et quarantaine ; modèle d'e-mail, signature DKIM et S/MIME.
- **Web** : espace membre (fichiers, capture et vidéo de l'écran, message vocal), widget avec chat en direct, formulaires à partager par un lien.
- **Messageries et téléphone** : WhatsApp (avec les modèles approuvés par Meta après 24 heures), Messenger, Instagram, Telegram, SMS ; appels par Twilio ou ton propre standard.
- **Discord** : messages privés, panels, salons ou fils privés, ou aucun salon.
- **Une fiche contact par personne**, quel que soit le canal.

### Tickets

- **Traiter** : liste, Kanban, vue fractionnée, tickets côte à côte et onglets ; notes internes, mentions, modèles de réponse, macros, brouillons, tickets épinglés, mise en attente jusqu'à une date.
- **Organiser** : types, catégories, statuts et champs personnalisés, tags, priorité urgence × impact, tâches et sous-tâches, liens entre tickets, fusion, découpage, corbeille.
- **Encadrer** : validations, workflows (changements de statut permis), tickets confidentiels, droits par champ et par pièce jointe, signature électronique.
- **Écrire à un tiers** (fournisseur, transporteur…) depuis le ticket, dans un fil que le demandeur ne voit pas.
- **Compter** : temps passé, coûts, contrats en heures ou en tickets, enquête de satisfaction (NPS, CES).

### Demandeurs

- **Page d'accueil** à composer soi-même, avec une version par organisation si besoin.
- **Catalogue de services** : formulaires en plusieurs étapes, champs conditionnels, accord du responsable, et plusieurs tickets ouverts par une seule demande.
- **Base de connaissances** : brouillons, versions, traductions, visibilités, validation, avis des lecteurs, partie publique.
- **Organisations** : sous-organisations, contrats, SLA et horaires propres, tickets partagés entre collègues, administrateur côté client, rapport mensuel en PDF.

### ITSM et parc

- **Problèmes** (cause commune, contournement) et **changements** (risques, validations, comité, périodes bloquées), **mises en production**.
- **Incident majeur** suivi de bout en bout, page de statut publique avec abonnement, puis revue de l'incident avec des actions à suivre.
- **Parc** : types, relations et historique ; rempli par Microsoft Intune, l'agent GLPI, un CSV ou l'API ; étiquettes à QR code, prêts de matériel, consommables avec seuil d'alerte.
- **Objets personnalisés** : commandes, véhicules, contrats… avec leurs propres champs, liés aux tickets.

### SLA et automatismes

- **Délais en heures ouvrées** : prise en charge, prochaine réponse et résolution, par priorité, type, sujet, canal ou contrat ; escalade par niveaux, objectifs internes par équipe (OLA), dépassements justifiés.
- **Règles par blocs** : quand, si, alors, sinon ; attendre un délai, une réponse ou une validation ; branches en parallèle ; essai à blanc, versions et journal.
- **Attribution automatique** : tour à tour, selon la charge, les compétences ou la langue.
- **Tickets récurrents**, messages programmés, rappels et notifications réglables (e-mail, navigateur, Discord, SMS, Slack, Microsoft Teams).
- **Espace d'essai** : une copie des réglages pour tester, puis appliquer seulement les changements choisis.

### Pilotage

- **Tableaux de bord** personnels ou partagés, et constructeur de rapports avec tableau croisé.
- **Les tickets derrière chaque chiffre**, en un clic.
- **Prévision de charge** par équipe, avec son erreur passée affichée.
- **Exports** CSV, XLSX et PDF, envoyés par e-mail à date fixe ; Power BI et Excel par un flux OData, Metabase et Grafana par une base en lecture seule.

### Intégrations

- **API REST** documentée (v3 en lecture et en écriture), clients JavaScript et Python, clés limitées par droits, durée et adresses IP.
- **Webhooks signés**, journalisés et renvoyés en cas d'échec ; Zapier, Make, n8n, Power Automate.
- **Jira, GitHub et GitLab**, HubSpot et Salesforce, alertes de Grafana, Alertmanager, Uptime Kuma et Zabbix.
- **Extensions** proposées à tous les espaces et installées en un clic.
- **Imports** depuis Zendesk, Freshdesk, GLPI, osTicket, Zammad, un CSV ou un autre bot Discord.

### Sécurité et données personnelles

- **Connexion** : Discord, Google, Microsoft, OpenID Connect, SAML 2.0, LDAP / Active Directory, e-mail et mot de passe, passkeys ; 2FA exigée par rôle ; SCIM ; un fournisseur d'identité par organisation si besoin.
- **Droits** : grades et permissions fines, rôles limités à certains tags, liste d'adresses IP permises, déconnexion après inactivité.
- **Données** : secrets et transcripts chiffrés, antivirus ClamAV, mots de passe repérés dans les messages et partagés par un lien à usage unique.
- **Journal** dont la moindre modification se voit, envoyable vers un SIEM.
- **RGPD** : anonymisation ou suppression après N mois, export et effacement des données d'une personne.

### Confort

- **Six langues** pour l'équipe comme pour les demandeurs : français, anglais, espagnol, allemand, italien, portugais. [Aider à traduire](https://docs.bot.daryu.xyz/guide/traduire).
- **Sur téléphone** : dashboard installable (PWA), notifications, et lecture hors ligne de ses derniers tickets si tu la permets.
- **Accessibilité** : règles WCAG 2.2 AA contrôlées automatiquement et navigation au clavier ; la vérification par une personne avec un lecteur d'écran [reste à faire](https://docs.bot.daryu.xyz/guide/accessibilite).
- **Navigateurs** : contrôlé sous Chromium, Firefox et WebKit, le moteur de Safari.

### Exploitation

- **Sauvegardes** chiffrées et vérifiées, vers S3 ou SFTP ; restauration de tout ou d'un seul espace.
- **Mise à jour en un clic**, avec retour à la version précédente si le bot n'est pas sain.
- **Haute disponibilité** : un conteneur de secours, ou plusieurs qui travaillent en même temps.
- **Supervision** : santé, erreurs, métriques Prometheus, tableau Grafana et règles d'alerte fournis.

### Aide par IA (facultative, éteinte par défaut)

Résumer un ticket, proposer une réponse, corriger ou traduire un texte, chercher par le sens dans la base de connaissances, avec Claude ou un service compatible OpenAI, y compris local. Une réponse proposée est toujours relue par une personne avant l'envoi.

## Installer

Il faut un serveur avec Docker et un nom de domaine. Une [application Discord](https://discord.com/developers/applications) n'est utile que si tu veux le canal Discord.

```bash
git clone https://github.com/LuquyPest/datick.git && cd datick
scripts/setup.sh                              # quelques questions (FR ou EN) → .env complet, secrets générés
docker compose pull && docker compose up -d
```

Ensuite, ouvre ton domaine : connecte-toi avec le compte Discord propriétaire de l'application, ou, sans Discord, crée le compte propriétaire sur la page d'installation dont `setup.sh` t'a donné l'adresse. Crée un espace (Instance → Espaces), branche une adresse e-mail ou colle le widget sur ton site ; avec Discord, invite le bot et le serveur est prêt dès son arrivée (`/setup` règle l'essentiel en trois clics). Avec Portainer, Coolify, Unraid ou CasaOS : [un seul fichier compose](https://docs.bot.daryu.xyz/guide/outils). Le guide pas à pas, du portail Discord au premier ticket : **[le guide d'installation](https://docs.bot.daryu.xyz/guide/installation)** (*[English](https://docs.bot.daryu.xyz/en/installation)*).

| | |
|---|---|
| Mise à jour | `docker compose pull && docker compose up -d`, ou un bouton dans le dashboard (sauvegarde avant, retour arrière automatique) — migrations automatiques ([Mises à jour](https://docs.bot.daryu.xyz/guide/mise-a-jour)) |
| Sauvegarde | chaque nuit dans `backups/`, **chiffrée** (AES-256 + contrôle d'intégrité), vérifiée chaque semaine, copiable hors du serveur (S3, B2, SFTP…) ; sauvegarde planifiée de l'instance entière, phrase de passe scellée hors de la base (`BACKUP_PASSPHRASE_KEY`) ; restauration de tout ou d'un seul espace, depuis le dashboard, la destination distante ou `scripts/restore.sh` |
| HTTPS | Caddy inclus (Let's Encrypt), ou ton Traefik, ou ton propre proxy |
| Configuration | tout dans `.env`, chaque variable est commentée dans [.env.example](.env.example) |

## Développer

Node 22, discord.js 14, Express 5, MariaDB 11 (une base par espace), Redis 7, React 19, Vite, Tailwind 4.

```bash
npm run test:integration                                  # 3880 vérifications sur MariaDB, Redis, OpenLDAP et Keycloak jetables
cd dashboard && npx vite build && node tests/smoke.mjs    # pages du dashboard + accessibilité (axe-core)
```

La CI les rejoue sur chaque pull request, selon les fichiers modifiés ; un tag `vX.Y` (`scripts/release.sh`) publie l'image et la release. Règles du dépôt : [CONTRIBUTING.md](CONTRIBUTING.md). Faille de sécurité : [SECURITY.md](SECURITY.md).

## Licence

L'auteur fait tourner sa propre instance, démonstration comprise : [ticket.sunset-fa.fr/demo](https://ticket.sunset-fa.fr/demo). Ton installation ne lui parle jamais (seule la recherche de nouvelles versions interroge GitHub, et `UPDATE_CHECK=off` la coupe).

[AGPL-3.0](LICENSE) : libre d'installer, de modifier et d'héberger pour d'autres, à condition de publier ses modifications sous la même licence.
