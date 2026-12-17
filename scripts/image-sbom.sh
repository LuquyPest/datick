#!/usr/bin/env bash
# Software bill of materials (SPDX) of an image built with « sbom: true »: read from its
# attestation in the registry and written to a file. Fails if it is missing or looks empty, so
# that a release never goes out without it.
#   scripts/image-sbom.sh ghcr.io/owner/image@sha256:… datick-amd64.spdx.json
set -euo pipefail
IMAGE="${1:?image}"
OUT="${2:?fichier}"

# One platform: { SPDX }; several: { "linux/amd64": { SPDX }, … } (the first one is kept)
docker buildx imagetools inspect "$IMAGE" --format '{{ json .SBOM }}' \
  | jq -e 'if .SPDX then .SPDX else (to_entries[0].value.SPDX) end' > "$OUT"

# The npm dependencies and the Alpine packages must both be there
npm=$(jq '[.packages[].externalRefs[]?.referenceLocator | select(startswith("pkg:npm/"))] | unique | length' "$OUT")
apk=$(jq '[.packages[].externalRefs[]?.referenceLocator | select(startswith("pkg:apk/"))] | unique | length' "$OUT")
echo "$OUT : $npm paquets npm, $apk paquets Alpine"
[ "$npm" -ge 50 ] && [ "$apk" -ge 5 ] || { echo "Inventaire incomplet" >&2; exit 1; }
