#!/usr/bin/env bash
# Disaster recovery test (v12, ROADMAP 4.7): an instance with two spaces and its files is backed up by
# the real service, destroyed (volumes included), rebuilt on an empty project with the same .env, and
# restored with scripts/restore.sh; every table and every file must come back identical.
# Uses the real docker-compose files in a throwaway project: never the one of the machine.
#   npm run test:restore
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
export COMPOSE_PROJECT_NAME="datick-pra-test-$$"
unset COMPOSE_FILE COMPOSE_PROFILES BACKUP_KEY DB_PASSWORD DB_ROOT_PASSWORD REDIS_PASSWORD ENCRYPTION_KEY SESSION_SECRET
cleanup() {
  cd "$WORK" 2>/dev/null || return 0
  docker compose down -v --remove-orphans --timeout 2 >/dev/null 2>&1 || true
  # backups/requests belongs to the bot's user: emptied from a container
  docker run --rm -v "$WORK:/w" mariadb:11 sh -c 'rm -rf /w/backups /w/remote' >/dev/null 2>&1 || true
  cd /; rm -rf "$WORK"
}
trap cleanup EXIT

cp -r "$ROOT/docker" "$ROOT/scripts" "$ROOT/docker-compose.yml" "$ROOT/docker-compose.backup.yml" "$WORK/"
mkdir -p "$WORK/backups"; chmod 700 "$WORK/backups"
cd "$WORK"
key() { openssl rand -hex 32; }
cat > .env <<ENV
COMPOSE_FILE=docker-compose.yml:docker-compose.backup.yml:test.yml
DISCORD_TOKEN=test
DISCORD_CLIENT_ID=1
DISCORD_CLIENT_SECRET=test
DB_ROOT_PASSWORD=$(key)
DB_PASSWORD=$(key)
REDIS_PASSWORD=$(key)
SESSION_SECRET=$(key)
ENCRYPTION_KEY=$(key)
BACKUP_KEY=$(key)
ENV
# The bot's container, with its real settings and volumes, runs the test's scripts instead of the bot
cat > test.yml <<YML
services:
  bot:
    image: node:22-alpine
    build: !reset null
    ports: !reset []
    user: "1000:1000"
    command: ["sleep", "infinity"]
    healthcheck: { disable: true }
    volumes: ["$ROOT:/src:ro"]
YML

PASS=0; FAIL=0
check() { if [[ "$2" == 1 ]]; then PASS=$((PASS + 1)); echo "PASS  $1"; else FAIL=$((FAIL + 1)); echo "FAIL  $1  ${3:-}"; fi; }
yes_if() { if "$@" >/tmp/pra-out-$$ 2>&1; then echo 1; else echo 0; fi; }
out() { tail -c 400 "/tmp/pra-out-$$" | tr '\n' ' '; }
node_bot() { docker compose exec -T bot node "/src/tests/restore/instance.js" "$@"; }
backup() { docker compose run --rm -T backup "$@"; }
up() {
  docker compose up -d --wait db redis >/dev/null 2>&1 || { docker compose logs db | tail -20; exit 1; }
  docker compose up -d --no-deps bot >/dev/null 2>&1
}
quiet() { grep -v '^{"ts"' || true; }

echo "Instance de départ…"
up
# The volume of the image belongs to the bot; here the image is bare Node
docker run --rm -v "${COMPOSE_PROJECT_NAME}_attachments:/a" node:22-alpine chown 1000:1000 /a
node_bot seed | quiet
node_bot fingerprint > before.json
check "instance de départ : deux espaces et leurs fichiers" "$(jq -r 'if (.files | length) >= 5 and (.tables | length) > 200 then 1 else 0 end' before.json)" "$(jq -c '[(.files|length),(.tables|length)]' before.json)"

echo "Sauvegarde…"
check "sauvegarde des bases et des fichiers" "$(yes_if backup now)" "$(out)"
ARCHIVE="$(ls backups/ticketbot-*.sql.gz.enc | head -1)"
check "fichiers : tous copiés, chiffrés, état écrit" "$(jq -r --argjson n "$(jq '.files|length' before.json)" 'if .ok and .files == $n and .added == $n then 1 else 0 end' backups/status/files.json)" "$(cat backups/status/files.json)"
check "fichiers : rien de lisible dans la copie" "$(grep -rqs 'CONTENU-TEMOIN' backups/files && echo 0 || echo 1)"
check "seconde sauvegarde : aucun fichier copié deux fois" "$(yes_if backup now)" "$(out)"
check "  (0 nouveau)" "$(jq -r 'if .added == 0 then 1 else 0 end' backups/status/files.json)" "$(cat backups/status/files.json)"
check "vérification de l'archive et des fichiers" "$(yes_if backup verify)" "$(out)"
check "essai de restauration chronométré, bases d'essai supprimées" "$(yes_if backup drill)" "$(out)"
check "  (état écrit, rien ne reste)" "$([[ "$(jq -r '.ok and .tables > 200 and .databases == 3' backups/status/drill.json)" == true && "$(node_bot databases)" != *drill* ]] && echo 1 || echo 0)" "$(cat backups/status/drill.json)"
node_bot fingerprint > after-drill.json
check "l'essai n'a rien changé aux vraies bases" "$(cmp -s before.json after-drill.json && echo 1 || echo 0)"

echo "Vie de l'instance après la sauvegarde…"
sleep 1
node_bot change | quiet
backup now >/dev/null 2>&1

echo "Perte du serveur : conteneurs et volumes détruits…"
docker compose down -v --timeout 2 >/dev/null 2>&1
check "plus aucun volume de l'instance" "$([[ -z "$(docker volume ls -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME")" ]] && echo 1 || echo 0)"
T0=$SECONDS
root_dbs() { docker compose exec -T db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N -e "SHOW DATABASES"' | tr '\n' ' '; }

# A damaged archive is refused before anything is touched
cp "$ARCHIVE" backups/ticketbot-20200101-000000.sql.gz.enc; cp "$ARCHIVE.hmac" backups/ticketbot-20200101-000000.sql.gz.enc.hmac
printf 'x' | dd of=backups/ticketbot-20200101-000000.sql.gz.enc bs=1 seek=100 conv=notrunc 2>/dev/null
check "archive modifiée : refusée, rien n'est restauré" "$([[ "$(yes_if bash -c 'echo oui | scripts/restore.sh backups/ticketbot-20200101-000000.sql.gz.enc')" == 0 && "$(root_dbs)" == *ticketbot_global* && "$(root_dbs)" != *guild* ]] && echo 1 || echo 0)" "$(out)"
rm -f backups/ticketbot-20200101-*

echo "Restauration sur une machine vide (aucun conteneur du bot, une seule commande)…"
check "scripts/restore.sh" "$(yes_if bash -c "echo oui | scripts/restore.sh $ARCHIVE")" "$(out)"
echo "  serveur remonté et restauré en $((SECONDS - T0)) s"
node_bot fingerprint > after.json
check "toutes les tables sont identiques" "$([[ "$(jq -cS .tables before.json)" == "$(jq -cS .tables after.json)" ]] && echo 1 || echo 0)" "$(diff <(jq -S .tables before.json) <(jq -S .tables after.json) | head -5 | tr '\n' ' ')"
check "les fichiers de ce jour-là sont identiques, y compris celui supprimé depuis" "$([[ "$(jq -cS .files before.json)" == "$(jq -cS '.files | del(.[$x])' --arg x "$(jq -r '.files|keys[]|select(test("apres"))' after.json)" after.json)" ]] && echo 1 || echo 0)" "$(diff <(jq -S .files before.json) <(jq -S .files after.json) | tr '\n' ' ')"
check "l'application repart : secrets lisibles, migrations, journal intact, écriture possible" "$(yes_if node_bot verify)" "$(out)"

echo "Un seul espace…"
node_bot change >/dev/null 2>&1
node_bot fingerprint > mid.json
check "restauration d'un seul espace" "$(yes_if backup restore-guild "$(basename "$ARCHIVE")" 123456789012345678)" "$(out)"
node_bot fingerprint > one.json
pick() { jq -cS --arg g "$1" '.tables | with_entries(select(.key | startswith($g)))' "$2"; }
A=ticketbot_guild_123456789012345678. B=ticketbot_guild_223456789012345678.
check "  cet espace est revenu, l'autre n'a pas bougé" "$([[ "$(pick $A before.json)" == "$(pick $A one.json)" && "$(pick $B mid.json)" == "$(pick $B one.json)" ]] && echo 1 || echo 0)"
check "  sa pièce jointe supprimée est revenue" "$(jq -r --slurpfile b before.json 'if ($b[0].files | to_entries | map(select(.key | startswith("123456789012345678/")))) - (.files | to_entries) == [] then 1 else 0 end' one.json)" "$(jq -c '.files|keys' one.json)"

echo "Copie hors du serveur (rclone, dossier local)…"
mkdir remote
offsite() { docker run --rm --entrypoint "$1" -e BACKUP_REMOTE=/remote -v "$WORK/docker/offsite.sh:/offsite.sh:ro" -v "$WORK/backups:/backups" -v "$WORK/remote:/remote" rclone/rclone:1.71 "${@:2}"; }
in_remote() { docker run --rm -v "$WORK/remote:/r" mariadb:11 sh -c "$1"; }
check "copie distante : archives et fichiers" "$([[ "$(yes_if offsite /offsite.sh now)" == 1 && "$(in_remote 'find /r/files -name "*.enc" | wc -l')" -ge 5 && "$(in_remote 'ls /r/*.hmac | wc -l')" -ge 1 ]] && echo 1 || echo 0)" "$(out)"

echo "Copies des fichiers…"
F="$(cd backups/files && find . -name '*.enc' | sed 's#^\./##; s#\.enc$##' | grep '^223' | head -1)"
docker compose exec -T bot rm "/app/data/attachments/$F"
backup now >/dev/null 2>&1
docker run --rm -v "$WORK/backups:/b" mariadb:11 sh -c "grep -q . '/b/files/$F.gone' && echo 1000 > '/b/files/$F.gone'"
backup now >/dev/null 2>&1
LEFT="$(docker run --rm -v "$WORK/backups:/b" mariadb:11 sh -c "ls /b/files/$F* 2>/dev/null; cat /b/files/.deleted")"
check "fichier supprimé par Datick : copie retirée après le délai, et annoncée à la copie distante" "$([[ "$LEFT" == *"$F.enc"* && "$LEFT" != */b/files/* ]] && echo 1 || echo 0)" "$LEFT"
offsite /offsite.sh purge >/dev/null 2>&1 || true
check "  la copie distante le retire aussi, et garde les autres" "$([[ -z "$(in_remote "ls /r/files/$F* 2>/dev/null")" && "$(in_remote 'find /r/files -name "*.enc" | wc -l')" -ge 4 ]] && echo 1 || echo 0)" "$(in_remote 'find /r/files')"
F="$(cd backups/files && find . -name '*.enc' | sed 's#^\./##' | head -1)"
docker run --rm -v "$WORK/backups:/b" mariadb:11 sh -c "printf x >> '/b/files/$F'"
check "copie d'un fichier abîmée : signalée par la vérification" "$([[ "$(yes_if backup verify)" == 0 && "$(jq -r .message backups/status/verify.json)" == *"1 fichiers"* ]] && echo 1 || echo 0)" "$(cat backups/status/verify.json)"
docker compose exec -T bot sh -c 'rm -rf /app/data/attachments/*'
COPIES="$(docker run --rm -v "$WORK/backups:/b" mariadb:11 sh -c 'find /b/files -name "*.enc" | wc -l; find /b/files -name "*.gone" | wc -l')"
backup now >/dev/null 2>&1
check "volume des pièces jointes vidé : signalé, aucune copie marquée comme supprimée" "$([[ "$(jq -r .ok backups/status/files.json)" == false && "$COPIES" == "$(docker run --rm -v "$WORK/backups:/b" mariadb:11 sh -c 'find /b/files -name "*.enc" | wc -l; find /b/files -name "*.gone" | wc -l')" ]] && echo 1 || echo 0)" "$(cat backups/status/files.json)"

rm -f "/tmp/pra-out-$$"
echo "$PASS passed, $FAIL failed"
[[ "$FAIL" == 0 ]]
