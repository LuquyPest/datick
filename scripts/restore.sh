#!/usr/bin/env bash
# Restores an encrypted backup into the running MariaDB (existing ticketbot_* data is replaced).
# The archive's HMAC is checked first; decryption happens inside the db container with BACKUP_KEY.
# Then the files (attachments, images) are put back from backups/files when the copy is there.
# New machine: docs/guide/reprise-apres-sinistre.md
#   scripts/restore.sh backups/ticketbot-20261113-030000.sql.gz.enc
#   scripts/restore.sh backups/ticketbot-20261113-030000.sql.gz.enc --guild <ID>   → one server only
#   (old plain archives .sql.gz from before v3.0.4 are still accepted)
set -euo pipefail
cd "$(dirname "$0")/.."
FILE="${1:-}"; [[ -f "$FILE" ]] || { echo "Usage : scripts/restore.sh backups/ticketbot-<date>.sql.gz.enc [--guild <ID du serveur>]"; exit 1; }

# One server: done by the backup service (its other servers and the bot keep running), see docker/backup.sh
if [[ "${2:-}" == "--guild" ]]; then
  GUILD="${3:-}"; [[ "$GUILD" =~ ^[0-9]{17,20}$ ]] || { echo "Identifiant de serveur invalide : $GUILD"; exit 1; }
  read -rp "Remettre le serveur $GUILD dans l'état de $FILE ? Ses tables actuelles sont gardées dans ticketbot_guild_${GUILD}_prev. (oui/non) " ok; [[ "$ok" == "oui" ]] || exit 1
  docker compose run --rm backup restore-guild "$(basename "$FILE")" "$GUILD"
  docker compose restart bot
  echo "✅ Serveur restauré. Annuler : Instance → Santé → Restaurer un serveur."
  exit 0
fi
# New machine: the database is started first (empty)
docker compose up -d --wait db
KEY="$(grep -E '^BACKUP_KEY=' .env 2>/dev/null | tail -1 | cut -d= -f2- || true)"

if [[ "$FILE" == *.enc ]]; then
  [[ -n "$KEY" ]] || { echo "BACKUP_KEY absent du .env (la clé est aussi dans le dashboard : Paramètres → Sécurité)."; exit 1; }
  [[ -f "$FILE.hmac" ]] || { echo "Fichier d'intégrité $FILE.hmac introuvable."; exit 1; }
  got="$(BACKUP_KEY="$KEY" docker compose exec -T -e BACKUP_KEY db sh -c 'openssl dgst -sha256 -hmac "$BACKUP_KEY" -r | cut -d" " -f1' < "$FILE")"
  [[ "$got" == "$(cat "$FILE.hmac")" ]] || { echo "❌ Intégrité invalide : archive modifiée ou mauvaise clé. Rien n'a été restauré."; exit 1; }
  echo "Intégrité vérifiée."
fi

read -rp "Remplacer les bases ticketbot_* par $FILE ? (oui/non) " ok; [[ "$ok" == "oui" ]] || exit 1
START=$SECONDS
docker compose stop bot
# An import that stops halfway leaves incomplete databases: the bot must not start on them
trap 'echo "❌ Restauration interrompue : les bases peuvent être incomplètes et le bot reste arrêté. Corrige la cause (place sur le disque, base arrêtée) puis relance la même commande." >&2' ERR
if [[ "$FILE" == *.enc ]]; then
  BACKUP_KEY="$KEY" docker compose exec -T -e BACKUP_KEY db bash -o pipefail -c 'openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY | gunzip | mariadb -uroot -p"$MARIADB_ROOT_PASSWORD"' < "$FILE"
else
  gunzip -c "$FILE" | docker compose exec -T db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD"'
fi
trap - ERR
FILES_OK=1
if [[ -d backups/files ]]; then
  if docker compose config --services 2>/dev/null | grep -qx backup; then
    docker compose run --rm backup restore-files "$(basename "$FILE")" || FILES_OK=0
  else FILES_OK=0; echo "⚠️  Pièces jointes non remises : ajoute docker-compose.backup.yml à COMPOSE_FILE dans .env, puis : docker compose run --rm backup restore-files $(basename "$FILE")"; fi
else echo "⚠️  Pas de dossier backups/files : les pièces jointes et les images ne sont pas remises."; fi
docker compose up -d bot
(( FILES_OK )) || echo "⚠️  Des fichiers n'ont pas pu être remis (voir plus haut) ; les bases, elles, sont restaurées."
echo "✅ Restauré en $(( SECONDS - START )) s. Le bot redémarre (migrations appliquées si besoin) : docker compose logs -f bot"
