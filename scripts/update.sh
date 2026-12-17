#!/bin/sh
#
# Updates a sediment that install.sh put on this server to the newest release (or the one named),
# and checks that it answers. install.sh installs this as /usr/local/bin/sediment-update.
#
#   sudo sediment-update              # to the newest release, if there is a newer one
#   sudo sediment-update --check      # only say whether there is one
#   sudo sediment-update --version v0.2.0 --backup
#   sudo sediment-update --rollback   # back to the binary the last update replaced
#   sudo sediment-update --archive sediment-linux-amd64.tar.gz   # a downloaded release, offline
#
# An update keeps the binary it replaces as /usr/local/bin/sediment.prev. When the new one does not
# answer on /v1/health within 60s, it is put back and the update exits 1. The catalog's schema
# only moves forward (docs/guide/upgrades.md): a new binary that started and migrated it may
# leave a catalog the old one cannot read. --backup takes a `sediment backup` first, into
# /var/backups/sediment/pre-update-*, for exactly that; it copies the whole archive, so it is off
# by default.
#
# Environment: SEDIMENT_REPO (owner/name, default ClanCats/sediment).

set -eu

REPO=${SEDIMENT_REPO:-ClanCats/sediment}
WANT=latest
ARCHIVE=
FORCE=0
CHECK=0
BACKUP=0
ROLLBACK=0

BIN=/usr/local/bin
SHARE=/usr/local/share/sediment
ETC=/etc/sediment

say() { printf '==> %s\n' "$*"; }
die() { printf 'sediment-update: %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
Updates sediment to the newest release (or the one named) and checks that it answers.

  sediment-update [--version vX.Y.Z] [--force] [--backup]
  sediment-update --check
  sediment-update --rollback

  --version   the release to move to (default: the newest)
  --force     reinstall even when it is already that version
  --backup    take a `sediment backup` before the update
  --check     only say whether there is a newer release
  --rollback  put back the binary the last update replaced
  --archive   update from a downloaded sediment-linux-<arch>.tar.gz
EOF
    exit "${1:-0}"
}

while [ $# -gt 0 ]; do
    case $1 in
        --version) [ $# -ge 2 ] || die "--version needs a value"; WANT=$2; shift ;;
        --version=*) WANT=${1#*=} ;;
        --archive) [ $# -ge 2 ] || die "--archive needs a file"; ARCHIVE=$2; shift ;;
        --archive=*) ARCHIVE=${1#*=} ;;
        --force) FORCE=1 ;;
        --check) CHECK=1 ;;
        --backup) BACKUP=1 ;;
        --rollback) ROLLBACK=1 ;;
        -h|--help) usage 0 ;;
        *) die "unknown option $1 (--help lists them)" ;;
    esac
    shift
done

[ "$(id -u)" = 0 ] || [ "$CHECK" = 1 ] || die "run it as root (sudo sediment-update)"
command -v curl >/dev/null 2>&1 || die "needs curl"
[ -x "$BIN/sediment" ] || die "no $BIN/sediment; install it first (install.sh)"

CURRENT=$(cat "$SHARE/VERSION" 2>/dev/null || echo unknown)

case $(uname -m) in
    x86_64|amd64) ARCH=amd64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) die "no release for $(uname -m)" ;;
esac

SYSTEMD=0
if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1 \
    && systemctl cat sediment >/dev/null 2>&1; then
    SYSTEMD=1
fi

listen=$(sed -n 's/^NEXUS_LISTEN=//p' "$ETC/sediment.env" 2>/dev/null | tail -n 1)
listen=${listen:-127.0.0.1:3290}
host=${listen%:*}
port=${listen##*:}
case $host in ''|0.0.0.0|'[::]'|'::') host=127.0.0.1 ;; esac
HEALTH="http://$host:$port/v1/health"

wait_healthy() {
    i=0
    while [ $i -lt 60 ]; do
        if curl -fsS -o /dev/null "$HEALTH" 2>/dev/null; then return 0; fi
        sleep 1
        i=$((i + 1))
    done
    return 1
}

restart() {
    if [ "$SYSTEMD" = 1 ]; then
        systemctl restart sediment
    else
        say "no systemd unit for sediment: restart it yourself"
        return 0
    fi
}

# puts sediment.prev (and its version) back in place of the running binary
put_back() {
    [ -x "$BIN/sediment.prev" ] || die "there is no $BIN/sediment.prev to go back to"
    mv -f "$BIN/sediment.prev" "$BIN/sediment"
    if [ -f "$SHARE/VERSION.prev" ]; then mv -f "$SHARE/VERSION.prev" "$SHARE/VERSION"; fi
}

if [ "$ROLLBACK" = 1 ]; then
    put_back
    say "back to sediment $(cat "$SHARE/VERSION" 2>/dev/null || echo '(unknown version)')"
    restart
    if [ "$SYSTEMD" = 1 ]; then
        wait_healthy || die "it does not answer on $HEALTH either (journalctl -u sediment); a backup may be needed (docs/guide/backups.md)"
        say "it answers on $HEALTH"
    fi
    exit 0
fi

# ---------------------------------------------------------------------------------------------
# which release, downloaded and checked (or the archive given)

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT INT TERM
TARBALL="sediment-linux-$ARCH.tar.gz"

if [ -n "$ARCHIVE" ]; then
    [ -f "$ARCHIVE" ] || die "no file $ARCHIVE"
    cp "$ARCHIVE" "$TMP/$TARBALL"
    tar -xzf "$TMP/$TARBALL" -C "$TMP" || die "could not unpack $ARCHIVE"
    TARGET=$(cat "$TMP/sediment/VERSION" 2>/dev/null || echo unknown)
else
    if [ "$WANT" = latest ]; then
        # the redirect of /releases/latest names the tag; no API, no rate limit
        url=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest") \
            || die "could not reach github.com/$REPO"
        TARGET=${url##*/}
        case $TARGET in v*) ;; *) die "github.com/$REPO has no release yet" ;; esac
    else
        case $WANT in v*) TARGET=$WANT ;; *) TARGET=v$WANT ;; esac
    fi
fi

if [ "$CHECK" = 1 ]; then
    if [ "$TARGET" = "$CURRENT" ]; then echo "sediment $CURRENT is current"; else echo "sediment $CURRENT is installed; $TARGET is out"; fi
    exit 0
fi

if [ "$TARGET" = "$CURRENT" ] && [ "$FORCE" = 0 ]; then
    say "sediment $CURRENT is already current"
    exit 0
fi

say "updating sediment $CURRENT to $TARGET"

if [ -z "$ARCHIVE" ]; then
    BASE="https://github.com/$REPO/releases/download/$TARGET"
    curl -fsSL --retry 3 -o "$TMP/$TARBALL" "$BASE/$TARBALL" || die "could not download $BASE/$TARBALL"
    curl -fsSL --retry 3 -o "$TMP/SHA256SUMS" "$BASE/SHA256SUMS" || die "could not download $BASE/SHA256SUMS"
    (cd "$TMP" && grep " $TARBALL\$" SHA256SUMS | sha256sum -c - >/dev/null 2>&1) \
        || die "$TARBALL does not match SHA256SUMS; nothing changed"
    tar -xzf "$TMP/$TARBALL" -C "$TMP" || die "could not unpack $TARBALL"
fi
[ -f "$TMP/sediment/install.sh" ] || die "$TARBALL holds no install.sh"

# ---------------------------------------------------------------------------------------------
# a backup first, when asked

if [ "$BACKUP" = 1 ]; then
    dir="/var/backups/sediment/pre-update-$CURRENT-$(date -u +%Y-%m-%dT%H%M%SZ)"
    install -d -m 0750 -o sediment -g sediment /var/backups/sediment
    say "backing up into $dir"
    runuser -u sediment -- sh -c 'set -a; . "$1"; set +a; exec "$2" backup "$3"' sh \
        "$ETC/sediment.env" "$BIN/sediment" "$dir" \
        || die "the backup is not complete (see above); nothing changed"
fi

# ---------------------------------------------------------------------------------------------
# the new release's own installer does the rest (libraries, binary, unit, restart, health)

cp -f "$BIN/sediment" "$BIN/sediment.prev"
cp -f "$SHARE/VERSION" "$SHARE/VERSION.prev" 2>/dev/null || true

args="--archive $TMP/$TARBALL"
[ "$SYSTEMD" = 1 ] || args="$args --no-systemd"
[ -f /etc/systemd/system/sediment-backup.timer ] && args="$args --with-backups"

# shellcheck disable=SC2086
if SEDIMENT_REPO=$REPO sh "$TMP/sediment/install.sh" $args; then
    say "sediment $TARGET is running; the previous binary is $BIN/sediment.prev (sediment-update --rollback)"
    exit 0
fi

printf '\n' >&2
say "the update failed; putting sediment $CURRENT back"
put_back
restart
if [ "$SYSTEMD" = 1 ] && wait_healthy; then
    die "sediment $CURRENT is running again; $TARGET did not start (journalctl -u sediment)"
fi
die "sediment $CURRENT does not answer either (journalctl -u sediment); docs/guide/backups.md"
