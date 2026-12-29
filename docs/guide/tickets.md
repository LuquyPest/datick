# Tickets

## Côté membre

1. Le membre envoie un **message privé** au bot. S'il a déjà des tickets ouverts, le bot lui demande dans lequel envoyer son message, ou s'il en ouvre un nouveau (au-delà de 24 tickets, « Voir la suite » montre les autres). La réponse nomme le ticket qui a reçu le message.
2. S'il est sur plusieurs serveurs qui utilisent le bot, il choisit le serveur.
3. Si la **FAQ automatique** reconnaît sa question, le bot propose jusqu'à trois réponses ; « Ouvrir un ticket quand même » reste possible.
4. Le bot demande le **sujet** (boutons, ou texte libre), puis les **champs personnalisés** et le **formulaire** éventuels. Sans réponse sous 10 minutes, le ticket s'ouvre sans sujet. Ces conversations sont gardées dans Redis : un redémarrage ne fait rien perdre.
5. Le ticket est créé : un salon (ou un fil) privé, nommé d'après le sujet. Les messages suivants du membre y sont relayés.
6. Les réponses du staff arrivent en MP, avec le serveur et le numéro du ticket en en-tête, et les boutons **Fermer mon ticket**, **Répondre** (qui écrit dans ce ticket-là, sans passer par le menu) et **Mes tickets** ([la liste et la fiche](./commandes#pour-les-membres)).
7. À la fermeture : **note** de 1 à 5 étoiles, commentaire facultatif, et bouton **Rouvrir mon ticket** pendant quelques jours (7 par défaut). Une note basse prévient les fondateurs et les chefs support, et attend dans [Satisfaction](#l-enquete-de-satisfaction) que quelqu'un s'en occupe.

Le membre peut aussi ouvrir un ticket depuis un **panel** à boutons publié dans un salon, ou depuis l'[espace membre](./espace-membre) web. Un membre blacklisté sur un serveur ne peut pas y ouvrir de ticket.

::: info Demande confidentielle
Au moment du sujet, le membre peut demander un ticket **confidentiel** (signalement d'un membre du staff, harcèlement…). Seuls les **fondateurs** le voient, partout : liste, fiche, recherche, statistiques, notifications, salon Discord fermé au staff avant le premier message. Chaque consultation est inscrite au journal.
:::

**Langue** : les messages du bot suivent le réglage du serveur (**Réglages → Nom, langue et messages → Langue du bot**) — français, anglais, espagnol, allemand, italien, portugais, ou **automatique** : la langue Discord du membre si elle est l'une de celles-ci, l'anglais sinon. Les textes personnalisés (bienvenue, fermeture, FAQ) et les réponses du staff restent tels qu'écrits.

### Catégories et sous-catégories

Les sujets se rangent en **catégories** et **sous-catégories** (**Réglages → Sujets et priorités → Sujets de ticket**) : « Facturation », puis « Facturation › Remboursement », « Facturation › Changement d'offre »… Deux niveaux, jusqu'à 60 sujets ; les sujets déjà en place sont des catégories. Sur Discord, le membre choisit la catégorie, puis la sous-catégorie (ou « autre demande » dans la catégorie) ; l'espace membre et le widget les listent avec leur chemin.

Une sous-catégorie **hérite** de ce qui est réglé sur sa catégorie : règles par sujet, champs personnalisés, formulaire d'ouverture, procédures, modèles suggérés, incidents, équipe. Ce qui est réglé sur la sous-catégorie ne s'applique qu'à elle. Chaque sujet peut avoir un **délai** : il remplace celui de chaque statut qui en a un (un statut sans délai reste sans), la sous-catégorie prenant celui de sa catégorie si elle n'a pas le sien.

## Côté staff

- **Répondre** depuis la fiche du dashboard (avec un fichier jusqu'à 8 Mo, ou une capture collée), par `/reply`, ou anonymement par `/areply` (affiché « Support »). Un message tapé directement dans le salon Discord reste une note interne, jamais envoyée au membre.
- **Contacter un membre** soi-même : bouton **Nouveau ticket** de la page Tickets, `/contact`, ou clic droit sur un message → *Applications* → *Créer un ticket*.
- **Format des tickets** : un salon par ticket, avec des catégories de débordement au-delà de 50 salons et des fils privés au-delà de 500 ; ou salons uniquement ; ou fils privés uniquement ; ou **aucun salon** : les tickets ne vivent que dans le dashboard (le staff y répond, les membres continuent en MP ou dans l'espace membre, le transcript est tiré de l'historique) — pratique pour un petit serveur ou un staff qui ne travaille que sur le web.
- **Salon vocal temporaire** (bouton **Vocal** ou `/vocal`), réservé au membre et au staff qui voit le ticket, supprimé à la fermeture.
- **Fermer** depuis le salon ou le dashboard : le transcript est généré automatiquement.
- **Transcripts** (menu, avec `view_transcripts`) : les conversations gardées, à chercher, trier, filtrer par auteur, période ou ticket, et exporter en CSV.

### Tous mes espaces

**Tous mes espaces** (menu Support) réunit les **tickets ouverts de chaque espace** où tu fais partie du staff, urgents d'abord, 50 par espace, avec « Seulement ceux qui me sont attribués ». Chaque espace est lu avec **les droits que tu y as** : ses grades, tickets confidentiels, rôles par tag, sa liste d'adresses IP et sa double authentification obligatoire ; un espace que tu ne peux pas ouvrir est signalé avec la raison. Un clic ouvre le ticket dans son espace.

## La fiche ticket

![La fiche ticket : conversation, réponse, informations à droite](/images/ticket.png)

- **En haut** : le fil (« Tickets › #12 »), l'état, la priorité, le type, le délai restant, et les actions : **Répondre**, **Ajouter une note**, **Fermer le ticket** (ou **Réouvrir**), épingler, suivre, historique du demandeur, salon vocal, PDF.
- **Le titre**, puis qui a ouvert le ticket, quand et par quel canal (Discord, e-mail ou web).
- **Trois onglets** : *Conversation* (chaque message dans sa carte : par défaut le demandeur sur fond teinté, les réponses du staff sur fond neutre, les notes internes en orange ; voir [les couleurs des messages](#les-couleurs-des-messages)), *Tâches et temps* (temps passé, procédures, tâches, coût, validations) et *Liens* (tickets liés, problèmes, incidents majeurs, changements, parc, issues Jira, GitHub ou GitLab). L'onglet ouvert est dans l'adresse (`?onglet=liens`) : un lien mène directement au bon onglet.
- **À droite**, un résumé toujours en tête (état, statut, délai SLA, demandeur, attribution, date d'ouverture), puis cinq groupes repliables : *État* (statut, objectifs SLA, résolution, mise en attente, satisfaction), *Demandeur* (informations, fiche contact, organisation, participants, copies, CRM), *Propriétés* (priorité, équipe, attribution, tags, champs, compétences, visibilité), *Aide* (résumé par l'IA, articles suggérés, tickets similaires, extensions) et *Plus d'actions* (rappels, fusion, découpage, secrets, signature, spam, corbeille, transcript). Un groupe replié le reste sur ce navigateur ; un groupe vide n'est pas affiché.

La fiche tient dans l'écran : seule la conversation défile, la zone de réponse reste visible. Sur un téléphone, la zone de réponse est repliée en une barre **Répondre** / **Note interne** pour laisser la place à la conversation ; **Réduire** la replie tant qu'elle est vide (sur tous les écrans).

| | |
|---|---|
| **Temps réel** | Nouveaux messages sans recharger ; collègues qui regardent le ticket ou écrivent une réponse affichés en direct ; confirmation si quelqu'un a répondu pendant que tu écrivais, vérifiée aussi par le serveur (même si une mise à jour en direct a été manquée) ; **pas d'écrasement** : si un collègue (ou une règle) a changé la priorité, le statut, l'équipe, le type ou le titre pendant que tu regardais, ta modification est refusée, la fiche se met à jour et dit qui l'a changé |
| **Réponses** | Mode *Répondre* ou *Note interne*, anonyme ou signé, aperçu du rendu Discord, brouillons gardés si tu changes de page et retrouvés sur tes autres appareils (effacés à l'envoi, oubliés après 30 jours), **onglets** des tickets ouverts au-dessus de la fiche (12 au plus, suivis d'un appareil à l'autre), correction ou retrait d'une réponse déjà envoyée ; capture d'écran, vidéo de l'écran ou message vocal enregistrés depuis le navigateur et joints à la réponse |
| **Modèles et macros** | Réponses prêtes avec variables (`{{username}}`, `{{ticket_id}}`, champs personnalisés…), suggérées selon le sujet ; pour toi, pour le staff du serveur, ou — propriétaire de l'instance — pour **tous tes serveurs** à la fois ; une macro applique en plus des actions (s'attribuer, priorité, tag, statut, fermer)  ; un modèle peut être **réservé à une organisation** (case « Réservé aux tickets de … » à l'enregistrement) : il passe en tête sur ses tickets et n'apparaît pas sur ceux des autres organisations |
| **Organisation** | Attribution à plusieurs personnes, priorité, statut, tags, titre (le salon Discord suit), participants, tickets liés, fusion de deux tickets du même membre, [découpage](#decouper-un-ticket) d'un ticket en deux |
| **Suivi** | Suivre un ticket sans en être chargé, rappels personnels (« Me le rappeler »), mentions `@pseudo`, `@grade` ou `@équipe` dans les notes ([mentions](#les-mentions)), notes épinglées |
| **Aide** | Tickets similaires déjà résolus avec leur réponse, procédures à cocher par sujet, [fiche contact](#les-contacts) du demandeur (étiquettes, historique, fil du staff) |
| **Contexte du demandeur** | Dans le groupe *Demandeur*, à droite : son contact et ses **tickets récents** (sujet, statut, date), quel que soit le canal d'où il a écrit. Un clic montre les derniers messages sur place ; **Ouvrir à côté** garde les deux tickets. Seuls les tickets que tu as le droit de voir y sont |
| **Articles suggérés** | Les articles de la base de connaissances dont les mots correspondent au sujet et au premier message (recherche de mots ; aussi [par le sens](./aide-ia#la-recherche-par-le-sens) si un fondateur l'a autorisée) ; **Insérer** met le lien (article public) ou le texte dans la réponse |
| **Temps** | Chronomètre par ticket et temps ajouté à la main, délai par statut (SLA) avec temps restant et alerte « Hors délai » |

### Plusieurs tickets à la fois

![Deux tickets côte à côte, avec la barre d'onglets au-dessus](/images/tickets-cote-a-cote.png)

La **barre d'onglets** au-dessus de la fiche est toujours affichée, même avec un seul ticket. Son **+** cherche un ticket (numéro, sujet ou demandeur) et l'ouvre.

Pour travailler sur **deux, trois ou quatre tickets côte à côte**, glisse un onglet sur la fiche (la zone où le déposer s'affiche), ou utilise **Ouvrir à côté** (au survol d'un onglet, ou dans la recherche du +). Avec quatre fenêtres, un ticket déposé sur l'une d'elles la remplace. Chaque fenêtre a **Afficher seul** et **Fermer la fenêtre** ; fermer un onglet ferme aussi sa fenêtre. La disposition est dans l'adresse (`/tickets/12?avec=8,15`) : un lien ou un favori la redonne. Les raccourcis clavier (`r`, `n`…) agissent sur la fenêtre où tu es. Sur un petit écran, seule la première fenêtre est affichée.

**Les onglets** disent l'état de leur ticket : un point rouge si le SLA est dépassé, orange s'il le sera bientôt, rose si le ticket est urgent ; un badge **Nouveau** quand un message est arrivé depuis ta dernière visite. Au survol (ou quand l'onglet a le focus clavier), un **aperçu** montre l'état, la priorité, le demandeur et le dernier message ; pour un ticket confidentiel, le texte du message n'est pas montré. Échap ferme l'aperçu. Tout cela se met à jour chaque minute.

**Les dispositions** (icône en grille à droite de la barre) gardent un ensemble de fenêtres sous un nom, par exemple « Matin : #12, #8 », et le rouvrent en un clic. 10 au plus ; elles suivent ton compte d'un appareil à l'autre.

### Traiter à la suite

Dans la **liste des tickets** (n'importe quelle vue, avec ses filtres et son tri) et dans **Ma file**, **Traiter à la suite** ouvre le premier ticket puis enchaîne sur les suivants de cette même liste, 200 au plus.

- Une barre au-dessus de la fiche dit d'où vient la liste et où tu en es (« 3 sur 12 »), avec **Précédent**, **Passer** et **Quitter**.
- Une fois la réponse envoyée ou le ticket fermé, le suivant s'ouvre tout seul. Décoche **Suivant automatique** pour rester sur le ticket : **Suivant** prend alors la place de **Passer**. Une note interne ne fait pas avancer.
- Un ticket qu'un **collègue a déjà ouvert** est passé, et la barre dit lequel et par qui.
- Ouvrir un autre ticket ou une autre page met la suite **en pause** ; **Reprendre au ticket** y revient. Elle est gardée si tu recharges la page, dans cet onglet du navigateur seulement.
- À la fin, le compte des tickets traités et passés s'affiche : tu peux **reprendre ceux que tu as passés** ou **revenir à la liste**, avec la même vue.

### Répondre plus vite

- Dans la conversation, une ligne marque chaque **nouveau jour** (« Aujourd'hui », « Hier »…) et une ligne **Nouveaux messages** se place au-dessus des messages arrivés depuis ta dernière visite (pas les tiens).
- **Ticket suivant** (en haut de la fiche, ou la touche `.` ; `,` pour le précédent) ouvre le ticket ouvert suivant de la liste ; pendant [Traiter à la suite](#traiter-a-la-suite), les deux touches suivent cette liste.
- **Envoyer et fermer**, à côté de **Envoyer**, envoie la réponse puis ferme le ticket. La zone de réponse s'agrandit avec le texte ; **Ctrl+Entrée** envoie.
- **Annuler l'envoi** : la réponse attend **5 secondes** avant de partir ; **Annuler l'envoi** la remet dans la zone de texte, **Envoyer maintenant** n'attend pas. Le délai se choisit dans **Profil → Affichage** (aucun, 5, 10, 20 ou 30 secondes). Quitter le ticket l'envoie tout de suite ; les notes internes partent sans attendre.
- **Densité** (Mon profil → Affichage → Densité de la fiche ticket) : *Compacte* réduit l'espace autour des messages et des propriétés, pratique avec plusieurs tickets côte à côte.
- **Ce qui est attendu** s'affiche sous le titre : le demandeur attend votre réponse, ou vous attendez la sienne. Si personne n'a pris le ticket, **Prendre** est juste à côté.
- **Plus tard**, à côté de **Envoyer**, garde la réponse écrite pour un jour et une heure. Les messages prévus sur le ticket restent affichés au-dessus de la zone de réponse, avec de quoi les modifier ou les annuler.
- L'onglet **Historique** raconte ce qui s'est passé, jour par jour : qui, quand, et la valeur avant et après. Quatre filtres : échanges, changements, personnes, automatismes. Un champ réservé ou un ticket que tu ne peux pas voir n'y est pas nommé.

### Modèles de réponse et macros

**Contenu → Modèles de réponse** (permission **Répondre**) réunit les réponses prêtes. Une **macro** est un modèle qui fait aussi avancer le ticket : statut, priorité, tag, attribution, fermeture.

- **Partir d'un exemple** : prise en charge, demande de précisions, relance, solution, clôture. Rien n'est créé avant l'enregistrement.
- **Essai sur un ticket**, à droite : le texte tel que le demandeur le recevra, variables remplies, et pour chaque action si elle se fera, si c'est déjà le cas ou pourquoi elle est refusée. L'essai n'envoie et ne change rien.
- **Pour qui** : toi seul, tout le staff, ou tous les espaces (propriétaire de l'instance). Seule la personne qui a écrit un modèle, ou un fondateur, le change ; les autres peuvent le **dupliquer**.
- Dans la fiche, **Modèles** insère le texte. Pour une macro, un encadré dit ce que ses actions feront à l'envoi ; sa croix envoie le texte seul.

### Les couleurs des messages

Dans **Mon profil → Affichage → Couleurs des messages**, chacun choisit la couleur des messages du demandeur, des réponses du staff et des notes internes. L'espace peut **imposer** les siennes à toute l'équipe (**Réglages → Général → Couleurs des messages**) : elles remplacent alors celles de chacun.

### Les mentions

Dans une **note interne**, `@pseudo` (ou `<@identifiant Discord>`) prévient un membre du staff, `@Nom du grade` tous les titulaires de ce grade, et `@Nom de l'équipe` tous les membres de cette équipe (page Équipe → Équipes). Les noms de grade et d'équipe s'écrivent avec leurs espaces, sans tenir compte des majuscules ; en tapant `@` puis les premières lettres, la zone de note propose les personnes, les grades et les équipes. Quand un nom de grade commence un nom d'équipe (« Support » et « Support N2 »), le nom le plus long l'emporte. Seules les personnes qui **voient le ticket** sont prévenues, chacune une fois même si elle est visée plusieurs fois (mention directe, puis grade, puis équipe) : notification dans le dashboard, notification du navigateur et MP Discord (désactivable dans le profil), dans la langue de chacun quand la langue du bot est « automatique ». Une adresse comme `contact@support.fr` n'est pas une mention.

### À plusieurs sur le même ticket

Deux personnes du staff peuvent travailler sur un ticket en même temps sans s'écraser :

- **Priorité, statut, équipe, type, titre** : si quelqu'un d'autre l'a changé depuis l'affichage de la fiche, la modification est refusée avec le nom de la personne, et la fiche se met à jour. Deux champs différents changés au même moment sont gardés tous les deux.
- **Tags, compétences, visibilité, escalade** : même règle. Si la liste des tags a changé depuis l'affichage, ton ajout ou ton retrait est refusé et la fiche montre la liste d'aujourd'hui ; deux escalades au même moment ne montent que d'un niveau. Un appel d'API qui ne dit pas la valeur attendue (`expected`) garde son comportement.
- **Champs personnalisés** : si l'un des champs que tu enregistres a changé entre-temps, sa valeur actuelle s'affiche et tu choisis de la remplacer ou non.
- **Réponse** : si le demandeur ou un collègue a écrit pendant que tu rédigeais, la fiche montre son message et demande « Envoyer quand même ? ». Deux réponses envoyées à la même seconde au même message ne partent pas toutes les deux : la seconde reçoit cette question.
- **Fermer, rouvrir, fusionner** : un seul geste compte quand deux personnes le font au même moment (un transcript, un message au demandeur, une enquête, une fermeture dans les statistiques). Deux fusions croisées (#1 dans #2 pendant que #2 va dans #1) ne ferment jamais les deux tickets.
- **Validations** : une réponse et une annulation au même moment, l'une des deux seulement ; une relance comptée une fois.

### Écrire à un tiers

L'onglet **Tiers** d'un ticket sert à écrire par e-mail à quelqu'un d'extérieur à la demande : un fournisseur, un transporteur, un autre service. **Le demandeur ne voit rien de ces échanges** : ni les messages, ni les fichiers, ni l'adresse.

1. **Écrire à un tiers** : adresse, objet, message, et au besoin des fichiers du ticket (10 au plus, 15 Mo). Seul ce message part ; la conversation du ticket n'est pas jointe.
2. La réponse revient dans ce fil, avec ses pièces jointes. L'onglet affiche le nombre de réponses non lues ; la personne qui a écrit et celles attribuées au ticket sont prévenues.
3. **Marquer comme terminée** range la conversation. Une nouvelle réponse la rouvre.

![L'onglet Tiers : un échange avec un fournisseur](/images/tiers.png)

- Il faut une [boîte e-mail](./integrations#tickets-par-e-mail) réglée sur l'espace, et la permission **Répondre** pour écrire. Voir le ticket suffit pour lire.
- **Plusieurs destinataires** : dix personnes au plus par conversation. Elles reçoivent le même e-mail et voient les adresses des uns et des autres. La liste se change à chaque message ; une personne retirée ne peut plus écrire dans le fil.
- Une réponse n'entre dans le fil que si elle vient d'**une adresse à laquelle tu as écrit**, avec la marque du fil. Sinon, elle suit le chemin habituel d'un e-mail reçu.
- **Par une règle** : l'action [E-mail à un tiers](./automatismes#les-regles-automatiques) ouvre la conversation toute seule, par exemple quand un tag est ajouté.
- L'adresse du demandeur et celles en copie du ticket sont refusées. Un ticket confidentiel n'a pas de conversation avec un tiers.
- Un e-mail refusé ou non remis est signalé dans le fil, avec la raison.
- Les conversations suivent le ticket quand il est fusionné, et disparaissent quand il est anonymisé ou supprimé. Ce qui a été échangé avec une personne entre dans l'export et l'effacement de ses [données personnelles](#retention-archives-et-donnees-personnelles).

### Champs personnalisés

![Un champ : ses choix, et ce que voient l'équipe et le demandeur](/images/champ.png)

**Réglages → Champs personnalisés** (permission de gérer les réglages) : les informations ajoutées aux tickets, 20 champs au plus. Le bot ou l'espace membre les demande à l'ouverture, l'équipe les tient à jour sur la fiche.

| Type | |
|---|---|
| **Texte** | 200 caractères au plus |
| **Nombre** | Refusé s'il n'en est pas un |
| **Date** | Choisie dans un calendrier ; sur Discord, `31/01/2027` ou `2027-01-31` |
| **Liste** | Un choix parmi 2 à 50 ; sur Discord, son numéro ou son nom |
| **Liste à choix multiple** | Plusieurs choix ; un choix n'y contient pas de virgule |
| **Case à cocher** | Oui ou non |

- L'**ordre** se règle à la souris (la poignée) ou avec les flèches, et vaut pour la fiche du ticket et les questions posées.
- Changer le type ou retirer un choix ne touche pas aux tickets : une ancienne valeur y reste, marquée « n'existe plus ».
- Dans la liste des tickets, le filtre propose les choix d'une liste au lieu d'un texte à taper ; les [règles](./automatismes#les-regles-automatiques) aussi.

### Procédures

**Procédures** (permission de gérer les réglages) : des étapes à cocher sur la fiche d'un ticket, pour tous les tickets ou pour un sujet. Chaque procédure a sa page, avec la liste telle que l'équipe la verra ; ses étapes se remettent en ordre sans perdre les cases déjà cochées.

### Champs et pièces jointes restreints

Par défaut, tout le staff qui voit un ticket voit ses champs personnalisés et ses pièces jointes, comme avant. Deux réglages le restreignent :

- **Un champ personnalisé** (sa page dans **Réglages → Champs personnalisés**, partie **Qui le voit, qui le modifie**) : **qui le voit** et **qui peut le modifier** (parmi ceux qui le voient), au choix **tout le staff**, **certains grades** ou **les fondateurs seulement**. « Certains grades » suit la hiérarchie des grades, comme la visibilité des tickets : les grades choisis et ceux au-dessus d'eux. Les fondateurs voient et modifient tout. Pour qui ne le voit pas, le champ n'apparaît nulle part : fiche du ticket, liste des champs, filtre de la liste, opérateur `champ:` de la recherche (un champ masqué ne trouve ni n'exclut aucun ticket), fiche du contact, variables des modèles de réponse (elles restent vides, dans le dashboard comme avec `/template` sur Discord), message d'ouverture posté dans le salon du ticket, message du workflow (« champ restreint »). Modifier un champ sans le droit est refusé (403), sans rien écrire. On ne peut donner à un champ qu'un accès qu'on a soi-même ; un champ masqué ne se règle pas par qui ne le voit pas. Le membre répond toujours aux champs à l'ouverture : c'est lui qui donne l'information.
- **Une pièce jointe conservée** (fichiers des e-mails et de l'espace membre) : le bouton à côté du fichier, sous son message (permission de répondre), choisit **qui peut l'ouvrir** : **staff et demandeur** (par défaut), **staff seulement**, **certains grades** ou **les fondateurs seulement**. Le contrôle est fait par le serveur, au téléchargement comme à l'aperçu ; pour les autres, le fichier est seulement marqué « Pièce jointe restreinte », sans nom ni taille (le nom reste dans le texte du message). Dès qu'il est restreint, le demandeur ne le voit plus dans son espace. Chaque changement est au journal (« Accès à une pièce jointe modifié ») ; un découpage de ticket garde la restriction sur la copie. Les fichiers envoyés par le staff passent par Discord et ne sont pas concernés.

**API** : une clé voit ce que voit le staff sans grade (champs ouverts à tout le staff, pièces jointes « staff et demandeur » ou « staff seulement »). La permission de clé **Champs et pièces jointes restreints** (`read_restricted`) lui donne l'accès complet ; sans elle, écrire un champ restreint par l'API v3 répond 403.

### Secrets : mots de passe, clés, cartes

Un mot de passe écrit dans un ticket y reste des années, avec ses copies. Datick reconnaît les **mots de passe** et **codes PIN** annoncés par un mot (« mot de passe : … », dans les six langues), les **clés et jetons** des services courants, les **clés privées** et les **numéros de carte**.

**Réglages → Connexion et sécurité → Secrets dans les messages** :

| Réglage | Ce qui se passe |
|---|---|
| **Prévenir l'équipe** (par défaut) | Le message est signalé dans la fiche, avec un bouton **Masquer**. Quand le staff écrit un secret dans le dashboard, une fenêtre s'ouvre avant l'envoi : **lien à usage unique** pour une réponse, **masquer** pour une note, modifier, ou envoyer tel quel |
| **Masquer dès la réception** | En plus, le secret est retiré du message et du sujet à l'arrivée, avant le salon, les notifications et les règles. Il est remplacé par `[🔒 ••••••]` |
| **Ne rien faire** | Ni signalé ni masqué. Le partage par lien reste disponible |

Un secret masqué est gardé **chiffré**, à part. Les personnes qui peuvent répondre au ticket le lisent avec **Voir**, pendant 60 secondes ; chaque lecture est inscrite au journal. Il est effacé **30 jours après la fermeture** du ticket.

Le panneau **Secrets** de la fiche (permission **Répondre**) crée deux sortes de liens, valables 1 heure, 24 heures, 3 jours ou 7 jours :

- **Partager un secret** : le lien s'ouvre **une seule fois**, puis la valeur est effacée. Personne dans l'équipe ne peut la relire, pas même son auteur. Si le demandeur dit que le lien est déjà ouvert et que ce n'est pas lui, change le secret. Si le réseau coupe à l'ouverture, la page qui l'a ouvert peut le redemander pendant deux minutes ; aucune autre.
- **Demander un secret** : le demandeur écrit la valeur sur une page à part, une seule fois. Le ticket reçoit un message « 🔒 » avec le nom de ce que tu as demandé, sans la valeur.

Ouvrir la page ne suffit pas : il faut cliquer. L'aperçu d'une messagerie ou un filtre antispam n'utilise donc pas le lien.

::: warning Ce que le masquage ne peut pas faire
- Un message tapé par une personne sur Discord, un MP et un e-mail déjà reçu gardent leur texte d'origine. Les transcripts déjà enregistrés aussi. Fais changer le secret.
- Les champs personnalisés, les formulaires et la quarantaine des e-mails ne sont pas analysés.
- La question avant l'envoi n'existe que dans le dashboard, pour les réponses, les notes, les modèles et les relances. Avec `/reply`, l'API v3, un message programmé ou une règle, le secret part ; il est signalé ensuite dans la fiche.
- Un collègue qui voit un lien dans la réponse peut l'ouvrir avant le demandeur. L'ouverture est inscrite au journal, avec l'adresse IP.
- La détection n'est pas parfaite : un mot de passe en lettres minuscules seules, ou de moins de 6 caractères, n'est pas reconnu.
:::

## Découper un ticket

Quand un demandeur pose plusieurs questions dans le même ticket, **Découper** (groupe *Plus d'actions* à droite de la fiche, permissions **Fermer** et **Répondre**) en fait un second ticket : coche les messages qui le concernent, donne-lui un sujet, valide.

- Le nouveau ticket est ouvert **pour le même demandeur**, comme s'il l'avait ouvert lui-même : salon ou fil Discord (ou ticket sans Discord pour une demande venue par e-mail, l'espace membre ou le widget), type, organisation, règles « à l'ouverture », équipe et SLA. Les participants du ticket d'origine y sont repris.
- Les messages cochés y sont **copiés** avec leur auteur et leur date, et leurs pièces jointes conservées aussi. Ils **restent** dans le ticket d'origine : son historique ne perd rien.
- Les deux tickets sont **liés** (*lié à*), chacun reçoit une ligne « ✂️ » et le découpage est au journal des deux. Le demandeur est prévenu sur son canal, dans sa langue.
- Un ticket fermé ou confidentiel ne se découpe pas ; 50 messages au plus à la fois ; les lignes automatiques (fusion, clôture…) ne se copient pas. Bloqué dans la démo.

Sur Discord, **`/decouper`** dans le salon du ticket fait la même chose avec les **derniers messages du demandeur** (1 par défaut, 20 au plus).

À l'inverse, **Fusionner** dans la barre d'actions de la liste des tickets (plusieurs tickets ouverts cochés, **du même demandeur**) les fusionne tous dans le plus récent, comme `/merge` un par un.

## Les tickets liés

Dans **Tickets liés** sur la fiche (permission **Répondre**), un ticket se lie à un autre ticket de l'espace avec une **relation** : *lié à*, *doublon de*, *bloque*, *bloqué par*, *parent de*, *enfant de*. Le lien se voit des deux côtés, dans le bon sens (« doublon de #12 » d'un côté, « a pour doublon #31 » de l'autre) ; une paire n'a qu'une relation, la nouvelle remplace l'ancienne. Un ticket encore ouvert qui en bloque un autre est marqué en rouge.

- **Parent et enfants** : un ticket a un parent au plus, sans boucle. Le parent montre combien de ses enfants sont fermés. Avec **Réglages → Fermeture et satisfaction → Résolution et clôture → Fermer les tickets enfants encore ouverts quand leur ticket parent est fermé**, fermer le parent (quel que soit le moyen : dashboard, Discord, règle, API, inactivité) ferme ses enfants, puis les leurs.
- **Doublons ouverts** : quand le demandeur a un autre ticket **ouvert** (depuis moins de 60 jours, avec n'importe laquelle des identités de sa fiche contact) au **même sujet**, ou avec au moins deux mots distinctifs en commun, la fiche affiche **Doublon possible** : **Fusionner** dans l'autre (même identité seulement), **Marquer doublon**, ou **Ce n'est pas un doublon** (le bandeau disparaît, au journal). Dans l'[espace membre](./espace-membre), la personne voit ses tickets ouverts sur le même sujet avant d'en ouvrir un nouveau, avec un lien pour y répondre.
- Seuls les tickets qu'on voit sont montrés ; chaque lien et retrait est au journal des deux tickets. L'[API v3](./integrations#api-publique) lit les liens d'un ticket et en crée.

## Les types : incident ou demande

Dans **Réglages → Sujets et priorités → Types de tickets**, un espace peut distinguer les **incidents** (quelque chose ne marche plus) des **demandes** (on demande quelque chose : un accès, un matériel, une information), et les renommer (« Panne », « Commande »…).

- **À l'ouverture**, le type vient du **sujet** (réglage par sujet ; une sous-catégorie prend celui de sa catégorie si elle n'a pas le sien), sinon c'est une demande. L'[API v3](./integrations#api-publique) peut le donner.
- Le staff le **change depuis la fiche** (permission de répondre), au journal. La liste se **filtre par type**, et [Analytiques → Rapports](./equipe#les-rapports) regroupe **par type**.
- Coupé, il n'existe que des demandes et aucun écran ne montre le type. Un espace existant le garde coupé jusqu'à ce qu'on l'active ; un nouvel espace l'a activé.

## La résolution et la clôture

Dans **Réglages → Fermeture et satisfaction → Résolution et clôture**, un espace **résout avant de fermer** :

1. Le staff clique **Résoudre** (fiche → Actions, permission de fermer) et écrit la **solution**. Elle part au demandeur par son canal ; le ticket reste ouvert, marqué **Résolu, en attente du demandeur**, et son délai (SLA) s'arrête, comme les relances d'inactivité.
2. Le demandeur **confirme** : bouton **C'est résolu** en MP, bandeau de l'[espace membre](./espace-membre), ou **lien à usage unique** reçu par e-mail (il ne montre que la solution). Le ticket se ferme comme d'habitude : transcript, demande de note.
3. S'il **écrit quoi que ce soit** (MP, réponse à l'e-mail, message sur le web, bouton **Pas encore**), le ticket **reprend**, avec son message.
4. **Sans réponse**, le ticket se ferme tout seul au bout du délai réglé (7 jours par défaut, 0 = jamais).

Le staff peut **annuler la résolution**. Chaque étape est au journal. Un espace existant ferme comme avant tant qu'il ne l'active pas ; un nouvel espace l'a activée. L'[API v3](./integrations#api-publique) propose aussi une solution (`POST /tickets/:id/resolve`).

## La priorité : urgence × impact

Dans **Réglages → Sujets et priorités → Priorité : urgence × impact**, la priorité se **calcule** : l'**urgence** (pour le demandeur) et l'**impact** (combien de personnes, quelle gravité), chacun de *Très basse* à *Très haute*, donnent par une **matrice** réglable l'un des **6 niveaux** : Très basse, Basse, Moyenne, Haute, Très haute, Majeure. Sur la fiche, on règle l'urgence et l'impact, ou on **force** un niveau (*Majeure* se choisit ainsi).

Les **3 priorités** d'avant (basse, normale, urgente) restent et suivent le niveau : Très basse et Basse = basse, Moyenne = normale, Haute et au-delà = urgente. Ce qui les utilise ne change pas (`/priority` sur Discord, macros, règles par sujet, API v1 et v2, ordre de la file) ; réglées à l'ancienne, elles déplacent le niveau (basse → Basse, normale → Moyenne, urgente → Haute) s'il n'est pas déjà dans la bonne tranche. L'[API v3](./integrations#api-publique) accepte `urgency`, `impact` et `priority_level`. Coupée sur un espace existant tant qu'on ne l'active pas ; activée pour un nouvel espace.

## Les horaires d'ouverture

**Réglages → SLA et horaires → Horaires** : les **calendriers** du support. Sans calendrier, le support est ouvert tout le temps (comme avant).

| Réglage | |
|---|---|
| **Horaires** | Par jour de la semaine, jusqu'à 4 plages (« 9 h – 12 h, 14 h – 18 h ») ; un jour sans plage est fermé |
| **Fuseau horaire** | Celui des horaires (`Europe/Paris`, `America/Montreal`…), heure d'été comprise |
| **Jours fermés** | Les **jours fériés** d'un pays (France, Belgique, Suisse, Luxembourg, Canada, États-Unis, Royaume-Uni, Allemagne), calculés pour cette année et la suivante, Pâques et Ascension comprises ; des **périodes de fermeture** (du … au …) ; chacun se modifie ou se retire |
| **Hors horaires** | Un ticket ouvert pendant la fermeture reçoit « le support est fermé, nous te répondons dès la réouverture, *lundi 9 h* », dans la langue du demandeur (ou ton propre message) |

L'espace choisit son calendrier ; une **équipe** peut avoir le sien (**Équipe → Équipes → Horaires de l'équipe**), qui s'applique à ses tickets. La page montre en direct si le support est ouvert et quand il rouvre. Les délais en heures ouvrées s'appuient sur ces calendriers.

## Les objectifs de délai (SLA)

**Réglages → SLA et horaires → Objectifs** : trois délais par ticket, comptés en heures ouvrées du calendrier de son équipe (sinon de l'espace) ou en heures pleines.

| Objectif | |
|---|---|
| **Prise en charge** | Jusqu'à la première réponse du staff |
| **Prochaine réponse** (facultatif) | À chaque nouveau message du demandeur, jusqu'à la réponse du staff |
| **Résolution** | Jusqu'à la fermeture (ou la solution proposée) ; en **pause** tant que le ticket attend le demandeur (statut « En attente ») |

Un objectif s'applique aux tickets qui remplissent **tous** ses critères : priorités, types, sujets (une catégorie couvre ses sous-catégories), canaux (Discord, e-mail, web) ; un critère vide les prend tous. Quand plusieurs conviennent, le **plus précis** l'emporte, puis le premier de la liste (flèches pour l'ordre). Changer la priorité, le sujet, le type, l'équipe ou un calendrier recalcule les échéances des tickets ouverts.

La fiche montre les deux échéances (dans les temps, bientôt dépassé, dépassé, tenu, manqué, en pause) ; la liste signale un objectif dépassé et le filtre **SLA dépassé** le trouve ; les rapports par sujet, équipe ou type donnent le **taux d'objectifs tenus** (et l'export CSV). Le délai de chaque statut (**Réglages → Automatisations → Statuts et workflow**) reste à part.

### L'escalade

Chaque objectif a jusqu'à 6 **niveaux d'escalade**, à un pourcentage de son délai (50 % = à mi-chemin, 100 % = l'échéance, 150 % = dépassé de moitié). Un niveau atteint fait une ou plusieurs actions :

| Action | |
|---|---|
| **Prévenir** | Notification (dashboard et navigateur) aux personnes attribuées, sinon à l'équipe, sinon aux fondateurs ; seulement celles qui voient le ticket |
| **Monter la priorité** | Basse → normale → urgente |
| **Passer à une équipe** | Le ticket change d'équipe (jamais un ticket confidentiel) ; une équipe qui attribue le donne à l'un de ses membres |
| **Observateur** | Ajoute des membres du staff aux abonnés du ticket |
| **Salon d'escalade** | Une alerte dans le salon d'escalade Discord (sans le sujet d'un ticket confidentiel) |

La vérification tourne toutes les 5 minutes ; chaque niveau ne joue **qu'une fois** par ticket (pour la prochaine réponse, une fois par attente du demandeur), et c'est noté dans son journal. Une résolution en pause n'escalade pas. Les équipes ont aussi leur **délai interne** (OLA), avec ses propres niveaux : voir [Équipe](./equipe#les-equipes-et-leurs-files).

## Les statuts

Un ticket ouvert est dans un **statut** : **Ouvert**, **En attente** ou **En cours** par défaut. **Réglages → Automatisations → Statuts et workflow** les réunit : clique un statut pour ouvrir sa fiche, avec son délai, son **escalade** et ses **transitions**. Un fondateur en ajoute d'autres, propres à l'espace (« Attente fournisseur », « À valider »…), jusqu'à 20 :

| Réglage | |
|---|---|
| **Nom et couleur** | Affichés partout : fiche ticket, Kanban (une colonne par statut), liste et filtres, file, journal, analytiques |
| **Pour le demandeur** | Le statut de base qu'il voit à la place (Ouvert, En attente ou En cours) : dans l'espace membre, `/mestickets` et le MP de changement de statut. Le nom interne ne lui est jamais montré |
| **Catégorie Discord** | Le salon du ticket y est déplacé (comme pour les statuts de base) ; sans catégorie, seuls les fils et les tickets sans salon peuvent y passer |
| **Délai (SLA)** | Temps maximal dans ce statut avant « Hors délai », 0 = aucun ; compté dans les analytiques et le rapport mensuel |

On change de statut depuis la fiche, en masse depuis la liste, par une macro, ou sur Discord avec `/moveticket` (les statuts de l'espace sont proposés). L'ordre se règle avec les flèches de la fiche. **Supprimer** un statut remet ses tickets dans son statut de base, sans déplacer leur salon. Chaque changement est au journal.

**L'escalade d'un statut** : la fiche liste les règles « quand le temps passe » qui visent ce statut. **Ajouter une escalade** en ouvre une déjà écrite (ce statut, son délai) : il reste à choisir qui prévenir ou quoi changer, puis à l'activer.

Un statut est enregistré **tout de suite** ; les transitions, elles, passent par le brouillon ci-dessous. La permission « Paramètres » permet de régler les transitions ; les statuts, eux, restent aux fondateurs.

### Workflow

Sur la même page, un fondateur (ou la permission « Paramètres ») choisit **par quels chemins** un ticket change de statut. Désactivé (par défaut), tout changement est permis. Activé, un ticket ne passe d'un statut à un autre que par une **transition** déclarée : **depuis** un statut (ou **N'importe quel statut**) **vers** un autre, avec au choix :

| Condition | |
|---|---|
| **Permission demandée** | La permission de grade qu'il faut avoir (« Prendre en charge », « Fermer »…) ; les fondateurs les ont toutes |
| **Quelqu'un d'assigné** | Le ticket doit avoir au moins une personne assignée |
| **Champs à remplir** | Ces champs personnalisés doivent avoir une valeur ; une case à cocher doit être cochée |

![Statuts et workflow : la liste, le schéma, et la fiche du statut choisi à côté](/images/workflow.png)

Le **schéma** au-dessus de la liste montre les statuts et les transitions : clique un statut pour ouvrir sa fiche, puis un autre pour ajouter une transition ; clique une flèche, ou une ligne de la liste, pour la régler dans le panneau d'à côté.

**Rattachement** : une transition peut être réservée à certains tickets (types, sujets, services du catalogue, équipes, organisations). Un sujet vaut aussi pour ses sous-sujets, une organisation pour ses sous-organisations. Rien de coché : elle vaut pour tous les tickets. Quand plusieurs transitions conviennent à un ticket, la plus précise est suivie (depuis le statut exact plutôt que « N'importe quel statut », puis celle qui a le plus de conditions de rattachement). Tu peux ainsi avoir un circuit pour les incidents et un autre pour les demandes.

**Brouillon, publication, versions** : **Enregistrer le brouillon** garde tes changements sur le serveur sans les appliquer (tu les retrouves sur un autre appareil) ; **Publier** les applique et crée une **version**. Les 50 dernières versions sont listées : **Charger dans le brouillon** permet de revenir à l'une d'elles après l'avoir relue (une version qui nomme une équipe ou un statut supprimé depuis est refusée, avec la raison).

**Simuler sur un ticket** (trouvé par son numéro, son sujet ou son demandeur) : les transitions de l'éditeur (même non publiées) appliquées à un vrai ticket, en tant que toi, un grade ou l'API, sans rien changer. Pour chaque statut : permis (et par quelle transition) ou refusé (et pourquoi).

C'est vérifié depuis la fiche (les statuts refusés sont grisés, la raison s'affiche au survol), l'action groupée (les tickets refusés sont signalés), les macros, `/moveticket` et l'API v3. Les règles automatiques, la mise en attente et les validations ne sont **jamais** bloquées. On ne peut pas activer un workflow sans transition qui part de **Ouvert** ; la page signale les statuts qu'aucune transition n'atteint. Chaque modification est au journal d'audit.

### Mettre en attente jusqu'à une date

Depuis la fiche, **Mettre en attente** (Demain 9 h, Dans 3 j, Dans 1 sem. ou une date précise, un an au plus) : le ticket passe au statut **En attente** (l'objectif de résolution est mis en pause, comme pour tout statut d'attente) et sort de **Ma file**. À la date choisie, ou dès que le demandeur écrit (Discord, e-mail, espace membre), il est **réveillé** : il revient au statut qu'il avait, et ses responsables reçoivent un rappel (cloche, notification push). **Réveiller** le fait tout de suite. Un ticket déjà dans un statut d'attente y reste. La mise en attente et le réveil sont au journal du ticket.

### Épingler, marquer comme spam

**Épingler** (en-tête de la fiche) met le ticket en tête de **ta** liste de tickets, dans la bande **Épinglés** ; c'est personnel, 50 tickets au plus. **Marquer comme spam** (permission de fermer) ferme le ticket **sans message ni enquête** au demandeur, hors des statistiques de clôture, avec la raison « spam » au journal ; un fondateur peut **bloquer aussi le demandeur** (blacklist : Discord, e-mail et espace membre), jamais un membre du staff. **Pas un spam** retire la marque : le ticket reste fermé et un blocage se lève depuis la blacklist.

### Corbeille

**Mettre à la corbeille** (fiche d'un ticket **fermé**, permission de fermer) le retire de partout : listes, recherche, rapports, espace membre et API. Le bouton **Corbeille** de la liste des tickets montre ceux que tu vois encore, avec la date de leur anonymisation : **Restaurer** les remet à leur place. Au bout de **30 jours**, un ticket de la corbeille est anonymisé comme le fait la rétention (demandeur, objet, messages, pièces jointes) ; la ligne reste pour les statistiques déjà calculées. Un fondateur peut **Supprimer définitivement** un ticket tout de suite. Chaque action est au journal d'audit.

## Les validations

Un ticket peut demander **l'accord d'une personne** avant d'avancer (un remboursement, un accès exceptionnel…) : **fiche ticket → Validation → Demander une validation** (permission de répondre).

| | |
|---|---|
| **Qui valide** | Un membre du **staff** (il est prévenu dans le dashboard, par notification push et en MP, et répond depuis la fiche), ou **quelqu'un par e-mail** (un responsable hors de l'équipe : il reçoit un lien, valable 14 jours et à usage unique, qui ne montre que la demande, jamais la conversation) |
| **Ce qui est demandé** | Un texte libre, et éventuellement le **statut** où passer le ticket une fois l'accord donné |
| **Réponse** | **Accorder** (le ticket passe au statut choisi) ou **Refuser** (il reste où il est), avec un commentaire facultatif. Une seule réponse ; la personne qui a demandé est prévenue |
| **Relance** | **Relancer** à la main, une fois par heure au plus ; relance automatique après 24 h sans réponse, trois fois au plus (par e-mail, avec un nouveau lien : l'ancien ne marche plus) |

Une seule validation en attente par ticket ; la personne qui l'a demandée, ou un fondateur, peut l'**annuler**. Chaque étape est une note dans le ticket et une ligne de son journal. Un ticket **confidentiel** n'est validé que par un fondateur, jamais par e-mail. La validation par e-mail utilise l'[e-mail de l'instance](./instance#e-mail-de-l-instance), à raison de 10 envois (demandes et relances) par heure et par personne, 30 par espace.

### La signature électronique

Sur un **changement**, une **mise en production** ou un **ticket** (une livraison), **Signatures → Demander une signature** (permission **Répondre**) envoie à une personne, par e-mail, un lien valable 14 jours. Le **document est figé** à l'envoi : son texte (description et plans du changement, changements et retour arrière de la mise en production, dernière réponse du ticket, plus les précisions ajoutées) et son **empreinte SHA-256**. La personne le lit, tape son nom et coche « je valide » — ou refuse en disant pourquoi. Sont gardés le nom tapé, l'heure, l'adresse IP, le navigateur et l'empreinte ; une signature ne change plus. Un **certificat PDF** se télécharge pour chaque document signé ; sur un ticket, une note le dit. C'est une signature électronique **simple** au sens du règlement eIDAS, pas une signature qualifiée. Il faut l'e-mail de l'instance (Instance → Santé).

## Les clients d'un coup d'œil

**Clients → Vue d'ensemble** dit combien de contacts, d'organisations et de tickets ouverts il y a, et surtout **ce qui attend quelqu'un**, un sujet ouvert à la fois :

- **Contacts en double** : même adresse e-mail, ou même nom complet. Les deux fiches se comparent côte à côte : **Garder cette fiche** réunit l'autre dans celle-ci, **Ce sont deux personnes** retire la paire de la liste (elle se retrouve en bas, et peut y revenir).
- **Organisations sans responsable**, ou confiées à quelqu'un qui n'est plus dans l'équipe : le choix se fait sur place.
- **Contrats** à renouveler ou presque épuisés, selon leurs alertes.
- **Contacts d'une même société, sans organisation** : créer l'organisation avec leur domaine, ou donner ce domaine à une organisation existante.
- **Organisations dont personne ne voit les tickets**, et organisations **vides**.

En dessous, ce qui a été fait récemment, et par qui. Les organisations et l'historique demandent la permission **Paramètres** ; sans elle, on ne voit que les doublons parmi les contacts des tickets que l'on peut lire.

## Les contacts

**Contacts** (menu Clients) : une fiche par personne, quel que soit le canal. Chaque fiche regroupe ses **identités** : son compte Discord, son adresse pour les [tickets par e-mail](./integrations#tickets-par-e-mail), plus tard le portail web. Les fiches se créent d'elles-mêmes à partir des tickets, rien à saisir.

- **La liste** : nom, e-mail, organisation, tickets ouverts, tickets en tout et dernière activité. Elle se cherche, se trie par colonne et se filtre (organisation, canal, avec ou sans ticket ouvert). Coche plusieurs contacts pour changer leur organisation d'un coup ; **CSV** (fondateurs et permission **Paramètres**) exporte ce qui est affiché.
- **La fiche** : un clic sur une valeur la modifie (nom, e-mail, organisation, notes). Ses onglets montrent l'**aperçu** (note moyenne, temps passé, derniers champs remplis, identités), les **tickets**, la **discussion de l'équipe**, le **matériel**, les **objets** et l'**activité** (qui a changé quoi, et quand). Les étiquettes (*VIP*, *à surveiller*…) sont à droite.
- **Espace client**, sur la fiche : comment cette personne se connecte, sur quoi elle arrive, combien de tickets elle y trouve, si elle voit ceux de son organisation, et pourquoi. La réponse vient des règles de l'espace client lui-même.
- **Un doublon possible** s'annonce en haut de la fiche, avec la comparaison.
- **Bloquer** un contact Discord, ou le débloquer, se fait en haut de sa fiche (fondateurs).
- **Fusionner** : quand `@pseudo` sur Discord et `marie@exemple.fr` sont la même personne, cherche l'autre contact depuis la fiche puis fusionne. Les identités, la discussion et les étiquettes rejoignent la fiche gardée ; les tickets ne bougent pas.
- **Détacher** une identité, pour corriger une fusion par erreur : elle retrouve une fiche à elle. L'identité principale (celle d'origine de la fiche) reste.
- **Confidentialité** : une fiche ne montre à chacun que les tickets qu'il a le droit de voir, chiffres compris ; un ticket restreint à un grade ou confidentiel n'y apparaît pas pour les autres.
- **Droits** : lire demande `view_tickets` ; modifier, fusionner et détacher demandent `reply_ticket`. Chaque fusion et chaque détachement sont inscrits au journal.
- L'**effacement des données** d'un membre (RGPD) retire aussi son identité de sa fiche, et la fiche si elle n'en a plus d'autre.

## Les tags

**Réglages → Tags** montre le nombre de tickets de chaque tag, dont les ouverts, et la date du dernier. La page d'un tag dit aussi ce qui s'en sert : règles, macros, équipes, adresses e-mail, groupes d'accès.

**Fusionner** : deux tags disent la même chose ? Ouvre celui qui doit disparaître et choisis le **tag à garder**. La page annonce combien de tickets sont touchés et ce qui suit avec eux, puis demande une confirmation. La fusion est au journal et ne s'annule pas. Deux tags qui n'ouvrent pas aux mêmes [groupes d'accès](./equipe) ne se fusionnent pas : des tickets changeraient de lecteurs.

![Un tag, ce qui s'en sert, et la fusion annoncée avec son nombre de tickets](/images/tag.png)

## Bloquer une personne

**Réglages → Blacklist** (fondateurs), ou **Bloquer** sur une fiche contact. Cherche la personne par son nom, son adresse e-mail ou son ID Discord : ses derniers tickets s'affichent avant de décider. Coche les façons d'écrire à bloquer (Discord, e-mail, messageries), avec une raison et une durée si besoin. Une adresse qui n'a jamais écrit se bloque aussi. Ses tickets ouverts le restent.

## Rétention, archives et données personnelles

Tout est dans **Réglages → Données personnelles** (fondateurs, v23.5), en quatre parties : **Demandes**, **Données d'une personne**, **Conservation** et **Registre des traitements**. Les anciennes adresses y mènent. Datick aide à suivre et à ne rien oublier ; il ne donne pas d'avis juridique.

### Les demandes des personnes

Quand quelqu'un demande à voir, corriger ou effacer ses données, note-le dans **Demandes** : à la main (**Nouvelle demande**), depuis un ticket (**Suivre une demande sur ses données**) ou depuis la fiche d'une personne. Six natures : accès, rectification, effacement, opposition, limitation, portabilité.

![Les demandes des personnes : leur nature, leur échéance et qui s'en charge](/images/donnees-personnelles.png)

- **Échéance** : un mois après la réception. Elle se prolonge **une fois**, d'un ou deux mois, avec un motif, et seulement avant qu'elle soit passée. Les fondateurs sont prévenus avant l'échéance (7 jours, réglable), puis une fois si elle est dépassée.
- **La page d'une demande** suit trois étapes : vérifier l'identité, faire ce qui est demandé, répondre et terminer. Elle garde la personne en charge (un fondateur), le moyen, la date et le résumé de la réponse, une preuve et l'historique. Terminer par une réponse demande une identité vérifiée et un travail noté ; un refus demande son motif.
- **Exporter** et **effacer** sont les mêmes gestes que dans **Données d'une personne**. Avant d'effacer, la fenêtre montre ce qui partirait, identité par identité ; il faut recopier l'identifiant. Si les données ont changé depuis l'aperçu, rien n'est effacé. **Rien ne s'efface tout seul.**
- **Datick n'écrit rien à la personne** : réponds-lui par le moyen de ton choix, puis note-le. Une seule exception : une demande faite depuis l'espace client peut recevoir sa réponse sur la même page.
- **Ce que le registre garde** : après un effacement, la demande perd aussitôt le nom et tous les textes ; il reste les dates, la nature et des nombres. Les autres les perdent 36 mois après leur fin (réglable, 0 : jamais). Une sauvegarde déjà faite garde les données jusqu'à ce qu'elle soit remplacée.

**Alertes et espace client**, en bas de la liste, règle le délai d'alerte et permet aux clients de faire leur demande [depuis leur espace](./espace-membre#mes-donnees) (éteint au départ).

### La conservation

**Conservation** réunit toutes les durées. Celles de l'espace se règlent là : tickets fermés, pièces jointes (aussi dans les réglages e-mail), demandes des personnes. Chacune dit ce qu'elle retirerait aujourd'hui avant d'enregistrer. Celles de l'instance (journaux, connexions, transcripts) sont en lecture seule : le propriétaire de l'instance les règle dans la [configuration](./configuration).

Pour les tickets fermés :

- **Tickets clos depuis plus de N mois** (1 à 240) : **conservés** (par défaut), **anonymisés** ou **supprimés**, chaque nuit. Anonymiser retire le demandeur, le sujet, le contenu des messages, les transcripts, les pièces jointes, les copies, les champs personnalisés, le commentaire de la note et les réponses à l'enquête (ses liens sont fermés) ; restent les dates, le statut, le type, l'équipe, les personnes assignées, les temps et les coûts, pour que les statistiques gardent leur sens. Supprimer efface le ticket et tout ce qui s'y rattache. Le réglage affiche combien de tickets sont concernés aujourd'hui, et dès que tu changes une durée, combien le seraient et lesquels sont les plus anciens, avant d'enregistrer (v20.4) ; **Appliquer maintenant** les traite tout de suite, par lots (une confirmation d'abord). Chaque nuit, la rétention traite ce qui est dû, jusqu'à 5 000 tickets ; chaque passage est inscrit au journal.
- **Archiver les tickets clos depuis plus de M mois** (0 : jamais) : ils sortent de la liste des tickets par défaut, mais une **recherche** les retrouve toujours, et le filtre **Archives** (« Avec les archives », « Archives seules ») les affiche.

### Les données d'une personne

**Données d'une personne** (fondateurs) retrouve une personne par son **nom**, son **adresse e-mail**, son **téléphone** ou son **ID Discord**, avec toutes ses identités (e-mail, web, messageries, et Discord par sa fiche contact). L'**export** JSON couvre toutes les identités de la fiche contact ; l'**effacement** se fait identité par identité ; pour un demandeur par e-mail ou web, il retire aussi son adresse du carnet, des copies sur les tickets des autres et de la quarantaine.

### Le registre des traitements

**Réglages → Données personnelles → Registre des traitements** (fondateurs) génère le registre de l'article 30 pour l'espace, d'après ses réglages réels : les traitements (tickets, contacts et organisations, comptes du staff, parc et page de statut quand ils servent), les données de chacun, les canaux utilisés, les **destinataires** (Discord, boîte e-mail, passerelle SMS, CRM, Jira/GitHub/GitLab, Slack/Teams, webhooks, extensions, selon ce qui est branché), les **durées de conservation** (la règle de rétention des tickets et celles des journaux de l'instance) et les mesures de sécurité. Le fondateur complète le responsable, l'adresse, le délégué et le contact, ajoute ses notes, puis le télécharge en **PDF** ou en **Markdown**. Il décrit ce que fait l'outil : il se relit avec le reste des traitements de l'organisme.

Le registre se lit sur la page (v23.5) : ce qui **manque**, chaque traitement, ce qui a **changé depuis le dernier téléchargement** (traitement, destinataire ou durée), et qui l'a complété ou téléchargé. Si une autre personne l'a complété entre-temps, ta saisie reste et rien n'est écrasé sans que tu enregistres de nouveau.

## Les tâches

Sur la fiche, **Tâches** découpe le travail d'un ticket en étapes : un intitulé, une description, une **personne** (prévenue dans le dashboard) ou une équipe, une **durée prévue**, une **date planifiée**, un état (**à faire**, **faite**, **sans objet**), et **visible du demandeur** ou non (permission **Répondre** pour les modifier). L'avancement (« 2/3 ») ne compte pas les tâches sans objet.

Une tâche peut avoir des **sous-tâches** (bouton à côté d'elle ; un seul niveau) : elle n'est **faite** qu'une fois chacune faite ou sans objet, une sous-tâche rouverte la rouvre, et la mettre **sans objet** y met ses sous-tâches encore à faire. Supprimer une tâche supprime ses sous-tâches.

Le **temps passé** se rattache à une tâche : le chronomètre d'une tâche, ou le temps ajouté à la main en la choisissant ; il compte aussi pour le ticket. Supprimer une tâche laisse son temps sur le ticket.

Les **modèles de tâches** (**Réglages → Catalogue et formulaires → Modèles de tâches** ; « arrivée d'un salarié » = 6 tâches) s'appliquent depuis la fiche ou par une [règle automatique](./automatismes#les-regles-automatiques) (action **Modèle de tâches**), et par un [service du catalogue](./espace-membre#le-catalogue-de-services) ; la liste dit où chacun sert, et trois sont prêts dans **Modèles prêts à l'emploi** ; chaque tâche peut avoir une échéance « J+n ». Dans l'[espace membre](./espace-membre), le demandeur voit les tâches visibles et leur état, jamais qui s'en occupe. Chaque ajout, état et suppression est au journal du ticket.

**L'une après l'autre** (v23.4). Un clic sur l'intitulé d'une tâche ouvre ses détails. **Attend la fin de** la bloque tant qu'une autre tâche du ticket n'est pas faite (ou sans objet) : on ne peut pas la terminer avant, et Datick refuse deux tâches qui s'attendraient l'une l'autre. Quand la tâche attendue se termine, la suivante devient à faire et sa personne est prévenue, une seule fois. Son échéance peut se compter **à partir de cette fin** (« à faire 2 jours après »).

Un modèle garde aussi la personne, l'équipe et l'enchaînement de chaque tâche. Avant de l'appliquer, l'**aperçu** montre ce qui sera ajouté, avec les dates et les personnes, et signale une personne qui n'est plus dans l'équipe ou qui ne voit pas le ticket. Les modèles créés avant s'appliquent comme avant.

### Toutes les tâches

Menu **Tâches** : les tâches des tickets ouverts que tu peux voir, en six vues avec leur nombre : **Les miennes**, **Mon équipe**, **En retard**, **Bloquées**, **Sans personne**, **Toutes**. La vue, la recherche et les filtres (personne, équipe, échéance, état) sont dans l'adresse : elle se garde en favori et se partage. Depuis la liste, on termine, on prend, on confie ou on change l'échéance d'une tâche ; en cochant plusieurs lignes, de toutes à la fois (permission **Répondre**).

![Toutes les tâches, dont une qui attend la fin d'une autre](/images/taches.png)

### Le planning

![Le planning de la semaine : tâches, échéances et absences](/images/planning.png)

Menu **Planning** : le **jour**, la **semaine** ou le **mois** d'une personne ou d'une équipe, avec les heures : les **tâches planifiées**, l'**échéance de résolution** des tickets attribués (en rouge), les **absences**. On voit son propre planning et ceux de ses équipes (un fondateur voit tout le monde), toujours à travers ce qu'on a le droit de voir. **Glisser une tâche** sur un autre jour ou une autre heure la replanifie ; un clic dessus permet d'écrire sa date, et ses flèches la décalent d'un jour. La vue, la date et la personne choisies sont dans l'adresse de la page. Sur un téléphone, la semaine s'affiche en liste.

**Compétences et langues** : le choix d'une compétence ou d'une langue, dans la même liste, montre la semaine de tout le staff qui a cette compétence ou parle cette langue, avec une ligne de **couverture** : combien de ces personnes sont là chaque jour (une absence les retire) ; un jour à zéro est en rouge. Les fondateurs y voient aussi leurs tâches et échéances ; les autres, la couverture et les créneaux. La couverture s'affiche aussi pour une équipe.

**Plannings communs** (**Planning → Plannings communs**) : un fondateur crée un planning partagé (« Astreinte », « Permanence N1 »…) et choisit ses membres, des personnes et des équipes. Ses membres y posent des **créneaux** : intitulé, début et fin, la personne (ou « à pourvoir »), la compétence demandée, **chaque semaine** jusqu'à une date ou non. Chacun retrouve ses créneaux, en violet, dans son propre planning et dans son flux iCal ; le planning commun montre aussi la couverture de ses membres.

Chaque planning commun a sa **fiche** : ce qui vient, les répétitions, les semaines types, l'historique, et à droite ses membres et ses réglages.

![La fiche d'un planning commun : ce qui est à régler, puis les prochains créneaux](/images/planning-commun.png)

**À régler**, en tête du planning, regarde les 14 prochains jours dans les plannings communs que tu vois :

| Ce qui est signalé | Règle |
|---|---|
| À pourvoir | Personne n'est sur le créneau |
| Personne partie | La personne n'est plus membre du planning |
| Personne absente | Une absence couvre une partie du créneau (son motif n'est pas montré) |
| Deux créneaux en même temps | La même personne a deux créneaux qui se chevauchent |
| Compétence manquante | La personne n'a pas la compétence demandée |
| Heures sans personne | Une heure à couvrir sans aucun créneau, 15 minutes au moins |
| Trop d'heures | Du lundi au dimanche, plus d'heures que la limite du planning |

Une ligne s'ouvre sur les personnes disponibles, la moins chargée d'abord : un clic lui donne le créneau. Les **heures à couvrir** (celles de l'espace, ou un calendrier) et les **heures par semaine** se règlent sur la fiche, par un fondateur.

**Par personne** montre une ligne par personne, avec ses heures de la semaine. Un créneau se glisse vers une autre heure ou une autre personne, ou s'ouvre d'un clic.

Un **créneau qui se répète** se change **cette fois seulement**, **cette fois et les suivantes**, ou en entier ; il se saute aussi une seule fois. L'onglet **Répétitions** de la fiche liste ces exceptions et les rétablit.

Une **semaine type** s'écrit une fois, à la main ou d'après une semaine déjà faite, puis se pose sur une période de six mois au plus. L'aperçu montre chaque créneau avant de l'écrire, avec ce qui ne tient pas ; un créneau déjà là n'est pas doublé. L'**Historique** permet de tout retirer d'un coup, sauf les créneaux changés depuis.

Une personne est **prévenue** quand quelqu'un d'autre lui donne, déplace ou retire un créneau ; elle choisit comment dans **Profil → Notifications**, ligne « Créneau de planning ». Si deux personnes changent le même créneau, la seconde voit ce qu'il est devenu et rien n'est écrasé.

**Dans mon agenda (iCal)** donne un lien secret à ajouter à Google Agenda, Outlook ou Calendrier : ses tâches planifiées, les échéances de ses tickets et ses absences (30 jours en arrière, 90 en avant). Le lien est gardé chiffré ; en créer un nouveau, ou le retirer, coupe l'ancien.

### Écrire, aller vite

Sans quitter le clavier, dans la réponse comme dans la note : tape **`::`** pour choisir un **modèle ou une macro**, **`??`** pour un **article de la base de connaissances**. Continue à écrire pour filtrer, **↑** / **↓** choisissent, **Entrée** insère à la place de ce que tu as tapé, **Échap** ferme. Le reste de ton texte ne bouge pas. Un article public est inséré en lien, un autre en texte ; dans une réponse, seuls les articles que le demandeur peut lire sont proposés.

La zone de réponse et de note est un **éditeur visuel** : le gras, les listes, les liens et les citations se voient pendant l'écriture. **Passer en Markdown** (à droite de la barre, ou **Profil → Affichage**) revient à la zone de texte simple avec sa barre de mise en forme (**Ctrl+B**, **Ctrl+I**, **Ctrl+K**, **Ctrl+E**). Dans les deux cas le texte gardé est du Markdown, que Discord, les e-mails et l'espace membre affichent sans risque. **?** ouvre la liste des **raccourcis** : sur la fiche, **r** répondre, **n** note, **a** me l'attribuer, **s** changer le statut, **.** et **,** ticket ouvert suivant ou précédent ; dans la liste, **j**/**k** et **Entrée**. Partout dans le dashboard, **g** puis une lettre change de page : **d** dashboard, **q** ma file, **t** tickets, **b** boîte d'équipe, **p** planning, **k** base de connaissances, **c** contacts, **a** analytiques, **s** paramètres. Ces raccourcis à une touche se coupent dans **Profil → Affichage** (voir [Accessibilité](./accessibilite)).

Dans la liste, **Colonnes** choisit ce qui s'affiche (type, équipe, organisation, dernier message…), gardé pour chacun. Une **vue enregistrée** peut être **partagée avec une équipe** dont on fait partie, **avec un rôle** que l'on a, ou **avec tout le staff** (permission « Paramètres ») : les autres la voient en lecture seule, chacun avec ses propres droits sur les tickets. L'épingle d'une vue (la tienne ou une vue partagée) la met dans la **barre latérale**, 10 au plus. Chaque vue affiche son **nombre de tickets**, recompté quelques secondes après chaque changement. Quand la recherche contient plusieurs opérateurs, **Au moins une condition** remplace le « et » par un « ou » entre eux (`tag:VIP priorité:urgente` : les tickets VIP ou urgents) ; une vue enregistrée garde ce choix.

### Les coûts

Menu **Coûts** (fondateurs et permission **Voir et gérer les coûts** d'un grade) : ce que le support coûte en interne. Ce n'est pas un outil de facturation : pas de prix de vente, de marge ni de facture.

| | |
|---|---|
| **Temps** | Le temps passé sur un ticket (chronomètre et ajout à la main), au taux horaire de la **personne**, sinon de l'**équipe** du ticket, sinon de l'**espace** |
| **Forfait** | Un montant fixe par ticket ouvert |
| **Frais** | Des frais ajoutés à un ticket depuis sa fiche (déplacement, pièce…), au journal du ticket |

- **Le rapport** regroupe par **organisation**, **ticket**, **personne** ou **équipe** sur une période libre, comparée à celle d'avant (le temps compte à sa date, les frais à la leur, le forfait au jour d'ouverture). Une ligne ouvre ses tickets, un ticket ouvre son détail. Il s'exporte en **CSV** et ne compte que les tickets que la personne voit.
- **Le coût d'un ticket** (lien **D'où vient ce coût** sur sa fiche) montre pour chaque personne le temps noté, les trois taux possibles et celui qui a été retenu, puis le forfait et les frais.
- **Le temps sans taux** compte pour zéro : le rapport le signale, avec les personnes concernées.
- **Les taux** ont leur page. Les fondateurs les changent, les autres les lisent. **Essayer ces taux** recalcule les 30 derniers jours, et un ticket au choix, sans rien enregistrer. Un taux changé vaut aussi pour le temps déjà passé ; **Changements précédents** garde qui a changé quoi et permet de reprendre d'anciens taux.

## Les services, ensemble

Menu **Services → Vue d'ensemble** : incidents, problèmes, changements, comité et mises en production au même endroit. Chacun n'y voit que ce que ses permissions et les modules activés lui montrent déjà ailleurs.

- **En ce moment** : les incidents ouverts, les changements et les mises en production en cours, une période bloquée.
- **Ce qui attend une action** : un incident sans nouvelle ou sans pilote, une revue à écrire, un problème sans cause, un changement à valider, un créneau dépassé ou qui en chevauche un autre, un avis ou une décision du comité, une mise en production bloquée, avec la raison. L'urgent est en haut ; **Pour moi** ne garde que ce qui t'attend. Chaque ligne ouvre la fiche où l'action se fait.
- **Les 7 prochains jours** : changements, réunions et périodes bloquées.
- **Régler les délais d'alerte** (permission **Paramètres**) : après combien de minutes un incident est « sans nouvelle » (60 par défaut), après combien de jours un problème est « sans cause » (7 par défaut).

**La prochaine action.** Sur chaque fiche, sous les étapes, Datick dit quoi faire maintenant, pourquoi, et donne le bouton. Pour une mise en production, il dit ce qui la bloque avant que tu cliques.

**Les modèles.** Chaque formulaire de création propose des points de départ : *incident majeur*, *panne d'un prestataire*, *analyse des causes*, *changement standard*, *correctif urgent*, *nouvelle version*… Tous sont réunis dans l'onglet **Modèles**. Rien n'est créé avant que tu valides. Sur une fiche, **En faire un modèle** (permission **Paramètres**) la garde comme départ pour tout l'espace : ses textes, ses tâches et ses points, jamais les personnes, les dates ni les tickets.

**Les fiches reliées.** À côté de chaque fiche : l'incident, le problème à l'origine, le changement qui le corrige, la mise en production qui l'emporte, même reliés de proche en proche. **Créer un problème**, **Préparer un changement** et **Créer une mise en production** ouvrent un formulaire déjà relié. Un incident se relie aussi à un problème ou à un changement existant (celui qui l'a causé, ou qui le corrige), même après sa résolution. Un problème créé depuis un incident reprend ses tickets.

**L'historique.** L'onglet **Activité** d'une fiche dit, jour par jour, qui a fait quoi ; **Avec les fiches reliées** y ajoute les autres. L'onglet **Historique** de la vue d'ensemble réunit tout l'espace. Les tickets et leurs demandeurs n'y figurent pas.

## Les problèmes

![La fiche d'un problème](/images/probleme.png)

Menu **Problèmes** (coupé par défaut ; un fondateur l'active dans **Réglages → Fonctions facultatives → Modules**, où se coupent aussi les changements et le parc) : un **problème** est la cause commune de plusieurs tickets, à la façon d'ITIL en plus léger. Il a un titre, une description, des **symptômes**, une **cause**, un **contournement**, un statut (**ouvert**, **erreur connue**, **résolu**, **fermé**), une personne qui s'en occupe et des tâches.

La page est une liste (recherche, filtres, tri, colonnes, export CSV, statut ou responsable de plusieurs problèmes à la fois). La fiche range tout en onglets : **Analyse**, **Tickets**, **Tâches**, **Activité**.

Les tickets s'y relient depuis le problème, **en cherchant** par numéro, sujet ou personne, ou depuis leur fiche (permission **Répondre**), qui sait aussi **créer un problème depuis ce ticket**, seulement ceux qu'on voit ; la croix d'un ticket le détache. Sur la fiche d'un ticket relié, le contournement est **proposé** : **Insérer dans la réponse** le met dans la zone de réponse. **Résoudre** enregistre sa solution et peut la **proposer sur tous ses tickets ouverts** d'un coup (comme la [résolution](#la-resolution-et-la-cloture) d'un ticket, le demandeur confirme). Chaque création, lien et résolution est au journal.

## Les changements

![Un changement : plans, risques et validations](/images/changements.png)

Menu **Changements** (coupé par défaut ; un fondateur l'active) : une modification planifiée (mise à jour, migration). Il a une **raison**, une description, l'impact, un **plan de déploiement**, un **plan de retour arrière**, des **risques** et un niveau de risque, un **créneau** (il apparaît dans le [planning](#le-planning) de qui le mène), des tâches, et les tickets et problèmes qu'il traite.

La page montre d'abord les changements qui attendent **ta validation**, puis tous les autres, de deux façons :

- **Liste** : recherche, filtres (statut, risque, responsable, créneau, validation), tri, colonnes, export CSV ; le responsable ou le risque de plusieurs changements à la fois.
- **Calendrier** : le mois ou la semaine, avec les [périodes bloquées](#les-periodes-bloquees). Deux changements prévus **en même temps** sont signalés, ici, dans la liste et sur leur fiche. C'est un avertissement : rien n'est refusé pour autant.

Sur la fiche, le circuit s'affiche en étapes au-dessus des onglets **Préparation**, **Validations**, **Tâches**, **Tickets et problèmes** (reliés **en cherchant**) et **Activité**. Chaque valeur se modifie sur place, une par une.

**Niveau de risque** : **Évaluer en 5 questions** (qui peut être touché, coupure prévue, retour arrière, essais, habitude de l'équipe) propose un niveau : faible, moyen ou élevé. Il reste modifiable à la main.

Il suit un circuit : **brouillon** → **en attente de validation** → **validé** (toutes les validations) ou **refusé** (au premier refus, avec son motif) → **en cours** → **terminé** ou **en échec** ; **annulé** à tout moment. Les **validations** sont données par les membres du staff choisis, chacun pour soi, dans le dashboard ; il ne démarre qu'une fois validé, et ses plans, ses risques et le questionnaire sont figés dès qu'il l'est (repasser en brouillon remet les validations à zéro). Tout est au journal.

### Les périodes bloquées

Dans **Changements → Calendrier**, **Périodes bloquées** (fondateurs et permission **Paramètres**) réserve des dates pendant lesquelles rien ne part en production : soldes, clôture comptable, congés. Elles s'affichent aussi dans le [planning](#le-planning).

- Un changement **prévu dans une période bloquée** est refusé, sauf si son **exception** est expliquée. La raison s'affiche sur sa fiche, pour ceux qui le valident, et reste au journal. Déplacer le créneau hors de la période l'efface.
- Une période ajoutée après coup compte aussi : la demande de validation est refusée tant que l'exception n'est pas expliquée.
- **Pendant** la période, démarrer un changement ou déployer une mise en production demande que l'exception de chaque changement soit expliquée.

### Le comité des changements

![Une réunion du comité : ordre du jour, avis et décision](/images/comite.png)

Menu **Comité des changements** (avec les changements) : le comité (CAB) examine les changements en réunion. La page commence par ce qui attend **ton avis** : un membre le donne sans ouvrir la réunion. Les réunions sont listées en dessous ; la fiche de chacune a trois onglets : **Ordre du jour**, **Compte rendu**, **Activité**.

- **Membres** : choisis parmi le staff par les fondateurs (et la permission **Paramètres**).
- **Réunions** : planifiées par un membre ou un fondateur, avec un **ordre du jour** de changements (ni lancés, ni terminés, ni annulés), puis marquées **tenues** (l'ordre du jour est alors figé) ou annulées, avec un **compte rendu**.
- **Avis** : chaque membre donne le sien sur chaque changement — **pour**, **contre** ou **réserve**, avec un commentaire —, jusqu'à la décision.
- **Décision du comité** : **approuvé** (le changement passe *approuvé*, prêt pour une mise en production), **refusé** (*refusé*) ou **reporté** (il reste tel quel). Elle ne change plus ensuite.

La fiche d'un changement montre les décisions du comité et le décompte des avis. Une réunion qui a pris des décisions ne se supprime pas ; chaque décision est au journal.

### Les mises en production

![Une mise en production : changements, créneau et étapes](/images/mises-en-production.png)

Menu **Mises en production** (avec les changements, permission **Répondre** pour écrire) : une mise en production regroupe des **changements** et les mène ensemble en production, étape par étape : **préparation → test → déploiement → vérification → terminée**. La liste montre l'étape, le créneau et les points cochés de chacune ; la fiche a quatre onglets : **Points à vérifier**, **Changements** (ajoutés en cherchant), **Plan et bilan**, **Activité**.

- Chaque étape a ses **points à vérifier** (« sauvegarde vérifiée », « recette utilisateur ») : on ne passe à la suivante qu'une fois ceux de l'étape cochés (qui et quand sont notés).
- Le **déploiement** demande que tous ses changements soient **approuvés** ; ils passent alors *en cours*. **Terminer** les passe à *fait* ; **revenir en arrière** (pendant le déploiement ou la vérification) les passe à *échoué*. Avant le déploiement, elle peut être **annulée**.
- Un **plan de retour arrière**, un créneau, une personne, et un **bilan**, requis pour terminer ou revenir en arrière.
- Un changement n'est que dans une mise en production en cours à la fois ; sa fiche montre laquelle. Chaque étape est au journal.

## Le parc

![Un élément du parc : champs, relations et historique](/images/parc.png)

Menu **Parc** : l'inventaire de l'espace (CMDB) — ordinateurs, serveurs, logiciels, licences, services… Coupé tant qu'un fondateur ne l'active pas ; il se coupe dans **Réglages → Fonctions facultatives**.

| | |
|---|---|
| **Types** | Définis par l'espace (**Parc → Types**, fondateurs et permission **Paramètres**), chacun avec ses champs : texte, nombre, date ou choix dans une liste, et **qui doit l'avoir** : une personne ou une organisation, toujours une personne (un portable), ou personne en particulier (un serveur). Un type encore utilisé ne se supprime pas |
| **Éléments** | Un type, un nom, un **statut** (en service, en stock, en maintenance, retiré), un numéro de série, un lieu, un propriétaire (organisation et/ou fiche contact), les champs de son type et des notes (permission **Répondre**) |
| **Relations** | *Dépend de*, *installé sur*, *fait partie de*, vues des deux côtés (« héberge », « comprend ») ; pas de boucle d'*installé sur* ni de *fait partie de* |
| **Activité** | Chaque création, modification et relation, avec qui et quand, et la valeur d'avant. Pour un champ libre ou une note, seul son nom est écrit |

**Pour commencer**, un parc vide propose deux étapes : cocher des **types prêts** (ordinateur portable, écran, imprimante, serveur, licence…), avec leurs champs, puis le remplir : un fichier, une source automatique, ou un élément à la fois. Les types prêts restent dans **Parc → Types** ; une fois ajoutés, ils se modifient comme les autres.

En haut de la page : **Éléments**, **À traiter**, **Prêts**, **Licences et contrats**, **Consommables**, **Sources**, **Types** et **Importer, exporter**.

**La liste** se cherche par nom, numéro, numéro de série, lieu, personne ou organisation. Elle se trie par colonne et se filtre par type, statut, organisation (sous-organisations comprises) et échéance, ou sur les éléments sans propriétaire. **Colonnes** choisit ce qui s'affiche, **CSV** exporte ces lignes. Coche plusieurs éléments (500 au plus) pour les **remettre à** quelqu'un, les **rendre**, les **mettre en réparation**, les **sortir du parc**, changer leur statut, leur lieu, leur organisation ou leur garantie, ou imprimer leurs étiquettes ; ceux qui sont refusés sont nommés, avec la raison.

**La fiche** s'ouvre en lecture : un clic sur une valeur la modifie, elle seule. L'aperçu répond d'un coup : qui l'a et depuis quand, ses échéances, ses tickets ouverts, ses liens et ses derniers événements. Ses onglets : aperçu, tickets, relations, prêts, garantie et contrats, activité. L'onglet **Relations** dessine une carte : à gauche ce qui a besoin de l'élément, à droite ce dont il a besoin, sur deux niveaux ; un clic ouvre l'élément voisin.

**Remettre et rendre** : **Remettre**, en haut de la fiche, demande à qui (par son nom ou son adresse e-mail), puis *un prêt, à rendre* avec une date, ou *pour de bon* : la personne en devient propriétaire et l'élément passe *en service*. **Rendre** fait l'inverse en un clic : le prêt se termine, ou le propriétaire est retiré, et l'élément repasse *en stock*. L'ancien propriétaire reste dans l'activité.

**Mettre en réparation** demande ce qui est en panne et, si tu veux, qui répare, la date de retour prévue, un numéro de dossier et le ticket. L'élément passe *en maintenance*, et la personne qui l'a le garde. **Retour de réparation** note le résultat, le coût et ce qui a été fait : l'élément repasse *en service* chez cette personne, sinon *en stock*. Les réparations passées sont dans l'onglet **Garantie et contrats**.

**Sortir du parc**, dans **Autres actions**, demande pourquoi (vendu, recyclé, perdu…) et quand. Avant de confirmer, la page dit ce qui va changer : propriétaire retiré, réservations annulées, licences libérées, éléments encore reliés. La fiche et son historique restent ; **Remettre dans le parc** revient en arrière. Un élément prêté doit d'abord être rendu.

Supprimer une organisation ou une fiche contact laisse ses éléments, sans propriétaire.

- **Liés aux tickets, problèmes et changements** : **Éléments du parc** sur leur fiche (permission **Répondre**) ; la fiche d'un élément montre ce qui le concerne. Chaque lien est au journal du ticket.
- **Le demandeur choisit** l'un de ses éléments (ceux de sa fiche contact) en ouvrant un ticket dans l'[espace membre](./espace-membre) (« Concerne »).
- **Impact d'un changement** : sur sa fiche, les éléments touchés, ceux qui en dépendent (en suivant *dépend de*, *installé sur*, *fait partie de* à rebours, six niveaux au plus) et leurs tickets ouverts.
- **[Import et export CSV](#importer-un-fichier)**, avec un aperçu avant d'écrire.
- **Inventaire automatique** : par [Microsoft Intune ou l'agent GLPI](#sources-du-parc), ou par tout autre outil avec l'[API v3](./integrations#api-publique) (`PUT /assets`, par numéro de série).

### Ce qui attend une action

**Parc → À traiter** rassemble ce qui demande quelqu'un ; un bandeau le résume au-dessus de la liste. Chaque ligne se règle sur place.

| Sujet | Quand | Sur place |
|---|---|---|
| **Prêts en retard**, **à remettre** | La date de retour est passée ; le jour d'une réservation est arrivé | **Rendu**, **Remettre** |
| **Réparations qui traînent** | Le retour prévu est passé, ou l'élément est en maintenance depuis plus de 14 jours, sans date prévue | **Retour de réparation** |
| **Licences**, **garanties**, **supports** qui finissent | Dans les 30 jours, ou déjà finis | **Nouvelle date** |
| **Sièges dépassés** | Plus de sièges attribués que la licence n'en compte | |
| **Contrats à revoir** | Ils finissent, ou sont presque consommés | |
| **Stocks bas** | Le seuil du consommable est atteint | **Ajouter au stock** |
| **Sans propriétaire** | En service, sans la personne ou l'organisation que son type demande | **Remettre à quelqu'un** |
| **Plus vus** | Aucune source ne l'a vu depuis 30 jours | **Sortir du parc** |
| **Même n° de série** | Deux éléments portent le même numéro | |
| **Sources en panne** | La dernière lecture a échoué (permission **Paramètres**) | |

**Mettre de côté** cache une ligne pendant 30 jours, ou tant que rien ne change : elle revient dès que sa valeur change (une autre date, un siège de plus). **Mis de côté** montre qui l'a fait, et permet de la signaler de nouveau. Tout le monde dans l'équipe voit la page ; agir demande la permission **Répondre**.

### Importer un fichier

**Parc → Importer, exporter** (permission **Répondre**), en trois temps :

1. **Le fichier** : un CSV, 5 000 lignes et 4 Mo au plus. **Télécharger un modèle** donne un fichier avec les bonnes colonnes.
2. **Les colonnes** : Datick reconnaît les noms courants ; change ce qui ne va pas, ou choisis **Ne pas importer**. Un type du fichier qui n'existe pas ici se relie à l'un des tiens. Tu choisis aussi quoi faire d'un contact ou d'une organisation inconnus : refuser la ligne, ou importer l'élément sans cette information.
3. **L'aperçu** : ligne par ligne, ce qui sera créé, ce qui changera (avant et après), ce qui est déjà à jour, et ce qui est refusé, avec la raison. Rien n'est écrit avant **Importer**.

- Un élément de même numéro de série, sinon de même type et nom, est mis à jour. Une case vide ne change rien.
- Colonnes : `type`, `nom`, `statut`, `numero_de_serie`, `lieu`, `organisation`, `contact` (adresse e-mail), les champs des types par leur nom, `notes`, `garantie_jusquau`, `support_jusquau`, `licence_jusquau`, `sieges`, `cout`, `se_prete` (oui ou non). L'export a les mêmes : il se modifie puis se réimporte.
- Dates `31/12/2027` ou `2027-12-31` ; nombres `1 234,50` ou `1234.50`.
- **Imports passés** garde les 50 derniers : **Voir les éléments** les ouvre dans la liste, **Défaire** supprime ceux que l'import a créés et que personne n'a touchés depuis. Les éléments qu'il a modifiés gardent leurs valeurs.

### Sources du parc

**Parc → Sources** (fondateurs et permission **Paramètres**) : le parc se remplit et se tient à jour tout seul. Datick **lit seulement** : il ne commande rien sur les ordinateurs et n'y installe rien.

![Les sources du parc : Intune et l'agent GLPI, avec le relevé d'un ordinateur](/images/parc-sources.png)

- Un appareil est reconnu par son **numéro de série** ; inconnu, il est créé avec le type choisi pour la source. Un numéro que le fabricant n'a pas rempli (« To be filled by O.E.M. ») est ignoré. Si deux éléments portent le même numéro, l'appareil est laissé de côté et la source le dit.
- **Ce que l'équipe a écrit reste** : seuls un numéro de série vide et un contact vide sont remplis (le contact par l'adresse e-mail de l'utilisateur). Ce que dit la source s'affiche à part, dans **Relevé automatique** : modèle, système, mémoire, disque, dernier utilisateur, conformité.
- **Plus vu depuis 30 jours par les sources** filtre la liste sur les appareils disparus.
- Pour sortir un appareil du parc, passe-le en **Retiré** : supprimé, il reviendrait à la lecture suivante.

- **Appareils et lectures** montre les appareils que la source a vus et ses 30 dernières lectures Intune, réussies ou non.

**Microsoft Intune**, lu toutes les six heures ou avec **Lire maintenant**. **Aperçu** lit les premiers appareils sans rien écrire, et dit lesquels seraient créés, reconnus ou laissés de côté :

1. Dans Entra ID, **Inscriptions d'applications → Nouvelle inscription**. Note l'**ID d'application** et l'**ID de l'annuaire**.
2. **Autorisations d'API → Microsoft Graph → Autorisations d'application** : ajoute `DeviceManagementManagedDevices.Read.All`, puis **Accorder le consentement d'administrateur**.
3. **Certificats et secrets → Nouveau secret client** : copie sa valeur.
4. Dans Datick, **Ajouter une source → Microsoft Intune**. Le secret est chiffré et ne s'affiche plus.

**Agent GLPI** (Windows, macOS, Linux) : ajoute une source **Agent GLPI**, copie son adresse et mets-la dans la configuration de l'agent :

```ini
server = https://ticket.exemple.fr/api/inventory/…
tasks = inventory
```

L'agent envoie son inventaire au contact suivant, puis chaque jour. Datick n'accepte que l'inventaire des ordinateurs et demande à l'agent de couper ses autres tâches (déploiement, découverte du réseau…). L'adresse contient un secret : **Nouvelle adresse** la remplace si elle a fuité. Il faut un agent GLPI, qui parle en JSON ; FusionInventory, en XML, est refusé.

### Consommables

**Parc → Consommables** suit ce qui se compte plutôt que ce qui se nomme : toner, câbles, souris. **Sortir** et **Ajouter au stock** gardent la quantité, la raison, la personne et le ticket (permission **Répondre**). Le stock ne passe jamais sous zéro, même si deux personnes prennent le dernier en même temps.

![Les consommables : quantité, seuil et mouvements](/images/consommables.png)

Avec **Alerter à partir de**, les fondateurs sont prévenus quand le seuil est atteint (dashboard, et e-mail si l'[e-mail de l'instance](./instance) est réglé), une seule fois jusqu'au prochain réapprovisionnement.

### Prêts de matériel

![Un élément prêté : personne, dates et retour](/images/prets.png)

Coche **Se prête** sur la fiche d'un élément (un portable, un vidéoprojecteur) : **Prêter ou réserver**, dans l'onglet **Prêts**, l'attribue à une personne, contact ou membre de l'équipe, d'une date à une autre (permission **Répondre**).

- **Réserver**, **remettre**, puis **rendu** : l'élément passe *en service* quand il part et *en stock* quand il revient, ou *en maintenance* s'il est à réparer. L'état au retour se note.
- Deux prêts du même élément ne couvrent **jamais le même jour**, et un élément non rendu reste pris. La date de retour se change tant que personne d'autre ne l'a réservé.
- **Prêts**, en haut du parc, montre les prêts **en cours**, **en retard** et **passés**, et ce qui est **libre sur une période**.
- **Rappels** : la personne reçoit un e-mail la veille du retour, puis en cas de retard tout de suite et chaque semaine (si l'[e-mail de l'instance](./instance) est réglé). Un retard prévient aussi qui a prêté, dans le dashboard.

### Étiquettes à QR code

**Étiquette** sur la fiche d'un élément, ou **Étiquettes** au-dessus de la liste (200 au plus, selon la recherche et les filtres) ; pour quelques éléments seulement, coche-les puis **Imprimer les étiquettes**. Chaque étiquette porte un QR code, le nom, le type et le numéro de série de l'élément. Une fois scannée :

- **l'équipe**, connectée à cet espace, arrive sur la fiche de l'élément ;
- **les autres** voient **Signaler un problème** : ils se connectent à l'[espace membre](./espace-membre), et le ticket qu'ils ouvrent est relié à l'élément, même s'il n'est pas à eux. Avant la connexion, la page ne dit rien de l'élément. Sans espace membre, elle invite à contacter le support.

Le code d'un élément ne change pas : une étiquette déjà collée reste valable. L'adresse imprimée est celle du tableau de bord : si elle change, il faut réimprimer.

### Licences et garanties

Chaque élément peut avoir une **fin de garantie**, une **fin du support éditeur** et un **coût**. Un élément qui a un **nombre de sièges** est une **licence** : il a aussi une **échéance**, et on lui **attribue des sièges** (un contact ou un membre de l'équipe, cherché par son nom ou son adresse, ou un autre élément, un poste par exemple). La fiche montre les sièges utilisés et libres, en rouge quand il y en a plus que la licence n'en compte ; chaque attribution est à l'historique.

**Parc → Licences et contrats** réunit toutes les licences (sièges utilisés, échéance, coût, et coût des sièges libres dans **Colonnes**) et mène aux [contrats](#les-contrats) de toutes les organisations, qui ont leur page dans **Clients** depuis la v23.4.

Le filtre **Échéances → Expire bientôt** montre ce qui finit dans les 30 jours (ou est déjà fini) et les licences dépassées. Chaque matin, une tâche prévient les fondateurs (notification dans le dashboard, et e-mail si l'e-mail de l'instance est réglé) **30 jours puis 7 jours** avant la fin d'une garantie, d'un support ou d'une licence, une seule fois par échéance.

## Les objets personnalisés

**Objets** sert à suivre ce qui n'est ni un ticket ni un équipement : commandes, contrats, véhicules, logements… Pour les ordinateurs et les logiciels, utilise [le parc](#le-parc).

**1. Définir un type** — **Réglages → Objets personnalisés** (permission **Paramètres**) : un nom, une icône, et ses champs. Un champ est un texte, un texte long, un nombre, une date, une case à cocher, un choix, un lien ou **un autre objet** (une commande nomme son véhicule, par exemple). La fiche se dessine à droite pendant que tu écris. **Types prêts** en ajoute d'un coup : véhicule, local, badge, abonnement, clé de porte. Tu peux réserver un type à certains grades : pour les autres, ses objets n'existent pas, ni dans la liste, ni dans la recherche, ni sur un ticket. Un type qui a encore des objets ne se supprime pas.

**2. Créer les objets** — la page **Objets** apparaît dans le menu dès qu'un type existe. Chaque objet a un nom, les champs de son type et, si tu veux, un contact et une organisation. Chaque type a sa liste, dont les colonnes sont ses champs : elle se cherche, se trie, se filtre (choix et cases à cocher compris) et s'exporte ; coche plusieurs objets pour changer leur contact ou leur organisation. Sur la fiche, un clic sur une valeur la modifie ; ses onglets montrent ses tickets, les objets qui le citent et son activité (qui a changé quoi, avant et après). Écrire demande la permission **Répondre**.

**3. Les lier aux tickets** — sur un ticket, onglet **Liens**, **Objets** propose d'abord ceux du demandeur ou de son organisation. **Créer un objet pour ce ticket** en écrit un nouveau, au nom du demandeur et déjà lié.

![Les objets à traiter : dates proches ou passées, champs obligatoires vides](/images/objets-a-traiter.png)

**4. Voir ce qui attend** — **À traiter**, en tête de la liste, réunit les dates proches ou passées et les champs obligatoires vides. Une date n'y paraît que si son champ est **À surveiller** : tu choisis combien de jours avant. La nouvelle date ou la valeur manquante s'écrit sur place.

- **CSV** : *Exporter* et *Importer*, un type à la fois, 5 000 lignes au plus. Tu choisis à quoi correspond chaque colonne, puis l'aperçu dit ligne par ligne ce qui sera créé, modifié ou refusé ; rien n'est écrit avant. Un import ne se défait pas d'un geste. Les colonnes `nom`, `contact` (adresse e-mail), `organisation` et celles qui portent le nom d'un champ sont reconnues. Un objet de même nom (ou de même `id`) est mis à jour ; une case vide ne change rien. Les lignes refusées sont listées avec leur raison.
- **API v3** : [`/api/v3/objects`](./integrations#api-publique) pour les alimenter depuis une boutique ou un logiciel de gestion.
- Les types suivent l'export de la configuration et l'[espace d'essai](./integrations#espace-d-essai) ; les objets, non.
- Limites : 30 types, 40 champs par type, 50 objets par ticket. Les objets ne sont pas montrés aux demandeurs dans leur espace, et les règles d'automatisation ne les lisent pas.

## L'enquête de satisfaction

Quand un ticket est fermé, le demandeur reçoit l'**enquête de satisfaction** (**Satisfaction → Enquête** dans le menu ; **Réglages → Fermeture et satisfaction** y mène) :

| | |
|---|---|
| **Quand** | À la fermeture (comme avant), ou 1 h, 4 h, 1 jour, 3 jours, 1 semaine après |
| **Laquelle** | Celle de Datick : un lien à usage unique vers une page (`/enquete`) avec la note sur 5, un commentaire et jusqu'à **5 questions** (note sur 5, oui / non, texte, **NPS** de 0 à 10, **CES** de 1 à 7), qui marche pour un demandeur Discord, e-mail ou web ; sur Discord, les boutons de note restent. Ou **un lien vers ton outil** (le numéro du ticket est ajouté au lien) |

Le lien sert une fois et expire après 30 jours ; la page ne montre que le sujet du ticket et les questions. **Analytiques → Rapports** donne le **taux de réponse** et les réponses aux questions sur la période choisie. Le **NPS** (« recommanderiez-vous… ? », une question par enquête) donne la part de **promoteurs** (9 ou 10), de **détracteurs** (0 à 6) et le **score** (promoteurs moins détracteurs, de −100 à 100) ; le **CES** (« il a été facile de… », de 1 à 7) donne l'effort moyen. Leurs libellés standard sont proposés en choisissant le type.

### La page « Satisfaction »

![La page Satisfaction : les notes basses sans personne, puis les chiffres de la période](/images/satisfaction.png)

Dans le menu, **Suivi → Satisfaction** (v22.2) réunit ce qui est demandé, ce qui est répondu et ce qu'on en fait :

- **Vue d'ensemble** : les notes basses que personne n'a prises, puis le taux de réponse, la note moyenne, les commentaires et les réponses aux questions sur la période, comparés à la période d'avant. Chaque nombre de notes ouvre les réponses qu'il compte. Un membre qui ne voit pas les tickets n'a que les chiffres, comme dans les Analytiques.
- **Réponses** : toutes les notes des tickets que tu vois, reçues par Discord ou par la page. Recherche et filtres (note, commentaire, période, personne qui a pris en charge le ticket, organisation, équipe) restent dans l'adresse. L'export CSV est réservé aux fondateurs et à la permission **Journal d'audit**.
- **Notes basses** : celles qui sont au seuil des notes basses ou en dessous. Chacune est **à traiter**, **confiée** à quelqu'un (prévenu dans son centre de notifications), **client recontacté** ou **traitée**. Sa fiche garde une note de suivi pour l'équipe et un historique, et permet d'écrire au client : le message part par son canal et reste dans le ticket. Il faut la permission de répondre. Plusieurs notes se confient ou se marquent traitées d'un coup.
- **Enquête** (fondateurs et permission **Paramètres du bot**) : le moment et l'outil, les questions, quatre modèles prêts, et chaque version enregistrée avec son auteur et ses réponses. L'aperçu montre le message et la page, sur ordinateur et sur téléphone. **Essayer sur moi** t'envoie l'enquête telle qu'elle est écrite, même pas encore enregistrée : l'essai dure une heure et n'entre dans aucun chiffre.

**Changer une question ne change pas les réponses reçues.** Un client répond aux questions envoyées avec son lien, et chaque réponse garde le texte de la sienne. Dans les chiffres, une question qui n'est plus posée reste affichée à part.

Si quelqu'un d'autre enregistre l'enquête ou le suivi d'une note pendant que tu écris, rien n'est écrasé : tu vois sa version et tu choisis. La note de suivi est effacée avec le commentaire quand un ticket est anonymisé.

## Les organisations

![La fiche d'une organisation : onglets et propriétés](/images/organisations.png)

Menu **Organisations** : les sociétés clientes, services ou sites de tes contacts (écriture : fondateurs et permission **Paramètres** ; le staff voit les noms et les tickets).

La page est une **liste** : recherche, filtres, colonnes au choix, tri, export CSV, et modification de plusieurs lignes à la fois (équipe, responsable). Chaque organisation a sa **fiche** : un clic sur une valeur la modifie, et ses onglets montrent ses tickets ouverts, ses contacts, ses contrats, son portail et son activité (qui a changé quoi, et quand).

| | |
|---|---|
| **Aperçu** | Ce qui attend (responsable, contrat, retards), les chiffres des 90 derniers jours, le contrat en cours, les personnes clés, les derniers échanges |
| **Rattachement** | Par les **domaines** d'adresse e-mail de l'organisation (`acme.fr` : tout contact `@acme.fr` la rejoint) ; **à la main** depuis la fiche du contact (le domaine ne le déplace plus ; « Par le domaine » revient à l'automatique) ; ou par **import** (`nom;domaines`, une ligne par organisation). Les messageries publiques (gmail.com, outlook.com…) sont refusées comme domaine |
| **Sous-organisations** | Un niveau (« Acme » → « Acme Lyon ») : ce qui vise une organisation couvre ses sous-organisations |
| **Horaires** | Un calendrier propre (son contrat), qui passe avant celui de l'équipe et de l'espace pour les délais en heures ouvrées |
| **SLA** | Un objectif avec le critère **organisation** (Réglages → SLA et horaires → Objectifs) |
| **Équipe, responsable** | Ses tickets vont à son équipe (si ni le sujet ni un tag n'en désignent une) ; son responsable de compte peut être prévenu (destinataire « le responsable de l'organisation » des notifications) |
| **Champs et notes** | Contrat, téléphone… (20 champs libres) et des notes internes |
| **Contacts** | L'onglet rattache un contact et désigne le **responsable** côté client et l'**administrateur délégué** |
| **Espace client** | Qui voit les tickets de l'organisation dans l'[espace membre](./espace-membre#les-tickets-de-son-organisation) : personne, ses responsables ou tous ses membres |
| **Rapport mensuel** | Le rapport d'un mois (tickets ouverts et fermés, première réponse, résolution, satisfaction, sujets, contrat ; sous-organisations comprises) se télécharge en PDF depuis sa fiche ; coché, il part **le 1er de chaque mois par e-mail** à son responsable (adresse vérifiée de son compte), calculé avec ce qu'il voit |

### Les contrats

Dans la fiche d'une organisation, l'onglet **Contrats** : un **forfait d'heures**, un **nombre de tickets** ou un support **illimité**, avec une date de début et, au besoin, de fin.

| | |
|---|---|
| **Consommation** | Calculée : le temps passé sur les tickets de l'organisation et de ses sous-organisations pendant le contrat, ou les tickets ouverts pendant le contrat ; une barre montre le solde |
| **Objectif SLA du contrat** | Les tickets de l'organisation ouverts pendant le contrat prennent cet objectif, et le gardent même après la fin du contrat (un objectif choisi par une règle passe avant) ; voir [Mettre en place un SLA](./mettre-en-place-un-sla#les-objectifs-des-contrats) |
| **Horaires de l'objectif SLA** | Facultatif, avec un objectif : le calendrier sur lequel ses délais se comptent (sinon celui de l'organisation, de l'équipe ou de l'espace) |
| **Alertes** | Au seuil de consommation (80 % par défaut) et N jours avant la fin (30 par défaut) : une notification aux fondateurs et au responsable de compte, une seule fois chacune, au journal |
| **Renouvellement** | Un contrat **renouvelé à la fin** est suivi, le lendemain de sa fin, d'un contrat de même durée et de même forfait |

Le contrat en cours est celui commencé le plus récemment (celui de l'organisation, sinon de sa parente). La fiche ticket montre son solde sous l'organisation ; l'[espace membre](./espace-membre#les-tickets-de-son-organisation) le montre aux personnes qui voient les tickets de l'organisation (nom, forfait, solde, date de fin ; jamais les notes).

**Tous les contrats** (v23.4) : menu **Clients → Contrats**, pour toutes les organisations à la fois. Les vues disent ce qui attend : **En cours**, **À venir**, **Bientôt finis** (selon l'alerte du contrat, sans suite prévue), **Presque épuisés** (au-delà de son seuil d'alerte), **Dépassés**, **Terminés**, **Tous**.

La **fiche** d'un contrat montre ce qui reste, la consommation mois par mois, les tickets qui la composent (ceux que tu ne peux pas voir sont seulement comptés) et, si le forfait doit s'épuiser avant la fin, la date estimée. Son historique dit qui a changé quoi, avec la valeur d'avant.

![La fiche d'un contrat : ce qui reste et les heures passées par mois](/images/contrat.png)

**Renouveler** prépare le contrat suivant : mêmes conditions, dates à la suite. L'aperçu montre ce qui sera créé, un trou entre les deux contrats ou un contrat déjà posé sur ces dates ; rien n'existe avant la confirmation, et un contrat ne se renouvelle qu'une fois. Lire les contrats est ouvert au staff ; les créer, les modifier et les renouveler reste réservé aux fondateurs et à la permission **Paramètres**.

Un ticket garde l'organisation de son demandeur à l'ouverture : elle apparaît sur la fiche, filtre la liste (**Filtrer → Organisation**), sert de condition aux [règles automatiques](./automatismes#les-regles-automatiques). Déplacer un contact déplace ses tickets ouverts.

## La liste des tickets

- **Vues** : Ouverts, **À répondre**, Mes tickets, Non attribués, Urgents et Hors délai ; les autres (Suivis, En attente, En cours, Fermés, Tous) sont dans **Plus de vues**. Tes propres vues enregistrées suivent.
- **Tes vues** : le menu « … » d'une vue permet de la renommer, de l'ouvrir par défaut, de l'épingler, de la partager ou de la supprimer. Si tu changes les filtres d'une vue ouverte, **Mettre à jour** les garde dans cette vue.
- **Ce qui est attendu** : sous le sujet, chaque ticket dit si le demandeur attend votre réponse, et depuis quand, ou si vous attendez la sienne. Le filtre **Réponse** (attendue de nous, attendue du demandeur) trie sur la même chose. Une note interne ne compte pas comme une réponse ; un ticket mis en attente jusqu'à une date n'attend personne.
- **Aperçu** : le bouton au bout du sujet (ou la touche **p**) ouvre le ticket à côté de la liste, sans la quitter ; **j** et **k** passent au suivant ou au précédent. Sur un écran de moins de 1 280 px, il s'ouvre par-dessus.
- **Filtres** : ceux qui servent s'affichent en pastilles à côté de la recherche (« Statut Ouvert », « Priorité Urgent »), y compris ceux d'une vue ; un clic change la valeur, la croix retire le filtre. Les autres sont derrière **Filtrer**.
- **Sans ouvrir le ticket** : le statut et la priorité se changent depuis la ligne (permission **Répondre**). Avec la matrice de priorité, la priorité est calculée : elle ne se change pas ici.
- **Recherche** dans les sujets avec opérateurs combinables : `tag:VIP`, `de:pseudo`, `avant:2026-10-01`, `après:01/10/2026`, `statut:attente` (ou `statut:cours`), `priorité:urgente`, `état:fermé`, `assigné:moi`, `sujet:"mot de passe"`, `org:Acme` (avec ses sous-organisations ; `org:aucune`), `équipe:N2` (`équipe:aucune`), `sla:dépassé`, `type:incident` ou `type:demande`, `champ:"Pays=France"` (champ personnalisé, valeur contenue). **OU** : plusieurs valeurs séparées par des virgules (`tag:VIP,Gold`, `priorité:urgente,normale`). **SAUF** : un `-` devant un opérateur ou un mot (`-tag:VIP`, `-équipe:N2`, `remboursement -carte`). Bascule sur **Messages** pour chercher dans tout le texte des échanges.
- **Fautes de frappe** : quand rien ne correspond, la recherche reprend avec les mots connus les plus proches et le dit (« Rien pour « imprimnate ». Résultats pour « imprimante ». »). Seuls les mots des tickets que tu peux voir servent.
- **Trier** : un clic sur un titre de colonne trie, un deuxième inverse, un troisième retire le tri ; **Maj + clic** ajoute une colonne, trois au plus. **Largeur** : tire le bord droit d'un titre (ou les flèches du clavier une fois dessus) ; un double clic rend les largeurs d'origine. Les deux suivent ton compte.
- **Recherche** (menu **Recherche**) : un seul champ pour tout ce que tu as le droit de lire, rangé par type avec le nombre de résultats — **tickets** (numéro `#42`, sujet, demandeur, début de la valeur d'un champ personnalisé), **messages**, **contacts**, **articles**, **organisations**, **parc** (nom, numéro de série, emplacement) et **objets**. Les mots se cherchent dans n'importe quel ordre. Un type que tu ne peux pas lire n'apparaît pas, même à zéro ; un ticket, un article ou un champ réservé n'est ni montré ni compté.
  - **Filtres** des tickets et des messages : statut, période, équipe, priorité, et qui a écrit le message.
  - **Adresse** : la recherche, le type, les filtres et la page y sont. Tu peux l'envoyer ; ton collègue voit les résultats avec ses propres droits. Le bouton **Retour** du navigateur retrouve la recherche.
  - **Clavier** : **↓** et **↑** passent du champ aux résultats, **Entrée** ouvre.
  - **Dernières recherches** : les dix dernières, que toi seul vois, effaçables une par une ou toutes. Elles s'oublient après 90 jours.
  - Au-delà de 1 000 résultats, le compte s'arrête à « 1000+ ». Des mots présents dans presque tous les messages d'un grand espace demandent un mot plus précis.
- **Palette** (`⌘K` / `Ctrl+K`) : les pages, et les mêmes résultats sans les messages. **Chercher partout, messages compris** ouvre la page Recherche.
- **Actions sur plusieurs tickets** : coche-les (ou touche **x**), puis choisis : attribuer à une personne ou à une équipe, statut, mise en attente jusqu'à une date, priorité, tags, modèle, fusion, fermeture ou réouverture — chacune selon tes permissions. **Rien n'est fait tout de suite** : une fenêtre montre d'abord les tickets qui vont changer, ceux laissés de côté et pourquoi.
- **Modèle envoyé à plusieurs** : la fenêtre montre le texte que chaque demandeur recevra, variables remplies, et ce que feront les actions de la macro. Un champ que tu n'as pas le droit de voir reste vide.
- **Vue fractionnée** (Profil → Affichage) : la liste à gauche, le ticket à droite, sur un écran d'au moins 1 280 px. La barre entre les deux se tire à la souris ou au doigt, ou se déplace au clavier (flèches ; Début et Fin pour le minimum et le maximum ; Entrée ou un double clic pour revenir à la largeur par défaut). Le panneau de droite de la fiche ticket se redimensionne de la même façon.
- **Dates et heures** (Profil → Affichage) : le fuseau horaire (celui de l'appareil par défaut), l'ordre des dates (celui de la langue, jour / mois / année, mois / jour / année ou année-mois-jour) et l'heure sur 24 ou 12 heures. Une date sans heure (échéance d'un contrat, jour d'un graphique) reste le même jour dans tous les fuseaux. L'espace membre garde la langue et le fuseau de l'appareil du demandeur.
- **Préférences synchronisées** : ces réglages, le thème, l'interface, la vue fractionnée, les sections ouvertes du menu et la largeur des panneaux suivent le compte d'un appareil à l'autre.
- **Ma file** : tes tickets en trois groupes — un délai dépassé ou proche, ceux qui attendent une réponse, puis le reste —, du plus urgent au moins urgent dans chacun, avec l'aperçu à côté (**p**) ; **Kanban** : les tickets en colonnes ([détails](#kanban)).
- **Boîte d'équipe** : les tickets ouverts d'une ou plusieurs équipes (les tiennes ; un fondateur choisit parmi toutes) en quatre colonnes — non pris, à moi, en attente, en retard sur le SLA — avec le ticket affiché à droite. Au clavier : **h**/**l** change de colonne, **j**/**k** de ticket, **Entrée** l'affiche, **a** te l'attribue, **o** ouvre la fiche entière.

![La page Recherche : les résultats rangés par type](/images/recherche.png)

## Kanban

![Le Kanban, avec une limite dépassée](/images/kanban.png)

![Le Kanban coupé en lignes, une par personne](/images/kanban-lignes.png)

- **Regrouper par** : statut, personne, équipe ou priorité. Le choix est gardé sur l'appareil.
- **Lignes** : coupe les colonnes en lignes, par personne, équipe, priorité ou organisation. Chaque ligne se replie. Glisser une carte sur une autre ligne change la personne, l'équipe ou la priorité, et le statut en même temps si la colonne change aussi. L'organisation vient du demandeur : elle ne se change pas ainsi. Les 30 premières lignes s'affichent, 300 au plus.
- **Cartes** : choisis ce qu'elles montrent (sujet, personnes, délai, équipe, organisation, tags, dernier message, depuis quand le ticket est dans la colonne). Pour une priorité, cette durée n'est pas connue.
- **Colonnes repliées** : le bouton en tête de colonne la réduit à son nom et à son total.
- Hors du regroupement par statut, ou avec des lignes, seuls les tickets ouverts sont affichés.
- **Déplacer un ticket** : glisse sa carte dans une autre colonne, ou passe par son bouton **Déplacer** (clavier, téléphone), qui propose les colonnes puis les lignes. Selon le regroupement, le ticket change de statut, de personne, d'équipe ou de priorité, avec les mêmes permissions que dans la fiche.
- **Workflow** : un statut interdit reste visible dans le menu, avec la raison du refus.
- **Fermer** : déposer un ticket dans **Fermés** demande une confirmation.
- **Par personne** : un ticket attribué à plusieurs personnes est dans la colonne de chacune. Les personnes sans ticket sont masquées ; un lien les affiche.
- **Filtres et vues** : les mêmes que dans la liste. Ils restent dans l'adresse avec les lignes, les cartes et ce qui est replié : tu peux l'envoyer à un collègue. Une vue enregistrée depuis le Kanban garde aussi sa présentation.
- **À deux** : si quelqu'un a changé le ticket entre-temps, ton déplacement est refusé et le tableau se met à jour.
- **Limite par colonne** (permission **Paramètres**) : un nombre de tickets à ne pas dépasser. Au-delà, la colonne le signale ; rien n'est bloqué. La limite compte tous les tickets de la colonne, même ceux que tes filtres cachent.

## Messages programmés

![Les messages programmés, jour par jour](/images/messages-programmes.png)

Menu **Programmés** : des réponses écrites maintenant, envoyées au demandeur plus tard.

- **Programmer** : cherche le ticket par son numéro, son sujet ou son demandeur, écris le message, choisis la date et l'heure.
- **À envoyer** : les messages à venir, jour par jour. Tu peux modifier ou annuler les tiens jusqu'à leur départ. Les variables (`{{username}}`…) sont remplies à ce moment-là.
- **Déjà passés** : les messages envoyés, et ceux qui ne sont pas partis parce que le ticket était fermé.
