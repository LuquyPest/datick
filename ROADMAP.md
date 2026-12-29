# Roadmap — vers une plateforme de ticketing professionnelle

> Suivi de la mission du 9 décembre 2026. Ce qui a été publié, version par version : [`dashboard/src/data/patchnotes.js`](dashboard/src/data/patchnotes.js).
> Les grandes évolutions restent décrites dans `conception/` avant d'être codées (règle du dépôt) ; cette roadmap en est l'index d'avancement.
> Dernier plan terminé : la v23 (29 décembre 2026), Discord, le chat, la page de statut, les tâches, les contrats et les données personnelles : [Discord pour l'équipe](conception/v23-discord-equipe.md), [Discord pour les membres](conception/v23-discord-membres.md), [chat du site](conception/v23-chat.md), [page de statut](conception/v23-statut.md), [tâches et contrats](conception/v23-taches-contrats.md), [données personnelles](conception/v23-donnees-personnelles.md). Avant lui : la v22 (28 décembre 2026), les réglages, ce que Datick écrit et ce que voient les clients : [réglages](conception/v22-reglages.md), [messages envoyés](conception/v22-messages.md), [satisfaction](conception/v22-satisfaction.md), [planning](conception/v22-planning.md), [Kanban et objets personnalisés](conception/v22-kanban-objets.md), [pages vues par les clients](conception/v22-pages-clients.md). Avant lui : la v21 (24 décembre 2026), les pages de tous les jours au même niveau : [accueil et activité](conception/v21-accueil.md), [recherche](conception/v21-recherche.md), [profil et notifications](conception/v21-profil.md), [appels, transcripts, connexions et messages à l'équipe](conception/v21-suivi.md), [tableaux, écrans muraux et coûts](conception/v21-tableaux.md), [instance](conception/v21-instance.md). Avant lui : la v20 (24 décembre 2026), les fonctions du quotidien et de l'administration au niveau des automatisations : [tickets](conception/v20-tickets.md), [espace client](conception/v20-portail.md), [équipe et accès](conception/v20-equipe.md), [branchements](conception/v20-integrations.md), [données et administration](conception/v20-administration.md). Avant elle : la v19 ([objectifs SLA](conception/v19-sla.md), [rapports](conception/v19-rapports.md), [catalogue](conception/v19-catalogue.md), [connaissances](conception/v19-connaissances.md), [parc](conception/v19-parc.md), [incidents et changements](conception/v19-incidents.md)), les automatisations ([`conception/v18.md`](conception/v18.md)), puis [`conception/v17.md`](conception/v17.md), l'administration au niveau du reste (v16.1 à v17.0, 23 décembre 2026). Avant lui : [`conception/v16.md`](conception/v16.md), l'ergonomie de chaque fonction (v15.1 à v16.0).

États : EXISTING · PARTIAL · MISSING · IN_PROGRESS · IMPLEMENTED · TESTED · BLOCKED.
Une ligne passe à **TESTED** seulement quand le code, l'interface si besoin, les traductions, les tests d'intégration et la documentation sont faits et que la suite passe.

## Principes

- Rien de ce qui marche n'est réécrit sans raison technique écrite ici.
- Pas de nouveau service (moteur de recherche, broker) tant que MariaDB, Redis et BullMQ suffisent.
- Chaque lot = une PR, avec migrations ajoutées à la fin de `utils/tenantMigrations.js`, patchnotes fr/en, docs fr/en, tests.
- Hors périmètre : CRM, RMM, facturation, ERP, gestion de projet.

## Phase 0 — Audit

| # | Élément | État |
|---|---|---|
| 0.1 | Analyse du dépôt, inventaire, risques | TESTED |
| 0.2 | Exécution des contrôles existants (lint, intégration) | TESTED — 2336 réussies, 0 échec |
| 0.3 | Fichiers de suivi (ROADMAP, ARCHITECTURE, SECURITY) | TESTED |

## Phase 1 — Fondamentaux du ticketing

Ordre retenu : d'abord ce qui **perd ou duplique des données** (1.1 à 1.4), puis la concurrence (1.5), puis le confort.

| # | Élément | État initial | État | Dépend de | Notes |
|---|---|---|---|---|---|
| 1.1 | E-mail entrant : déduplication par Message-ID (IMAP et webhooks rejoués) | MISSING | TESTED | — | table par espace, purge à 30 jours |
| 1.2 | E-mail sortant : file persistante, nouvelles tentatives avec backoff, erreurs temporaires / permanentes, historique, rejeu sans doublon | MISSING | TESTED | — | BullMQ + table `email_outbox` ; Message-ID fixé à la première tentative |
| 1.3 | E-mail : diagnostic (file, erreurs, statistiques) dans Réglages | PARTIAL | TESTED | 1.1, 1.2 | sans nouvelle table ; rebonds (NDR) reliés au ticket (`utils/emailBounces.js`) |
| 1.4 | Webhooks : historique des livraisons, nouvelles tentatives, rejeu, désactivation après échecs, en-têtes horodatage + signature | PARTIAL | TESTED | 1.2 (même mécanique de file) | |
| 1.5 | Verrouillage optimiste sur la fiche ticket (valeur attendue par champ, 409, message clair ; réponses vérifiées côté serveur) | MISSING | TESTED | — | |
| 1.6 | Rattrapage SSE après reconnexion (`Last-Event-ID`) | PARTIAL | TESTED | — | journal Redis par espace, 500 événements / 15 min, `resync` au-delà |
| 1.7 | Événement SSE `assigned` filtré par visibilité | défaut | IMPLEMENTED | — | correctif d'une ligne |
| 1.8 | Mise en attente jusqu'à une date, réveil automatique | MISSING | TESTED | — | réveil aussi sur message du demandeur |
| 1.9 | Réouverture automatique d'un ticket fermé sur réponse e-mail du demandeur (délai réglable) | PARTIAL | TESTED | 1.1 | 0 par défaut (comportement d'avant) |
| 1.10 | Corbeille (suppression douce, restauration, purge définitive sous permission) | MISSING | TESTED | — | tickets fermés seulement ; purge = anonymisation (`ticketRetention.anonymize`), jamais de DELETE ; 30 jours |
| 1.11 | Épingler un ticket, marquer comme spam | MISSING | TESTED | — | épingles personnelles ; spam = fermeture silencieuse + blacklist au choix |
| 1.12 | Recherche : clés organisation, équipe, SLA, champ, OR / NOT, recherche globale (articles, organisations, parc) | PARTIAL | TESTED | — | OU par virgules dans un opérateur, SAUF par `-` ; pas d'OU entre opérateurs différents (voir conception § 3.10) ; tolérance aux fautes faite depuis ; historique des recherches non fait |
| 1.13 | Vues : partage par rôle et global, conditions OR, compteurs temps réel, épinglage dans la barre latérale | PARTIAL | TESTED | 1.12 | OU = « au moins un des opérateurs » ; compteurs recomptés sur les événements temps réel (3 s au plus) ; colonnes redimensionnables et tri multiple faits depuis (v12.3, `ListHeader.jsx`) |
| 1.14 | Onglets internes de tickets persistants | MISSING | TESTED | — | dans les préférences d'interface (`ticketTabs`), 12 au plus, suivis d'un appareil à l'autre |
| 1.15 | Brouillons synchronisés entre appareils | PARTIAL | TESTED | — | table `ticket_drafts` ; copie locale gardée ; le plus récent l'emporte ; effacés à l'envoi, après 30 jours, à l'anonymisation |
| 1.16 | SSO : preuve de domaine par DNS TXT, pas de rattachement par adresse d'un compte fondateur | risque | TESTED | — | sécurité ; SCIM d'organisation couvert aussi |

## Phase 2 — Personnalisation

| # | Élément | État initial | Dépend de |
|---|---|---|---|
| 2.1 | Workflows : transitions autorisées, conditions, champs obligatoires, permissions par transition | MISSING → **TESTED** (`workflow_transitions`, migration 121 ; désactivé par défaut ; statuts inaccessibles signalés) | 1.5 |
| 2.2 | Workflows : éditeur graphique, brouillon, versions, simulation, statuts inaccessibles détectés, rattachement (type, catégorie, service, équipe, organisation) | MISSING → **TESTED** (schéma cliquable + liste ; rattachement par transition ; brouillon serveur ; 50 versions ; simulation en tant que soi, un grade ou l'API ; migration 124) | 2.1 |
| 2.3 | SLA : prochaine réponse, fréquence de communication, historique des pauses et dépassements, exceptions justifiées, rapport de conformité, tests changement d'heure | PARTIAL → **TESTED** (migration 119 ; fréquence de communication couverte par la prochaine réponse ; escalade et notification sur la prochaine réponse faites depuis ; bug de `zoned()` au passage à l'heure d'hiver corrigé) | — |
| 2.4 | SLA liés aux contrats | PARTIAL → **TESTED** (objectif et horaires du contrat en vigueur à l'ouverture du ticket ; ordre règle > contrat > critères ; contrat expiré sans effet sur les tickets déjà ouverts ; fiche ticket et conformité par contrat ; migration 123) | — |
| 2.5 | Automatisations : groupes OR imbriqués, IF/ELSE, nouveaux déclencheurs (tag, attribution, SLA proche, webhook entrant), versions, simulation, limite d'exécutions | PARTIAL → **TESTED** (groupes « toutes » / « au moins une » sur 3 niveaux ; « Sinon » ; déclencheurs tag ajouté / retiré, attribution, échéance SLA proche, webhook entrant à adresse secrète ; 20 versions par règle ; simulation sur les 50 derniers tickets ; limite par ticket et anti-boucle de 20 exécutions par heure ; migration 125) | 1.4 |
| 2.6 | Permissions par champ et par pièce jointe | PARTIAL → **TESTED** (champ : qui voit, qui modifie (tout le staff, grades, fondateurs), masqué partout : fiche, filtres, recherche, contact, modèles, salon, API ; pièce jointe conservée : staff et demandeur, staff, grades, fondateurs, contrôle serveur au téléchargement et à l'aperçu ; permission de clé API `read_restricted` ; migration 122) | — |
| 2.7 | SSO : plusieurs fournisseurs par organisation, SSO obligatoire, comptes de secours | PARTIAL → **TESTED** (domaine partagé entre les fournisseurs d'une même organisation ; obligation sur les domaines prouvés seulement ; propriétaire et fondateurs jamais visés ; comptes de secours au journal ; pas de migration) | 1.16 |
| 2.8 | Portail : nom, favicon, liens, CGU, politique de confidentialité par espace et organisation | PARTIAL → **TESTED** (colonnes `portal_*`, table `organization_portal`, migration 120 ; espace membre, base publique, widget ; surcharge par organisation et sous-organisation) | — |

## Phase 3 — Collaboration et expérience

| # | Élément | État initial | Dépend de |
|---|---|---|---|
| 3.1 | Base de connaissances : visibilité par organisation / équipe / rôle, responsable, date de révision, validation, article depuis un ticket, import / export Markdown | PARTIAL → **TESTED** (visibilité par grades avec la hiérarchie ; responsable et rythme de relecture, notification le jour de la relecture ; validation avant publication avec la permission « Valider les articles », modification en attente sans toucher au texte en ligne ; article depuis un ticket résolu ou fermé ; export `.zip` et import `.md` / `.zip` ; migration 126) | 2.6 |
| 3.2 | Incident majeur : chronologie, communications propagées, organisations et services touchés | PARTIAL → **TESTED** (état, chronologie, mise à jour diffusée sur les tickets liés, aux demandeurs une fois chacun, et sur la page de statut avec ses abonnés ; périmètre par organisations, services et composants ; tickets liés à la main ou d'un coup ; panneau de la fiche ticket ; migration 127) | — |
| 3.3 | Mentions `@équipe` | PARTIAL → **TESTED** (`@Nom de l'équipe` dans les notes, suggestions, une notification par personne, nom le plus long entre grade et équipe, langue de chacun ; sans migration) | — |
| 3.4 | Centre de notifications persistant (lu / non lu, historique, regroupement, ne pas déranger, résumé) | PARTIAL → **TESTED** (notifications gardées 90 jours, lues ou non, synchronisées entre onglets ; regroupement par ticket ; page d'historique ; ne pas déranger jusqu'à une date ou à heures calmes, sans bulle, push, MP ni SMS ; résumé quotidien ou hebdomadaire par e-mail ; migration 128) | — |
| 3.5 | Administrateur délégué côté client | MISSING → **TESTED** (rôle donné par le staff sur la fiche contact ; dans l'espace membre, contacts de l'organisation et de ses filiales : ajout par e-mail avec invitation, responsables, retrait ; ni soi-même, ni un autre administrateur, ni une autre organisation ; connexion par e-mail des contacts ajoutés ; journal ; migration 129) | 2.6 |
| 3.6 | Dashboard : panneaux redimensionnables, fuseau et format de date personnels, préférences synchronisées | PARTIAL → **TESTED** (panneau de la fiche ticket et vue fractionnée redimensionnables à la souris et au clavier ; fuseau, ordre des dates et heure 12 / 24 h appliqués à toutes les dates du dashboard staff ; thème, menu, panneaux et dates suivent le compte ; sans migration d'espace) | — |
| 3.7 | Rapports : constructeur (dimensions, tableaux croisés, comparaison de périodes), percentiles partout, mode NOC, méthodes de calcul documentées | PARTIAL → **TESTED** (constructeur : lignes, colonnes ou tableau croisé, 12 dimensions dont mois et semaine, 11 mesures, période précédente, lien partageable, CSV ; 90e centile à côté de chaque médiane de délai ; écran NOC plein écran relu toutes les 30 s ; méthodes de calcul dans la documentation et sous les rapports ; sans migration) | — |
| 3.8 | Accessibilité WCAG 2.2 AA, vérifications manuelles | PARTIAL (2.1 AA automatique) → **TESTED** pour l'automatique et le clavier (règles WCAG 2.2 AA d'axe-core sur toutes les pages du test de fumée ; test clavier scripté : lien d'évitement, focus visible et non masqué, fenêtres modales, alternatives au glissement, raccourcis à une touche désactivables ; anciens défauts corrigés). **Reste PARTIAL** : la vérification par une personne (lecteurs d'écran, zoom 400 %, couleurs forcées, commande vocale) n'est pas faite ; la liste est dans `docs/guide/accessibilite.md` | — |

## Phase 4 — Qualité professionnelle

| # | Élément | État initial |
|---|---|---|
| 4.1 | Jeux de charge 10 000 / 100 000 / 1 000 000 tickets, objectifs mesurés | PARTIAL → **TESTED** (`VOLUME=10k|100k|1m`, objectifs dans `tests/load/volumes.json`, tous tenus en local le 11 décembre 2026 : 113 / 132 / 61 requêtes par seconde au dashboard, 95e centile 1,0 / 0,73 / 1,6 s, création 143 / 151 / 152 par seconde, lecture lourde la plus lente 0,24 / 1,5 / 4,4 s ; à 1 000 000 avant correction : 10 requêtes par seconde, 95e centile 9,8 s, création 3 par seconde ; migration 130 ; chiffres dans `docs/guide/performances.md`). En CI, seul le volume 10 000 tourne chaque semaine ; 100 000 et 1 000 000 à la demande, pas encore lancés sur les machines de GitHub |
| 4.2 | Tests de concurrence (deux techniciens, deux modifications) | MISSING → **TESTED** (10 vérifications « concurrence v12 » qui lancent deux requêtes au même moment : fermeture, réouverture, fusion, fusions croisées, réponses, deux champs, attributions, validations ; 6 défauts trouvés et corrigés, les tests échouent sur l'ancien code ; sans migration). Les champs personnalisés ont leur valeur attendue depuis la v12.3 ; les tags, l'escalade, les compétences et la visibilité depuis la v21.0 (`tests/integration/homeDay.js` : deux requêtes au même moment, une seule passe ; échec vérifié sur l'ancien code). Sans valeur attendue, un appel d'API garde son comportement |
| 4.3 | Tests multi-tenant offensifs systématiques par route | PARTIAL (corps malformés sur toutes les routes) → **TESTED** (804 routes lues dans `web/server.js`, 4000 requêtes depuis l'espace A vers l'espace B ; deux oracles : témoin de B absent de toutes les réponses, B inchangé ; aucune fuite trouvée ; le test détecte une fuite et une écriture introduites exprès). Limite : un seul corps par route, les routes qui valident leur corps finement sont surtout testées jusqu'à leur validation |
| 4.4 | Clés API : expiration, rotation, comptes de service | TESTED |
| 4.5 | Journal d'audit chaîné (inaltérable) | TESTED |
| 4.6 | CI : CodeQL, analyse de l'image, SBOM | MISSING → **TESTED** pour CodeQL, l'analyse de l'image et l'inventaire en CI ; l'inventaire est joint à chaque release (vérifié sur la v15.0.0) |
| 4.7 | PRA : RPO et RTO documentés, test de restauration automatisé dans la CI | PARTIAL → **TESTED** (guide « Reprise après sinistre », `npm run test:restore` en CI, pièces jointes et images enfin sauvegardées, essai de restauration chronométré sur les vraies données, fréquence réglable) |
| 4.8 | Exemples d'intégration (Python, JS, PowerShell, cURL, n8n, Power Automate) | PARTIAL (un `curl` par route dans le dashboard, dont certains faux) → **TESTED** (`docs/public/examples/`, page « Exemples d'intégration », quatre langages dans « Documentation API » ; exécutés dans la suite d'intégration, n8n à la demande avec `N8N=1`). **Power Automate reste PARTIAL** : format validé avec le schéma de Microsoft et appels HTTP envoyés à un vrai Datick, mais jamais exécuté chez Microsoft. Windows PowerShell 5.1 : compatibilité vérifiée par analyse seulement |
| 4.9 | Pièces jointes : type MIME réel partout, quotas par espace, nettoyage des orphelins | PARTIAL → **TESTED** (type lu dans le contenu, programme renommé refusé, limite par espace réglée par le propriétaire de l'instance, nettoyage de nuit et à la demande, fichiers effacés avec leur ticket, leur membre ou leur espace) |
| 4.10 | Détection de secrets dans les messages, partage de secret à usage unique | MISSING → **TESTED** (reconnaissance dans six langues, trois modes par espace, secret masqué gardé chiffré et lu au journal, partage et demande par lien à usage unique) |

## Phase 5 — Facultatif

| # | Élément | État initial |
|---|---|---|
| 5.1 | Module IA désactivé par défaut, fournisseurs interchangeables | MISSING → **TESTED** (résumé, réponse proposée, correction, traduction ; Claude ou service compatible OpenAI ; jamais d'action sans une personne ; non essayé avec un vrai fournisseur) |
| 5.2 | Recherche sémantique | MISSING → **TESTED** (base de connaissances, côté staff ; service compatible OpenAI, éteinte par défaut ; les tickets n'y sont pas, volontairement ; essayée avec un service simulé, étalonnage vérifié sur trois vrais modèles) |

## Déjà en place (non repris)

Canaux Discord / e-mail / portail / widget / API, fiche contact unique, tâches, fusion et découpage, confidentiels, notes, macros, procédures, SLA et OLA en heures ouvrées, catalogue, ITIL (problèmes, changements, CAB, mises en production), CMDB, organisations et contrats, OIDC / SAML / LDAP / SCIM / passkeys / 2FA, règles automatiques, notifications multicanales, intégrations, ClamAV, audit et SIEM, RGPD, multi-espaces, sauvegardes et restauration, haute disponibilité, mise à jour réversible, PWA, six langues, EcoWatch.
