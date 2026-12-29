# Automatismes

Toutes les tâches planifiées passent par **BullMQ** (Redis) : chacune ne s'exécute qu'une fois, et le planning survit aux redémarrages.

| Automatisme | Ce qu'il fait |
|---|---|
| **Inactivité du membre** | Avertissement, puis fermeture si le membre ne répond plus |
| **Inactivité du staff** | Avertissement, puis fermeture si le staff ne répond pas |
| **Rappel staff** | MP au responsable d'un ticket sans réponse depuis N heures (au plus une fois par jour) |
| **Escalade** | Alerte dans un salon, puis fermeture, pour les tickets urgents sans réponse prolongée |
| **Délai par statut (SLA)** | Temps restant affiché, ticket « Hors délai » au-delà |
| **Messages programmés** | Envoi à une date et une heure précises ([détails](./tickets#messages-programmes)) |
| **Questions sans réponse** | Ouvre sans sujet le ticket d'un membre qui n'a pas répondu à la question du sujet |
| **Absences planifiées** | Mode vacances au début de l'absence, retiré à la fin |
| **Rappels personnels** | Notification, push et MP à l'échéance |
| **Rapport hebdomadaire** | Chaque lundi à 9 h, statistiques et classement dans un salon |
| **Rapport mensuel** | Le 1er du mois à 9 h, un PDF du mois écoulé dans un salon |
| **Santé du serveur** | Toutes les 15 minutes : permissions du bot, salons et rôles configurés ; nouveau problème signalé en MP aux fondateurs |
| **Surveillance Discord** | Alerte le propriétaire si le bot reste déconnecté de Discord, puis à la reconnexion |
| **Alerte d'erreurs** | Prévient le propriétaire au-delà d'un seuil d'erreurs |
| **Rétention** | Chaque nuit, purge des journaux anciens et, si `TRANSCRIPT_RETENTION_DAYS` est fixé, des transcripts |
| **Sauvegarde** | Chaque nuit à 3 h, sauvegarde chiffrée de toutes les bases ([détails](./sauvegardes)) |
| **Statistiques publiques** | Toutes les heures, met à jour le message de statistiques du support dans le salon choisi ([détails](#statistiques-publiques)) |
| **Surveillance des sauvegardes** | Toutes les heures : sauvegarde, vérification ou copie hors du serveur en échec ou en retard → MP au propriétaire |
| **Nouvelles versions** | Chaque jour : MP au propriétaire quand une nouvelle version est publiée ([détails](./mise-a-jour)) |

## La vue d'ensemble

**Réglages → Automatisations** (fondateurs) réunit tout ce que l'espace fait tout seul, rangé par moment : à l'ouverture d'un ticket, pendant le traitement, quand le temps passe, après la fermeture, à date fixe. On y trouve les règles, les escalades SLA, les rappels, les fermetures automatiques, l'enquête, la conservation, les tickets récurrents, les alertes de supervision et les rapports programmés. Chaque ligne donne son dernier passage et les tickets touchés en 7 jours (« Non compté » quand Datick ne garde pas ce chiffre), et mène à son réglage. Les règles en échec et les brouillons à publier sont en haut.

## Les règles automatiques

**Réglages → Automatisations → Règles** (fondateurs, ou la permission **Gérer les règles automatiques** d'un grade) : *quand* il arrive quelque chose à un ticket, *si* ses conditions sont remplies, *alors* la règle agit.

| | |
|---|---|
| **Quand** | Un ticket est ouvert · le demandeur écrit · le staff répond · le statut change · la priorité change · **un tag est ajouté** ou **retiré** · **quelqu'un est attribué** ou **n'est plus attribué** · **une échéance SLA approche** (un ou plusieurs) · **le temps passe** ou **appel du webhook entrant** (seuls, voir ci-dessous) |
| **Si** (toutes, ou au moins une) | Canal (Discord, e-mail, web) · adresse de réception · type · sujet (une catégorie couvre ses sous-catégories) · mots dans le message · demandeur (adresse, domaine `@client.fr`, nom) · priorité · statut · tag · horaires (support ouvert ou fermé) · langue du demandeur · organisation du demandeur (une organisation couvre ses sous-organisations) · **champ personnalisé** (sa valeur parmi celles données, majuscules ignorées) · **personne attribuée** · **tag ajouté ou retiré** (celui de l'événement) · **objectif SLA qui approche** (prise en charge, résolution, prochaine réponse) ; chaque condition peut être inversée (« n'est pas ») ; les conditions se rangent en **groupes** (« toutes » ou « au moins une »), jusqu'à deux niveaux de groupes |
| **Alors** | Priorité · urgence et impact · type · sujet · équipe · attribuer à une personne · ajouter ou retirer un tag · statut · restreindre à un grade · observateurs · prévenir des membres du staff · réponse automatique au demandeur · note interne · modèle de tâches · **objectif SLA** (gardé par le ticket au lieu du choix automatique) · **e-mail à un [tiers](./tickets#ecrire-a-un-tiers)** (`{id}` et `{subject}` sont remplacés ; le demandeur ne le voit pas ; jamais sur un ticket confidentiel) · **demander une validation** à quelqu'un du staff · webhook · fermer · **attendre** et **en parallèle** (ci-dessous) |
| **Sinon** | Les mêmes actions, quand les conditions ne sont **pas** remplies (une règle avec « Sinon » a au moins une condition) |

La liste montre chaque règle en une phrase (« Quand… Si… Alors… »), son état, son dernier passage, ses exécutions et ses **échecs**. Chaque règle a sa page : le schéma à gauche, une seule carte ouverte à droite avec l'**essai** dessous, et les **versions**. Clique une carte (*Quand*, *Si*, une étape, *Limites*) pour la régler ; « À compléter » signale une étape à laquelle il manque quelque chose. L'adresse garde la carte ouverte.

**Partir d'un modèle** : **Réglages → Automatisations → Modèles** propose neuf départs, rangés par but (trier et attribuer, ne rien oublier, enchaîner plusieurs étapes). La règle s'ouvre déjà écrite ; ouvre les cartes « À compléter », essaie, puis enregistre. Rien n'est créé avant.

**Brouillon** : **Enregistrer le brouillon** garde ton travail sans rien appliquer. Sur une règle active, la version publiée continue ; **Publier** la remplace, **Abandonner le brouillon** y revient. Une règle neuve ne fait rien avant **Activer**.

Les règles passent **dans l'ordre** de la liste (flèches) ; **« arrêter après cette règle »** empêche les suivantes. Chaque règle appliquée est notée au **journal du ticket** (« règle *Clients VIP* appliquée : priorité urgente, tag VIP »). **Essayer** montre, sur un ticket existant, quelles conditions (et quels groupes) sont remplies, et marque sur le schéma les étapes qui se feraient (« Alors » ou « Sinon »), sans rien changer. **Simuler sur les 50 derniers tickets** compte, sans rien modifier, combien prendraient « Alors », « Sinon » ou rien (sans message ni événement : les conditions sur les mots du message, le tag de l'événement ou l'objectif SLA ne sont pas remplies dans la simulation).

Exemple de groupes : « Si **priorité urgente** et (**tag VIP** ou **organisation Acme**) : attribuer à Léa ; **sinon** : équipe N1 ».

### Attendre, et avancer en parallèle

Les étapes sont des **cartes** : glisse une carte par sa poignée pour changer l'ordre, la passer d'« Alors » à « Sinon » ou dans une branche. Sans souris : **Monter**, **Descendre** et **Déplacer vers**, dans le réglage de l'étape.

- **Attendre** : un délai (en heures ouvrées ou pleines), la **réponse du demandeur**, la **fin des tâches**, la **validation** ou la **réponse du tiers**. Sauf pour un délai, une durée « au plus » dit quand ne plus attendre, puis si la règle **continue** ou **s'arrête**.
- **En parallèle** : de 2 à 5 branches qui avancent chacune de leur côté. **La suite commence quand toutes sont finies.** Un bloc en parallèle n'en contient pas d'autre.

![Une règle en schéma : deux branches en parallèle, une attente, puis une réponse ; à droite, l'étape ouverte et l'essai](/images/regles-blocs.png)

La règle attend ce qu'elle a elle-même demandé : les tâches de son modèle, sa validation, la réponse à son e-mail. Si elle n'a rien demandé, elle attend celles du ticket. Une validation refusée ou annulée **arrête** la règle ; une validation jamais demandée n'est jamais tenue pour accordée.

Exemple, à l'arrivée d'un salarié : en parallèle, *Matériel* (demander une validation, attendre la validation) et *Accès* (modèle de tâches, attendre la fin des tâches) ; puis réponse automatique « Tout est prêt ».

L'onglet **Tâches et temps** du ticket montre où en est chaque règle, et **Arrêter** y met fin (permission de répondre). Une attente est vérifiée chaque minute. À savoir :

- une seule fois à la fois par règle et par ticket ;
- modifier la règle ne change pas ce qui est déjà en cours ; la désactiver, la supprimer ou fermer le ticket l'arrête ;
- 20 actions au plus par liste, branches comprises.

### Versions et limites

Chaque enregistrement d'une règle en garde une **version** (les 20 dernières) : **Versions** les liste avec la date et l'auteur, **Restaurer** revient à l'une d'elles (au journal ; la version restaurée repasse par les vérifications d'aujourd'hui, un tag ou une équipe supprimés depuis la font refuser).

**Au plus N fois par ticket** limite le nombre de fois où une règle agit sur un même ticket (vide : sans limite). Quoi qu'il arrive, une règle n'agit pas plus de **20 fois en une heure** sur le même ticket (protection contre les boucles, par exemple entre deux outils qui s'appellent). La liste montre combien de fois chaque règle a agi et la dernière fois ; sa page, sur combien de tickets. Un **échec** est une action qui n'a pas pu se faire (équipe supprimée, e-mail refusé…) : la page dit laquelle et sur quel ticket ; le compte repart de zéro au prochain enregistrement.

### Le journal

**Réglages → Automatisations → Journal** (fondateurs) liste chaque passage : l'automatisation, le ticket, les étapes faites et le résultat. Il commence à l'installation de la version 18.3.

| Résultat | Ce que ça veut dire |
|---|---|
| **Fait** | Les étapes sont faites |
| **Ignoré** | La règle n'a rien fait, avec la raison : les conditions non remplies, la limite par ticket, la protection contre les boucles, une règle déjà en cours, rien à changer |
| **En cours** | La règle attend la suite |
| **Arrêté** | La règle s'est arrêtée en route, avec la raison |
| **Échec** | Une étape n'a pas pu se faire ; **Corriger l'étape** l'ouvre |

On filtre par automatisation, résultat et période, et on exporte en CSV. Le journal garde le type des étapes, jamais le texte des messages ni les adresses. Il garde 30 jours, et 7 jours pour ce qui a été ignoré. Les règles, les règles simples par sujet, les escalades SLA, la fermeture des tickets résolus, l'inactivité du demandeur, le rappel au staff, les tickets récurrents, les alertes de supervision et les rapports programmés y figurent ; l'enquête et la conservation, non.

### Une échéance SLA approche

La règle joue quand un objectif (prise en charge, résolution, prochaine réponse) entre dans le **dernier quart** de son temps, une fois par échéance ; la condition **Objectif SLA qui approche** choisit lesquels. Pour un délai précis (« 1 h avant »), utilise plutôt **le temps passe** avec une échéance SLA.

### Webhook entrant

Une règle **Appel du webhook entrant** reçoit sa propre adresse secrète une fois enregistrée (copie-la ; **Nouvelle adresse** en crée une autre et l'ancienne ne marche plus). Un outil externe (supervision, CI, formulaire) l'appelle en `POST` avec un corps JSON :

```json
{ "ticket": 123, "message": "texte facultatif" }
```

La règle s'applique alors à ce ticket s'il est ouvert (404 si le ticket ou l'adresse sont inconnus, 409 s'il est fermé ou si la règle est désactivée) ; le message sert aux conditions **Mots dans le message**. La réponse dit quelle branche a joué et ce qui a été fait. 120 appels par minute au plus par espace.

### Quand le temps passe

Une règle peut agir **un certain temps après** un moment du ticket : son ouverture, son dernier changement de statut, le dernier message du demandeur, la dernière réponse du staff, la dernière activité ; ou **avant / après une échéance SLA** (prise en charge, résolution, prochaine réponse). Le délai se compte en **heures ouvrées** du calendrier du ticket (son équipe, sinon l'espace) ou en heures pleines.

Exemples : « 48 h ouvrées après la dernière réponse du staff, si le statut est *En attente* : réponse automatique *As-tu pu essayer ?* » ; « 1 h avant l'échéance de résolution : prévenir le responsable ». La vérification tourne toutes les 5 minutes. Une règle ne joue **qu'une fois** par ticket et par moment : une nouvelle réponse ou un nouveau statut relance le compte. Une échéance SLA en pause (attente du demandeur) ou déjà tenue ne déclenche rien.

Depuis la v6, l'**inactivité** et l'**escalade** des tickets urgents sont elles aussi des règles, créées à la mise à jour avec les délais et le texte de l'espace (dans la langue du staff), au même effet :

| Règle | Quand | Si | Alors |
|---|---|---|---|
| **Inactivité : avertissement** | 48 h après le **dernier message** (un ticket sans aucun message n'est jamais concerné) | pas résolu | réponse automatique « inactif depuis 48 h, fermé dans 14 h » |
| **Inactivité : fermeture** | 62 h après le dernier message | pas résolu | fermer |
| **Escalade : alerte** | 24 h après la dernière activité | priorité urgente, **attribué**, pas résolu | **message dans un salon Discord** (le salon des alertes d'escalade, sinon celui des logs) |
| **Escalade : fermeture** | 72 h après la dernière activité | priorité urgente, attribué, pas résolu | réponse automatique, puis fermer |

Change leurs délais, leurs textes, leurs conditions, ou désactive-les comme n'importe quelle règle ; un ticket déjà averti ou déjà alerté avant la mise à jour ne l'est pas une seconde fois. Le message dans un salon accepte `{id}`, `{subject}`, `{requester}` et `{assignee}` (un ticket confidentiel n'y montre ni demandeur ni sujet). Les conditions **Attribué** et **Résolu** (oui / non) et le point de départ **dernier message** servent aussi à vos propres règles.

Garde-fous : une modification faite par une règle ne relance pas les règles (pas de boucle) ; 50 actions au plus par événement ; 20 exécutions au plus par heure d'une règle sur un ticket ; restreindre à un grade demande aussi la permission **Gérer les grades** ; une règle ne lève jamais un ticket confidentiel, ne le change pas d'équipe et ne prévient que du staff qui le voit.

Les **règles par sujet et par mots-clés** d'avant (**Réglages → Sujets et priorités**) sont devenues des règles de ce moteur, avec le même effet ; leur formulaire simple reste, et elles passent avant celles-ci à l'ouverture. Les règles font partie de l'[export de configuration](./integrations#sauvegarde-de-la-configuration) (tags, équipes, grades et statuts par leur nom ; groupes, « Sinon » et limite compris ; les personnes choisies ne sont pas exportées, ni l'adresse d'un webhook entrant).

## Les tickets récurrents

**Réglages → Catalogue et formulaires → Tickets récurrents** (fondateurs) : des tickets ouverts tout seuls selon une périodicité, comme « contrôle des sauvegardes, chaque lundi à 9 h ». L'onglet **Modèles prêts à l'emploi** en propose trois.

| | |
|---|---|
| **Quand** | Chaque jour, les jours ouvrés (lundi à vendredi), chaque semaine (un jour), chaque mois (du 1er au 28) ; à une heure, dans un fuseau horaire (heure d'été comprise) |
| **Quoi** | Le premier message du ticket, un sujet ; un **service du catalogue** (son gabarit : type, priorité, équipe) ou son propre type, priorité et équipe |
| **Attendre le précédent** | Par défaut, rien de nouveau n'est ouvert tant que le ticket précédent de la même récurrence est encore ouvert |

La vérification tourne chaque minute ; chaque échéance n'ouvre qu'un ticket. Ces tickets viennent de « Ticket récurrent · *nom* » : personne n'est prévenu par message, ils suivent les règles, le SLA et les notifications comme les autres, et chaque ouverture est au journal. **Ouvrir maintenant** en crée un pour essayer, sans changer la prochaine échéance. La page d'une récurrence montre ses **cinq prochaines ouvertures** avant même de l'enregistrer.

## Les notifications

**Réglages → Notifications** (fondateurs) : qui est prévenu de quoi, et comment. Chaque notification associe un **événement**, des **destinataires** et des **canaux** :

| | |
|---|---|
| **Événements** | Nouveau ticket · message du demandeur · réponse du staff · note interne · attribution · changement de statut · fermeture · objectif SLA dépassé |
| **Destinataires** | La personne attribuée (pour une attribution) · les personnes attribuées · les observateurs · l'équipe du ticket · les fondateurs · des adresses e-mail fixes (une astreinte, une liste) |
| **Canaux** | Dashboard et navigateur (notification en direct et push) · MP Discord · e-mail (l'adresse vérifiée du compte, par l'e-mail de l'instance) · **SMS** (le numéro confirmé de la personne, voir ci-dessous) |

La page montre un événement à la fois : sa ligne dit qui est prévenu et comment, et des modèles tout prêts s'ajoutent d'un clic. La liste des changements est dans l'historique, sous la page, où une ancienne liste se remet.

Par défaut, c'est ce qui partait avant : les observateurs sont prévenus des messages, notes et fermetures dans le dashboard ; la personne attribuée dans le dashboard et par MP Discord. Personne n'est prévenu d'un ticket qu'il ne voit pas, ni de sa propre action ; un ticket confidentiel ne donne que son numéro hors de l'espace. « Objectif SLA dépassé » ne part qu'une fois par ticket et par objectif.

Chacun règle dans **Profil → Notifications** (ou **Notifications → Réglages**) ce qui l'atteint, canal par canal, sauf les notifications **imposées** par l'espace.

**Par où elle arrive vraiment** : ouvre un événement sous **Ce qui me prévient**. Chaque moyen (dashboard, navigateur, MP Discord, e-mail, SMS) dit s'il arrive et, sinon, pourquoi : tu l'as coupé, l'espace ne le prévoit pas, ton adresse ou ton numéro n'est pas confirmé, ton navigateur n'est pas activé, l'instance ne l'a pas, ou tes heures calmes le retiennent. Un lien mène à ce qui le répare. **M'envoyer un essai** part à toi seul, par les moyens cochés et aux mêmes conditions qu'une vraie notification (dix essais par dix minutes ; le SMS n'est pas coché d'avance).

**Par SMS** : le propriétaire de l'instance règle la passerelle dans **Instance → Santé → SMS** — **Twilio** (Account SID, jeton, numéro d'envoi), **OVHcloud** (clés d'application, compte SMS) ou une **passerelle HTTP** qui reçoit `POST { "to": "+33…", "text": "…" }` en JSON (https, adresse publique) ; un SMS de test vérifie le réglage. Chacun indique ensuite son numéro au format international dans **Profil → Notifications → Navigateur et téléphone** et le confirme avec le code reçu (10 minutes, 5 essais) : seul un numéro confirmé reçoit des SMS. Le SMS dit l'événement et le numéro du ticket, jamais le contenu d'un ticket confidentiel. Un espace envoie au plus 200 SMS par jour (réglable). Les SMS sont facturés par le fournisseur.

### Le centre de notifications

Ce qui t'atteint dans le dashboard (mentions, attributions, validations, rappels, notes basses, tickets suivis, règles, tâches, contrats, base de connaissances) est **gardé 90 jours**, lu ou non lu, et se retrouve après un rechargement ou sur un autre appareil. La **cloche** regroupe les notifications d'un même ticket (`+2`), les marque comme lues quand tu ouvres le ticket depuis la cloche, et propose **Tout marquer comme lu** et **Tout voir**. La page **Notifications** donne l'historique : filtre par type, non lues seulement, regroupement par ticket, marquer comme lue ou non lue, effacer les lues. Ce que tu lis dans un onglet est lu dans les autres. Une notification sur un ticket que tu ne vois plus ne montre que son numéro.

Dans **Notifications → Réglages** (les mêmes que **Profil → Notifications**), volet **Ne pas déranger et résumé** :

- **Ne pas déranger** : pendant 1 heure, 4 heures, jusqu'à demain 8 h ou jusqu'à une date (30 jours au plus), et des **heures calmes** chaque jour (par exemple 22:00 à 07:00, dans ton fuseau horaire). Pendant ce temps, rien ne t'interrompt : ni bulle, ni notification du navigateur, ni message privé Discord (validations demandées, rappels et notes basses compris), ni SMS. Tout reste dans le centre, marqué d'une lune ; les e-mails suivent ce que tu as réglé dans ton profil.
- **Résumé par e-mail** : chaque jour ou chaque lundi, à l'heure choisie, ce qui est encore non lu, à l'adresse vérifiée de ton compte et dans ta langue. Rien n'est envoyé quand tout est lu.

### Les messages envoyés

![Un message envoyé : ses textes à gauche, ce que la personne reçoit à droite](/images/message-envoye.png)

**Réglages → Messages envoyés** rassemble tout ce que Datick écrit tout seul, aux demandeurs et à l'équipe : quand le message part, par où, à qui, ce qu'il dit aujourd'hui, et s'il est personnalisé. Un message qui ne part pas dit pourquoi (option coupée, moyen non branché). Ce qui mérite une correction est en haut de la page.

La fiche d'un message :

- **Textes** : un par langue (6), ou, pour la bienvenue et la fermeture, le même pour tout le monde. La bienvenue peut aussi avoir un texte pour certains sujets.
- **Variables** : clique sur « Numéro du ticket » ou « Nom de l'espace » pour l'ajouter là où est le curseur. Une variable inconnue, ou un lien retiré, est signalé avant d'enregistrer.
- **Aperçu** : ce que donne le texte sur Discord, par e-mail et sur les messageries, avec des valeurs d'exemple.
- **M'envoyer un essai** : le texte de l'écran, même pas enregistré, sur ton Discord ou à ton adresse confirmée. Personne d'autre ne le reçoit. 10 essais par 10 minutes.
- **Modèles**, **Revenir au texte d'origine** et **Versions précédentes** (les 50 dernières).

Quel texte part ? Le premier qui existe : celui du sujet, le texte unique, celui de la langue du demandeur, celui de Datick. Si quelqu'un change le même texte pendant que tu écris, rien n'est écrasé : la page montre les deux.

Les e-mails de compte (invitation, mot de passe…) et les avis à l'équipe se lisent ici, mais leur texte ne se change pas. Les réponses écrites dans une règle ou un horaire sont listées aussi et s'ouvrent sur leur propre fiche.

## Statistiques publiques

**Réglages → Salons et catégories → Statistiques publiques** : choisis un salon, et le bot y publie un message mis à jour toutes les heures, avec les chiffres des 30 derniers jours :

- tickets résolus ;
- première réponse (médiane), et part des tickets qui l'ont reçue dans le délai que tu fixes (2 h par défaut) ;
- temps de résolution (médiane) ;
- satisfaction moyenne et nombre d'avis.

Le message ne contient que des chiffres, jamais de nom ni de sujet de ticket, et suit la langue du bot sur le serveur. Un même message est modifié à chaque fois ; **Publier maintenant** le met à jour tout de suite. Une ligne sans données (pas encore de note, par exemple) n'est pas affichée.

## La page de statut publique

**Incidents → Page de statut** (fondateurs et permission **Paramètres**) publie une page à l'adresse `/statut/<identifiant de l'espace>`, lisible sans compte et sans JavaScript :

- les **composants** (« Site web », « Messagerie »…) et leur état — opérationnel, dégradé, panne partielle, panne majeure, maintenance —, avec un groupe et une description si tu veux ;
- leur **disponibilité sur 90 jours**, jour par jour (une panne partielle ou majeure compte comme indisponible) ;
- les **incidents publiés** : cocher **Publier sur la page de statut** sur un incident n'y montre que son titre, son message, son état, les composants touchés, les mises à jour publiées et, une fois résolu, le message de résolution ; les autres incidents restent internes ;
- un **abonnement par e-mail** : la personne confirme par un lien (valable 7 jours), puis reçoit un e-mail quand un incident publié commence, à chaque mise à jour publiée et quand il est résolu, avec un lien pour se désabonner et un autre pour **choisir les services suivis**. Sans choix, elle reçoit tout. Il faut l'[e-mail de l'instance](./instance).

La page s'affiche dans la **langue du navigateur** (français, anglais, espagnol, allemand, italien, portugais) ; des liens en bas de page la changent, et les e-mails d'abonnement suivent la langue choisie. Le titre et les incidents restent tels que tu les as écrits.

Les mêmes données existent en JSON : `/api/public/status/<identifiant de l'espace>`. Aucun ticket, demandeur ni note n'y apparaît.

L'écran montre d'abord **ce qui attend une action** (envois refusés, maintenance qui finit, état oublié…), puis cinq parties, une ouverte à la fois : **Services**, **Maintenances**, **Titre et aperçu**, **Abonnés et envois**, **Historique**. L'aperçu montre la vraie page, même coupée.

### L'état d'un service

Choisis-le dans **Services**. Coche **Prévenir les abonnés par e-mail** si tu veux le dire : l'e-mail et le nombre de personnes s'affichent avant l'envoi. Sans cette case, personne n'est prévenu.

Un **incident publié** peut aussi donner un état aux services qu'il touche : à l'ouverture (« Dégradé » est proposé), dans une mise à jour ou dans son onglet **Annonce**. À la résolution, le retour à « Opérationnel » est proposé. La page montre toujours **le plus grave** : l'état mis à la main, celui des incidents publiés encore ouverts, ou « Maintenance » pendant un créneau. Résoudre un incident ne change donc rien à ce qu'un autre tient encore.

**Disponibilité sur 90 jours** : une panne partielle ou majeure compte comme un arrêt ; « Dégradé » et « Maintenance » comptent comme disponible.

### Annoncer une maintenance

**Maintenances → Planifier une maintenance** : un titre, un créneau, les services touchés, un texte et un rappel (de 1 heure à 7 jours avant). **Voir l'aperçu** montre l'e-mail, le nombre d'abonnés et la page ; **Annoncer la maintenance** publie. Un **brouillon** ne sort jamais.

![La page de statut : ce qui est à faire, puis les maintenances en cours et prévues](/images/statut-maintenances.png)

- Elle **commence et finit seule**, une seule fois, même si Datick redémarre. Ses services passent en « Maintenance », puis reviennent.
- En cours, tu peux la **prolonger**, la **terminer** plus tôt ou l'**annuler**, avec un mot pour le public.
- Une maintenance peut être liée à un **changement** (depuis sa fiche : **Annoncer une maintenance**). Ce lien reste interne. Si le créneau du changement bouge, l'écran te le signale : la maintenance annoncée ne bouge pas toute seule.

Un envoi refusé pour un moment est repris pendant 1 h 20 environ. **Abonnés et envois** dit où en est chacun et permet de renvoyer ceux du jour en échec.

## Annoncer un problème connu

**Incidents** (`manage_settings`) : pour une panne connue, un incident a un titre, un message et éventuellement des sujets. Tant qu'il est ouvert, chaque nouveau ticket concerné reçoit ce message en MP juste après l'accueil, et un bandeau le rappelle au staff. À la résolution, les membres touchés peuvent être prévenus. Un incident peut partir d'un [modèle](./tickets#les-services-ensemble), avec les mots entre crochets à compléter, et un **pilote** nommé dès l'ouverture.

**L'aperçu.** Ouvrir un incident, diffuser une mise à jour ou le résoudre passe toujours par un aperçu : le texte exact que liront les membres, ce qu'affichera la page de statut, l'e-mail aux abonnés, et combien de personnes le recevront. Rien ne part avant le second bouton ; **Modifier le texte** revient en arrière sans rien perdre.

La page montre les incidents **en cours** d'abord, avec leur état, leur pilote et leur dernière mise à jour, puis les incidents **résolus** en liste (recherche, tri, revue à écrire ou publiée). La fiche d'un incident s'ouvre aussi depuis un ticket touché, pour toute l'équipe.

### Suivre un incident majeur

Un incident a un **état** tant qu'il est ouvert : **recherche en cours**, **cause identifiée**, **correctif en surveillance**, puis résolu. Son **périmètre** peut combiner des sujets, des **organisations touchées** (leurs sous-organisations comprises) et des **services** du catalogue : chaque critère choisi restreint les tickets annoncés, et un ticket doit correspondre à tous. Les **composants** de la page de statut choisis s'affichent avec l'incident publié (« Services touchés »).

**Rôles** : sur la fiche, qui est **pilote**, qui s'occupe de la **technique**, de la **communication** et du **suivi écrit**. La personne nommée est prévenue. Les rôles ne changent plus une fois l'incident résolu.

La fiche d'un incident a quatre onglets, **Mises à jour**, **Tickets touchés**, **Annonce** (le message aux membres et le périmètre) et **Activité**, et un cinquième, **Revue**, une fois résolu :

- **Diffuser une mise à jour**, en haut de la fiche : un texte (**Ctrl + Entrée** ouvre l'aperçu), l'état qui va avec, et où l'envoyer. **Répondre sur les tickets ouverts liés** ajoute une réponse à chacun et l'envoie à ses demandeurs sur leur canal (Discord, e-mail, espace web), une seule fois par personne même si elle a plusieurs tickets. **Publier sur la page de statut** (incident publié seulement) l'y affiche et prévient ses abonnés par e-mail.
- **Tickets touchés** : ceux annoncés à leur ouverture, ceux liés à la main (cherchés par numéro, sujet ou personne, ou **Lier à un incident en cours** depuis la fiche ticket), et **Lier les tickets ouverts concernés**, qui lie d'un coup les tickets ouverts du périmètre (500 au plus ; refusé sans périmètre, qui toucherait tous les tickets). Un ticket se retire de l'incident sans être modifié.
- **Chronologie**, la plus récente en haut : ouverture, changements d'état, rôles, modifications, tickets liés et retirés, actions décidées et faites après coup, chaque mise à jour avec le nombre de tickets, de demandeurs et d'abonnés prévenus, et la résolution, avec qui l'a fait. **L'essentiel seulement** cache les détails.

À la résolution, chaque ticket ouvert lié le note dans son historique. La fiche ticket montre, dans **Incidents**, l'incident, son état et sa dernière mise à jour ; le lien ouvre sa fiche. Diffuser, lier et retirer demandent la permission **Paramètres** et sont au journal.

### Revenir sur un incident résolu

**Incidents → Résolus**, un incident, puis **Revue → Écrire la revue** (permission **Paramètres**) : ce qui s'est passé, qui a été touché, la cause, ce qui a bien marché et ce qui a manqué. La durée, le délai avant la première mise à jour et avant la cause, les tickets et les demandeurs touchés sont calculés d'après la chronologie. La revue se relie à un [problème](./tickets#les-problemes).

![La revue d'un incident : chiffres, cause et actions à suivre](/images/revue-incident.png)

- En **brouillon**, elle n'est visible que des personnes qui peuvent l'écrire. **Publiée**, toute l'équipe la lit ; il faut au moins le résumé et la cause.
- **Pour que ça n'arrive plus** : des actions, chacune avec une personne et une échéance. Cette personne est prévenue la veille, puis chaque semaine tant que l'action est en retard.
