# Sauvegardes

## Chaque nuit, chiffrées

Le service `backup` (`docker-compose.backup.yml`, proposé par `setup.sh`) exporte **toutes les bases** de l'instance chaque nuit à 3 h dans le dossier `backups/` :

- `ticketbot-<date>.sql.gz.enc` — l'archive compressée et **chiffrée** (AES-256, clé dérivée de `BACKUP_KEY` par PBKDF2) ;
- `ticketbot-<date>.sql.gz.enc.hmac` — son contrôle d'intégrité (HMAC-SHA256), vérifié avant toute restauration ;
- `files/` — depuis la v12, les **pièces jointes** reçues par e-mail et les **images** de la base de connaissances, chiffrées une par une. Chaque fichier n'est copié qu'une fois : le dossier ne grossit que des nouveaux.

::: warning Avant la v12
Les pièces jointes et les images n'étaient **pas** dans cette sauvegarde. Après la mise à jour, lance `docker compose up -d` pour que le service de sauvegarde les voie ; **Instance → Santé** affiche alors leur nombre. Compte sur le disque la même place que le volume des pièces jointes.
:::

Un fichier que Datick supprime (durée de conservation, effacement d'une personne) quitte aussi la copie après `BACKUP_KEEP_DAYS` jours, comme les archives. Si toutes les pièces jointes disparaissent d'un coup, rien n'est retiré de la copie et le propriétaire est prévenu.

Les archives de plus de 30 jours sont supprimées (`BACKUP_KEEP_DAYS`). Sans `BACKUP_KEY`, le service refuse de tourner : rien n'est jamais écrit en clair. Le conteneur n'a que les droits nécessaires pour écrire dans `backups/`.

| Action | Commande |
|---|---|
| Sauvegarder tout de suite | `scripts/backup.sh` |
| Voir les sauvegardes | `ls -l backups/` |
| Essayer une restauration, sans rien changer | `docker compose run --rm backup drill` |
| Restaurer | `scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc` |

### Plusieurs fois par jour

`BACKUP_EVERY` dans `.env` fixe le nombre d'heures entre deux sauvegardes : `24` (défaut), `12`, `8`, `6`, `4`, `3`, `2` ou `1`, à partir de `BACKUP_TIME`. C'est ce qui décide de ce que tu peux perdre au pire ([reprise après sinistre](./reprise-apres-sinistre)). Chaque passage écrit une archive complète des bases : toutes les heures pendant 30 jours, cela fait 720 archives. Baisse `BACKUP_KEEP_DAYS` en conséquence.

## La clé

`BACKUP_KEY` est dans le `.env`, et le propriétaire de l'instance la retrouve dans le dashboard : **Réglages → Connexion et sécurité → Clé des sauvegardes** (masquée par défaut, chaque affichage est inscrit au journal de l'instance). Elle n'est montrée qu'au propriétaire, car les archives contiennent tous les serveurs.

::: danger Garde-la hors du serveur
Note `BACKUP_KEY` et `ENCRYPTION_KEY` dans un gestionnaire de mots de passe. Si le serveur est perdu, sans elles les sauvegardes et les transcripts sont **définitivement illisibles**.
:::

## Restaurer

`scripts/restore.sh` vérifie d'abord l'intégrité de l'archive (une archive modifiée ou une mauvaise clé est refusée sans rien toucher), demande confirmation, arrête le bot, remplace les bases, remet les pièces jointes et les images qui manquent, et redémarre le bot. Les migrations s'appliquent au démarrage si l'archive vient d'une version plus ancienne.

Pour restaurer sur une **nouvelle machine**, suis la [reprise après sinistre](./reprise-apres-sinistre).

### Un seul serveur

Pour remettre **un seul serveur Discord** dans l'état d'une sauvegarde sans toucher aux autres : **Instance → Santé → Restaurer un serveur**. Choisis l'archive et le serveur, recopie son identifiant pour confirmer. Le bot et les autres serveurs continuent de tourner.

1. Le service de sauvegarde vérifie l'archive (HMAC) et reconstruit la base du serveur dans une base temporaire.
2. Ses tables prennent la place des tables actuelles **en une seule opération** : rien n'est à moitié restauré.
   Ses pièces jointes et images supprimées depuis l'archive sont remises aussi.
3. Les tables d'avant sont gardées dans `ticketbot_guild_<ID>_prev` : **Annuler la restauration** les remet en place, **Supprimer la copie** les efface. Cette copie n'entre pas dans les sauvegardes nocturnes.
4. Le bot applique ses migrations si l'archive vient d'une version plus ancienne.

En ligne de commande : `scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc --guild <ID du serveur>`.

::: tip Pourquoi le service de sauvegarde ?
Le bot ne lit jamais les archives et n'a pas le mot de passe administrateur de la base : il dépose une demande dans `backups/requests`, et c'est le service `backup`, qui a déjà les deux, qui restaure. Le service recharge son script de lui-même quand une mise à jour le modifie (`git pull`) ; au besoin, `docker compose restart backup`.
:::

## Sauvegarde d'un espace, depuis le dashboard

En plus des sauvegardes de nuit de toute l'instance, un **fondateur** télécharge à tout moment une sauvegarde complète de **son espace** : **Réglages → Sauvegardes → Sauvegarde complète de l'espace**. Il choisit une **phrase de passe** (12 caractères au moins) ; l'archive (`.datick`) contient toutes les tables de l'espace (tickets, messages, contacts, organisations, réglages, base de connaissances, parc, changements…) et ses fichiers (pièces jointes, images de la base). Rien n'en est gardé sur le serveur. Cinq sauvegardes par heure au plus ; chacune est au journal de l'espace.

**Restaurer** : **Instance → Serveurs → Restaurer une sauvegarde** (propriétaire de l'instance), sur le même espace ou un autre, avec la phrase de passe. Toutes les tables de l'espace visé sont remplacées **d'un coup** (une transaction : en cas d'erreur, rien ne change), l'espace est en maintenance le temps de l'opération, les fichiers sont recopiés. Une archive d'une version plus ancienne se restaure (l'espace garde le schéma de la version installée) ; celle d'une version plus récente est refusée. Venue d'un autre espace, elle en reprend aussi les réglages Discord (salons, rôles), à revoir. Les secrets de l'espace (jetons du CRM, des outils…) y restent chiffrés par la clé de l'instance : ils ne servent que sur la même instance.

### Le format, pour la réversibilité

L'archive est aussi l'**export complet** de l'espace, lisible sans Datick :

| Partie | Contenu |
|---|---|
| En-tête | `DATICKS1` (8 octets), sel (16), vecteur d'initialisation (12) |
| Corps | AES-256-GCM, clé = scrypt(phrase de passe, sel, 32 octets, N = 2¹⁵, r = 8, p = 1), du gzip de lignes JSON |
| Fin | Étiquette d'authentification GCM (16 octets) |

Les lignes JSON : d'abord `{ "format": "datick-space", "version": 1, "appVersion", "schemaVersion", "guildId", "guildName", "createdAt", "tables": […] }`, puis une ligne `{ "t": "<table>", "r": { …colonnes } }` par ligne de table (une valeur binaire s'écrit `{ "$b64": "…" }`, les dates telles qu'en base), puis `{ "f": "files/<nom>" | "kb/<nom>", "b64": "…" }` par fichier, et enfin `{ "end": true, "rows": …, "files": … }`.

Pour la déchiffrer sans Datick (Node.js seul, aucune dépendance) :

```bash
DATICK_PASSPHRASE='ta phrase de passe' node scripts/decrypt-space-backup.js datick-espace-….datick > espace.jsonl
```

### Sauvegarde planifiée vers S3 ou SFTP

Depuis la v9, la même archive peut partir **toute seule**, chaque jour ou chaque semaine à une heure donnée (heure du serveur), sans que personne la télécharge : **Réglages → Sauvegardes → Sauvegarde planifiée** (fondateurs).

- **S3** et compatibles : AWS, Scaleway, OVHcloud, Backblaze B2, MinIO… Il faut l'adresse (en `https://`), la région, le bucket, un préfixe facultatif (dossier) et une clé d'accès avec sa clé secrète. Les adresses de style « chemin » (`https://adresse/bucket/fichier`) sont utilisées.
- **SFTP** : hôte, port, utilisateur, dossier, mot de passe **ou** clé privée, et **l'empreinte de la clé du serveur**, obligatoire (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` sur le serveur, ou `ssh-keyscan hôte | ssh-keygen -lf -`). Sans empreinte qui correspond, rien n'est envoyé.
- Les archives s'appellent `datick-<espace>-<date>.datick`. Au-delà du **nombre gardé** (7 par défaut), les plus anciennes **de cet espace** sont supprimées ; les autres fichiers de la destination ne sont jamais touchés.
- Chaque archive est écrite dans un fichier temporaire, envoyée, puis effacée : rien ne reste sur le serveur. Les réglages de la sauvegarde planifiée (clés, phrase de passe) ne sont jamais mis dans une archive.
- **Tester la destination** écrit puis supprime un petit fichier. **Sauvegarder maintenant** fait un envoi tout de suite. Les derniers envois sont listés avec leur taille ou leur erreur ; un échec prévient les fondateurs et va au journal.
- **Vérifier la dernière sauvegarde** (v20.4) va chercher la dernière archive envoyée, la déchiffre et la lit jusqu'à la dernière ligne, puis oublie le fichier. Rien n'est restauré et rien ne change dans l'espace. Cochée, la case **Relire l'archive une fois par mois** le fait toute seule. Dix vérifications à la main par heure au plus.
- Les destinations doivent avoir une adresse publique. Pour un MinIO ou un serveur SFTP sur ton réseau local, mets `BACKUP_ALLOW_PRIVATE_HOSTS=true` dans `.env` (ce qui autorise aussi `http://` pour S3).

::: warning La phrase de passe reste sur le serveur
Pour chiffrer sans personne devant l'écran, le serveur doit garder la phrase de passe. Elle est scellée par la clé de l'instance, comme les autres secrets. Quelqu'un qui prend **le serveur entier** peut donc lire ces archives ; quelqu'un qui ne prend que **la destination** ne le peut pas. Choisis une phrase propre à cette sauvegarde, différente de celles de tes téléchargements.
:::

### L'état des données

**Réglages → Données → État des données** (fondateurs, v20.4) réunit l'état des sauvegardes, des fichiers, du journal, de la conservation des tickets, des imports et de l'espace d'essai. En tête, ce qui attend une action, le plus urgent d'abord : sauvegarde absente, en échec, en retard ou illisible, lignes d'import refusées, tickets sur le point d'être supprimés, place presque pleine. Chaque ligne mène à la page qui règle le problème. La page ne change rien.

### Sauvegarde de l'instance entière

Depuis la v11, **Instance → Santé → Sauvegarde planifiée de l'instance** (propriétaire de l'instance) envoie **toute l'instance dans une seule archive** : la base commune (comptes, réglages de l'instance, journal de l'instance) et **chaque espace** avec ses fichiers. Mêmes destinations (S3, SFTP), même fréquence, même rétention et mêmes garanties que la sauvegarde planifiée d'un espace. Les archives s'appellent `datick-instance-<date>.datick`.

Le format reprend celui d'un espace avec ses propres 8 premiers octets (`DATICKI1`) : une ligne d'en-tête (`format: "datick-instance"`, liste des espaces et des tables communes), puis `{ g: table, r: ligne }` pour la base commune, puis pour chaque espace une ligne `{ space: "<id>" }` suivie des lignes de son archive d'espace, et enfin `{ end: true, spaces, globalRows }`. Les secrets scellés restent scellés, et les réglages de cette sauvegarde n'y sont jamais.

La vérification et la relecture mensuelle marchent aussi pour cette archive (cinq vérifications à la main par heure au plus). Elles ne remplacent pas l'essai de restauration, qui remet vraiment les bases en place à part.

### Restaurer depuis la destination

Dans **Instance → Espaces → Restaurer**, choisis **Depuis la destination (S3, SFTP)** au lieu d'un fichier : la fenêtre liste les archives de la sauvegarde de l'instance ou de la sauvegarde planifiée de cet espace. D'une archive d'instance, tu choisis **quel espace** reprendre (par défaut, le même). Sans phrase de passe saisie, celle de la sauvegarde planifiée est utilisée. L'archive est téléchargée dans un fichier temporaire (500 Mo au plus), vérifiée en entier, puis effacée.

La base commune d'une archive d'instance ne se remet pas en place depuis le dashboard : déchiffre l'archive avec `scripts/decrypt-space-backup.js` et reprends ce qu'il te faut à la main.

### Une clé à part pour la phrase de passe

Avec **`BACKUP_PASSPHRASE_KEY`** dans `.env` (une longue valeur au hasard, par exemple `openssl rand -hex 32`), la phrase de passe des sauvegardes planifiées est scellée **une seconde fois** avec cette clé, qui n'est jamais dans la base. Une copie de la base seule (ou d'une de ses sauvegardes) ne suffit plus à ouvrir les archives. Les phrases déjà enregistrées sont scellées avec elle au prochain **Enregistrer**. Garde cette clé en lieu sûr, hors du serveur : sans elle, les sauvegardes planifiées s'arrêtent (l'erreur le dit), mais une archive se lit toujours avec sa seule phrase de passe.

## Vérification automatique

Une sauvegarde qu'on n'a jamais relue peut être inutilisable le jour où on en a besoin. Avec `BACKUP_VERIFY` dans `.env`, le service relit la dernière archive juste après l'avoir faite : contrôle d'intégrité, déchiffrement, décompression et présence de la fin du dump SQL, puis contrôle d'intégrité de chaque fichier copié. Rien n'est écrit en clair pendant la vérification.

| `BACKUP_VERIFY` | Vérification |
|---|---|
| `off` (défaut) | Jamais |
| `weekly` | Le dimanche, après la sauvegarde |
| `daily` | Après chaque sauvegarde |

Pour vérifier tout de suite : `docker compose run --rm backup verify`.

### Essai de restauration

Relire une archive ne prouve pas qu'elle se restaure. Avec `BACKUP_DRILL`, le service reconstruit **toutes les bases** de la dernière archive sous un autre nom (`…_drill`), compte les tables, puis supprime ces copies. Les vraies bases ne sont pas touchées.

| `BACKUP_DRILL` | Essai |
|---|---|
| `off` (défaut) | Jamais |
| `monthly` | Le 1er du mois, après la sauvegarde |
| `weekly` | Le dimanche, après la sauvegarde |

La durée mesurée s'affiche dans **Instance → Santé** : c'est le temps à prévoir pour les bases le jour d'une vraie restauration. L'essai demande, le temps qu'il dure, autant de place sur le disque que tes bases. Pour le lancer tout de suite : `docker compose run --rm backup drill`.

## Ailleurs que sur le serveur

Une sauvegarde sur le même disque ne protège pas d'une panne du disque. Le service facultatif `offsite` (`docker-compose.offsite.yml`) copie les archives, déjà chiffrées, vers un stockage externe grâce à [rclone](https://rclone.org/) : S3, Backblaze B2, Scaleway, OVH Object Storage, SFTP vers une autre machine, Google Drive… Le stockage ne voit jamais rien en clair.

1. Ajoute le fichier à `COMPOSE_FILE` dans `.env`, après celui de la sauvegarde :
   ```
   COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.backup.yml:docker-compose.offsite.yml
   ```
2. Crée la destination avec l'assistant de rclone (il pose les questions du fournisseur choisi et écrit `rclone/rclone.conf`, à garder privé) :
   ```bash
   mkdir -p rclone && chmod 700 rclone
   docker compose run --rm --entrypoint rclone offsite config
   ```
3. Indique la destination dans `.env` — le nom choisi à l'étape 2, deux-points, puis le bucket ou le dossier :
   ```
   BACKUP_REMOTE=b2:mon-bucket/ticketbot
   ```
4. Démarre : `docker compose up -d`. Pour tester tout de suite : `docker compose run --rm offsite now`.

Le service envoie les nouvelles archives et les nouveaux fichiers toutes les 15 minutes, et supprime chaque jour, sur la destination, ce qui a dépassé `BACKUP_KEEP_DAYS`. Perdre le dossier `backups/` du serveur ne vide jamais la destination.

## Suivi et alertes

**Instance → Santé** affiche la dernière sauvegarde, la dernière vérification et la dernière copie hors du serveur. Le bot prévient le propriétaire en MP (ou les destinataires de l'[alerte d'erreurs](./instance), webhook compris) quand :

- la dernière sauvegarde a échoué, ou aucune n'a été faite depuis 26 heures (`BACKUP_EVERY` + 2 heures) ;
- des pièces jointes n'ont pas pu être sauvegardées, ou l'essai de restauration a échoué ;
- la vérification d'une archive a échoué ;
- la copie hors du serveur a échoué, ou n'a pas eu lieu depuis 26 heures.

Une seule alerte par problème. Le bot ne lit que les fichiers d'état `backups/status/*.json`, jamais les archives.
