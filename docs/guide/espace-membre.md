# Espace membre

C'est l'**espace client** du dashboard : la page web où chacun retrouve ses tickets.

Les membres se connectent sur **`/espace`** de ton domaine — avec Discord, ou **sans compte Discord** par un lien reçu par e-mail — et retrouvent tous leurs tickets, ouverts et fermés, sur chacun de tes serveurs — y compris ceux où ils ont été ajoutés comme participants.

L'espace existe en **six langues** — français, anglais, espagnol, allemand, italien, portugais : celle du navigateur (anglais pour une autre langue), modifiable en bas de page. Les messages d'erreur et l'échange téléchargé suivent la même langue.

- **À faire de ton côté** : tout en haut, et seulement quand il y a quelque chose — répondre au support, confirmer une solution, donner un accord demandé par e-mail à l'adresse de connexion (la même réponse que par le lien reçu, une seule fois).
- **Chercher** : une seule recherche trouve les **services** du catalogue et les **articles** d'aide, sur la liste des tickets, l'onglet Aide, l'ouverture d'un ticket et la page d'accueil. Elle ne montre que ce que la personne peut déjà voir.
- **Où en est ta demande** : des étapes simples en haut de chaque ticket — reçue, prise en charge, en attente de toi, résolue. Un statut personnalisé suit le statut de base dont il se comporte ; son nom reste dans l'équipe. Quand le support attend autre chose qu'une réponse du demandeur, l'étape dit « En attente » et qu'il n'y a rien à faire.
- **Du nouveau** : chaque ticket de la liste dit sa dernière nouvelle (« Réponse du support le… »), avec **Nouvelle réponse** tant qu'elle n'a pas été lue sur cet appareil. À partir de six tickets, un champ les cherche ; les tickets terminés se replient.
- **Suivre** : statut formulé pour eux (« en attente de ta réponse », « pris en charge »…), conversation avec le staff, note donnée, téléchargement de l'échange.
- **Répondre** depuis le web, exactement comme en MP (mêmes limites, même salon côté staff).
- **Fichiers** : en ouvrant un ticket ou en répondant, le membre joint jusqu'à 5 fichiers, avec les mêmes règles que les [pièces jointes des e-mails](./integrations#tickets-par-e-mail) (taille, espace total, types refusés, conservation, copie dans le salon Discord). Les fichiers du ticket se retéléchargent depuis sa page. Le membre peut aussi **enregistrer** depuis son navigateur une **capture d'écran**, une **vidéo de son écran** (90 secondes au plus) ou un **message vocal** (3 minutes au plus) : l'enregistrement rejoint les fichiers et part de la même façon ; rien ne quitte le navigateur avant l'envoi.
- **Ouvrir un ticket** : serveur, sujet, champs et formulaire du sujet, avec les entrées de FAQ qui ressemblent à la demande proposées pendant la saisie.
- **Aide** : la FAQ de chaque serveur, cherchable, avec un lien vers sa [base de connaissances publique](#base-de-connaissances-publique) si elle est en ligne. Sous chaque article, le membre dit s'il l'a **aidé**, et sinon ce qui manque : l'équipe lit l'avis, jamais son nom.
- **Lien direct** : bouton « Voir sur le web » sous chaque MP lié à un ticket.

## La page d'accueil

Sans réglage, un client arrive sur la liste de ses tickets. Dans **Réglages → Espace client → Page d'accueil des clients** (fondateurs et permission « Paramètres »), tu composes la page qu'il voit à la place. Les blocs se règlent à gauche, l'aperçu à droite montre le résultat sur ordinateur ou sur téléphone.

![La page d'accueil vue par un client : bandeau, recherche, demandes, tickets et articles](/images/accueil-clients.png)

![Le réglage de la page : les blocs à gauche, l'aperçu à droite](/images/accueil-clients-reglages.png)

| Bloc | Ce qu'il montre |
|---|---|
| **Bandeau** | Un titre, un texte, une couleur ou une image de fond, un bouton |
| **Recherche** | Une case qui cherche dans les demandes et les articles d'aide |
| **Demandes** | Les services du [catalogue](#le-catalogue-de-services) : tous, ou ceux que tu choisis |
| **Ses tickets** | Les derniers tickets du client, avec leur statut |
| **Articles d'aide** | Ceux de toute la base, ou d'une catégorie |
| **État des services** | Les composants et incidents de la page de statut, si elle est en ligne |
| **Texte** | Une annonce, des consignes, des horaires |
| **Liens** | Des tuiles vers une page de l'espace membre, une demande précise ou un site en `https://` |

- **Déplacer** : glisse un bloc, ou utilise ses flèches. Un bloc peut occuper la moitié de la largeur ; sur téléphone, tout passe sur une colonne.
- **En ligne** : tant que la case n'est pas cochée, la page est un brouillon que les clients ne voient pas. Une fois en ligne, l'espace membre gagne un onglet **Accueil**.
- **Par organisation** : choisis-la dans **Pour qui**. Ses membres voient sa page, sinon celle de l'organisation dont elle dépend, sinon celle de tous les clients.
- **Ce que voit le client reste limité à ses droits** : un service ou un article réservé à une autre organisation n'apparaît pas, même choisi dans la page.
- **Limites** : 20 blocs, 3 images par page, 12 liens par bloc. Le texte s'affiche tel quel, sans HTML, dans la langue où tu l'écris.

La page de tous les clients fait partie de l'[export de configuration](./integrations#sauvegarde-de-la-configuration) et de l'espace d'essai ; celles des organisations n'en font pas partie.

## La base de connaissances, côté équipe

Le menu **FAQ** ouvre la base. Tout le staff la lit (chacun, les articles qui lui sont visibles) ; la permission **Paramètres** permet d'écrire.

- **Articles** : la liste, avec les catégories à gauche sur un grand écran. Statut, catégorie, visibilité, auteur, mise à jour, vues, date de relecture ; d'autres colonnes, les filtres, le tri et l'export CSV comme dans les autres listes. La recherche passe par le serveur : les meilleurs résultats d'abord. Coche plusieurs articles pour changer leur statut, leur catégorie, leur visibilité ou leur responsable, les marquer comme relus, les exporter ou les supprimer.
- Au-dessus de la liste, **À regarder** dit ce qui attend quelqu'un, une carte par sujet : elle mène à la bonne page.
- **À traiter** : les articles **à corriger** (un lien que les lecteurs ne peuvent pas ouvrir, une image disparue, une équipe ou une organisation supprimée, un responsable parti, une traduction en retard), à valider, à relire, **jugés peu utiles** (moins d'un avis favorable sur deux, à partir de trois avis), les brouillons à publier, les articles expirés ou refusés.
- **Lecteurs** : les lectures en 30 jours, les avis et les [recherches sans résultat](#ce-que-disent-et-cherchent-les-lecteurs).
- **Modèles** : huit plans d'article déjà écrits (procédure pas à pas, panne, question, service, problème connu, règle, premiers pas, procédure interne). Rien n'est créé avant l'enregistrement.
- **Arborescence** (catégories, ordre, écrire dans une catégorie) et **Réglages** (FAQ en MP, page publique, validation, message d'essai).

![La base de connaissances : catégories à gauche, articles à droite](/images/connaissances.png)

Un article s'ouvre d'abord **en lecture**, tel que les lecteurs le voient, avec ses propriétés à droite et ses onglets : **Versions**, **Avis**, **Traductions**, **Activité**.

### Écrire un article

**Modifier** ou **Nouvel article** ouvre une page entière. Tape **/** au début d'une ligne (ou **Insérer**) pour ajouter un titre, une liste, une image, un tableau, un bloc **À savoir**, **Astuce**, **Attention** ou **Important**, une citation, du code ou un séparateur. **Visuel**, **Markdown** et **Aperçu** montrent le même texte. `Ctrl + S` enregistre.

À droite, **Propriétés** ou **Vu par le lecteur** (l'article mis en page pendant que tu écris), puis **Avant de publier** : titre déjà pris, passage du modèle oublié, image sans description, lien que les lecteurs ne peuvent pas ouvrir, catégorie ou mots-clés absents. Ce sont des conseils : rien n'empêche de publier.

**Enregistrer le brouillon**, sur un article publié, garde ton travail pour l'équipe : les lecteurs voient toujours le texte publié. Une autre personne peut le reprendre ; si deux personnes y travaillent en même temps, la seconde est prévenue et n'écrase rien. **Publier** le met en ligne (ou l'envoie en validation), avec une note facultative : **Ce qui change**.

Ce que tu écris est **gardé dans ce navigateur** jusqu'à l'enregistrement (30 jours au plus, effacé à la déconnexion) : en rouvrant l'article, tu le retrouves, avec un avertissement si l'article a changé entre-temps.

En Markdown, un bloc s'écrit `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]` ou `> [!CAUTION]`, suivi de ses lignes commençant par `>` ; un tableau, avec des barres `|`. Dans un MP Discord, un tableau devient des lignes simples et un bloc garde son nom.

### Comparer deux versions

L'onglet **Versions** liste les 50 dernières : quand, par qui, et la note donnée en publiant. Une version s'ouvre sur ce qu'elle a changé ; **Lire en entier** la montre telle quelle, **Revenir à cette version** la remet en place (le texte actuel reste dans la liste). Les versions d'avant la v19.3 ne disent pas leur auteur. **Comparer deux versions** en met deux **côte à côte** : ce qui est retiré est barré et précédé de **−**, ce qui est ajouté est souligné et précédé de **+**, en plus de la couleur. Une modification à valider se lit de la même façon, avec **Valider** et **Refuser**.

![Deux versions côte à côte : retraits à gauche, ajouts à droite](/images/connaissances-versions.png)

### Ce que disent et cherchent les lecteurs

L'onglet **Lecteurs** réunit ce qui vient de la page publique et de l'espace membre.

- **Avis** : chaque commentaire se marque comme **traité**, par une personne qui a la permission **Paramètres** ou par le responsable de l'article.
- **Recherches sans résultat** : pour chacune, **Écrire l'article**, **Un article existe déjà…** (les mots cherchés rejoignent ses mots-clés) ou **Écarter**. Si un article y répond maintenant, il est proposé. Une recherche traitée revient dans la liste si elle échoue de nouveau.

Une recherche qui ne trouve rien dans le texte essaie aussi les **mots-clés** des articles, sans jamais les montrer. Une lecture compte une fois par lecteur, par article et par heure ; l'espace garde un nombre par jour, ni nom ni adresse. Quand un membre du staff ouvre l'espace membre avec son compte du dashboard, ses lectures et ses recherches ne comptent pas.

## Base de connaissances publique

La FAQ du serveur (menu **FAQ**) est faite d'**articles** : une question, une réponse (jusqu'à 5 000 caractères), des mots-clés pour la FAQ automatique en MP, une **catégorie** facultative (« Compte », « Commandes »…) et une **visibilité** :

| Visible par | Où l'article apparaît |
|---|---|
| **Les membres connectés** (par défaut) | Onglet **Aide** de l'espace membre, suggestions pendant l'ouverture d'un ticket, FAQ automatique en MP |
| **Tout le monde** | En plus : la page publique **`/aide/<serveur>`**, lisible **sans connexion**, et les suggestions du [widget web](./integrations#widget-web) |

La page publique est **hors ligne** tant qu'un **fondateur** ne la met pas en ligne (**FAQ → Réglages → Base de connaissances publique**). En ligne, elle liste les articles « Tout le monde » actifs, rangés par catégorie et cherchables, chacun avec sa propre adresse à partager ; l'onglet **Aide** de l'espace membre y renvoie, et les réponses proposées en MP ajoutent un lien « Lire l'article ». Chaque article compte ses lectures (une par visiteur et par heure).

Les entrées de FAQ d'avant la v4.2 sont reprises telles quelles, réservées aux membres connectés : rien ne devient public sans qu'on le choisisse. Un article désactivé, ou repassé « membres connectés », disparaît aussitôt de la page publique. Celle-ci ne montre ni les mots-clés, ni l'auteur, ni les compteurs ; un serveur inconnu ou dont la page est hors ligne donne la même réponse « introuvable ». Les articles et leur visibilité font partie de l'[export de configuration](./integrations#sauvegarde-de-la-configuration).

## Sans Discord : connexion par lien e-mail

Dès que l'**e-mail de l'instance** est configuré (Instance → Santé), la page de connexion propose « Recevoir un lien de connexion » : la personne saisit son adresse et reçoit un lien **valable 15 minutes, à usage unique**. Pas de mot de passe, pas de compte à créer.

- **Où elle peut ouvrir un ticket** : dans les espaces **ouverts à tous par e-mail** (Réglages → Espace client → Accès et apparence → « Ouvert à tous par e-mail »). Un espace créé sans Discord l'est d'office ; un serveur Discord ne l'est pas tant qu'un fondateur ne l'a pas coché.
- **Les réponses du staff** lui arrivent par l'e-mail de l'instance, avec un lien vers la conversation ; elle répond depuis la page (les réponses à l'e-mail ne sont pas lues).
- **Notifications du navigateur** : la cloche en haut de l'espace membre (instance avec clés VAPID) affiche une notification à chaque réponse du staff, sans son contenu, qui ouvre la conversation. Valable aussi pour un compte Discord.
- **Ses tickets envoyés par e-mail** à la boîte de support, depuis la même adresse, apparaissent aussi : le lien prouve qu'elle lit cette boîte.
- Côté staff, elle a une **fiche contact** avec une identité « Web » et son adresse ; on peut la fusionner avec son compte Discord (voir [Contacts](./tickets#les-contacts)).

Limites anti-abus : 3 liens par adresse par quart d'heure (au-delà, la réponse est la même mais rien n'est envoyé), les tentatives limitées par adresse IP, 3 ouvertures par minute et par personne, la limite quotidienne du serveur, 60 nouveaux tickets par heure et par espace depuis des connexions e-mail, et la liste noire (sous n'importe laquelle de ses identités).

### Une base gérée

Chaque article a un **état** (brouillon ou publié : un brouillon n'est visible que du staff), une **visibilité** (tout le monde, les membres connectés, une **organisation**, le **staff seulement**, une **équipe** du staff, **certains grades** du staff), une date **à relire** et une date d'**expiration** (expiré, il disparaît pour les lecteurs). Voir [Écrire un article](#ecrire-un-article).

Chaque changement du texte garde la **version d'avant** (onglet [Versions](#comparer-deux-versions)). Un article peut être la **traduction** d'un autre dans une des 6 langues : le lecteur voit celle de sa langue, et les autres sont proposées. En bas d'un article public, **Cet article t'a-t-il aidé ?** (oui, ou non avec ce qui manque) ; l'onglet **Lecteurs** montre les **avis**, les articles les plus utiles, ce qui est **à relire**, et les **recherches sans résultat** (ce qui manque). Depuis un ticket résolu ou fermé, **Créer un article depuis ce ticket** en fait un brouillon réservé au staff (voir plus bas).

**Images** : **/image**, **Insérer → Image** ou un collage envoie une image (PNG, JPEG, GIF ou WebP, 5 Mo au plus, 30 par article) et l'insère là où se trouve le curseur, sous la forme `![texte](/api/kb/…/images/…)`. Un nouvel article est d'abord enregistré en brouillon pour la recevoir. **Description de l'image**, au-dessus du texte, dit ce qu'elle montre à qui ne la voit pas. Elle suit la visibilité de l'article : tout le monde pour un article public publié, les membres connectés pour un article réservé aux membres, sinon le staff seulement. Dans les e-mails et les pages publiques elle s'affiche ; dans les MP Discord elle devient un lien. Les images d'ailleurs (`![…](https://…)`) ne s'affichent jamais, pour que personne ne suive les lecteurs. Supprimer l'article supprime ses images.

### Responsable, relecture et validation

**Certains grades du staff** : une visibilité de plus, pour les grades choisis et ceux au-dessus d'eux (la même hiérarchie que la visibilité des tickets). Les autres membres du staff ne voient l'article ni dans la page FAQ, ni dans la recherche globale, ni dans les articles suggérés ; les fondateurs voient tout.

Chaque article a un **responsable** (par défaut celui qui l'écrit ; un membre du staff) et peut avoir un **rythme de relecture** (tous les 7 à 730 jours). Le jour de la date **à relire**, son responsable (les fondateurs s'il n'en a pas) reçoit une notification, une seule fois par date. **Marquer comme relu** (le responsable, ou la permission **Paramètres**) fixe la relecture suivante selon le rythme.

**Validation avant publication** (**FAQ → Réglages**, réglage des fondateurs, désactivée par défaut) : quand elle est active, une personne sans la permission **Valider les articles** (page Grades ; les fondateurs l'ont toujours) ne publie plus directement. Un nouvel article passe **en relecture** ; une modification d'un article publié **attend** et le texte en ligne ne change pas tant qu'elle n'est pas validée. Les validateurs sont prévenus et retrouvent tout dans **FAQ → À traiter** : **Valider** publie ou applique la modification (l'ancienne version est gardée), **Refuser** demande une raison et renvoie l'article à son auteur (brouillon, ou modification abandonnée). Valider et refuser sont au journal.

**Depuis un ticket** résolu ou fermé (fiche ticket → **Base de connaissances**, permission **Paramètres**) : **Créer un article depuis ce ticket** ouvre un brouillon réservé au staff avec le sujet et la résolution, ou à défaut les trois dernières réponses du staff (jamais les messages du demandeur). Le brouillon garde le lien vers le ticket ; relis-le et retire ce qui est personnel avant de le publier. Un ticket confidentiel ne devient pas un article.

### Markdown

**Exporter en Markdown** télécharge un `.zip` avec un fichier `.md` par article lisible ; chaque article a aussi son bouton de téléchargement. Le fichier commence par un en-tête (`title`, `category`, `visibility`, l'organisation, l'équipe ou les grades par leur **nom**, `keywords`, `lang`, `status`, `review`, `expires`), puis le texte en Markdown.

**Importer (.md, .zip)** reprend ces fichiers, ou ceux d'un autre outil (sans en-tête, le premier titre `#` devient le titre), 50 fichiers et 500 articles au plus. Chaque fichier crée un article, jamais ne remplace un article existant : un titre déjà présent est ignoré, et le compte rendu le dit. Une organisation, une équipe ou un grade introuvable ici rend l'article visible du **staff seulement**, jamais plus large que prévu. Avec la validation active, les articles importés par quelqu'un qui ne valide pas passent en relecture.

### L'arborescence

**FAQ → Arborescence** range la base en **catégories sur trois niveaux** (« Livraison › Suivi du colis »). Avec la permission **Paramètres**, on crée, renomme et supprime une catégorie (ses articles et sous-catégories remontent d'un niveau), et on règle l'ordre par **glisser-déposer** : une catégorie ou un article lâché sur une catégorie y va, lâché sur un élément se place avant lui ; les flèches et « Déplacer vers » font de même au clavier. La page publique, l'onglet Aide de l'espace membre et les suggestions suivent cet ordre. La catégorie tapée dans l'éditeur d'un article (un chemin existant, ou un nouveau nom) rejoint l'arbre ; les catégories d'avant la v8 en deviennent les catégories racines.

### Référencement

Les pages de la base publique (`/aide/<espace>` et chaque article) sont envoyées **toutes faites par le serveur** : titre, description, adresse canonique, langues (`hreflang`), données structurées (FAQ, article) et le contenu lui-même. Elles se lisent **sans JavaScript** et les moteurs de recherche les indexent ; le dashboard reprend ensuite la page comme avant. Le **plan du site** est à `/aide/<espace>/sitemap.xml`. Seul ce qui est public et publié y apparaît ; un brouillon, un article réservé ou une page hors ligne répondent « introuvable ».

## Le catalogue de services

**Réglages → Catalogue et formulaires** (fondateurs) : ce que les demandeurs peuvent demander, rangé par catégorie (« Matériel », « Accès »…), chaque **service** avec son icône et sa description. Dans l'espace membre, **Nouveau ticket** commence par ce catalogue ; **Autre demande** garde le formulaire libre d'avant.

La première page est une **vue d'ensemble** (v19.2). Elle commence par ce qui attend quelqu'un : un service à corriger (équipe supprimée, objectif SLA désactivé, personne partie…), des demandes que personne n'a prises, des accords à donner, un brouillon à publier. Vient ensuite la liste des services avec leurs demandes sur 30 jours, celles en cours et à prendre, la durée moyenne ; la note et le délai annoncé s'ajoutent avec **Colonnes**. Les nombres suivent le droit de voir les tickets. **Vu par le demandeur** montre le catalogue comme un client, d'une organisation ou non ; **Changer l'ordre** y range les services de chaque catégorie. L'onglet **Demandes reçues** liste chaque demande avec son service, son demandeur et son état.

### Créer un service

**Nouveau service** ouvre des **modèles** déjà écrits : arrivée ou départ d'un salarié, matériel, accès, logiciel, panne, mot de passe, question. Rien n'est créé avant l'enregistrement. La page d'un service se lit comme un parcours ; une seule partie s'ouvre à la fois :

| Partie | Ce qui s'y règle |
|---|---|
| **Ce qu'il voit dans le catalogue** | Nom, icône, description, catégorie |
| **Qui peut le demander** | Tout le monde ou des organisations, et l'adresse du formulaire |
| **Ce qu'on lui demande** | Le formulaire. Une réponse peut aussi être **recopiée dans un champ personnalisé** du ticket |
| **L'accord avant de commencer** | Personne, le responsable de l'organisation, ou une personne de l'équipe |
| **Le ticket ouvert** | Sujet, type, priorité, équipe, et les autres tickets de la même demande |
| **Les tâches à faire** | Un [modèle de tâches](./tickets#les-taches), ajouté à l'ouverture, ou une fois l'accord donné |
| **Le délai** | Le délai annoncé au demandeur en jours ouvrés (une indication, qui ne déclenche rien), et l'objectif SLA suivi par l'équipe |

À côté, l'**aperçu** montre ce que lit le client. **Essayer** dit ce que l'équipe recevrait avec les réponses données : ticket, accord, tâches, autres tickets. Rien n'est ouvert ni envoyé.

**Enregistrer le brouillon** garde le travail sans rien changer pour les demandeurs ; **Publier** le met en place. L'onglet **Versions** garde les 20 dernières publications, dit ce qui a changé de l'une à l'autre et permet d'en **restaurer** une. **Retirer du catalogue** cache le service sans le supprimer.

### Le formulaire

| | |
|---|---|
| **Formulaire** | Jusqu'à 60 champs, obligatoires ou non, chacun avec une aide et, selon son type, une valeur de départ. Un message libre peut être demandé en plus, ou non |
| **Le ticket devient** | Un sujet (sinon le nom du service), un type, une priorité, une équipe : appliqués à l'ouverture, avant que le staff ne le voie |

**Types de champs** : texte court ou long, nombre, date, adresse e-mail, téléphone, case à cocher, liste, boutons (un seul choix), cases (plusieurs choix), un **matériel** du client (relié au ticket), un **collègue** de son organisation (il voit les noms, jamais les adresses), un **fichier** (3 champs au plus, avec les règles des [pièces jointes](./integrations#tickets-par-e-mail)). S'y ajoutent **Nouvelle étape**, qui ouvre un nouvel écran avec la progression, et **Texte d'explication**.

**Conditions** : un champ ou une étape ne s'**affiche que si** des réponses précédentes le permettent, jusqu'à 5 conditions, toutes ou au moins une (« est », « n'est pas », « contient », « est plus grand que », « est rempli »…). Une étape cachée cache ses champs ; ce qui est caché n'est ni demandé ni gardé. L'aperçu à droite de la page du service montre le formulaire comme le client et permet de l'essayer sans l'enregistrer.

Un formulaire très long dépasse ce que Discord affiche en un message : la suite se lit dans le dashboard.

### Plusieurs tickets pour une demande

**Autres tickets ouverts par la même demande** : jusqu'à 5, en plus du ticket principal. Exemple, « Arrivée d'un salarié » : un ticket pour le matériel, un pour les comptes, un pour le badge.

- Chacun a son **sujet**, son type, sa priorité, son équipe et, au besoin, une **consigne pour l'équipe** : une note interne, que le client ne voit pas.
- **Ouvrir sous condition** : le ticket ne s'ouvre que si les réponses le demandent, avec les mêmes conditions que les champs.
- Tous reçoivent la demande entière et sont les [tickets enfants](./tickets) du premier. Les fichiers joints restent sur le premier.
- Le client reçoit une seule confirmation, voit tous ses tickets dans son espace, et l'ensemble compte pour une demande dans la limite par jour.
- Un ticket qui n'a pas pu s'ouvrir est signalé par une note interne sur le premier.

Ce n'est pas possible quand un accord est demandé : il ne porte que sur un ticket.

### Une adresse par formulaire

**Adresse du formulaire** : un lien à mettre dans un e-mail, un intranet ou un QR code, qui ouvre directement ce formulaire (`/formulaire/<espace>/arrivee-salarie`).

![Un formulaire ouvert à tous, à son adresse](/images/formulaire-public.png)

| | |
|---|---|
| **Le client se connecte d'abord** | Le lien passe par la connexion à l'espace membre, puis ouvre le formulaire. Un formulaire réservé à des organisations le reste |
| **Ouvert à tous, sans connexion** | Toute personne qui a le lien remplit le formulaire en donnant son adresse e-mail. La confirmation et les réponses lui arrivent à cette adresse |

Sans connexion, Datick ne sait pas qui écrit. Les formulaires réservés à des organisations et l'accord du responsable ne sont donc pas possibles. Les champs **matériel** et **collègue** sont écrits à la main (v14.9) : rien du parc ni des contacts n'est montré. Les protections sont celles du formulaire web : au plus 5 envois par heure pour une adresse IP, 3 pour une adresse e-mail, 60 pour l'espace, et la limite de tickets par jour. L'[envoi d'e-mails de l'instance](./instance) doit être configuré, sinon la page reste fermée. Elle l'est aussi dans un espace d'essai et dans la démo.

**Réponses proposées** : si la base de connaissances est publique, le formulaire propose jusqu'à trois articles publics pendant que la personne écrit.

**Suivre la demande sans se connecter** (v14.9, à cocher sous « Ouvert à tous ») : les e-mails du ticket portent alors un lien personnel. Il ouvre ce ticket seulement, pour lire, répondre et joindre un fichier, même si l'espace membre est coupé. Le lien part uniquement par e-mail, à l'adresse donnée. Il s'arrête :

- 30 jours après la fermeture du ticket ;
- dès que l'équipe clique sur **Lien de suivi → Remplacer** dans le ticket : l'ancien est coupé, un nouveau part par e-mail ;
- dès que la case est décochée ;
- si l'organisation de cette adresse impose sa propre connexion.

![La demande ouverte par son lien personnel, sans compte](/images/suivi-lien.png)

Quiconque a ce lien peut lire le ticket : préviens tes clients de ne pas le transmettre.

**Remplir une réponse d'avance** : ajoute `?champ=valeur` à l'adresse (`…/arrivee-salarie?service=Compta`). L'éditeur du formulaire montre un exemple avec le nom du premier champ. Ce qui est déjà écrit reste dans l'onglet si la page est rechargée, sauf les fichiers.

### Pour qui, et avec quel accord

Le délai annoncé et l'accord demandé sont écrits avant le formulaire. Sur sa demande, le client lit qu'un accord est attendu, sans voir à qui il est demandé.

Un service peut être **réservé à des organisations** (cases « Réservé à ces organisations ») : seuls leurs contacts le voient dans le catalogue et peuvent l'ouvrir ; les services d'une organisation parente valent pour ses sous-organisations. Aucune case cochée : tout le monde le voit.

**Accord du responsable de l'organisation d'abord** : la demande ouverte depuis ce service passe **En attente**, et le responsable côté client (contact coché « responsable » sur sa fiche, avec une adresse e-mail ; celui de l'organisation parente à défaut) reçoit une [validation](./tickets#les-validations) par e-mail. Accordée, la demande revient **Ouverte** pour le support ; refusée, elle se ferme avec son commentaire. Sans responsable joignable, la demande suit son cours avec une note dans le ticket.

**Une personne de l'équipe** (v19.2) : la même chose, avec quelqu'un du staff qui répond depuis le ticket. Dans les deux cas, les tâches du service ne s'ajoutent qu'une fois l'accord donné. Si l'équipe annule la demande d'accord, le travail commence sans lui.

Les réponses arrivent dans le premier message du ticket, sous le nom du service. Le serveur vérifie chaque réponse (champ obligatoire, liste, date, nombre) ; un service retiré du catalogue ne s'ouvre plus. Les **formulaires d'ouverture** d'avant ont été repris comme services ; ils restent utilisés sur Discord.

## Les tickets de son organisation

Une [organisation](./tickets#les-organisations) choisit qui, parmi ses contacts, voit **ses tickets** dans l'espace membre : **personne** (par défaut : chacun ne voit que les siens), **ses responsables** (les contacts cochés « Responsable côté client » sur leur fiche, par un fondateur ou la permission **Paramètres**), ou **tous ses membres**. Une organisation parente montre aussi les tickets de ses sous-organisations.

Ces tickets apparaissent sous **Tickets de mon organisation**, avec le nom de la personne qui les a ouverts. Ils se lisent sans s'écrire : pas de réponse, pas de confirmation de solution, pas de fichiers ni de transcript ; seule la personne qui a ouvert le ticket y répond. Un ticket **confidentiel** ou réservé à un grade n'y apparaît jamais.

### Mon organisation

Les mêmes personnes ont un onglet **Mon organisation**, une organisation à la fois :

- **En bref** : tickets en cours, résolus sur 90 jours, délai moyen, contrat en cours avec ce qu'il en reste, derniers tickets ;
- **Tickets** : tous, avec leur vrai état et leur dernière nouvelle, à filtrer (en cours ou terminés, par personne) et à chercher ;
- **Contrats** : en cours, à venir et terminés, avec leur consommation ;
- **Parc** : les éléments dont l'organisation est propriétaire (nom, type, état, numéro de série, lieu), en lecture ;
- **Contacts**, pour l'administrateur délégué.

Rien d'interne n'y figure : ni notes, ni coûts, ni champs du parc, ni ticket confidentiel.

### L'administrateur délégué

Un fondateur, ou la permission **Paramètres**, coche **Administrateur délégué** sur la fiche d'un contact rattaché à une organisation. Dans **Mon organisation**, cette personne a alors un onglet **Contacts**, pour son organisation et ses sous-organisations :

- **ajouter un collègue** par son adresse e-mail (et son nom), prévenu par e-mail s'il le souhaite. Ses tickets ouverts rejoignent l'organisation. Une adresse déjà rattachée à une autre organisation est refusée : c'est au support de la déplacer ;
- **désigner un responsable**, quand l'organisation montre ses tickets à ses responsables ;
- **retirer** quelqu'un qui est parti : il quitte l'organisation, et son adresse ne l'y ramène plus.

Il ne peut ni modifier son propre accès, ni toucher un autre administrateur, ni changer les réglages de l'organisation. Un collègue ajouté ainsi, et l'administrateur lui-même, peuvent se connecter à l'espace membre par e-mail même si l'espace n'ouvre pas la connexion par e-mail à tout le monde. Chaque ajout, retrait ou responsable est inscrit au journal de l'espace (page **Journal**), avec la source **Espace membre**. Un administrateur qui ne lit pas les tickets de l'organisation ne voit que cet onglet.

## Mes données

Éteint au départ. Un fondateur l'allume dans **Réglages → Données personnelles → Demandes → Alertes et espace client** (v23.5) ; l'onglet **Mes données** apparaît quelques minutes après.

Le client choisit ce qu'il demande (voir, corriger, effacer, s'opposer, limiter, récupérer ses données), ajoute des précisions, puis suit sa demande : date d'envoi, date de réponse attendue, prolongation et son motif, réponse. Une seule demande de chaque nature à la fois. Il ne voit ni les notes de l'équipe, ni la preuve, ni les demandes notées par elle. Rien n'est exporté ni effacé sans un fondateur.

## Ce qui est montré, et ce qui ne l'est jamais

Uniquement ce que le membre a reçu ou envoyé en MP. **Jamais** les notes internes, les messages tapés par le staff dans le salon Discord, ni le nom derrière une réponse anonyme.

La connexion Discord ne demande que l'identité (scope `identify`) ; la connexion par e-mail ne garde que l'empreinte du lien, jamais le lien lui-même. Aucune des deux ne donne accès au dashboard. Chaque requête vérifie que le membre est bien propriétaire ou participant du ticket, et toujours membre du serveur (ou, connecté par e-mail, que l'espace est ouvert à tous).

## Les pages ouvertes par un lien

![Les pages vues par les clients, montrées avec un exemple](/images/pages-clients.png)

Validation, signature, solution proposée, suivi, enquête, secret, accès invité, invitation, formulaire public et mot de passe oublié ont la même présentation :

- le **nom, le logo et la couleur** de l'espace, ou ceux de l'organisation du destinataire. Le texte des boutons reste lisible quelle que soit la couleur ;
- la **langue** du visiteur, qu'il peut changer au pied de la page ;
- trois phrases : **ce qu'on te demande**, **ce que ça entraîne**, **ce qui se passe ensuite**.

Avant un geste définitif, la page demande de confirmer, et **Revenir** garde ce qui est écrit. Si le réseau coupe, rien n'est perdu : **Réessayer** renvoie la même réponse, qui ne compte qu'une fois.

Un lien qui ne marche plus dit pourquoi quand c'est connu (**expiré**, **déjà utilisé**, **annulé**, **remplacé** par un plus récent) et quoi faire. Un lien inconnu reçoit toujours la même réponse, qui ne dit pas si un ticket existe. La raison est gardée 90 jours, sous forme d'empreintes, sans la réponse ni le ticket.

**Réglages → Espace client → Pages vues par les clients** (permission **Paramètres du bot**) montre chacune de ces pages, dans chaque situation, sur ordinateur et sur téléphone. Les boutons répondent, mais rien n'est envoyé et aucun lien n'est créé.

## Aux couleurs du serveur

**Réglages → Espace client** réunit tout, en trois onglets.

- **Vue d'ensemble** : ouvert ou fermé, comment on s'y connecte, ce qui manque (page d'accueil en brouillon, lien par e-mail qui ne partirait pas, responsables à désigner…) et ce que chaque organisation a de particulier.
- **Accès et apparence** (fondateurs) : ouvrir ou fermer l'espace, l'ouvrir à tous par e-mail, puis son apparence. À côté, l'aperçu montre la page **telle que le client la voit**, sur ordinateur ou sur téléphone, avant d'enregistrer.
- **Page d'accueil des clients** : [les blocs de la page](#la-page-d-accueil).

L'apparence se règle un sujet à la fois :

- **Nom et logo** : le nom remplace celui du serveur dans l'espace client, la base de connaissances publique et le formulaire web. L'**icône de l'onglet** (réduite à 64 px, 50 Ko au plus) remplace l'icône Datick quand une page ne montre que cet espace.
- **Couleur** : le texte des boutons passe en noir ou en blanc selon le contraste.
- **Message d'accueil**.
- **Liens** : 5 au plus, chacun avec un libellé et une adresse `https://`, affichés au pied des pages.
- **Conditions d'utilisation** et **politique de confidentialité** : une adresse `https://`, ou le texte lui-même, qui se déplie au pied des pages. Elles apparaissent aussi sous le bouton d'ouverture d'un ticket et sous le formulaire web.

Seules les adresses `https://` sont acceptées, et aucun HTML n'est interprété : ce qui est saisi s'affiche tel quel.

### Le portail d'une organisation

**Organisations → une organisation → Espace client** (fondateurs et permission **Paramètres**) : le même ensemble (nom, logo, icône, couleur, accueil, liens, conditions, confidentialité) pour les membres rattachés à cette organisation. Un champ laissé vide garde la valeur de l'espace ; une sous-organisation reprend ce que sa parente a réglé, sauf ce qu'elle règle elle-même. L'aperçu à côté tient compte de tout cela. La base de connaissances publique et le formulaire web, ouverts à tous sans connexion, gardent toujours le portail de l'espace. Les membres voient le changement au plus tard 5 minutes après l'enregistrement.
