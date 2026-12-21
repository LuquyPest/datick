# Disaster recovery

What to do when the server is lost, and how much time and data it costs. Keep this page **somewhere other than the server**.

## What you need

To prepare beforehand, off the server:

- [ ] a copy of the `.env` file (at least `ENCRYPTION_KEY`, `BACKUP_KEY`, `SESSION_SECRET`, the Discord credentials and `BACKUP_PASSPHRASE_KEY` if you use it);
- [ ] the backups, with the [copy off the server](./backups#off-the-server);
- [ ] access to that copy (`rclone/rclone.conf`) and to the DNS of your domain.

::: danger Without the keys, nothing can be recovered
A backup without `BACKUP_KEY` is unreadable. Without `ENCRYPTION_KEY`, the tickets come back, but not the transcripts, the two-factor authentication nor the passwords of the mailboxes.
:::

## How much is lost, how long it takes

Two figures sum up a recovery: the **maximum data loss** (RPO) and the **time to get back up** (RTO).

| Situation | Maximum loss | What decides it |
|---|---|---|
| Server or disk lost, with a copy off the server | 24 h, plus 15 minutes of sending | `BACKUP_EVERY`: with `4`, about 4 h 15 |
| Server or disk lost, **without** a copy off the server | **Everything** | Nothing makes up for it |
| Mistake in a space (bad import, deletion) | 24 h for that space, nothing for the others | `BACKUP_EVERY` |
| Failed update | Nothing: the previous version comes back by itself | [Updates](./updates) |
| Container failure or reboot | Nothing | Docker restarts the service |

These are the values of the default settings. E-mails received during the outage are not lost with an IMAP mailbox: they wait there, unread.

For the duration, add up:

| Step | Duration |
|---|---|
| New machine with Docker, DNS | Depends on your host and on the lifetime (TTL) of your DNS |
| Fetching the backups | Their size divided by your bandwidth |
| Restoring the databases | That of your last **restore drill** (**Instance → Health**) |
| Putting the files back | About 4 minutes for 10,000 files (measured on 2,000 files of 100 KB) |
| Restarting | About a minute |

Set `BACKUP_DRILL=monthly` to know your real duration, with your data. As a reference, our automatic test brings a small instance (two spaces, 400 tickets) back from an empty machine in less than 30 seconds; yours will take longer.

## Server lost: the procedure

1. **Prepare the machine**: Docker, Docker Compose and Git, then the code and your `.env`:
   ```bash
   git clone https://github.com/LuquyPest/datick.git && cd datick
   # copy your old .env here, then:
   chmod 600 .env && mkdir -p backups && chmod 700 backups
   ```
   If the folder has changed, fix `PROJECT_DIR` in `.env`. `COMPOSE_FILE` must contain `docker-compose.backup.yml`.
2. **Avoid two bots**: if the old server can still start, shut it down. Two instances with the same Discord token would answer twice.
3. **Fetch the backups** (put `rclone/rclone.conf` back first):
   ```bash
   docker compose run --rm --entrypoint sh offsite -c 'rclone copy "$BACKUP_REMOTE" /backups'
   ls -l backups/
   ```
4. **Restore** the latest archive. This command starts the database, checks the archive, restores the databases then the files, and starts the bot:
   ```bash
   scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc
   ```
5. **Start the rest** (HTTPS, backups): `docker compose up -d`
6. **Point the DNS** to the new machine.

## Check

- [ ] `docker compose ps`: every service is up;
- [ ] you can sign in to the dashboard, a recent ticket and one of its attachments open;
- [ ] **Activity log → Integrity**: the check reports nothing;
- [ ] **Instance → Health**: database, Redis, Discord, mailboxes;
- [ ] a message sent to the bot creates a ticket;
- [ ] `scripts/backup.sh` makes a first backup on the new machine.

## What does not come back

- What happened after the last backup. Discord channels opened in the meantime still exist, without a ticket: close them by hand.
- Sessions: everyone signs in again.
- Files sent **in Discord**: Datick only keeps their link, they depend on Discord.
- E-mails already read between the backup and the outage: they are in the mailbox, marked as read. Mark them as unread and Datick will take them again.
- A person erased (GDPR) **after** the restored backup: their data comes back. Do the erasure again.

## If it gets stuck

| Message | What to do |
|---|---|
| « Intégrité invalide » | The archive is damaged or `BACKUP_KEY` is not the right one. Try the previous archive |
| « Restauration interrompue » | The bot stays stopped on purpose. Free some space, run the same command again |
| « Pièces jointes non remises » | Add `docker-compose.backup.yml` to `COMPOSE_FILE`, then `docker compose run --rm backup restore-files all` |
| Unreadable secrets in the settings | `ENCRYPTION_KEY` is not the one of the old server |

## How it is tested

On each change to the backup or the restore, the CI creates an instance, backs it up, destroys its volumes, restores it from nothing with these same commands, then compares **every table and every file**. To run it yourself, without touching your instance: `npm ci && npm run test:restore`.
