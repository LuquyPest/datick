#!/usr/bin/env bash
# Starts a throwaway n8n with the two example workflows of docs/public/examples, imported as a reader
# would and switched on, with the credentials they ask for.
#   DATICK_KEY=… DATICK_WEBHOOK_SECRET=… n8n-server.sh <container name> <port> <datick url>
# About 2 GB of image: only run on request (N8N=1 npm run test:integration).
set -euo pipefail
NAME="$1"; PORT="$2"; URL="$3"
DIR="$(mktemp -d)"; trap 'rm -rf "$DIR"' EXIT
SRC="$(cd "$(dirname "$0")/../../docs/public/examples" && pwd)"
mkdir "$DIR/workflows"
for f in "$SRC"/n8n-*.json; do sed "s#https://tickets.example.com#$URL#g" "$f" > "$DIR/workflows/$(basename "$f")"; done
jq -n --arg key "$DATICK_KEY" --arg secret "$DATICK_WEBHOOK_SECRET" '[
  {id: "datick-api", name: "Datick API key", type: "httpHeaderAuth", data: {name: "Authorization", value: ("Bearer " + $key)}},
  {id: "datick-webhook-secret", name: "Datick webhook secret", type: "crypto", data: {hmacSecret: $secret}}]' > "$DIR/credentials.json"
chmod -R a+rX "$DIR"
docker run -d --name "$NAME" --network host -e N8N_PORT="$PORT" -e N8N_LISTEN_ADDRESS=127.0.0.1 -e N8N_DIAGNOSTICS_ENABLED=false \
  -e N8N_VERSION_NOTIFICATIONS_ENABLED=false -e N8N_RUNNERS_BROKER_PORT="$((PORT + 1))" -v "$DIR:/examples:ro" n8nio/n8n:latest >/dev/null
answers() { # PATH: waits for a 200
  for _ in $(seq 1 90); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT$1")" = 200 ] && return 0
    [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" = true ] || break
    sleep 1
  done
  echo "n8n ne répond pas sur $1 :" >&2; docker logs --tail 40 "$NAME" >&2; return 1
}
# n8n draws its encryption key at its first start: the credentials are imported after it, and the
# workflows switched on from the command line run from the next start
answers /healthz/readiness
for c in "import:credentials --input=/examples/credentials.json" "import:workflow --separate --input=/examples/workflows" \
         "publish:workflow --id=datickOpenTicket" "publish:workflow --id=datickWebhook"; do
  # shellcheck disable=SC2086
  docker exec "$NAME" n8n $c >"$DIR/log" 2>&1 || { echo "n8n $c" >&2; tail -20 "$DIR/log" >&2; exit 1; }
done
docker restart "$NAME" >/dev/null
answers /form/datick-open-ticket
