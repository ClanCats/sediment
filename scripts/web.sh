#!/bin/sh
# builds the web UI into web/dist and writes src/Web/Assets.eco, which embeds it in the binary;
# build sediment again afterwards (echoc build)
set -e
cd "$(dirname "$0")/../web"
[ -d node_modules ] || npm install --no-audit --no-fund
npm run build
