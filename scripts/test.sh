#!/usr/bin/env bash
#
# Every test: the plain types and formats (unit), then the app in process on a temp folder
# (integration), then the secret filter, the client, the ingester and the nexus extension, then the
# PHP Monolog handler when php and its dependencies are there. scripts/ingest-check.sh runs the
# ingester against a real server.

set -euo pipefail
cd "$(dirname "$0")/.."

echo "== unit"
echoc test --target unit
echo "== integration"
echoc test --target integration
echo "== client/filter"
(cd client/filter && echoc test)
echo "== client"
(cd client && echoc test)
echo "== client/ingest"
(cd client/ingest && echoc test)
echo "== client/nexus"
(cd client/nexus && echoc test)
if command -v php >/dev/null && [ -f client/php/vendor/autoload.php ]; then
    echo "== client/php"
    php client/php/tests/run.php
else
    echo "== client/php skipped (needs php and composer install in client/php)"
fi
