# Reprise après sinistre

Que faire quand le serveur est perdu, et combien de temps et de données cela coûte. Garde cette page **ailleurs que sur le serveur**.

## Ce qu'il te faut

À préparer avant, hors du serveur :

- [ ] une copie du fichier `.env` (au minimum `ENCRYPTION_KEY`, `BACKUP_KEY`, `SESSION_SECRET`, les identifiants Discord et `BACKUP_PASSPHRASE_KEY` si tu l'utilises) ;
- [ ] les sauvegardes, avec la [copie hors du serveur](./sauvegardes#ailleurs-que-sur-le-serveur) ;
- [ ] l'accès à cette copie (`rclone/rclone.conf`) et au DNS de ton domaine.

::: danger Sans les clés, rien ne se récupère
Une sauvegarde sans `BACKUP_KEY` est illisible. Sans `ENCRYPTION_KEY`, les tickets reviennent, mais pas les transcripts, la double authentification ni les mots de passe des boîtes e-mail.
:::

## Combien on perd, combien de temps ça prend

Deux chiffres résument une reprise : la **perte maximale de données** (RPO) et la **durée de remise en route** (RTO).

| Situation | Perte maximale | Ce qui la décide |
|---|---|---|
| Serveur ou disque perdu, avec copie hors du serveur | 24 h, plus 15 minutes d'envoi | `BACKUP_EVERY` : avec `4`, environ 4 h 15 |
| Serveur ou disque perdu, **sans** copie hors du serveur | **Tout** | Rien ne le rattrape |
| Erreur dans un espace (import raté, suppression) | 24 h pour cet espace, rien pour les autres | `BACKUP_EVERY` |
| Mise à jour ratée | Rien : la version précédente revient seule | [Mises à jour](./mise-a-jour) |
| Panne d'un conteneur ou redémarrage | Rien | Docker relance le service |

Ces valeurs sont celles des réglages par défaut. Les e-mails arrivés pendant la panne ne sont pas perdus avec une boîte IMAP : ils y attendent, non lus.

Pour la durée, additionne :

| Étape | Durée |
|---|---|
| Nouvelle machine avec Docker, DNS | Selon ton hébergeur et la durée de vie (TTL) de ton DNS |
| Récupérer les sauvegardes | Leur taille divisée par ton débit |
| Restaurer les bases | Celle de ton dernier **essai de restauration** (**Instance → Santé**) |
| Remettre les fichiers | Environ 4 minutes pour 10 000 fichiers (mesuré sur 2 000 fichiers de 100 Ko) |
| Redémarrer | Environ une minute |

Règle `BACKUP_DRILL=monthly` pour connaître ta vraie durée, avec tes données. À titre de repère, notre test automatique remonte une petite instance (deux espaces, 400 tickets) depuis une machine vide en moins de 30 secondes ; la tienne sera plus longue.

## Serveur perdu : la marche à suivre

1. **Prépare la machine** : Docker, Docker Compose et Git, puis le code et ton `.env` :
   ```bash
   git clone https://github.com/LuquyPest/datick.git && cd datick
   # copie ici ton ancien .env, puis :
   chmod 600 .env && mkdir -p backups && chmod 700 backups
   ```
   Si le dossier a changé, corrige `PROJECT_DIR` dans `.env`. `COMPOSE_FILE` doit contenir `docker-compose.backup.yml`.
2. **Évite deux bots** : si l'ancien serveur peut encore démarrer, coupe-le. Deux instances avec le même jeton Discord répondraient deux fois.
3. **Récupère les sauvegardes** (remets d'abord `rclone/rclone.conf`) :
   ```bash
   docker compose run --rm --entrypoint sh offsite -c 'rclone copy "$BACKUP_REMOTE" /backups'
   ls -l backups/
   ```
4. **Restaure** la dernière archive. Cette commande démarre la base, vérifie l'archive, restaure les bases puis les fichiers, et lance le bot :
   ```bash
   scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc
   ```
5. **Démarre le reste** (HTTPS, sauvegardes) : `docker compose up -d`
6. **Fais pointer le DNS** vers la nouvelle machine.

## Vérifier

- [ ] `docker compose ps` : tous les services sont démarrés ;
- [ ] connexion au dashboard, un ticket récent et une de ses pièces jointes s'ouvrent ;
- [ ] **Journal → Intégrité** : la vérification ne signale rien ;
- [ ] **Instance → Santé** : base, Redis, Discord, boîtes e-mail ;
- [ ] un message envoyé au bot crée un ticket ;
- [ ] `scripts/backup.sh` fait une première sauvegarde sur la nouvelle machine.

## Ce qui ne revient pas

- Ce qui s'est passé après la dernière sauvegarde. Les salons Discord ouverts entre-temps existent encore, sans ticket : ferme-les à la main.
- Les sessions : tout le monde se reconnecte.
- Les fichiers envoyés **dans Discord** : Datick n'en garde que le lien, ils dépendent de Discord.
- Les e-mails déjà lus entre la sauvegarde et la panne : ils sont dans la boîte, marqués comme lus. Remets-les en « non lu », Datick les reprendra.
- Une personne effacée (RGPD) **après** la sauvegarde restaurée : ses données reviennent. Refais l'effacement.

## Si ça bloque

| Message | Que faire |
|---|---|
| « Intégrité invalide » | L'archive est abîmée ou `BACKUP_KEY` n'est pas la bonne. Essaie l'archive précédente |
| « Restauration interrompue » | Le bot reste arrêté exprès. Libère de la place, relance la même commande |
| « Pièces jointes non remises » | Ajoute `docker-compose.backup.yml` à `COMPOSE_FILE`, puis `docker compose run --rm backup restore-files all` |
| Secrets illisibles dans les réglages | `ENCRYPTION_KEY` n'est pas celle de l'ancien serveur |

## Comment c'est testé

À chaque changement de la sauvegarde ou de la restauration, la CI crée une instance, la sauvegarde, détruit ses volumes, la restaure depuis rien avec ces mêmes commandes, puis compare **chaque table et chaque fichier**. Pour le lancer chez toi, sans toucher à ton instance : `npm ci && npm run test:restore`.
