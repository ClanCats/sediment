#!/usr/bin/env bash
#
# Nightly backup for sediment: `sediment backup` into a folder named by the date under
# $BACKUPS, then removes all but the newest $KEEP of them. Run by sediment-backup.service; the
# environment file gives SEDIMENT_DATA like the server's.
#
#   BACKUPS=/var/backups/sediment KEEP=7 sediment-backup.sh

set -euo pipefail

BACKUPS=${BACKUPS:-/var/backups/sediment}
KEEP=${KEEP:-7}
SEDIMENT=${SEDIMENT:-/usr/local/bin/sediment}

mkdir -p "$BACKUPS"
dir="$BACKUPS/$(date -u +%Y-%m-%dT%H%M%SZ)"
if ! "$SEDIMENT" backup "$dir"; then
    # an incomplete backup is kept for a look, never counted as one of the good ones
    mv "$dir" "$dir.incomplete" 2>/dev/null || true
    exit 1
fi
# the newest $KEEP good ones stay (names sort by date)
ls -1d "$BACKUPS"/*Z 2>/dev/null | sort | head -n -"$KEEP" | while read -r old; do
    rm -rf -- "$old"
done
