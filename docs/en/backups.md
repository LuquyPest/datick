# Backups

## Every night, encrypted

The `backup` service (`docker-compose.backup.yml`, offered by `setup.sh`) exports **every database** of the instance every night at 3 am into the `backups/` folder:

- `ticketbot-<date>.sql.gz.enc` — the compressed and **encrypted** archive (AES-256, key derived from `BACKUP_KEY` by PBKDF2);
- `ticketbot-<date>.sql.gz.enc.hmac` — its integrity check (HMAC-SHA256), verified before any restore;
- `files/` — since v12, the **attachments** received by e-mail and the **images** of the knowledge base, encrypted one by one. Each file is copied only once: the folder only grows with the new ones.

::: warning Before v12
Attachments and images were **not** in this backup. After the update, run `docker compose up -d` so that the backup service sees them; **Instance → Health** then shows how many there are. Plan for the same disk space as the attachments volume.
:::

A file deleted by Datick (retention, erasure of a person) also leaves the copy after `BACKUP_KEEP_DAYS` days, like the archives. If every attachment disappears at once, nothing is removed from the copy and the owner is warned.

Archives older than 30 days are deleted (`BACKUP_KEEP_DAYS`). Without `BACKUP_KEY`, the service refuses to run: nothing is ever written in clear. The container only has the rights it needs to write into `backups/`.

| Action | Command |
|---|---|
| Back up right now | `scripts/backup.sh` |
| List the backups | `ls -l backups/` |
| Try a restore, without changing anything | `docker compose run --rm backup drill` |
| Restore | `scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc` |

### Several times a day

`BACKUP_EVERY` in `.env` sets the number of hours between two backups: `24` (default), `12`, `8`, `6`, `4`, `3`, `2` or `1`, from `BACKUP_TIME`. It decides what you can lose at worst ([disaster recovery](./disaster-recovery)). Each run writes a full archive of the databases: every hour for 30 days makes 720 archives. Lower `BACKUP_KEEP_DAYS` accordingly.

## The key

`BACKUP_KEY` is in `.env`, and the owner of the instance finds it in the dashboard: **Settings → Sign-in and security → Backup key** (hidden by default, each display is written to the instance log). Only the owner sees it, because the archives hold every server.

::: danger Keep it off the server
Store `BACKUP_KEY` and `ENCRYPTION_KEY` in a password manager. If the server is lost, without them the backups and the transcripts are **permanently unreadable**.
:::

## Restore

`scripts/restore.sh` first checks the integrity of the archive (a modified archive or a wrong key is refused without touching anything), asks for confirmation, stops the bot, replaces the databases, puts back the missing attachments and images, and restarts the bot. Migrations apply at start-up if the archive comes from an older version.

To restore on a **new machine**, follow [disaster recovery](./disaster-recovery).

### A single server

To put **a single Discord server** back to the state of a backup without touching the others: **Instance → Health → Restore a server**. Pick the archive and the server, type its ID again to confirm. The bot and the other servers keep running.

1. The backup service checks the archive (HMAC) and rebuilds the server's database in a temporary database.
2. Its tables replace the current ones **in a single operation**: nothing is half restored.
   Its attachments and images deleted since the archive are put back too.
3. The previous tables are kept in `ticketbot_guild_<ID>_prev`: **Cancel the restore** puts them back, **Delete the copy** erases them. This copy is not part of the nightly backups.
4. The bot applies its migrations if the archive comes from an older version.

From the command line: `scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc --guild <server ID>`.

::: tip Why the backup service?
The bot never reads the archives and does not have the database administrator password: it drops a request into `backups/requests`, and the `backup` service, which already has both, does the restore. The service reloads its script by itself when an update changes it (`git pull`); if needed, `docker compose restart backup`.
:::

## Backup of a space, from the dashboard

On top of the nightly backups of the whole instance, a **founder** downloads at any time a full backup of **their space**: **Settings → Backups → Full backup of the space**. They choose a **passphrase** (12 characters at least); the archive (`.datick`) holds every table of the space (tickets, messages, contacts, organisations, settings, knowledge base, inventory, changes…) and its files (attachments, knowledge base images). Nothing of it is kept on the server. Five backups an hour at most; each is in the space's log.

**Restore**: **Instance → Servers → Restore a backup** (owner of the instance), on the same space or another, with the passphrase. Every table of the target space is replaced **at once** (one transaction: on an error, nothing changes), the space is in maintenance meanwhile, the files are copied back. An archive of an older version restores (the space keeps the schema of the installed version); one of a newer version is refused. From another space, it also brings its Discord settings (channels, roles), to review. The space's secrets (CRM, tracker tokens…) stay encrypted by the instance key: they only work on the same instance.

### The format, for reversibility

The archive is also the space's **complete export**, readable without Datick:

| Part | Content |
|---|---|
| Header | `DATICKS1` (8 bytes), salt (16), initialisation vector (12) |
| Body | AES-256-GCM, key = scrypt(passphrase, salt, 32 bytes, N = 2¹⁵, r = 8, p = 1), of the gzip of JSON lines |
| End | GCM authentication tag (16 bytes) |

The JSON lines: first `{ "format": "datick-space", "version": 1, "appVersion", "schemaVersion", "guildId", "guildName", "createdAt", "tables": […] }`, then one line `{ "t": "<table>", "r": { …columns } }` per table row (a binary value is written `{ "$b64": "…" }`, dates as in the database), then `{ "f": "files/<name>" | "kb/<name>", "b64": "…" }` per file, and finally `{ "end": true, "rows": …, "files": … }`.

To decrypt it without Datick (Node.js alone, no dependency):

```bash
DATICK_PASSPHRASE='your passphrase' node scripts/decrypt-space-backup.js datick-espace-….datick > space.jsonl
```

### Scheduled backup to S3 or SFTP

Since v9, the same archive can leave **on its own**, every day or every week at a given time (server time), without anybody downloading it: **Settings → Backups → Scheduled backup** (founders).

- **S3** and compatible: AWS, Scaleway, OVHcloud, Backblaze B2, MinIO… It needs the address (`https://`), the region, the bucket, an optional prefix (folder) and an access key with its secret key. Path-style addresses (`https://address/bucket/file`) are used.
- **SFTP**: host, port, user, folder, password **or** private key, and **the fingerprint of the server key**, required (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server, or `ssh-keyscan host | ssh-keygen -lf -`). Without a matching fingerprint, nothing is sent.
- The archives are named `datick-<space>-<date>.datick`. Beyond the **number kept** (7 by default), the oldest ones **of this space** are removed; the other files of the destination are never touched.
- Each archive is written to a temporary file, sent, then erased: nothing stays on the server. The settings of the scheduled backup (keys, passphrase) never go into an archive.
- **Test the destination** writes then removes a small file. **Back up now** sends one at once. The last sends are listed with their size or their error; a failure tells the founders and goes to the log.
- **Check the last backup** (v20.4) fetches the last archive sent, decrypts it and reads it to its last line, then forgets the file. Nothing is restored and nothing changes in the space. When ticked, **Read the archive back once a month** does it on its own. Ten checks by hand per hour at most.
- Destinations must have a public address. For a MinIO or an SFTP server on your local network, set `BACKUP_ALLOW_PRIVATE_HOSTS=true` in `.env` (which also allows `http://` for S3).

::: warning The passphrase stays on the server
To encrypt with nobody in front of the screen, the server has to keep the passphrase. It is sealed with the instance key, like the other secrets. Someone who takes **the whole server** can therefore read these archives; someone who only takes **the destination** cannot. Choose a passphrase only for this backup, different from the ones of your downloads.
:::

### State of the data

**Settings → Data → State of the data** (founders, v20.4) brings together the state of the backups, files, journal, ticket retention, imports and test space. At the top, what needs an action, most urgent first: no backup, or one that failed, is late or cannot be read, import lines refused, tickets about to be deleted, space almost full. Each line leads to the page that fixes it. The page changes nothing.

### Backup of the whole instance

Since v11, **Instance → Health → Scheduled backup of the instance** (owner of the instance) sends **the whole instance in one archive**: the shared database (accounts, instance settings, instance journal) and **every space** with its files. Same destinations (S3, SFTP), frequency, retention and guarantees as a space's scheduled backup. The archives are named `datick-instance-<date>.datick`.

The format is a space's with its own first 8 bytes (`DATICKI1`): a header line (`format: "datick-instance"`, list of spaces and shared tables), then `{ g: table, r: row }` for the shared database, then for each space a `{ space: "<id>" }` line followed by the lines of its space archive, and finally `{ end: true, spaces, globalRows }`. Sealed secrets stay sealed, and the settings of this backup are never in it.

The check and the monthly reading also work for this archive (five checks by hand per hour at most). They do not replace the restore drill, which really puts the databases back in place apart.

### Restore from the destination

In **Instance → Spaces → Restore**, pick **From the destination (S3, SFTP)** instead of a file: the window lists the archives of the instance backup or of this space's scheduled backup. From an instance archive, you choose **which space** to take (the same one by default). With no passphrase typed, the scheduled backup's one is used. The archive is downloaded to a temporary file (500 MB at most), checked in full, then erased.

The shared database of an instance archive is not put back from the dashboard: decrypt the archive with `scripts/decrypt-space-backup.js` and take what you need by hand.

### A separate key for the passphrase

With **`BACKUP_PASSPHRASE_KEY`** in `.env` (a long random value, for example `openssl rand -hex 32`), the passphrase of scheduled backups is sealed **a second time** with this key, which is never in the database. A copy of the database alone (or of one of its backups) is no longer enough to open the archives. Passphrases already saved are sealed with it on the next **Save**. Keep this key somewhere safe, off the server: without it, scheduled backups stop (the error says so), but an archive is still read with its passphrase alone.

## Automatic check

A backup nobody ever read back may be unusable the day you need it. With `BACKUP_VERIFY` in `.env`, the service reads the latest archive back right after making it: integrity check, decryption, decompression and presence of the end of the SQL dump, then integrity check of each copied file. Nothing is written in clear during the check.

| `BACKUP_VERIFY` | Check |
|---|---|
| `off` (default) | Never |
| `weekly` | On Sundays, after the backup |
| `daily` | After every backup |

To check right now: `docker compose run --rm backup verify`.

### Restore drill

Reading an archive back does not prove that it restores. With `BACKUP_DRILL`, the service rebuilds **every database** of the latest archive under another name (`…_drill`), counts the tables, then deletes these copies. The real databases are not touched.

| `BACKUP_DRILL` | Drill |
|---|---|
| `off` (default) | Never |
| `monthly` | On the 1st of the month, after the backup |
| `weekly` | On Sundays, after the backup |

The measured duration shows in **Instance → Health**: it is the time to expect for the databases on the day of a real restore. While it runs, the drill needs as much disk space as your databases. To run it right away: `docker compose run --rm backup drill`.

## Off the server

A backup on the same disk does not protect you from a disk failure. The optional `offsite` service (`docker-compose.offsite.yml`) copies the archives, already encrypted, to an external storage through [rclone](https://rclone.org/): S3, Backblaze B2, Scaleway, OVH Object Storage, SFTP to another machine, Google Drive… The storage never sees anything in clear.

1. Add the file to `COMPOSE_FILE` in `.env`, after the backup one:
   ```
   COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.backup.yml:docker-compose.offsite.yml
   ```
2. Create the destination with the rclone wizard (it asks the questions of the chosen provider and writes `rclone/rclone.conf`, to keep private):
   ```bash
   mkdir -p rclone && chmod 700 rclone
   docker compose run --rm --entrypoint rclone offsite config
   ```
3. Set the destination in `.env` — the name chosen in step 2, a colon, then the bucket or folder:
   ```
   BACKUP_REMOTE=b2:my-bucket/ticketbot
   ```
4. Start: `docker compose up -d`. To test right away: `docker compose run --rm offsite now`.

The service sends new archives and new files every 15 minutes, and deletes every day, on the destination, what is older than `BACKUP_KEEP_DAYS`. Losing the `backups/` folder of the server never empties the destination.

## Monitoring and alerts

**Instance → Health** shows the last backup, the last check and the last copy off the server. The bot warns the owner by DM (or the recipients of the [error alert](./instance), webhook included) when:

- the last backup failed, or none was made for 26 hours (`BACKUP_EVERY` + 2 hours);
- some attachments could not be backed up, or the restore drill failed;
- the check of an archive failed;
- the copy off the server failed, or did not happen for 26 hours.

One alert per problem. The bot only reads the status files `backups/status/*.json`, never the archives.
