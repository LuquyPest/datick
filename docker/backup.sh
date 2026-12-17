#!/usr/bin/env bash
# Nightly backup of every ticketbot_* database (service « backup », docker-compose.backup.yml):
# one encrypted archive per night in ./backups, archives older than BACKUP_KEEP_DAYS removed.
#   ticketbot-<date>.sql.gz.enc   AES-256-CBC, key derived from BACKUP_KEY (PBKDF2, 200 000 rounds)
#   ticketbot-<date>.sql.gz.enc.hmac   HMAC-SHA256 of the archive (checked before any restore)
#   docker compose run --rm backup now      → one backup right away
#   docker compose run --rm backup verify   → checks the latest archive right away
#   docker compose run --rm backup restore-guild <archive> <guild ID>   → restores one Discord server
#   docker compose run --rm backup drill    → restores the latest archive into throwaway databases, times it
#   docker compose run --rm backup restore-files <archive|all> [guild ID]   → puts the files back
# Files (attachments of the e-mails, images of the knowledge base; volume « attachments »): each one is
# encrypted once into ./backups/files — they never change — after the databases, so that an archive
# never names a file that is not there. A file deleted by Datick leaves the copy after BACKUP_KEEP_DAYS.
# BACKUP_EVERY=24|12|8|6|4|3|2|1: hours between two backups, from BACKUP_TIME.
# BACKUP_DRILL=monthly|weekly: the drill above by itself (1st of the month, Sundays), after the backup.
# Restoring one server (also asked from the dashboard, Instance → Santé, through a request file in
# ./backups/requests written by the bot): its database is rebuilt from the archive into a temporary
# database, then its tables are swapped in one atomic RENAME; the tables it had before are kept in
# ticketbot_guild_<ID>_prev (cancel or delete from the dashboard). The other servers are untouched.
# BACKUP_VERIFY=weekly|daily: after the backup (weekly: on Sundays), the latest archive is checked —
# HMAC, decryption, gzip and end of the SQL dump — without writing anything in clear.
# Results go to ./backups/status/*.json (no secret in them), read by the dashboard (Instance → Santé).
# The key is shown to the owner of the instance in the dashboard (Paramètres → Sécurité).
set -euo pipefail
TIME="${BACKUP_TIME:-03:00}"
KEEP="${BACKUP_KEEP_DAYS:-30}"
VERIFY="${BACKUP_VERIFY:-off}"
DRILL="${BACKUP_DRILL:-off}"
EVERY="${BACKUP_EVERY:-24}"
case "$EVERY" in 1|2|3|4|6|8|12|24) ;; *) echo "BACKUP_EVERY : 1, 2, 3, 4, 6, 8, 12 ou 24 (heures)" >&2; exit 1 ;; esac
FILES=/backups/files
SRC=/attachments
: "${BACKUP_KEY:?BACKUP_KEY manquant : les sauvegardes ne sont jamais écrites en clair}"
export MYSQL_PWD="${MARIADB_ROOT_PASSWORD:-}" # never on the command line (not needed by verify)
OWNER="$(stat -c %u:%g /backups)"         # archives belong to whoever owns ./backups on the host
STATUS=/backups/status
mkdir -p "$STATUS"; chown "$OWNER" "$STATUS"; chmod 755 "$STATUS"
# Requests from the bot (restore one server): written by the bot's user only
REQUESTS=/backups/requests
BOT_UID="${BOT_UID:-1000}"
mkdir -p "$REQUESTS"; chown "$BOT_UID:$BOT_UID" "$REQUESTS"; chmod 700 "$REQUESTS"

json_str() { printf '%s' "$1" | head -c 300 | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\n\r'; }
# status NAME ok|error FILE MESSAGE [JSON fields] — written atomically, readable by the bot
status() {
  local f="$STATUS/$1.json" ok=false bytes=0
  [[ "$2" == ok ]] && ok=true
  [[ -n "$3" && -f "$3" ]] && bytes="$(stat -c %s "$3")"
  printf '{"ok":%s,"at":"%s","file":"%s","bytes":%s,"message":"%s"%s}\n' \
    "$ok" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(json_str "$(basename "${3:-}")")" "$bytes" "$(json_str "${4:-}")" "${5:+,$5}" > "$f.part"
  chmod 644 "$f.part"; chown "$OWNER" "$f.part"; mv "$f.part" "$f"
}

# Archives available, newest first (name, size, date): read by the dashboard to offer a restore
list_archives() {
  local f first=1
  {
    printf '['
    for f in $(ls -1t /backups/ticketbot-*.sql.gz.enc 2>/dev/null | head -60); do
      [[ -f "$f.hmac" ]] || continue
      (( first )) || printf ','; first=0
      printf '{"file":"%s","bytes":%s,"at":"%s"}' "$(basename "$f")" "$(stat -c %s "$f")" "$(date -u -d "@$(stat -c %Y "$f")" +%Y-%m-%dT%H:%M:%SZ)"
    done
    printf ']\n'
  } > "$STATUS/archives.json.part"
  chmod 644 "$STATUS/archives.json.part"; chown "$OWNER" "$STATUS/archives.json.part"; mv "$STATUS/archives.json.part" "$STATUS/archives.json"
}

# restore_status ok|error GUILD ARCHIVE REQUEST MESSAGE
restore_status() {
  local ok=false; [[ "$1" == ok ]] && ok=true
  printf '{"ok":%s,"at":"%s","guild":"%s","file":"%s","request":"%s","message":"%s"}\n' \
    "$ok" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$2" "$(json_str "$3")" "$(json_str "$4")" "$(json_str "$5")" > "$STATUS/restore.json.part"
  chmod 644 "$STATUS/restore.json.part"; chown "$OWNER" "$STATUS/restore.json.part"; mv "$STATUS/restore.json.part" "$STATUS/restore.json"
}

sql() { mariadb -h db -uroot -N -e "$1"; }

# restore_guild ARCHIVE GUILD [REQUEST] — rebuilds one server's database from an archive
restore_guild() {
  local archive="$1" guild="$2" request="${3:-}"
  fail() { restore_status error "$guild" "$archive" "$request" "$1"; echo "Restauration échouée : $1" >&2; return 1; }
  [[ "$archive" =~ ^ticketbot-[0-9]{8}-[0-9]{6}\.sql\.gz\.enc$ ]] || { fail "Nom d'archive invalide"; return 1; }
  [[ "$guild" =~ ^[0-9]{17,20}$ ]] || { fail "Identifiant de serveur invalide"; return 1; }
  local f="/backups/$archive" target="ticketbot_guild_$guild"
  local tmp="${target}_restore" prev="${target}_prev"
  [[ -f "$f" && -f "$f.hmac" ]] || { fail "Archive introuvable"; return 1; }
  [[ "$(openssl dgst -sha256 -hmac "$BACKUP_KEY" -r "$f" | cut -d' ' -f1)" == "$(cat "$f.hmac")" ]] \
    || { fail "Contrôle d'intégrité (HMAC) en échec : archive modifiée, abîmée ou autre clé"; return 1; }
  echo "Restauration de $target depuis $archive…"
  sql "DROP DATABASE IF EXISTS \`$tmp\`; CREATE DATABASE \`$tmp\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" || { fail "Base temporaire impossible à créer"; return 1; }
  # The dump's session settings, then only the section of this server (its CREATE DATABASE / USE skipped)
  if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY -in "$f" | gunzip \
    | awk -v db="$target" '
        /^-- Current Database: `/ { header = 0; sec = ($0 == "-- Current Database: `" db "`"); seen = 1; next }
        !seen { if ($0 ~ /^\/\*M?![0-9]+ SET /) print; next }
        sec { if ($0 ~ /^CREATE DATABASE / || $0 ~ /^USE `/) next; print }' \
    | mariadb -h db -uroot "$tmp"; then
    sql "DROP DATABASE IF EXISTS \`$tmp\`"; fail "Lecture de l'archive ou import impossible"; return 1
  fi
  local restored current
  restored="$(sql "SELECT table_name FROM information_schema.tables WHERE table_schema = '$tmp'")"
  if [[ -z "$restored" ]]; then sql "DROP DATABASE IF EXISTS \`$tmp\`"; fail "Ce serveur n'est pas dans cette archive"; return 1; fi
  current="$(sql "SELECT table_name FROM information_schema.tables WHERE table_schema = '$target'")"
  # One RENAME: the server's tables go to _prev and the restored ones take their place, atomically
  local renames="" t
  for t in $current; do renames+="\`$target\`.\`$t\` TO \`$prev\`.\`$t\`,"; done
  for t in $restored; do renames+="\`$tmp\`.\`$t\` TO \`$target\`.\`$t\`,"; done
  if ! sql "DROP DATABASE IF EXISTS \`$prev\`; CREATE DATABASE \`$prev\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
            CREATE DATABASE IF NOT EXISTS \`$target\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
            SET FOREIGN_KEY_CHECKS = 0; RENAME TABLE ${renames%,}; DROP DATABASE \`$tmp\`"; then
    sql "DROP DATABASE IF EXISTS \`$tmp\`"; fail "Échange des tables impossible : rien n'a été modifié"; return 1
  fi
  # Its files deleted since the archive come back too (those still there are left as they are)
  local files=""
  if [[ -d "$FILES" && -d "$SRC" ]]; then
    if restore_files "$archive" "$guild"; then files=", $RESTORED fichiers remis"; else files=", fichiers : $RESTORE_BAD illisibles"; fi
  fi
  restore_status ok "$guild" "$archive" "$request" "$(wc -w <<< "$restored" | tr -d ' ') tables restaurées$files"
  echo "Serveur $guild restauré depuis $archive"
}

# ── Files ──
# Two keys drawn once per run from BACKUP_KEY (PBKDF2, 600 000 rounds): encryption and HMAC. They are
# strong, so each file needs no slow derivation of its own.
files_keys() {
  [[ -n "${FILES_KEY:-}" ]] && return 0
  local k
  k="$(openssl kdf -keylen 64 -kdfopt digest:SHA256 -kdfopt "pass:$BACKUP_KEY" -kdfopt salt:datick-files -kdfopt iter:600000 PBKDF2 | tr -d ':\n')" || return 1
  [[ ${#k} == 128 ]] || return 1
  export FILES_KEY="${k:0:64}"; FILES_MAC="${k:64}"
}
# The name is part of what is signed: a copy cannot be passed off as another file
file_mac() { { printf '%s\n' "$1"; cat "$2"; } | openssl dgst -sha256 -hmac "$FILES_MAC" -r | cut -d' ' -f1; }
# An empty volume first mounted here belongs to root: the bot could not write into it
own_source() { [[ "$(stat -c %u "$SRC")" != 0 ]] || chown "$BOT_UID:$BOT_UID" "$SRC"; }

backup_files() {
  local rel dst new=0 failed=0 total=0 f at
  fail_files() { status files error "" "$1"; echo "Fichiers : $1" >&2; return 1; }
  [[ -d "$SRC" ]] || { fail_files "Les pièces jointes ne sont pas visibles du service de sauvegarde : docker compose up -d"; return 1; }
  own_source
  files_keys || { fail_files "Clé de chiffrement des fichiers impossible à calculer"; return 1; }
  mkdir -p "$FILES" && chmod 700 "$FILES" && chown "$OWNER" "$FILES" || { fail_files "Dossier backups/files impossible à écrire"; return 1; }
  # A volume suddenly empty is a loss, not a clean-up: nothing is marked as deleted
  if [[ -z "$(find "$SRC" -type f -print -quit)" && -n "$(find "$FILES" -type f -name '*.enc' -print -quit)" ]]; then
    if [[ -n "$(find "$FILES" -type f -name '*.enc' -exec sh -c 'for f; do [ -e "${f%.enc}.gone" ] || { echo 1; exit; }; done' _ {} +)" ]]; then
      fail_files "Plus aucune pièce jointe sur le serveur alors que la sauvegarde en contient : copies gardées, à vérifier"; return 1
    fi
  fi
  while IFS= read -r -d '' rel; do
    [[ "$rel" =~ ^[A-Za-z0-9._/-]+$ && "$rel" != *..* ]] || continue
    total=$(( total + 1 ))
    dst="$FILES/$rel"
    rm -f "$dst.gone"
    [[ -f "$dst.enc" && -f "$dst.enc.hmac" ]] && continue
    mkdir -p "$(dirname "$dst")"
    if openssl enc -aes-256-cbc -salt -pbkdf2 -iter 1 -pass env:FILES_KEY -in "$SRC/$rel" -out "$dst.part" 2>/dev/null \
      && file_mac "$rel" "$dst.part" > "$dst.enc.hmac" && mv "$dst.part" "$dst.enc"; then
      new=$(( new + 1 ))
    else
      rm -f "$dst.part" "$dst.enc.hmac"
      [[ -e "$SRC/$rel" ]] && failed=$(( failed + 1 )) # deleted meanwhile by the bot: nothing to keep
    fi
  done < <(find "$SRC" -type f -printf '%P\0')
  # Deleted by Datick (retention, erasure of a person): marked, then removed with the old archives.
  # .deleted tells the off-site copy what to remove (docker/offsite.sh)
  while IFS= read -r -d '' rel; do
    rel="${rel%.enc}"; f="$FILES/$rel"
    [[ -e "$SRC/$rel" ]] && continue
    [[ -f "$f.gone" ]] || { date +%s > "$f.gone"; continue; }
    at="$(cat "$f.gone")"
    if [[ ! "$at" =~ ^[0-9]+$ ]] || (( $(date +%s) - at > KEEP * 86400 )); then
      rm -f "$f.enc" "$f.enc.hmac" "$f.gone"
      printf '%s\n' "$rel.enc" "$rel.enc.hmac" "$rel.gone" >> "$FILES/.deleted"
    fi
  done < <(find "$FILES" -type f -name '*.enc' -printf '%P\0')
  chown -R "$OWNER" "$FILES"; chmod -R go-rwx "$FILES"
  (( failed == 0 )) || { fail_files "$failed fichiers non sauvegardés (voir docker compose logs backup)"; return 1; }
  status files ok "" "" "\"files\":$total,\"added\":$new,\"size\":$(du -sb "$FILES" | cut -f1)"
  echo "Fichiers : $total sauvegardés, dont $new nouveaux"
}

# restore_files ARCHIVE|all [GUILD] — puts back the files that existed when the archive was made.
# Those already there are never touched. Results: RESTORED, RESTORE_BAD
restore_files() {
  local archive="$1" guild="${2:-}" limit=0 rel f dst d
  RESTORED=0; RESTORE_BAD=0
  [[ -d "$SRC" ]] || { echo "Les pièces jointes ne sont pas visibles du service de sauvegarde : docker compose up -d" >&2; return 1; }
  if [[ "$archive" != all ]]; then
    [[ "$archive" =~ ^ticketbot-([0-9]{8})-([0-9]{2})([0-9]{2})([0-9]{2})\.sql\.gz(\.enc)?$ ]] || { echo "Nom d'archive invalide" >&2; return 1; }
    limit="$(date -d "${BASH_REMATCH[1]} ${BASH_REMATCH[2]}:${BASH_REMATCH[3]}:${BASH_REMATCH[4]}" +%s)" || return 1
  fi
  files_keys || return 1
  own_source
  while IFS= read -r -d '' rel; do
    rel="${rel%.enc}"; f="$FILES/$rel"; dst="$SRC/$rel"
    [[ "$rel" =~ ^[A-Za-z0-9._/-]+$ && "$rel" != *..* ]] || continue
    [[ -z "$guild" || "$rel" == "$guild/"* || "$rel" == "kb/$guild/"* ]] || continue
    [[ -e "$dst" ]] && continue
    # Already deleted when the archive was made: it stays deleted
    [[ -f "$f.gone" ]] && (( $(cat "$f.gone") < limit )) && continue
    if [[ "$(file_mac "$rel" "$f.enc")" != "$(cat "$f.enc.hmac" 2>/dev/null)" ]]; then
      echo "Fichier modifié ou autre clé, ignoré : $rel" >&2; RESTORE_BAD=$(( RESTORE_BAD + 1 )); continue
    fi
    d="$(dirname "$rel")"
    mkdir -p "$SRC/$d"
    if openssl enc -d -aes-256-cbc -pbkdf2 -iter 1 -pass env:FILES_KEY -in "$f.enc" -out "$dst.part" && chmod 600 "$dst.part" && chown "$BOT_UID:$BOT_UID" "$dst.part" && mv "$dst.part" "$dst"; then
      RESTORED=$(( RESTORED + 1 ))
    else rm -f "$dst.part"; RESTORE_BAD=$(( RESTORE_BAD + 1 )); fi
    while [[ "$d" != . ]]; do chmod 700 "$SRC/$d"; chown "$BOT_UID:$BOT_UID" "$SRC/$d"; d="$(dirname "$d")"; done
  done < <(find "$FILES" -type f -name '*.enc' -printf '%P\0' 2>/dev/null)
  echo "Fichiers remis : $RESTORED ; illisibles : $RESTORE_BAD"
  (( RESTORE_BAD == 0 ))
}

# ── Drill: a real restore of the latest archive, next to the live databases ──
# Every database of the archive is rebuilt under its name + _drill, counted, then dropped. The time
# it takes is the one to expect for the databases on the day of a real restore (Instance → Santé).
drop_drill() {
  local d
  for d in $(sql "SELECT schema_name FROM information_schema.schemata WHERE schema_name LIKE 'ticketbot%\\_drill'"); do sql "DROP DATABASE \`$d\`"; done
}
drill() {
  local last start seconds expected found dbs
  last="$(ls -1t /backups/ticketbot-*.sql.gz.enc 2>/dev/null | head -1 || true)"
  fail_drill() { drop_drill || true; status drill error "$last" "$1"; echo "Essai de restauration échoué : $1" >&2; return 1; }
  [[ -n "$last" ]] || { fail_drill "Aucune archive à restaurer"; return 1; }
  drop_drill || { fail_drill "Base injoignable"; return 1; }
  start=$SECONDS
  [[ -f "$last.hmac" && "$(openssl dgst -sha256 -hmac "$BACKUP_KEY" -r "$last" | cut -d' ' -f1)" == "$(cat "$last.hmac")" ]] \
    || { fail_drill "Contrôle d'intégrité (HMAC) en échec : archive modifiée, abîmée ou autre clé"; return 1; }
  # Strings of the dump never hold a raw line break: a line starting with USE or CREATE is a statement
  if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY -in "$last" | gunzip \
    | awk -v out=/tmp/drill-tables '
        /^CREATE DATABASE / || /^USE `/ { if (match($0, /`[^`]+`/)) $0 = substr($0, 1, RSTART + RLENGTH - 2) "_drill" substr($0, RSTART + RLENGTH - 1) }
        /^CREATE TABLE `/ { n++ }
        { print }
        END { print n + 0 > out }' \
    | mariadb -h db -uroot; then
    fail_drill "Import impossible (place sur le disque ? voir docker compose logs backup)"; return 1
  fi
  seconds=$(( SECONDS - start ))
  expected="$(cat /tmp/drill-tables)"
  found="$(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema LIKE 'ticketbot%\\_drill' AND table_type = 'BASE TABLE'")"
  dbs="$(sql "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name LIKE 'ticketbot%\\_drill'")"
  [[ "$expected" -gt 0 && "$found" == "$expected" ]] || { fail_drill "$found tables retrouvées sur $expected"; return 1; }
  drop_drill || { fail_drill "Bases d'essai impossibles à supprimer"; return 1; }
  status drill ok "$last" "" "\"seconds\":$seconds,\"databases\":$dbs,\"tables\":$found"
  echo "Essai réussi : $dbs bases, $found tables restaurées en $seconds s, puis supprimées"
}

# Request file written by the bot: archive=…, guild=…, id=… (one per line, validated above)
handle_requests() {
  local req="$REQUESTS/restore.req"
  [[ -f "$req" ]] || return 0
  local archive="" guild="" id="" k v
  while IFS='=' read -r k v; do
    case "$k" in archive) archive="$v" ;; guild) guild="$v" ;; id) id="$v" ;; esac
  done < "$req"
  rm -f "$req"
  [[ "$id" =~ ^[A-Za-z0-9-]{1,64}$ ]] || id=""
  if ! restore_guild "$archive" "$guild" "$id"; then :; fi
}

dump() {
  local out="/backups/ticketbot-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
  local dbs
  # Called from an `if`: errexit is off here, so every step is checked by hand
  # The copies kept by a restore (_prev) and its temporary database (_restore) are not backed up
  dbs="$(mariadb -h db -uroot -N -e "SHOW DATABASES LIKE 'ticketbot%'" | grep -Ev '_(prev|restore|drill)$' | tr '\n' ' ')" || return 1
  [[ -n "${dbs// /}" ]] || return 1
  if ! mariadb-dump -h db -uroot --single-transaction --routines --events --databases $dbs \
    | gzip \
    | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass env:BACKUP_KEY > "$out.part"; then
    rm -f "$out.part"; return 1
  fi
  openssl dgst -sha256 -hmac "$BACKUP_KEY" -r "$out.part" | cut -d' ' -f1 > "$out.hmac" || { rm -f "$out.part" "$out.hmac"; return 1; }
  mv "$out.part" "$out" || return 1
  chmod 600 "$out" "$out.hmac"; chown "$OWNER" "$out" "$out.hmac"
  find /backups -maxdepth 1 \( -name 'ticketbot-*.sql.gz.enc' -o -name 'ticketbot-*.sql.gz.enc.hmac' \) -mtime +"$KEEP" -delete
  status backup ok "$out" "" "\"every\":$EVERY"
  list_archives
  echo "Sauvegarde chiffrée : $out ($(du -h "$out" | cut -f1))"
}

# Checks the latest archive without writing it in clear anywhere
verify() {
  local last
  last="$(ls -1t /backups/ticketbot-*.sql.gz.enc 2>/dev/null | head -1 || true)"
  if [[ -z "$last" ]]; then status verify error "" "Aucune archive à vérifier"; echo "Aucune archive à vérifier" >&2; return 1; fi
  if [[ ! -f "$last.hmac" ]] || [[ "$(openssl dgst -sha256 -hmac "$BACKUP_KEY" -r "$last" | cut -d' ' -f1)" != "$(cat "$last.hmac")" ]]; then
    status verify error "$last" "Contrôle d'intégrité (HMAC) en échec : archive modifiée, abîmée ou autre clé"; echo "HMAC en échec : $last" >&2; return 1
  fi
  local tail
  if ! tail="$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY -in "$last" | gunzip | tail -c 400)"; then
    status verify error "$last" "Déchiffrement ou décompression impossible"; echo "Déchiffrement impossible : $last" >&2; return 1
  fi
  if ! grep -q 'Dump completed' <<< "$tail"; then
    status verify error "$last" "Archive incomplète : la fin du dump SQL est absente"; echo "Archive incomplète : $last" >&2; return 1
  fi
  # The copies of the files: HMAC of each
  local rel bad=0 count=0
  if [[ -d "$FILES" ]]; then
    files_keys || { status verify error "$last" "Clé de chiffrement des fichiers impossible à calculer"; return 1; }
    while IFS= read -r -d '' rel; do
      count=$(( count + 1 ))
      [[ "$(file_mac "${rel%.enc}" "$FILES/$rel")" == "$(cat "$FILES/$rel.hmac" 2>/dev/null)" ]] || { echo "Fichier modifié ou abîmé : $rel" >&2; bad=$(( bad + 1 )); }
    done < <(find "$FILES" -type f -name '*.enc' -printf '%P\0')
  fi
  (( bad == 0 )) || { status verify error "$last" "$bad fichiers sauvegardés modifiés ou abîmés sur $count"; return 1; }
  status verify ok "$last" "" "\"files\":$count"
  echo "Archive vérifiée : $last, et $count fichiers"
}

# Once a day at most, whatever BACKUP_EVERY
done_today() { [[ -f "$STATUS/$1.json" && "$(date -r "$STATUS/$1.json" +%F)" == "$(date +%F)" ]]; }

backup_then_verify() {
  if ! dump; then status backup error "" "La sauvegarde a échoué (voir docker compose logs backup)"; echo "Sauvegarde échouée" >&2; return 1; fi
  backup_files || true # reported on its own (status files.json)
  case "$VERIFY" in
    daily) done_today verify || verify || true ;;
    weekly) [[ "$(date +%u)" == 7 ]] && { done_today verify || verify || true; } ;;
  esac
  case "$DRILL" in
    monthly) [[ "$(date +%d)" == 01 ]] && { done_today drill || drill || true; } ;;
    weekly) [[ "$(date +%u)" == 7 ]] && { done_today drill || drill || true; } ;;
  esac
  return 0
}

case "${1:-}" in
  now) backup_then_verify; exit $? ;;
  verify) verify; exit $? ;;
  drill) if drill; then exit 0; else exit 1; fi ;;
  restore-files) if restore_files "${2:-}" "${3:-}"; then exit 0; else exit 1; fi ;;
  # Called from an `if` so that every step is checked by hand (errexit would stop on the first one)
  restore-guild) if restore_guild "${2:-}" "${3:-}"; then exit 0; else exit 1; fi ;;
esac

echo "Sauvegarde chiffrée à $TIME ($(date +%Z)) puis toutes les $EVERY h, conservation $KEEP jours, vérification : $VERIFY, essai de restauration : $DRILL"
list_archives
# A new version of this script (git pull) is picked up by itself, once its syntax checks out
SELF_MTIME="$(stat -c %Y "$0")"
next=$(date -d "$(date +%F) $TIME" +%s)
next=$(( next - 86400 ))
while (( next <= $(date +%s) )); do next=$(( next + EVERY * 3600 )); done
while true; do
  if [[ "$(stat -c %Y "$0" 2>/dev/null)" != "$SELF_MTIME" ]] && bash -n "$0" 2>/dev/null; then
    echo "Nouvelle version du script de sauvegarde : rechargement"; exec "$0"
  fi
  # Restore requests from the dashboard are picked up within a few seconds
  handle_requests
  if (( $(date +%s) >= next )); then
    backup_then_verify || true
    while (( next <= $(date +%s) )); do next=$(( next + EVERY * 3600 )); done
  fi
  sleep 5
done
