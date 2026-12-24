# Équipe et permissions

## Les comptes

| Rôle | Accès |
|---|---|
| **Nouveau** | Page d'attente, aucun accès, jusqu'à ce qu'un grade lui soit attribué |
| **Support** | Le dashboard, limité aux **permissions de ses grades** — sans grade, aucun droit |
| **Fondateur** | Tout, sur son serveur : paramètres, équipe, blacklist, transcripts, clés API… |

Le **fondateur** d'un serveur est la personne qui a invité le bot (à défaut, le propriétaire du serveur) ; il peut en nommer d'autres. Le **propriétaire de l'instance** est fondateur sur tous les serveurs.

**Accès par rôle Discord** : les membres qui ont un rôle *support* ou *chef support* choisi dans **Réglages → Connexion et sécurité** obtiennent un compte à leur connexion, avec le grade associé. Ils le perdent avec le rôle Discord (vérifié à la connexion puis toutes les 5 minutes). Les comptes gérés à la main dans **Équipe** ne sont jamais touchés par cette synchronisation.

À la connexion, un membre du staff qui n'a accès qu'à un serveur arrive directement sur son dashboard.

## La vue d'ensemble

**Réglages → Équipe → Vue d'ensemble** dit ce qui attend quelqu'un, un sujet ouvert à la fois, et permet de le traiter sur place :

- les personnes qui **attendent d'entrer**, et celles qui sont dans l'équipe **sans aucun grade**, donc sans aucun droit ;
- les **invitations** en attente ou restées sans réponse, à **renvoyer** (nouveau lien, valable 7 jours) ou à révoquer ;
- les comptes **sans double authentification**, et ceux que l'exigence de l'espace bloque déjà (fondateurs) ;
- les groupes d'**accès par tag** et les **équipes** où il manque quelqu'un (fondateurs) ;
- les personnes sans équipe, et les comptes qui ne sont pas venus depuis **90 jours** ;
- les **absences** des 14 prochains jours, avec le nombre de tickets ouverts que chaque personne garde à son nom.

L'onglet **Absences** les planifie. L'onglet **Historique** dit qui a changé quoi dans les droits : rôles, grades, permissions ajoutées ou retirées, groupes, invitations, équipes. Il demande la permission `view_audit`, comme le journal dont il vient.

## La liste et la fiche d'une personne

**Réglages → Équipe → Personnes** liste les membres du staff, avec une recherche et des filtres. Elle est ouverte aux fondateurs et à la permission `manage_users`. Un clic ouvre la **fiche** de la personne :

- ses **grades** et son **rôle** ; un grade donné ou retiré est d'abord **montré** : ce que la personne pourra faire en plus ou en moins, et combien de tickets ouverts elle verra. Rien ne change avant **Appliquer** ; nommer quelqu'un **Fondateur** demande une confirmation, puisqu'il aura tous les droits ;
- **Ce que voit cette personne** : ses droits en bref, puis un par un avec le grade qui les donne. **Voit-elle ce ticket ?** répond pour un ticket précis, et dit pourquoi : droit manquant, grade, tag réservé ou ticket confidentiel ;
- ses absences, l'historique de ses droits et, pour les fondateurs, son activité.

![La fiche d'une personne : ce qu'elle voit et d'où viennent ses droits](/images/equipe-personne.png)

## Inviter quelqu'un

Le bouton **Inviter** de la page **Équipe** envoie une invitation par e-mail, avec le rôle (*Support* ou *Fondateur*) et, pour le support, un grade, puisque sans grade il n'a aucun droit. La personne reçoit un lien valable **7 jours**, qui ne sert qu'**une fois** :
- sans compte, elle crée le sien (nom et mot de passe), l'adresse étant confirmée par le lien ;
- avec un compte qui utilise déjà cette adresse, elle se connecte d'abord, puis revient à l'invitation ;
- déjà connectée, c'est ce compte qui rejoint l'équipe.

L'invitation part par l'[e-mail de l'instance](./instance), qui doit être configuré. La liste montre les invitations en attente, acceptées, révoquées et expirées ; **Révoquer** annule un lien pas encore utilisé, et inviter à nouveau la même adresse remplace l'invitation en attente. Seul un fondateur invite un fondateur ; un membre avec la permission `manage_users` invite au rôle support, avec un grade dont il a déjà les permissions. Un membre invité est géré à la main : la synchronisation des rôles Discord ne le retire jamais.

## Les grades

Un grade est un ensemble de permissions. Chaque action du dashboard et des commandes Discord est vérifiée côté serveur.

| Permission | Autorise |
|---|---|
| `view_tickets` | Voir les tickets, notes, historique, recherche, notifications |
| `reply_ticket` | Répondre, noter, programmer, renommer, changer la priorité, le statut ou le sujet, tags |
| `claim_ticket` | Prendre en charge ou libérer un ticket, l'attribuer, le confier à une équipe, l'escalader |
| `close_ticket` | Fermer ou rouvrir un ticket |
| `manage_participants` | Ajouter ou retirer des participants |
| `create_ticket` | Ouvrir un ticket pour un membre |
| `view_transcripts` | Consulter les transcripts |
| `manage_users` | Attribuer des grades (pas à soi-même, ni un grade plus puissant que les siens), inviter au rôle support |
| `manage_grades` | Créer et modifier des grades, restreindre la visibilité d'un ticket |
| `manage_settings` | Tags, FAQ (la lire est ouvert à tout le staff), champs, procédures, incidents, santé du serveur |
| `manage_rules` | Écrire les [règles automatiques](./automatismes#les-regles-automatiques) |
| `approve_kb` | Accepter ou refuser un article avant sa publication |
| `manage_costs` | Voir et modifier les coûts, les taux et les budgets |
| `view_audit` | Consulter le journal et les chiffres de toute l'équipe |

### Créer ou modifier un grade

![Un grade : ses droits par domaine](/images/grade.png)

**Réglages → Grades** ouvre la liste, puis chaque grade a sa page. Les droits y sont rangés par domaine (tickets, base de connaissances, suivi et coûts, administration), chacun avec une phrase qui dit ce qu'il ouvre.

- **Partir d'un modèle** : *Lecture seule*, *Support*, *Référent* ou *Responsable d'équipe*. Rien n'est créé avant l'enregistrement. Sans aucun grade, la liste propose de créer d'un coup ceux que tu coches ; personne ne les reçoit tout seul.
- **Copier** un grade existant, ou **comparer** tous les grades côte à côte.
- **Avant d'enregistrer**, la page dit **qui gagne et qui perd quoi**. Un droit qu'une personne garde par un autre grade n'est pas compté comme perdu.

Une mise à jour ne change jamais les droits de quelqu'un.

Un grade peut avoir un **parent** : les membres du parent voient aussi ce que voient les grades enfants. Un ticket **restreint à un grade** n'est visible que de ce grade, de ses parents et des fondateurs — sur Discord aussi, où son salon est fermé aux autres.

## Réserver des tickets à une partie de l'équipe

**Accès par tag** (fondateurs, *Réglages → Équipe et sécurité*) : des groupes de membres du staff, rattachés à un ou plusieurs **tags**. Un ticket qui porte l'un de ces tags n'est plus visible que des membres du groupe et des fondateurs, partout : liste, fiche, recherche, statistiques, notifications, commandes Discord, salon du ticket. Utile pour une équipe Comptabilité, Modération, Partenariats…

La liste dit l'état de chaque groupe : sans tag il ne limite rien, sans personne seuls les fondateurs voient ses tickets. Chaque groupe a sa page : à gauche ses tags et ses personnes, à droite, avant d'enregistrer, **qui verra plus de tickets et qui en verra moins**.

## Les équipes et leurs files

**Équipe → Équipes** (fondateurs) regroupe le staff en équipes (« Facturation », « Technique »…), jusqu'à 30 :

| Réglage | |
|---|---|
| **Membres** | Le staff de l'espace qui en fait partie (une personne peut être dans plusieurs équipes) |
| **Sujets et tags** | Un nouveau ticket d'un de ces sujets, ou portant un de ces tags (posés par les [règles par sujet](./tickets) ou par une [adresse e-mail](./integrations#tickets-par-e-mail)), va à l'équipe |
| **Attribution** | *Aucune* : le ticket attend dans la file de l'équipe. *Tour à tour* : chaque membre à son tour. *Selon la charge* : au membre qui a le moins de tickets ouverts |
| **Plafond** | Tickets ouverts au plus par personne ; au-delà, on passe au suivant (0 = sans plafond) |
| **Délai interne (OLA)** | Réglé dans **Réglages → SLA et horaires → Objectifs**, avec un lien depuis l'équipe. Le temps que l'équipe se donne pour un ticket, compté **depuis son arrivée chez elle**, en heures ouvrées de ses horaires, en pause pendant l'attente du demandeur ; avec ses niveaux d'escalade (par exemple « à 100 %, passer à l'équipe Niveau 2 ») |

L'attribution automatique passe les membres **absents** ou **en vacances**, ceux qui **ne peuvent pas voir** le ticket (grade, rôles rattachés à des tags) et ceux au plafond ; si personne n'est disponible, le ticket reste dans la file de l'équipe. Les tickets **confidentiels** ne sont jamais routés. L'attribution est notée au journal du ticket et la personne est prévenue comme pour une attribution à la main.

### Niveaux de support et escalade

Une équipe peut avoir un **niveau** (1, 2, 3… : *Niveau* dans son réglage). Sur la fiche d'un ticket ouvert, **Escalader au niveau N** (permission d'attribuer) le confie à l'équipe du **niveau suivant** — le plus bas au-dessus de celui de son équipe ; un ticket sans équipe, ou dont l'équipe n'a pas de niveau, va au niveau le plus bas. Un **motif** est demandé : il est noté en note interne et au journal. Les personnes attribuées lâchent le ticket (sauf **Garder les personnes attribuées**), et la nouvelle équipe l'attribue comme elle le fait d'habitude. Une [règle](./automatismes#les-regles-automatiques) peut aussi escalader (action **Escalader au niveau supérieur**). Un ticket confidentiel ne change jamais d'équipe.

Dans **Analytiques → Rapports**, la colonne **Escaladés** compte, par équipe, les tickets qu'elle a fait monter et leur part ; pour les autres regroupements, les tickets escaladés au moins une fois. Elle est dans les exports.

### Compétences et langues

![Compétences de l'espace et du staff](/images/competences.png)

**Équipe → Compétences** : les fondateurs créent les compétences de l'espace (« Réseau », « Comptabilité »…) et disent qui a lesquelles ; chacun indique les **langues** dans lesquelles il répond. Un ticket **demande** des compétences : celles de son **sujet** (réglées plus bas sur la même page ; une catégorie couvre ses sous-catégories), celles qu'une [règle](./automatismes#les-regles-automatiques) ajoute (action **Compétence demandée**, à placer avant l'action **Équipe**) et celles ajoutées sur la fiche (permission **Répondre**).

Une équipe qui attribue toute seule choisit d'abord parmi les membres qui ont **toutes** les compétences demandées, puis parmi eux ceux qui **parlent la langue du demandeur** (celle de ses messages, quand le bot répond dans la langue de chacun). Si personne ne convient, toute l'équipe reste possible, comme avant. Les compétences et les sujets font partie de l'[export de configuration](./integrations#sauvegarde-de-la-configuration) ; qui a quelle compétence reste propre à l'espace.

Chaque membre retrouve les tickets de ses équipes dans **Ma file → Mes équipes**. La fiche ticket montre son équipe et permet de la changer (permission d'attribuer) : confier le ticket à une équipe qui attribue le donne aussitôt à un de ses membres s'il n'a personne. La liste des tickets se filtre par équipe ou « Sans équipe ». Supprimer une équipe laisse ses tickets, sans équipe.

## Double authentification

![Profil, Sécurité : les moyens de connexion, la double authentification et les sessions](/images/profil-securite.png)

- Chacun peut activer la **2FA** (application TOTP) dans son **Profil**, avec 10 codes de secours, et y ajouter des **passkeys** (v11) : empreinte, visage, code de l'appareil ou clé de sécurité, pour se connecter sans mot de passe ou à la place du code.
- **Profil → Vue d'ensemble → Sécurité de mon compte** dit ce qui manque et y mène : double authentification absente, codes de secours bientôt épuisés, un seul moyen de connexion, sessions inutilisées depuis 30 jours, connexions arrêtées au code. Ce sont des conseils, visibles de la personne seule. **Profil → Sécurité** réunit les moyens de connexion, la double authentification, les passkeys et les sessions.
- Un fondateur peut l'**imposer** aux fondateurs ou à tout le staff (**Réglages → Connexion et sécurité**).
- **Déconnexion après inactivité** réglable (15 minutes à 8 heures).
- **Lecture hors ligne** (v15.0), interdite par défaut : une fois permise ici, chacun l'active dans son Profil, appareil par appareil. Sans réseau, le dashboard montre alors le texte de ses 30 derniers tickets ouverts ([ce qui est gardé](./securite#lecture-hors-ligne)).
- Une connexion depuis un **nouvel appareil** envoie un MP au titulaire du compte.

## Organisation au quotidien

- **À faire maintenant**, en haut de la page d'accueil : tes tickets en retard ou bientôt, les réponses qui t'attendent, les tickets non attribués de tes équipes, les accords qu'on te demande (tickets, changements, comité, articles), tes tâches en retard, tes rappels, et pour un membre du support ses tickets sans nouveau message depuis 4 h. Chaque ligne mène au bon endroit ; un groupe vide n'est pas affiché.
- **Prévu aujourd'hui** : ce que la journée tient encore, heure par heure (tâches, rappels, échéances de tes tickets, messages programmés, changements que tu mènes, comités, créneaux du planning), et qui est absent dans tes équipes. Quand il ne reste rien, la prochaine chose prévue dans les sept jours.
- **Ce qui a bougé** : ce que les autres ont fait depuis trois jours sur les tickets que tu as ou que tu suis (message reçu, réponse, note, priorité, équipe…), sans le texte des messages. **Derniers tickets** montre à la place les derniers tickets de l'espace.
- **Chiffres de l'espace**, en bas de l'accueil : quatre toujours affichés, les autres rangés par sujet (délais et satisfaction, activité, priorités, heures d'arrivée, équipe), un seul ouvert à la fois et gardé dans l'adresse.
- **Disponibilité** (disponible, occupé, absent) sous son nom dans le menu, **mode vacances** et **absences planifiées** (Profil pour soi, Équipe pour les autres).
- **Mon activité** : tous ses chiffres sur une page (tickets fermés et pris en charge, réponses, première réponse, notes, temps passé, place du mois), sur 7, 30 ou 90 jours, ce mois-ci, le mois dernier ou depuis le début, comparés à la période d'avant et à l'équipe. En dessous : l'évolution sur 12 semaines, les 8 dernières semaines jour par jour, les avis reçus et les derniers tickets. L'**objectif du mois** est celui de l'espace (50 tickets traités) ou le tien, que toi seul vois. L'ancienne page « Mes stats » y mène.
- **Équipe → Statistiques** (fondateurs) : les chiffres de chacun pour le mois en cours ou le mois dernier, comparés au mois précédent.
- **Analytiques** : volume, délais, satisfaction, comparaison de périodes, réouvertures, temps passé, [rapports](#les-rapports), [constructeur de rapports](#le-constructeur-de-rapports), [mode NOC](#le-mode-noc), exports et rapports hebdomadaire et mensuel. La page s'ouvre sur une [galerie](#la-galerie-des-rapports) ; les rapports sont rangés en quatre groupes (**Activité**, **Délais et qualité**, **Équipe**, **Rapports**). La **période** se choisit une fois, en haut (aujourd'hui, cette semaine, ce mois-ci, 7, 30 ou 90 jours, 12 mois, dates libres d'un an au plus) : elle vaut pour toutes, sauf la prévision et l'état actuel des tickets ouverts, et reste dans l'adresse de la page.

![Mon activité : ses chiffres, semaine par semaine](/images/activite.png)

## Écrire à toute l'équipe

Menu **Newsletter** (fondateurs, espace relié à Discord) : un message privé Discord à toute l'équipe présente. Les personnes en vacances ne sont pas prévenues, et un compte sans Discord ne peut pas le recevoir : la page les nomme avant l'envoi.

![La fiche d'un message : qui l'a reçu, qui l'a manqué et pourquoi](/images/newsletter.png)

- **Écrire un message** : le texte à gauche, le message comme il arrivera à droite. **M'envoyer un essai** n'écrit qu'à toi.
- **Maintenant** demande une confirmation, avec le nombre de personnes. **Plus tard** le programme ; tu peux le modifier ou l'annuler jusqu'au départ, et la liste des destinataires est faite à ce moment-là.
- **La fiche d'un message** dit qui l'a reçu, qui l'a manqué et pourquoi. **Reprendre les échecs** n'écrit qu'à ceux qui ne l'ont pas reçu. **Arrêter l'envoi** laisse le message à ceux qui l'ont déjà.
- Si Datick redémarre pendant un envoi, la suite part toute seule et personne ne reçoit deux fois le message. Celui à qui Datick écrivait à cet instant est marqué **Incertain** et n'est pas recontacté.

Un envoi par minute au plus, 2000 caractères titre compris.

## Les tableaux de bord

Menu **Tableaux** : il s'ouvre sur le dernier tableau regardé sur cet appareil. **Tous les tableaux** les liste, avec qui les voit et ce qui cloche (un bloc qui vise une équipe supprimée, par exemple) ; **Écrans muraux** règle les écrans du [mode NOC](#le-mode-noc).

### Composer un tableau

![Un tableau en cours de composition, avec les vrais chiffres](/images/tableau-modifier.png)

**Nouveau tableau** propose six tableaux prêts à l'emploi : **Ma journée**, **Suivi d'une équipe**, **Suivi d'un client**, **Urgences**, **Qualité du support**, **Pannes et demandes** ; on peut aussi partir de rien. Le tableau s'affiche tout de suite avec tes vrais chiffres, et rien n'existe avant **Enregistrer le tableau**.

| Bloc | Ce qu'il montre |
|---|---|
| **Un nombre** | Tickets ouverts, ouverts sans attribution, mes tickets ouverts, en attente du demandeur, objectifs SLA dépassés, tickets créés ou fermés sur la période |
| **Courbe** | Les tickets créés et fermés, jour par jour |
| **Liste** | Les tickets ouverts, urgents d'abord |
| **Objectifs SLA tenus** | La part des délais tenus, en prise en charge et en résolution |
| **Satisfaction** | La moyenne, la part de 4 ou 5, la répartition |
| **Résolution au premier contact** | Voir [les méthodes de calcul](#methodes-de-calcul) |

- **Déplacer** : par la poignée à la souris, par les deux flèches du bloc au doigt, ou par les flèches du clavier quand la poignée est choisie.
- **Régler un bloc** : clique sur son titre. On choisit ce qu'il montre, son titre, sa largeur, sa période et sur quels tickets il porte (équipe, organisation et ses sous-organisations, priorité, type, sujet).
- **Pour tous les blocs** : une équipe, une organisation ou une période donnée d'un coup à tout le tableau.
- **Versions précédentes** : chaque enregistrement garde la version d'avant (les 20 dernières) ; **Reprendre** la remet dans l'éditeur, à enregistrer.

Sous un nombre, **Voir les tickets** montre ceux qui sont derrière.

### Partager

Un tableau est **pour toi**, **avec une équipe** dont tu fais partie, ou (fondateurs) **avec tout le staff** ; l'éditeur dit qui le verra. Seul son auteur le modifie ; les autres peuvent **En faire le mien**, une copie à eux. Les chiffres sont toujours calculés pour **qui regarde** : un ticket que quelqu'un n'a pas le droit de voir n'y est ni compté ni listé pour lui.

## Les rapports

![Les rapports : volume, délais, satisfaction par équipe](/images/rapports.png)

### La galerie des rapports

**Analytiques** montre d'abord tous les rapports, chacun avec la question à laquelle il répond, et une recherche. On en ouvre un à la fois ; **Tous les rapports** ramène à la galerie. On y trouve aussi :

- **À regarder** : les envois programmés qui ne sont pas partis, avec la raison ;
- **Rapports enregistrés** : les tableaux du constructeur gardés sous un nom, les tiens et ceux partagés avec le staff ;
- **Tableaux déjà écrits** : la charge par équipe, les délais par priorité, un an mois après mois, chaque organisation, les jours chargés, les canaux, les sujets qui traînent.

Le **Rapport hebdomadaire** et le **Rapport mensuel** (fondateurs et permission **Journal d'audit**) se lisent ici avant de partir dans leur salon ; le mensuel se télécharge aussi en PDF, pour le mois choisi.

### Les rapports par groupe

**Analytiques → Rapports → Rapports par groupe** regroupe les tickets ouverts sur la période choisie en haut de la page :

| Regrouper | |
|---|---|
| **Par équipe** | Les [équipes](#les-equipes-et-leurs-files), plus « Sans équipe » |
| **Par catégorie** | La catégorie du sujet : une sous-catégorie (« Facturation › Remboursement ») compte dans sa catégorie |
| **Par sujet** | Le sujet complet, sous-catégorie comprise |
| **Par canal** | Discord, e-mail, ou web (espace membre et widget) |
| **Par type** | Incidents et demandes, si l'espace utilise les [types](./tickets#les-types-incident-ou-demande) |
| **Par organisation** | Les [organisations](./tickets#les-organisations) des demandeurs, plus « Sans organisation » |
| **Par personne** | La première personne attribuée, plus « Sans attribution » |
| **Par priorité** | Basse, normale, urgente |

Pour chaque groupe : tickets ouverts, fermés, encore ouverts, délai médian et **90e centile** de première réponse, durée médiane et 90e centile jusqu'à la fermeture, note moyenne (et nombre de notes), temps passé, escaladés, et **résolution au premier contact** : la part des tickets fermés qui l'ont été avec **une seule réponse** du staff (les notes internes ne comptent pas) et jamais rouverts, parmi les tickets fermés qui ont reçu au moins une réponse. Le même tableau se télécharge en **CSV**, **XLSX** (classeur Excel, LibreOffice, Numbers) ou **PDF**. Il peut aussi [partir tout seul par e-mail](#les-rapports-programmes). Les chiffres ne comptent que les tickets que la personne a le droit de voir : un ticket confidentiel ou restreint à un grade n'y entre pas pour les autres ; les tickets fusionnés dans un autre ne sont comptés qu'une fois.
- **Journal** : chaque action, avec son auteur et sa source (dashboard, Discord, automatisme, API), filtrable et exportable.

### Le constructeur de rapports

**Analytiques → Constructeur** compose son propre tableau :

- **Lignes** : un regroupement, ceux des rapports plus **État** (ouverts, fermés), **Mois**, **Semaine** et **Jour de la semaine** (date d'ouverture).
- **Colonnes** : les **mesures** choisies côte à côte, ou un **second regroupement** pour un **tableau croisé** (par exemple équipe × priorité), avec une mesure. Au-delà de 20 colonnes, les moins fournies sont réunies dans « Autres ».
- **Mesures** : tickets ouverts, fermés, encore ouverts, première réponse et résolution (**médiane** et **90e centile**), note moyenne, prise en charge et résolution **dans le délai** SLA, temps passé.
- **Comparer à la période précédente** : chaque chiffre montre sa valeur sur la période de même longueur juste avant, et l'écart (vert quand il s'améliore, rouge sinon). Avec un regroupement par mois, semaine ou jour, seule la ligne **Total** est comparée.

Le choix est dans l'adresse de la page : **Copier le lien** le partage. **Enregistrer ce tableau** le garde sous un nom dans la galerie, pour toi seul ou, pour les fondateurs et la permission **Journal d'audit**, partagé avec le staff. Seuls les choix sont gardés : chacun voit les chiffres des tickets qu'il a le droit de voir. Le tableau s'exporte en **CSV**, **XLSX** ou **PDF**. Comme les autres rapports, il ne compte que les tickets que tu as le droit de voir.

### Les rapports programmés

**Analytiques → Rapports programmés** (fondateurs et permission **Journal d'audit**) réunit ce qui part tout seul par e-mail. Un envoi s'écrit sur sa page, en trois parties :

- **Contenu** : tous les chiffres par groupe, un tableau du constructeur, ou le rapport mensuel en PDF ; la période couverte et le format (**XLSX**, **PDF**, **CSV**) ;
- **Envoi** : chaque semaine le jour choisi, ou chaque mois du 1 au 28, à l'heure et dans le fuseau choisis ;
- **Destinataires** : 20 adresses au plus. Les fondateurs écrivent à toutes, les autres à leur propre adresse confirmée.

À droite, l'e-mail et sa pièce jointe tels qu'ils partiraient maintenant, et les trois prochaines dates. **M'envoyer un essai** l'envoie à ta propre adresse ; **Envoyer maintenant** l'envoie à ses destinataires sans changer la prochaine date. Un envoi se met **en pause** depuis la liste. Les chiffres sont ceux que son **auteur** a le droit de voir ; le rapport mensuel compte tous les tickets, et ne part plus si son auteur perd ce droit.

**Historique des envois** garde un an : quand, à qui, et le résultat. Si une adresse est refusée, les autres reçoivent quand même le rapport, et la raison est écrite. Les fondateurs y voient aussi les rapports hebdomadaire et mensuel publiés dans Discord et ceux des organisations. Le fichier envoyé n'est pas conservé.

### Les tickets derrière un chiffre

Un chiffre souligné en pointillés s'ouvre : il montre les tickets qu'il compte, du plus récent au plus ancien (200 au plus). C'est le cas dans les rapports, le constructeur, la comparaison entre périodes, les réouvertures et **Voir les chiffres** sous les graphiques. Un taux de respect des délais SLA ouvre les tickets **hors délai**. La liste ne montre que les tickets que tu as le droit de voir.

Pour travailler ces données dans un autre outil : [Power BI, Excel et Metabase](./integrations#power-bi-excel-et-metabase).

### La prévision de charge

**Analytiques → Prévision** annonce les tickets à attendre sur **2 ou 4 semaines**, pour tout l'espace ou une équipe :

- le **total attendu** et sa fourchette, comparé aux jours qui précèdent ;
- les tickets **encore ouverts à la fin**, au rythme actuel des fermetures ;
- le **temps à prévoir**, si le temps passé est noté sur au moins 10 tickets fermés ;
- le **jour le plus chargé**, et les jours où des personnes sont absentes.

![La prévision de charge](/images/prevision.png)

Le calcul est simple : la moyenne de chaque jour de la semaine sur les 12 dernières semaines, où les plus récentes comptent plus. La fourchette contient 8 jours sur 10. La page indique aussi de combien la méthode s'est trompée sur les quatre dernières semaines. Un événement inhabituel (panne, lancement, soldes) ne peut pas être deviné. Il faut **28 jours** de tickets ; avant, aucun chiffre n'est affiché. Le tableau s'exporte en **CSV**, et ne compte que les tickets que tu as le droit de voir.

### Le mode NOC

**Analytiques → Mode NOC** ouvre un écran sans menu, lisible de loin, pour un écran mural : tickets ouverts et sans personne attribuée, **sans première réponse** (et depuis quand attend le plus ancien), **objectif SLA dépassé** et à moins d'une heure de l'échéance, priorités urgentes, tickets ouverts et fermés **aujourd'hui** avec la médiane et le 90e centile de première réponse du jour, **incidents majeurs** en cours, charge **par équipe** et les tickets qui attendent depuis le plus longtemps. Il se met à jour toutes les 30 secondes et quelques secondes après un changement de ticket. **Plein écran** (ou la touche **F**) occupe tout l'écran ; **Échap** en sort.

**Régler un écran** : **Tableaux → Écrans muraux** (ou **Créer un écran** depuis le mode NOC). L'aperçu montre l'écran avec les chiffres du moment.

![Un écran mural : ses réglages et son aperçu](/images/ecran-mural.png)

| Réglage | Ce qu'il fait |
|---|---|
| **Vues** | Jusqu'à 8, montrées l'une après l'autre : les chiffres du moment, pour tout le support ou une équipe, avec les blocs choisis dans l'ordre voulu, ou un de tes tableaux |
| **Seuils** | À partir de quel nombre un chiffre passe en orange, puis en rouge, avec un signe |
| **Affichage** | La taille du texte, la durée de chaque vue, et masquer le sujet des tickets si des visiteurs passent devant |
| **Nom et partage** | Pour toi, une équipe, ou (fondateurs) tout le staff |

Chaque écran a son adresse (`/noc?ecran=…`), à ouvrir sur le poste du mur ; un changement fait depuis un bureau y arrive seul en cinq minutes au plus. Les flèches du clavier passent d'une vue à l'autre, **Arrêter la rotation** reste sur la vue affichée. Sans écran choisi, `/noc` montre l'affichage décrit plus haut. Un écran montre ce que voit **le compte connecté dessus** : prends un compte sans accès aux tickets confidentiels.

### Méthodes de calcul

| Chiffre | Calcul |
|---|---|
| Tickets pris en compte | Ceux **ouverts** sur la période, sans les tickets fusionnés dans un autre ni ceux que la personne n'a pas le droit de voir |
| Première réponse | De l'ouverture à la première réponse du staff au demandeur ; les notes internes ne comptent pas ; seuls les tickets qui ont reçu une réponse entrent dans le calcul |
| Résolution | De l'ouverture à la fermeture, pour les tickets fermés ; en heures, à un dixième près |
| Médiane | La valeur du milieu ; avec un nombre pair de valeurs, la moyenne des deux du milieu |
| 90e centile | Méthode du **rang le plus proche** : la plus petite valeur telle qu'au moins 90 % des tickets ont pris ce temps ou moins (sur 10 tickets, le 9e plus rapide) |
| Dans le délai | Part des tickets dont l'objectif de la [politique SLA](./mettre-en-place-un-sla) a été tenu, parmi ceux qui avaient cet objectif et l'ont atteint |
| Note moyenne | Moyenne des notes (1 à 5) laissées sur les tickets du groupe |
| Temps passé | Somme du temps saisi sur les tickets du groupe |
| Totaux | Recalculés sur tous les tickets concernés : la médiane du total n'est ni la somme ni la moyenne des médianes |
| Période précédente | La période de même longueur juste avant celle choisie |
| Mode NOC, « aujourd'hui » | Depuis minuit, heure du serveur ; « bientôt hors délai » : échéance de prise en charge ou de résolution dans l'heure, hors tickets en pause |

Ces méthodes sont aussi rappelées sous les rapports, dans **Méthodes de calcul**.
