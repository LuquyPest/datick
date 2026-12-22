#!/usr/bin/env bash
# Smoke test on a machine without the browser's system libraries (v11): runs it in the official
# Playwright image of the same version as playwright-core, with the dashboard's own node_modules.
#   npm run test:smoke:docker                 every pass
#   SMOKE_RUNS=dark,en npm run test:smoke:docker
#   SMOKE_RUNS=zoom SMOKE_PAGES=analytics,objets npm run test:smoke:docker   some pages, while working on them
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('playwright-core/package.json').version")"
[ -d node_modules ] || npm ci --no-audit --no-fund
npm run build > /dev/null
node tests/server-pages.mjs # the container does not see the code of the server
exec docker run --rm --init --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e SMOKE_RUNS="${SMOKE_RUNS:-}" -e SMOKE_PAGES="${SMOKE_PAGES:-}" \
  -v "$PWD:/w" -w /w "mcr.microsoft.com/playwright:v${VERSION}-noble" \
  sh -c 'npx playwright-core install chromium-headless-shell > /dev/null 2>&1 || true; node tests/smoke.mjs'
