# Section Instance

L'**instance**, c'est ton installation : tous ses **espaces** (un par équipe ou communauté de support), avec ou sans serveur Discord relié. Elle a un propriétaire, et un seul endroit pour la gérer.

## Le propriétaire

Le **propriétaire de l'instance** est le compte Discord qui possède l'application du bot (portail développeur → *General Information*). Pour une application d'équipe : le propriétaire et les admins de l'équipe. Tu peux ajouter des co-propriétaires avec `OWNER_IDS` dans le `.env`.

- Il se connecte au dashboard comme tout le monde, avec les [moyens de connexion](#moyens-de-connexion) de l'instance.
- Il est **fondateur dans chaque espace** de l'instance.
- Lui seul voit la liste de tous les espaces à la connexion, obtient le lien d'invitation du bot et accède à la section **Instance** (menu Administration, ou `/instance`).

## Les espaces

### Un seul espace (par défaut depuis la v10)

Une instance sert **un seul espace** : on y entre directement après la connexion, sans page de choix, et le menu n'a plus « Tous mes espaces ». **Instance → Espaces → Mode des espaces** l'affiche et permet d'en changer.

- **Instance → Espaces** ne propose plus de créer un second espace (sauf si l'instance n'en a encore aucun).
- **Discord** : l'espace est relié à un seul serveur. Si le bot est ajouté à un autre serveur, il le quitte, et le journal de l'instance l'indique. Si l'espace n'a pas encore de serveur Discord, le premier serveur où le bot arrive lui est relié, avec tout son contenu.
- Une instance qui avait **déjà plusieurs espaces** à la mise à jour reste en « plusieurs espaces » : personne ne perd son accès. **Passer à un seul espace** demande l'espace à garder ; les autres sont **suspendus, pas supprimés**, et **Passer à plusieurs espaces** les rend.
- La [démonstration](#demonstration) reste à part.

Le reste de cette section décrit le mode **plusieurs espaces**.

### Plusieurs espaces

Un espace, c'est l'endroit où vivent des tickets, une équipe et des réglages (jusqu'à la v3, on parlait de « serveur »). Inviter le bot sur un serveur Discord **crée un espace relié à ce serveur, actif dès son arrivée** : sa base est créée, la personne qui a invité le bot en devient fondateur et reçoit un MP avec le lien du dashboard. Il n'y a pas de validation.

::: warning Bot privé
Dans le portail Discord, onglet *Bot*, décoche **Public Bot** : sinon n'importe qui peut ajouter ton bot à son serveur, et ce serveur deviendrait un espace de ton instance. `ALLOWED_GUILDS` restreint en plus la liste des serveurs Discord acceptés ; un avertissement s'affiche au démarrage si le bot est public sans cette liste.
:::

**Plusieurs communautés** : un modèle de réponse créé avec la portée **Tous les espaces** (fiche ticket → Modèles) est proposé au staff de chacun de tes espaces, sans être recopié. Le staff l'utilise, toi seul le modifies ; il ne peut pas ajouter de tag, puisque les tags sont propres à chaque espace.

**Un espace sans Discord** : **Instance → Espaces → Créer un espace**. C'est un espace de support sans serveur Discord : tickets par [e-mail](./integrations#tickets-par-e-mail), espace membre, dashboard, avec ses propres réglages, son équipe et son journal. Ses tickets n'ont pas de salon (format « Aucun salon »), rien n'est jamais demandé à Discord à son sujet, et le dashboard y masque les fonctions propres à Discord (panels, rôles, santé du serveur, newsletter, salons). Tu en es fondateur ; il apparaît dans **Mes espaces** quelle que soit ta façon de te connecter.

**Comme un autre espace** : à la création, choisis « Comme « *espace* » » pour reprendre sa configuration, celle de l'[export de configuration](./integrations#sauvegarde-de-la-configuration) : statuts, sujets, champs, grades, tags, formulaires, objectifs SLA, règles, catalogue de services, modèles de tâches et de réponses, base de connaissances. L'équipe, les tickets, les contacts et les salons Discord ne sont jamais repris ; le nouvel espace reste sans Discord.

**Relier ou délier Discord** : sur la ligne d'un espace sans Discord, le bouton **Relier à Discord** demande l'identifiant du serveur Discord puis donne le lien d'invitation du bot, valable une heure. À l'arrivée du bot, l'espace devient celui du serveur : tickets, réglages, équipe et journal sont conservés, aucun nouvel espace n'est créé. À l'inverse, **Délier de Discord** (confirmé en tapant le nom) garde l'espace et tout son contenu : ses tickets ouverts continuent sans salon, le format passe à « Aucun salon », et le bot quitte le serveur. Réinviter le bot sur ce serveur le relie de nouveau.

## Les pages

| Page | |
|---|---|
| **Vue d'ensemble** | Ce qui attend une action, le plus urgent d'abord (sauvegarde, essai de restauration, disque, tâches, bases, erreurs, mise à jour), avec un lien vers la page qui règle ; espaces, tickets ouverts, tickets par jour sur 30 jours, staff, erreurs des dernières 24 heures, tableau par espace |
| **Espaces** | La liste de tes espaces, ceux qui attendent quelque chose d'abord, et la [fiche](#la-fiche-d-un-espace) de chacun ; créer un espace, un seul espace ou plusieurs |
| **Connexion** | Les [moyens de connexion](#moyens-de-connexion) du dashboard, chacun avec son état réel, sa dernière utilisation et un essai : Discord, Google, Microsoft, OpenID Connect, annuaire LDAP / AD |
| **Santé** | Quatre parties (v20.4) : **État**, **Sauvegardes**, **Services**, **Tâches et bases**. Version en cours et [mise à jour](./mise-a-jour), état des [sauvegardes](./sauvegardes#suivi-et-alertes), connexion Discord, base, Redis, tâches planifiées, mémoire, [stockage des fichiers](#stockage-des-fichiers), version de schéma de chaque base, **serveurs Discord** (diagnostic de chacun, ci-dessous) ; espace de démonstration (tickets, équipes à niveaux, compétences, organisations et contrats, parc, changements, mise en production, comité et page de statut fictifs ; rien n'y part vers l'extérieur), [métriques Prometheus](#supervision-prometheus) |
| **Extensions** | Le catalogue proposé à tous les espaces. Avant d'ajouter une extension, tu lis ce qu'elle demande ; ensuite, tu vois quels espaces l'ont installée. Retirée, elle reste chez eux. Voir [Extensions](./integrations#extensions) |
| **Erreurs** | Les erreurs du bot, du dashboard et des navigateurs, [une seule fois chacune](#les-erreurs) ; **alerte** par MP (au propriétaire par défaut) ou webhook au-delà d'un seuil, et en cas de déconnexion de Discord |
| **Journal** | Chaque modification faite depuis la section, avec son auteur et l'espace concerné |
| **Blocages** | Adresses IP arrêtées par les limites de connexion ou d'API : ce que chaque limite protège, et le déblocage |

### La fiche d'un espace

![Instance, Espaces : ceux qui attendent quelque chose d'abord](/images/instance-espaces.png)

**Instance → Espaces** met en premier les espaces qui attendent quelque chose : aucun fondateur, bot absent du serveur Discord, base pas à jour, place presque pleine, maintenance en cours, erreurs à traiter, plus d'activité depuis trois mois. Un clic ouvre la fiche :

- **En ce moment** : ce qui attend et comment le régler, les tickets ouverts, l'équipe, les tickets par jour sur 30 jours ;
- **Fondateurs** : les nommer ou les retirer ;
- **Discord** : si le bot est bien sur le serveur, relier ou délier (il faut recopier le nom de l'espace) ;
- **Données** : la base, la place prise, la sauvegarde de l'espace, la restauration ;
- **Journal** : ce que tu as fait sur cet espace depuis l'instance.

En haut : maintenance, suspendre ou réactiver, supprimer (sa base est effacée, le bot quitte le serveur Discord relié). Suspendre et supprimer demandent une confirmation.

La fiche ne montre que des nombres, des dates et des réglages : ni sujet, ni message, ni nom de demandeur.

### Les erreurs

![Une erreur : sa fréquence, les espaces touchés et ses occurrences](/images/instance-erreur.png)

La même erreur n'apparaît qu'une fois, avec la première et la dernière fois, le nombre d'occurrences et les espaces touchés. Ouvre-la pour lire ses occurrences et leur trace.

Une fois la cause corrigée, **Marquer comme traitée** (avec une note si tu veux) : l'erreur quitte la liste « À traiter », ses occurrences restent. Si elle revient, elle se rouvre d'elle-même, notée « Revenue ». **Vider** ne supprime que ce que la liste montre.

Les clés, les jetons, les adresses e-mail et les textes écrits dans les tickets sont masqués avant l'enregistrement. Relis quand même une trace avant de la donner à quelqu'un.

## Moyens de connexion

![Les moyens de connexion, chacun avec son état réel](/images/instance-connexion.png)

**Instance → Connexion** choisit comment on se connecte au dashboard. **L'adresse e-mail et le mot de passe** restent toujours possibles : c'est le secours si un fournisseur tombe.

| Fournisseur | À régler |
|---|---|
| **Discord** | Rien : il utilise l'application Discord de l'instance. **Activé** sur une instance venue de la v3 |
| **Google** | Console Google Cloud → API et services → Identifiants → *ID client OAuth* (application Web) : colle l'identifiant et le secret |
| **Microsoft** | Portail Azure → Microsoft Entra ID → *Inscriptions d'applications* (plateforme Web), puis *Certificats et secrets*. Annuaire : `common` (tous les comptes), `organizations` (comptes professionnels) ou l'identifiant de ton annuaire |
| **OpenID Connect** | Keycloak, Authentik, Okta, Zitadel… : un nom affiché, l'adresse du fournisseur (*issuer*, en `https://`), l'identifiant et le secret d'un client confidentiel |

Chaque fournisseur affiche son **adresse de retour**, à déclarer telle quelle chez lui (`https://ton-domaine/api/auth/oidc/google/callback`, etc.). Les secrets sont chiffrés en base, jamais réaffichés, et masqués dans le journal de l'instance.

**L'état de chaque moyen** se lit sans l'ouvrir : activé, incomplet, refusé au dernier essai, combien de personnes s'en servent et quand pour la dernière fois. Chaque moyen s'enregistre seul.

**Essayer sans connecter personne** vérifie ce qui est à l'écran, enregistré ou non : l'adresse publique, le fournisseur, puis l'identifiant et le secret, avec un code inventé que le fournisseur refuse. Aucun compte n'est touché. Avec Microsoft, l'essai ne peut pas toujours dire si le secret est le bon : il l'indique.

**Qui peut se connecter ainsi** : personne ne reçoit de compte en se connectant ; les comptes viennent des [invitations](./equipe#les-comptes), de Discord ou de l'installation. À la première connexion Google, Microsoft ou OpenID Connect, l'identité est reliée au compte qui a **la même adresse e-mail confirmée**, et seulement si le fournisseur garantit cette adresse. Sinon, chacun la relie lui-même depuis **Profil → Sécurité → Relier**, une fois connecté. Microsoft ne garantit pas les adresses de ses comptes : sauf si ton application renvoie la revendication facultative `xms_edov`, chacun relie Microsoft depuis son profil.

**Discord** : couper la connexion Discord ne coupe pas l'intégration (bot, MP, salons, panels) ; l'espace membre garde aussi sa connexion Discord pour les demandeurs. Tu ne peux pas couper le dernier moyen de connexion de ton propre compte : définis d'abord un mot de passe ou relie un autre fournisseur dans **Profil → Sécurité**.

### SAML 2.0

**Instance → Connexion → SAML 2.0** branche le fournisseur d'identité de l'organisation (Entra ID, Okta, ADFS, Keycloak, Authentik…). Datick y est déclaré comme fournisseur de service avec deux adresses affichées dans le formulaire : l'**identifiant (entity ID) et les métadonnées** `https://<ton domaine>/api/auth/saml/metadata`, et l'**adresse de retour (ACS)** `…/api/auth/saml/acs` (liaison HTTP-POST). Il faut l'adresse de connexion du fournisseur (SSO, liaison HTTP-Redirect), son **certificat de signature** (PEM) et, au besoin, son identifiant, les noms des attributs (adresse, nom, groupes) et un **groupe autorisé**.

- La **réponse et l'assertion doivent être signées** par ce certificat ; le destinataire, l'audience, la demande à laquelle elle répond (gardée 10 minutes, consommée une fois), la date (3 minutes d'écart au plus) sont vérifiés ; une réponse rejouée est refusée.
- La personne est reconnue par son identifiant (NameID), sinon rattachée au compte qui a la même **adresse vérifiée** ; personne n'obtient de compte en se connectant ainsi. La double authentification du compte s'applique.
- L'instance doit être servie en **https**. Le bouton « Continuer avec … » apparaît sur la page de connexion.
- **Vérifier le réglage** lit le certificat (et sa date de fin) et joint l'adresse du fournisseur ; **Connexion d'essai** ouvre le fournisseur dans un nouvel onglet et affiche ce qu'il renvoie (identifiant, adresse, groupes, compte Datick trouvé), sans ouvrir de session.
- **Déconnexion unique (SLO)**, facultative : avec l'adresse de déconnexion du fournisseur (liaison HTTP-Redirect), se déconnecter de Datick renvoie vers celle du fournisseur, et une demande de déconnexion **signée** du fournisseur ferme toutes les sessions Datick de la personne (une demande non signée est refusée). L'adresse `…/api/auth/saml/slo` est alors à déclarer chez le fournisseur et figure dans les métadonnées. Si le fournisseur exige des demandes signées, donne une clé privée et un certificat propres à Datick (la clé est chiffrée, jamais renvoyée).

### Organisations (fournisseurs d'identité)

Depuis la v10, **Instance → Connexion → Organisations** branche **autant de fournisseurs d'identité qu'il y a d'organisations clientes** (Entra ID, Okta, Google Workspace, Keycloak…), chacun pour **ses propres domaines** d'adresse (`client-a.fr`, `client-a.com`). Sur la page de connexion du dashboard et sur celle de l'espace membre, **Continuer avec l'adresse de mon organisation** demande l'adresse et envoie la personne vers le fournisseur de son domaine. Le **lien de connexion direct** de chaque fournisseur peut aussi être donné à l'organisation.

- **Protocole** : OpenID Connect (émetteur, identifiant et secret client ; adresse de retour à déclarer chez le fournisseur) ou SAML 2.0 (adresse de connexion, certificat de signature ; identifiant et adresse de retour ACS propres à ce fournisseur, à déclarer chez lui).
- **Un fournisseur n'est cru que pour ses domaines** : une réponse dont l'adresse n'est pas dans un de ses domaines est refusée, même signée. Un domaine n'a qu'un fournisseur, et les messageries publiques (Gmail, Outlook…) ne peuvent pas être couvertes.
- **Ces personnes sont** :
  - *des demandeurs* : la connexion ouvre l'**espace membre**, exactement comme le lien reçu par e-mail ; aucun compte du staff n'est créé ;
  - *du staff* : la connexion ouvre le dashboard. Avec **Créer le compte à la première connexion**, un compte est créé (adresse vérifiée, sans mot de passe) et ajouté à l'équipe avec le rôle choisi (*Nouveau*, à valider, ou *Support* ; jamais *Fondateur*). Sinon, il faut un compte existant (invitation). La double authentification du compte s'applique.
- **Organisation de l'espace** : les domaines du fournisseur sont rattachés à cette [organisation](./tickets#les-organisations) ; ses demandeurs et leurs tickets y sont rangés (contrats, SLA).
- Le **propriétaire de l'instance** ne peut pas se connecter par un fournisseur d'organisation. Les secrets et certificats ne sont jamais renvoyés.
- **Preuve des domaines** (v12) : chaque fournisseur affiche un enregistrement TXT à poser par l'organisation, `_datick-challenge.<domaine>` = `datick-domain-verification=…`, puis **Vérifier les domaines** le lit dans le DNS (la vérification est inscrite au journal de l'instance ; un domaine dont l'enregistrement a disparu perd sa preuve à la vérification suivante). Tant qu'un domaine n'est pas vérifié, le fournisseur marche pour les demandeurs et pour les comptes qu'il crée, mais **un compte qui existe déjà n'est pas rattaché par son adresse** (ni par la connexion, ni par le jeton SCIM de l'organisation). Le compte d'un **fondateur d'espace** n'est jamais rattaché par son adresse, même domaine vérifié : il se connecte par son moyen habituel.
- **Plusieurs fournisseurs pour une organisation** (v12) : deux fournisseurs (ou plus) peuvent couvrir les mêmes domaines s'ils sont rattachés à la **même organisation** (jamais à deux organisations, ni sans organisation). Après avoir tapé son adresse, la personne choisit le sien.
- **SSO obligatoire** (v12) : sur un fournisseur, **SSO obligatoire sur les domaines vérifiés**. Pour le staff, un compte dont l'adresse confirmée est sur un domaine **vérifié** ne se connecte plus que par un fournisseur de son organisation : le mot de passe, la passkey, LDAP, Discord et l'OpenID Connect ou SAML de l'instance sont refusés (« sso_required » au journal des connexions). Pour les demandeurs, ces adresses ne reçoivent plus de lien par e-mail. Tant qu'aucun domaine n'est vérifié, l'obligation ne s'applique pas. Le **propriétaire de l'instance** et les **fondateurs d'espace** ne sont jamais concernés. Une session déjà ouverte reste valable jusqu'à sa fin.
- **Comptes de secours** (v12, staff, 10 au plus) : leurs identifiants de compte (`u_…` ou l'identifiant Discord) ; ils se connectent comme d'habitude si le fournisseur est en panne, et chacune de leurs connexions est inscrite au journal de l'instance (`sso_break_glass`).
- **Réglages avancés** (v11) :
  - **Tester** vérifie le réglage sans se connecter (découverte OpenID Connect, ou certificat SAML et sa date de fin) ; **Connexion d'essai** ouvre le fournisseur dans un nouvel onglet et montre ce qu'il renvoie (adresse, groupes, compte trouvé ou créé, règles qui s'appliqueraient), sans ouvrir de session ;
  - **Groupes → rôle et équipe** (fournisseur du staff) : selon les groupes envoyés (réclamation ou attribut `groups`, à changer au besoin), la personne reçoit le rôle *Nouveau* ou *Support* et entre dans une équipe ; jamais *Fondateur*, et un rôle donné à la main n'est pas touché ;
  - **Logo et adresses propres** : avec `?org=<identifiant>` dans l'adresse de la page de connexion, ou par une **adresse propre** à l'organisation (`support.client-a.fr`, à faire pointer vers Datick dans le DNS et le proxy), la page montre le nom et le logo de l'organisation et propose directement son fournisseur ;
  - **Déconnexion unique (SLO)**, fournisseurs SAML : avec l'adresse de déconnexion du fournisseur, se déconnecter de Datick déconnecte aussi chez lui, et une demande **signée** du fournisseur ferme les sessions Datick de la personne ; l'adresse de déconnexion de Datick est à déclarer chez lui ;
  - **Jeton SCIM de l'organisation** : le fournisseur de l'organisation provisionne lui-même ses comptes (adresse SCIM de l'instance, son propre jeton, affiché une seule fois) ; ce jeton n'agit que sur ses domaines, et pas sur les groupes (réservés au jeton de l'instance). Un compte qu'il crée entre dans l'équipe comme à la première connexion.

### Provisionnement SCIM 2.0

Depuis la v9, **Instance → Connexion → SCIM 2.0** laisse le fournisseur d'identité (Entra ID, Okta, Authentik, Keycloak…) **créer, modifier et désactiver** les comptes du staff, au lieu de les inviter un par un. Les comptes ainsi créés se connectent par [SAML](#saml-2-0) : il faut les deux.

1. Coche **Activer le provisionnement SCIM**, clique **Générer un jeton** et copie-le (il n'est affiché qu'une fois ; en générer un autre rend l'ancien inutilisable).
2. Chez le fournisseur, déclare une application SCIM avec l'**adresse** affichée (`https://<ton domaine>/scim/v2`, « Tenant URL ») et ce **jeton** (« Secret Token », authentification *Bearer*).
3. **Associe les groupes** du fournisseur à un espace et un rôle (*Support* ou *Fondateur*), puis enregistre.

- **Utilisateurs** : un compte est créé avec l'adresse de la personne (vérifiée, sans mot de passe). Si un compte a déjà cette adresse (invitation), SCIM le reprend au lieu d'en créer un second. Le nom, l'adresse et l'état suivent le fournisseur. `active: false` **désactive le compte et ferme toutes ses sessions**. Une suppression désactive aussi le compte, sans l'effacer : les tickets gardent leur auteur.
- **Groupes** : être membre d'un groupe associé donne l'accès à l'espace avec ce rôle (*Fondateur* l'emporte si plusieurs groupes visent le même espace). En sortir le retire, mais **seulement ce que SCIM a donné** : un accès ajouté à la main ou par invitation reste. Un groupe qui n'est associé à rien ne donne aucun droit.
- Le **propriétaire de l'instance** ne peut pas être désactivé par SCIM. Le serveur de démonstration ne peut pas être visé.
- Pris en charge : `Users` et `Groups` (création, lecture, `PUT`, `PATCH`, suppression), filtres `userName eq`, `externalId eq`, `emails.value eq`, `displayName eq`, pagination, `ServiceProviderConfig`, `ResourceTypes`, `Schemas`. Pas d'opérations groupées (*bulk*) ni de tri.
- Chaque création, désactivation, ajout ou retrait d'accès est au **journal de l'instance** (acteur « SCIM »).

### Annuaire LDAP / Active Directory

Sous les fournisseurs, **Annuaire LDAP / Active Directory** permet au staff de se connecter avec **son identifiant et son mot de passe de l'annuaire** (formulaire « Continuer avec… » sur la page de connexion). Les boutons **OpenLDAP** et **Active Directory** remplissent les valeurs habituelles.

| Réglage | Exemple |
|---|---|
| **Adresse du serveur** | `ldaps://annuaire.example.com:636`, ou `ldap://annuaire.example.com:389` avec **StartTLS** coché : jamais en clair |
| **Compte de service** | Un compte en lecture seule (`cn=datick,ou=services,dc=example,dc=com`) et son mot de passe, chiffré en base et jamais réaffiché |
| **Base de recherche** | `ou=people,dc=example,dc=com` |
| **Attribut de l'identifiant** | `uid` (OpenLDAP), `sAMAccountName` (Active Directory) |
| **Filtre des personnes** | `(objectClass=person)` ; pour Active Directory, les comptes désactivés sont écartés |
| **Groupe autorisé** | Facultatif : seuls ses membres se connectent (`member`, `uniqueMember` ou `memberUid`) |
| **Certificat de l'autorité** | Si l'annuaire utilise une autorité interne. Le certificat du serveur est toujours vérifié, sauf si tu décoches la vérification (déconseillé) |

**Tester** vérifie le compte de service et compte les personnes trouvées, avant d'enregistrer. À la connexion, la personne est cherchée avec le compte de service, puis son mot de passe est vérifié par l'annuaire lui-même : Datick ne le garde pas. Comme pour les autres fournisseurs, personne ne reçoit de compte : le compte de l'annuaire est relié au compte qui a **la même adresse e-mail confirmée**, puis reconnu par son identifiant stable (`entryUUID`, `objectGUID`). La double authentification du compte s'applique ; 10 échecs en un quart d'heure bloquent l'identifiant.

Les fondateurs importent aussi les personnes de l'annuaire comme **contacts**, rattachés à leur organisation : **Réglages → Importer → Importer depuis un autre outil → Annuaire LDAP / AD** (réservé au propriétaire de l'instance), avec la base et le filtre des contacts réglés ici.

**Synchronisation** : choisis une fréquence (**chaque heure**, **chaque jour**, ou à la main) et les espaces qui reçoivent les contacts ; les personnes de l'annuaire y deviennent des contacts, et celles déjà importées sont **mises à jour** (nom, organisation). **Synchroniser maintenant** lance tout de suite ; la date et le résultat de la dernière synchronisation s'affichent dessous.

**Comptes créés à la connexion** (désactivé par défaut) : un membre du **groupe autorisé** qui n'a pas encore de compte en reçoit un à sa première connexion, avec l'adresse de l'annuaire (tenue pour confirmée), et rejoint les espaces choisis avec le rôle **support** (un fondateur lui donne ensuite d'autres droits). Il faut un groupe autorisé ; une adresse déjà prise par un compte, même non confirmée, n'en reçoit pas un second. Chaque compte créé est inscrit au journal de l'instance.

### Boîtes e-mail (Gmail, Microsoft 365)

Sous les moyens de connexion, **Boîtes e-mail** déclare les applications avec lesquelles les espaces connectent leur boîte de support [sans mot de passe](./integrations#gmail-et-microsoft-365-sans-mot-de-passe). Chacune affiche son adresse de retour (`https://ton-domaine/api/email/oauth/google/callback`, etc.) ; le secret est chiffré et jamais réaffiché.

| Fournisseur | À régler |
|---|---|
| **Google** | Console Google Cloud : active l'**API Gmail**, puis *ID client OAuth* (application Web). Pour Google Workspace, audience **Interne** : en mode *Test*, Google coupe l'accès au bout de 7 jours |
| **Microsoft** | Portail Azure → Microsoft Entra ID → *Inscriptions d'applications* (plateforme Web), autorisations déléguées d'*Office 365 Exchange Online* : `IMAP.AccessAsUser.All`, `SMTP.Send`, plus `offline_access`. L'envoi SMTP authentifié doit être permis sur la boîte. Annuaire : `common`, `organizations` ou l'identifiant de ton annuaire |

Ce peut être la même application que pour la connexion au dashboard, avec les deux adresses de retour déclarées.

## Démonstration

Un serveur fictif rempli de données réalistes, ouvert à tous depuis la page de connexion (« Découvrir le dashboard ») ou directement à l'adresse `/demo` de ton domaine. **Désactivé par défaut**, il s'active dans **Instance → Santé**. Isolé de tout le reste : aucun MP n'en part, les actions vers Discord et vers l'extérieur sont refusées, et il est remis à zéro chaque nuit.

## E-mail de l'instance

Le serveur d'envoi (SMTP) que Datick utilise pour **écrire lui-même aux personnes** : invitations, liens de connexion, réinitialisations de mot de passe. Il se règle dans **Instance → Santé → E-mail de l'instance** : serveur, port (587, 465, 25 ou 2525), identifiant et mot de passe facultatifs, adresse et nom de l'expéditeur. **Envoyer le test** vérifie tout de suite.

Il est distinct des boîtes de support de chaque espace ([tickets par e-mail](./integrations#tickets-par-e-mail)), avec les mêmes protections : serveur à adresse publique seulement (`EMAIL_ALLOW_PRIVATE_HOSTS=true` pour un serveur chez toi), mot de passe chiffré et jamais réaffiché, chaque modification au journal de l'instance. Les e-mails partent en français ou en anglais selon la personne.

## Stockage des fichiers

**Instance → Santé → Stockage des fichiers** (v12) montre la place prise par chaque espace : pièces jointes des tickets et images de la base de connaissances. Deux limites, en Mo, `0` = aucune :

- **par défaut**, pour chaque espace (aucune à l'installation) ;
- **propre à un espace**, qui remplace celle par défaut. Vide, l'espace reprend celle par défaut.

Elle s'ajoute à l'**espace total** que les fondateurs règlent pour leurs [pièces jointes](./integrations#tickets-par-e-mail) : la plus petite des deux compte. Baisser une limite n'efface rien, elle empêche seulement de garder de nouveaux fichiers.

Chaque nuit, et avec **Nettoyer les fichiers sans usage** :

- les fichiers qu'aucun ticket ni article ne cite sont effacés (pas tant qu'une restauration peut encore être [annulée](./sauvegardes)) ;
- une image de la base retirée de tous les textes de l'espace, versions d'articles et messages compris, est effacée 30 jours après son ajout ;
- les fichiers d'un espace qui n'existe plus sont effacés après 30 jours ; supprimer un espace efface les siens tout de suite ;
- les fichiers laissés par un espace relié à Discord avant la v12 lui sont rendus ;
- un fichier cité mais absent du disque est seulement compté. Les [sauvegardes](./sauvegardes) permettent de le remettre.

## Supervision (Prometheus)

Pour suivre l'instance dans **Prometheus**, **Grafana** ou **Uptime Kuma**. **Désactivé par défaut** : **Instance → Santé → Métriques Prometheus → Activer** crée un jeton, affiché une seule fois (seule son empreinte est gardée). L'adresse `https://ton-domaine/metrics` répond alors à qui présente ce jeton, et `404` à tout le monde tant que c'est coupé.

```yaml
scrape_configs:
  - job_name: ticketbot
    scheme: https
    authorization:
      credentials: tbm_…        # le jeton
    static_configs:
      - targets: ['tickets.example.com']
```

| Métrique | Contenu |
|---|---|
| `ticketbot_tickets_open`, `_unassigned`, `_waiting` | Tickets ouverts, sans personne assignée, en attente — par serveur (`guild_id`, `guild`) |
| `ticketbot_tickets_opened_24h`, `_closed_24h` | Ouverts et fermés sur 24 heures |
| `ticketbot_oldest_unanswered_ticket_seconds` | Âge du plus vieux ticket ouvert sans réponse du staff |
| `ticketbot_discord_connected`, `_discord_ping_seconds` | Connexion à Discord |
| `ticketbot_database_up`, `ticketbot_redis_up` (et `_latency_seconds`) | Base et Redis |
| `ticketbot_jobs{state}` | Tâches planifiées en attente, en cours, en échec |
| `ticketbot_live_chats`, `ticketbot_live_chats_waiting` | Chats en direct en cours, et ceux sans réponse du staff (par serveur) |
| `ticketbot_monitoring_alerts_firing`, `ticketbot_monitoring_alerts_24h` | Alertes de supervision encore actives, et reçues sur 24 h (par serveur) |
| `ticketbot_sms_today{result}` | SMS envoyés (`sent`) et en échec (`failed`) aujourd'hui (UTC, par serveur) |
| `ticketbot_backup_last_success_timestamp_seconds{kind}`, `ticketbot_backup_problems` | [Sauvegardes](./sauvegardes) : dernière réussite, vérification, copie hors du serveur |
| `ticketbot_update_available`, `ticketbot_info{version}` | Version |

Uniquement des chiffres : aucun sujet de ticket ni nom de membre. Les valeurs sont recalculées au plus toutes les 15 secondes. **Uptime Kuma** : moniteur *HTTP(s) - Mot-clé* sur `/metrics`, en-tête `Authorization: Bearer tbm_…`, mot-clé `ticketbot_discord_connected 1`.

### Tableau de bord Grafana et alertes

Le dépôt fournit, dans `deploy/monitoring/` :

- `grafana-dashboard.json` : un tableau de bord prêt à importer (**Dashboards → New → Import**, puis choisir la source Prometheus) : état de Discord, de MariaDB et de Redis, tickets par espace, plus vieux ticket sans réponse, latences, connexions à la base, mémoire, tâches planifiées, antivirus.
- `prometheus-rules.yml` : des règles d'alerte (bot injoignable, Discord déconnecté, base ou Redis tombés, connexions saturées, problème ou absence de sauvegarde, ticket sans réponse depuis 4 h, virus détecté, tâches en échec, mémoire, nouvelle version). À charger avec `rule_files:` ; le nom du job attendu par la première est `datick`. Les seuils sont un point de départ.

## Journal vers un SIEM

**Instance → Santé → Journal vers un SIEM** (propriétaire de l'instance) envoie chaque événement du **journal des espaces** et du **journal de l'instance** à ton SIEM (Splunk, Elastic, Wazuh, Graylog, Sentinel…), relevé chaque minute :

- **Syslog** : messages RFC 5424 (facilité 13 « log audit », sévérité « info »), cadrés par leur longueur (RFC 6587), en **TCP** ou en **TLS** (certificat du serveur vérifié ; une autorité propre peut être donnée en PEM). Chaque message porte `[datick@32473 source=… id=… space=… actor=…]` puis l'événement en JSON.
- **Webhook signé** : `POST` JSON `{ source: "datick", events: [...] }`, avec `X-Datick-Timestamp` et `X-Datick-Signature: sha256=<HMAC-SHA256(secret, timestamp + "." + corps)>`. En `https://` seulement.

L'activation part de **maintenant** : le journal passé n'est pas envoyé. Si le SIEM ne répond pas, l'échec est affiché et **rien n'est perdu** : l'envoi reprend au dernier événement transmis (500 par journal et par minute au plus). **Envoyer un événement de test** vérifie la destination. Comme les autres destinations, l'adresse doit être publique, sauf avec `SIEM_ALLOW_PRIVATE_HOSTS=true`.

## Confidentialité

Une page de confidentialité est intégrée (`/confidentialite`) et liée depuis la connexion et l'espace membre : ce qui est enregistré, pourquoi, qui y a accès, combien de temps. Indique un e-mail de contact avec `CONTACT_EMAIL`, ou remplace la page par la tienne avec `PRIVACY_URL`.
