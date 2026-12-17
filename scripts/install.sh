#!/bin/sh
#
# Installs sediment from a GitHub release on a Linux server (glibc, amd64 or arm64), as a systemd
# service. Run it as root; running it again reinstalls and keeps the settings and the data.
#
#   curl -fsSL https://raw.githubusercontent.com/ClanCats/sediment/master/scripts/install.sh | sudo sh
#   curl -fsSL .../install.sh | sudo sh -s -- --url https://logs.example.com --with-backups
#
# Options:
#   --version vX.Y.Z   the release to install (default: the newest)
#   --url URL          the public origin a TLS proxy serves sediment on (NEXUS_APP_URL); only
#                      used when /etc/sediment/sediment.env is written for the first time
#   --with-backups     also install the nightly backup timer (/var/backups/sediment, newest 7)
#   --no-start         install, but do not enable or (re)start the service
#   --no-systemd       no systemd unit at all (containers, other init systems)
#   --archive FILE     install from a downloaded sediment-linux-<arch>.tar.gz instead
#
# Environment: SEDIMENT_REPO (owner/name, default ClanCats/sediment), SEDIMENT_VERSION.
#
# What goes where: /usr/local/bin/sediment (+ sediment-update), /etc/sediment/sediment.env,
# /var/lib/sediment (the data), /etc/systemd/system/sediment.service, /usr/local/share/sediment
# (the version and the shipped deploy files). docs/guide/installation.md has the rest.

set -eu

REPO=${SEDIMENT_REPO:-ClanCats/sediment}
VERSION=${SEDIMENT_VERSION:-latest}
ARCHIVE=
APP_URL=
START=1
SYSTEMD=auto
BACKUPS=0

BIN=/usr/local/bin
SHARE=/usr/local/share/sediment
ETC=/etc/sediment
DATA=/var/lib/sediment
UNITS=/etc/systemd/system

say() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'sediment install: %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
Installs sediment from a GitHub release, as a systemd service.

  install.sh [--version vX.Y.Z] [--url https://logs.example.com] [--with-backups]
             [--no-start] [--no-systemd] [--archive sediment-linux-<arch>.tar.gz]

  --version      the release to install (default: the newest)
  --url          NEXUS_APP_URL, when sediment.env is written for the first time
  --with-backups also install the nightly backup timer
  --no-start     do not enable or (re)start the service
  --no-systemd   no systemd unit (containers, other init systems)
  --archive      install from a downloaded release tarball
EOF
    exit "${1:-0}"
}

while [ $# -gt 0 ]; do
    case $1 in
        --version) [ $# -ge 2 ] || die "--version needs a value"; VERSION=$2; shift ;;
        --version=*) VERSION=${1#*=} ;;
        --url) [ $# -ge 2 ] || die "--url needs a value"; APP_URL=$2; shift ;;
        --url=*) APP_URL=${1#*=} ;;
        --archive) [ $# -ge 2 ] || die "--archive needs a file"; ARCHIVE=$2; shift ;;
        --archive=*) ARCHIVE=${1#*=} ;;
        --with-backups) BACKUPS=1 ;;
        --no-start) START=0 ;;
        --no-systemd) SYSTEMD=0 ;;
        -h|--help) usage 0 ;;
        *) die "unknown option $1 (--help lists them)" ;;
    esac
    shift
done

# ---------------------------------------------------------------------------------------------
# where we are

[ "$(id -u)" = 0 ] || die "run it as root (sudo sh install.sh)"
[ "$(uname -s)" = Linux ] || die "the releases are Linux binaries; on $(uname -s), build from source (echoc build)"

case $(uname -m) in
    x86_64|amd64) ARCH=amd64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) die "no release for $(uname -m); build from source (echoc build)" ;;
esac

if ldd --version 2>&1 | grep -qi musl; then
    die "the releases need glibc (Debian, Ubuntu, Fedora, RHEL...); on musl, build from source"
fi

if [ "$SYSTEMD" = auto ]; then
    if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then SYSTEMD=1; else SYSTEMD=0; fi
fi

PKG=
if command -v apt-get >/dev/null 2>&1; then PKG=apt
elif command -v dnf >/dev/null 2>&1; then PKG=dnf
elif command -v yum >/dev/null 2>&1; then PKG=yum
fi

APT_UPDATED=0
apt_update() {
    if [ "$APT_UPDATED" = 0 ]; then apt-get update -qq >/dev/null; APT_UPDATED=1; fi
}
pkg_install() {
    case $PKG in
        apt)
            apt_update
            DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "$@" >/dev/null ;;
        dnf|yum) "$PKG" install -y -q "$@" >/dev/null ;;
        *) return 1 ;;
    esac
}

# the first of the apt packages that exists (libcurl4t64 on newer Ubuntu, libcurl4 elsewhere)
apt_pick() {
    apt_update
    for p in "$@"; do
        if apt-cache show "$p" >/dev/null 2>&1; then printf '%s' "$p"; return 0; fi
    done
    return 1
}

need_curl() {
    if command -v curl >/dev/null 2>&1 && { [ -s /etc/ssl/certs/ca-certificates.crt ] || [ -s /etc/pki/tls/certs/ca-bundle.crt ]; }; then
        return 0
    fi
    say "installing curl and ca-certificates"
    pkg_install curl ca-certificates || command -v curl >/dev/null 2>&1 || die "needs curl; install it and run this again"
}

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT INT TERM

# ---------------------------------------------------------------------------------------------
# the release

TARBALL="sediment-linux-$ARCH.tar.gz"

if [ -n "$ARCHIVE" ]; then
    [ -f "$ARCHIVE" ] || die "no file $ARCHIVE"
    cp "$ARCHIVE" "$TMP/$TARBALL"
else
    need_curl
    case $VERSION in
        latest) BASE="https://github.com/$REPO/releases/latest/download" ;;
        v*) BASE="https://github.com/$REPO/releases/download/$VERSION" ;;
        *) BASE="https://github.com/$REPO/releases/download/v$VERSION" ;;
    esac
    say "downloading $TARBALL ($VERSION) from github.com/$REPO"
    curl -fsSL --retry 3 -o "$TMP/$TARBALL" "$BASE/$TARBALL" || die "could not download $BASE/$TARBALL"
    curl -fsSL --retry 3 -o "$TMP/SHA256SUMS" "$BASE/SHA256SUMS" || die "could not download $BASE/SHA256SUMS"
    (cd "$TMP" && grep " $TARBALL\$" SHA256SUMS | sha256sum -c - >/dev/null 2>&1) \
        || die "$TARBALL does not match SHA256SUMS; nothing was installed"
fi

tar -xzf "$TMP/$TARBALL" -C "$TMP" || die "could not unpack $TARBALL"
SRC="$TMP/sediment"
[ -x "$SRC/sediment" ] || die "$TARBALL holds no sediment binary"
NEW=$(cat "$SRC/VERSION" 2>/dev/null || echo unknown)
OLD=$(cat "$SHARE/VERSION" 2>/dev/null || true)

if [ -n "$OLD" ]; then say "sediment $OLD is installed; installing $NEW"; else say "installing sediment $NEW"; fi

# ---------------------------------------------------------------------------------------------
# the libraries it links (libzstd, zlib, libsqlite3, libcurl), only what is missing

missing=$(ldd "$SRC/sediment" 2>/dev/null | awk '/not found/ { print $1 }')
if [ -n "$missing" ]; then
    say "installing the libraries sediment needs: $(echo $missing)"
    # once here: apt_pick runs in a subshell, which would not remember it
    if [ "$PKG" = apt ]; then apt_update; fi
    pkgs=
    for lib in $missing; do
        case $PKG in
            apt)
                case $lib in
                    libzstd.so*) p=$(apt_pick libzstd1 || true) ;;
                    libz.so*) p=$(apt_pick zlib1g || true) ;;
                    libsqlite3.so*) p=$(apt_pick libsqlite3-0 || true) ;;
                    libcurl.so*) p=$(apt_pick libcurl4t64 libcurl4 || true) ;;
                    *) p= ;;
                esac ;;
            dnf|yum) p="$lib()(64bit)" ;;   # by the library's own name
            *) p= ;;
        esac
        [ -n "$p" ] || die "do not know how to install $lib here; install it and run this again"
        pkgs="$pkgs $p"
    done
    # shellcheck disable=SC2086
    pkg_install $pkgs || die "could not install$pkgs"
    still=$(ldd "$SRC/sediment" 2>/dev/null | awk '/not found/ { print $1 }')
    [ -z "$still" ] || die "still missing: $(echo $still)"
fi

# ---------------------------------------------------------------------------------------------
# the user, the files, the settings

if ! getent passwd sediment >/dev/null 2>&1; then
    say "creating the system user sediment"
    nologin=/usr/sbin/nologin
    [ -x "$nologin" ] || nologin=/sbin/nologin
    useradd --system --home-dir "$DATA" --no-create-home --shell "$nologin" sediment
fi

install -d -m 0755 "$SHARE" "$SHARE/deploy"
cp "$SRC"/deploy/* "$SHARE/deploy/"
cp "$SRC/LICENSE" "$SRC/README.md" "$SHARE/" 2>/dev/null || true

# a binary that runs is never half-written: copy beside it, then rename over it
install -m 0755 "$SRC/sediment" "$BIN/.sediment.new"
mv -f "$BIN/.sediment.new" "$BIN/sediment"
install -m 0755 "$SRC/update.sh" "$BIN/sediment-update"
printf '%s\n' "$NEW" > "$SHARE/VERSION"

install -d -m 0750 -o sediment -g sediment "$DATA"
install -d -m 0750 -o root -g sediment "$ETC"
if [ -f "$ETC/sediment.env" ]; then
    say "keeping $ETC/sediment.env"
else
    install -m 0640 -o root -g sediment "$SRC/deploy/sediment.env.example" "$ETC/sediment.env"
    if [ -n "$APP_URL" ]; then
        sed -i "s|^NEXUS_APP_URL=.*|NEXUS_APP_URL=$APP_URL|" "$ETC/sediment.env"
    fi
    say "wrote $ETC/sediment.env"
fi
if grep -q '^NEXUS_APP_URL=https://logs.example.com' "$ETC/sediment.env"; then
    warn "NEXUS_APP_URL in $ETC/sediment.env is still the example; set it to your public URL (--url)"
fi

# ---------------------------------------------------------------------------------------------
# the service

listen=$(sed -n 's/^NEXUS_LISTEN=//p' "$ETC/sediment.env" | tail -n 1)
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

if [ "$SYSTEMD" = 1 ]; then
    install -m 0644 "$SRC/deploy/sediment.service" "$UNITS/sediment.service"
    if [ "$BACKUPS" = 1 ]; then
        install -m 0755 "$SRC/deploy/sediment-backup.sh" "$BIN/sediment-backup.sh"
        install -m 0644 "$SRC/deploy/sediment-backup.service" "$SRC/deploy/sediment-backup.timer" "$UNITS/"
        install -d -m 0750 -o sediment -g sediment /var/backups/sediment
    fi
    systemctl daemon-reload
    if [ "$START" = 1 ]; then
        need_curl
        [ "$BACKUPS" = 1 ] && systemctl enable --now sediment-backup.timer >/dev/null 2>&1
        systemctl enable sediment >/dev/null 2>&1
        say "starting sediment"
        systemctl restart sediment
        if wait_healthy; then
            say "sediment $NEW answers on $HEALTH"
        else
            printf '\n' >&2
            journalctl -u sediment -n 30 --no-pager >&2 2>/dev/null || true
            die "sediment did not answer on $HEALTH within 60s (journalctl -u sediment)"
        fi
    fi
fi

# ---------------------------------------------------------------------------------------------
# what is next

if [ -n "$OLD" ]; then
    printf '\nsediment %s is installed.\n' "$NEW"
    exit 0
fi

cat <<EOF

sediment $NEW is installed.

Next:
  1. Settings: $ETC/sediment.env (NEXUS_APP_URL, the disk, the line intake), then
     systemctl restart sediment.
  2. Put a TLS proxy (nginx, Caddy) in front of $listen; sediment speaks plain HTTP.
  3. The first admin and an ingest token, as the service user:

     as_sediment() { runuser -u sediment -- sh -c 'set -a; . $ETC/sediment.env; set +a; exec "\$@"' sh "\$@"; }
     as_sediment sediment user:create --email you@example.com --password '...' --admin
     as_sediment sediment token:create --service billing --name prod

Update later with: sudo sediment-update
EOF
if [ "$SYSTEMD" = 0 ]; then
    printf '\nNo systemd here: start it yourself, as the sediment user with %s loaded:\n  sediment serve\n' "$ETC/sediment.env"
fi
