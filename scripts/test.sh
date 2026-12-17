#!/usr/bin/env bash
#
# Every test: the plain types and formats (unit), then the app in process on a temp folder
# (integration), then the secret filter, the client, the ingester and the nexus extension, then the
# PHP Monolog handler when php and its dependencies are there. With --all, also the end-to-end
# checks against a real server: the client, the ingester and Monolog (2 and 3).
#
#   scripts/test.sh [--all]

set -euo pipefail
cd "$(dirname "$0")/.."
all=0
[ "${1:-}" = "--all" ] && all=1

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
    echo "== client/php (Monolog 3)"
    php client/php/tests/run.php
    if [ -d client/php/.monolog2 ] || [ $all = 1 ]; then
        echo "== client/php (Monolog 2)"
        scripts/monolog2-check.sh
    fi
else
    echo "== client/php skipped (needs php, git submodule update --init and composer install in client/php)"
fi
[ $all = 1 ] || exit 0
echo "== client-check"
scripts/client-check.sh
echo "== ingest-check"
scripts/ingest-check.sh
echo "== monolog-check"
scripts/monolog-check.sh
