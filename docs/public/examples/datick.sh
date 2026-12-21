#!/usr/bin/env bash
# Datick API v3 with cURL: open a ticket, add an internal note, list the open tickets.
# Needs bash, curl 7.55 or newer, and jq.
#
#   export DATICK_URL=https://tickets.example.com
#   export DATICK_KEY=tb_...            # permissions: create_tickets, reply_tickets, read_tickets
#   ./datick.sh open client@example.com "Order 1287" "It has not arrived." order-1287
#   ./datick.sh note 42 "The carrier confirms a delivery tomorrow."
#   ./datick.sh list
#
# The last argument of « open » is the Idempotency-Key: the same key within 24 hours gives back the
# same ticket instead of a second one. Without it, a new one is drawn at each run.
set -euo pipefail
: "${DATICK_URL:?set DATICK_URL}" "${DATICK_KEY:?set DATICK_KEY}"
API="${DATICK_URL%/}/api/v3"
ANSWER="$(mktemp)"; trap 'rm -f "$ANSWER"' EXIT

# call METHOD PATH [JSON] [curl options]: prints the answer, or the error on stderr and stops.
# The key goes through a file descriptor: on the command line, every user of the machine could read it.
call() {
  local method="$1" path="$2" body="${3:-}" status
  shift $(( $# < 3 ? $# : 3 ))
  # To a file: on stdout, curl would leave the answers of the failed tries before the good one
  status="$(curl -sS -X "$method" "$API$path" --max-time 30 -o "$ANSWER" -w '%{http_code}' \
    -H @<(printf 'Authorization: Bearer %s\n' "$DATICK_KEY") \
    ${body:+-H 'Content-Type: application/json' --data-binary "$body"} "$@")" || { echo "Datick did not answer" >&2; return 1; }
  if [[ "$status" != 2* ]]; then
    echo "Datick answered $status: $(jq -r '.error? // .' "$ANSWER" 2>/dev/null || cat "$ANSWER")" >&2
    return 1
  fi
  cat "$ANSWER"
}
# Safe to send again: curl waits 1, 2, 4… seconds, or what the server asks (Retry-After)
RETRY=(--retry 5 --retry-connrefused)

case "${1:-}" in
  open)
    [ $# -ge 4 ] || { echo "usage: $0 open EMAIL SUBJECT MESSAGE [IDEMPOTENCY_KEY]" >&2; exit 2; }
    key="${5:-$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')}"
    body="$(jq -n --arg email "$2" --arg subject "$3" --arg message "$4" '{requester: {email: $email}, subject: $subject, message: $message}')"
    answer="$(call POST /tickets "$body" "${RETRY[@]}" -H "Idempotency-Key: $key")"
    jq -r .id <<<"$answer"
    ;;
  note)
    [ $# -eq 3 ] || { echo "usage: $0 note TICKET MESSAGE" >&2; exit 2; }
    # Not sent again by itself: a note has no Idempotency-Key, a second try could write it twice
    answer="$(call POST "/tickets/$2/notes" "$(jq -n --arg message "$3" '{message: $message}')")"
    jq -r .note_id <<<"$answer"
    ;;
  list)
    cursor=""
    while :; do
      page="$(call GET "/tickets?status=open&limit=100${cursor:+&cursor=$cursor}" "" "${RETRY[@]}")"
      jq -r '.data[] | [.id, .priority, .owner.tag, .subject // ""] | @tsv' <<<"$page"
      cursor="$(jq -r '.next_cursor // ""' <<<"$page")"
      [ -n "$cursor" ] || break
    done
    ;;
  *) echo "usage: $0 open|note|list" >&2; exit 2 ;;
esac
