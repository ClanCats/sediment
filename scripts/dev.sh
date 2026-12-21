#!/usr/bin/env bash
#
# Local development: builds sediment with the debug console (target sediment-dev, at
# /__nexus/ for admins), runs it on var/ (port 3290) and the web UI with hot reload (vite, proxying
# to it). The first run makes an admin and an ingest token for service `dev` and
# keeps them in var/dev.env. Ctrl-C stops both.
#
#   scripts/dev.sh            # server and UI
#   scripts/dev.sh --no-web   # server only
#
# SEDIMENT_DATA, PORT, SEDIMENT_FLUSH_AGE and NEXUS_DEBUG_ENABLED override the defaults.

set -euo pipefail
cd "$(dirname "$0")/.."

WEB=1
[ "${1:-}" = "--no-web" ] && WEB=0

export SEDIMENT_DATA=${SEDIMENT_DATA:-var}
export SEDIMENT_FLUSH_AGE=${SEDIMENT_FLUSH_AGE:-200ms}   # stored events are searchable at once
export NEXUS_DEBUG_ENABLED=${NEXUS_DEBUG_ENABLED:-true}   # the console at /__nexus/
PORT=${PORT:-3290}
URL=http://127.0.0.1:$PORT
S=./ecobuild/sediment-dev
ENV=$SEDIMENT_DATA/dev.env

echo "== build"
echoc build --define SEDIMENT_DEV --target sediment-dev

if [ ! -f "$ENV" ]; then
    echo "== first run: admin and ingest token"
    mkdir -p "$SEDIMENT_DATA"
    $S user:create --email dev@example.test --password devpassword --admin >/dev/null
    TOKEN=$($S token:create --service dev --name dev | tail -1)
    printf 'DEV_EMAIL=dev@example.test\nDEV_PASSWORD=devpassword\nTOKEN=%s\n' "$TOKEN" >"$ENV"
fi
# shellcheck disable=SC1090
source "$ENV"

PIDS=()
cleanup() {
    for p in "${PIDS[@]}"; do kill -TERM "$p" 2>/dev/null || true; done
    wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

NEXUS_LISTEN=127.0.0.1:$PORT $S serve & PIDS+=($!)
for _ in $(seq 50); do curl -s -o /dev/null "$URL" && break; sleep 0.1; done

if [ "$WEB" = 1 ]; then
    [ -d web/node_modules ] || (cd web && npm install --no-audit --no-fund)
    (cd web && SEDIMENT_URL=$URL exec npm run dev) & PIDS+=($!)
fi

cat <<EOF

  server   $URL   (built UI, API, /mcp)
$([ "$WEB" = 1 ] && echo "  web      http://localhost:5173   (hot reload)")
  login    $DEV_EMAIL / $DEV_PASSWORD
  token    $TOKEN   (service dev, in $ENV)

  curl -X POST $URL/v1/ingest -H "Authorization: Bearer \$TOKEN" \\
    -d '{"producer":"dev","batch":1,"events":[{"level":"info","msg":"hello"}]}'

EOF

wait "${PIDS[0]}"   # until the server stops (bash 3.2 has no wait -n)
