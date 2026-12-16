#!/usr/bin/env bash
#
# Every test: the plain types and formats (unit), then the app in process on a temp folder
# (integration).

set -euo pipefail
cd "$(dirname "$0")/.."

echo "== unit"
echoc test --target unit
echo "== integration"
echoc test --target integration
