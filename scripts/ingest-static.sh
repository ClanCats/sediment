#!/bin/sh
#
# Builds sediment-ingest as one static Linux binary (musl), so it runs on any Linux of the
# architecture it was built on, old glibc or none (Ubuntu 20.04, Alpine, ...). The release
# workflow runs it; docs/guide/ingest.md has the why.
#
#   scripts/ingest-static.sh deps DIR    in Alpine: a static libcurl (OpenSSL, zlib) and its
#                                         libraries and headers into DIR/lib and DIR/include
#   scripts/ingest-static.sh build DIR   with echoc: client/ingest linked against DIR, the binary
#                                         in client/ingest/ecobuild/sediment-ingest
#
# In one go, with Docker and a Linux echoc on the PATH:
#
#   docker run --rm -v "$PWD:/w" -w /w alpine:3.23 sh scripts/ingest-static.sh deps /w/var/musl
#   scripts/ingest-static.sh build var/musl
#
# curl is built with only what an HTTP(S) sender needs: no HTTP/2, brotli, zstd, IDN or PSL,
# which Alpine ships as LTO objects that clang cannot link. Its CA bundle is the Debian/Ubuntu/
# Alpine path, /etc/ssl/certs/ca-certificates.crt.

set -eu

CURL_VERSION=8.24.0
CURL_SHA256=fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174

die() { printf 'ingest-static: %s\n' "$*" >&2; exit 1; }

deps() {
    out=$1
    [ -f /etc/alpine-release ] || die "deps runs in Alpine (musl), see the top of this file"
    apk add -q build-base curl perl openssl-dev openssl-libs-static zlib-dev zlib-static

    work=$(mktemp -d)
    curl -fsSL --retry 3 -o "$work/curl.tar.xz" "https://curl.se/download/curl-$CURL_VERSION.tar.xz"
    echo "$CURL_SHA256  $work/curl.tar.xz" | sha256sum -c -
    tar xJf "$work/curl.tar.xz" -C "$work"
    (
        cd "$work/curl-$CURL_VERSION"
        ./configure -q --prefix="$work/curl" --enable-static --disable-shared \
            --with-openssl --with-zlib --with-ca-bundle=/etc/ssl/certs/ca-certificates.crt \
            --without-brotli --without-zstd --without-libpsl --without-libidn2 --without-nghttp2 \
            --without-libssh2 --disable-ldap --disable-rtsp --disable-dict --disable-telnet \
            --disable-tftp --disable-pop3 --disable-imap --disable-smtp --disable-gopher \
            --disable-mqtt --disable-manual --disable-docs
        make -s -j"$(nproc)"
        make -s install
    )

    mkdir -p "$out/lib" "$out/include"
    cp "$work/curl/lib/libcurl.a" /usr/lib/libssl.a /usr/lib/libcrypto.a /usr/lib/libz.a "$out/lib/"
    cp -r "$work/curl/include/curl" /usr/include/zlib.h /usr/include/zconf.h "$out/include/"
    rm -rf "$work"
    echo "ingest-static: static libraries in $out"
}

build() {
    deps=$(cd "$1" && pwd)
    [ -f "$deps/lib/libcurl.a" ] || die "no $1/lib/libcurl.a: run deps first"
    command -v echoc > /dev/null || die "no echoc on the PATH"
    cd "$(dirname "$0")/.."

    # echoc's musl sysroot, with the libraries' headers and archives added to a copy of it
    echo_dir=$(dirname "$(readlink -f "$(command -v echoc)")")
    [ -f "$echo_dir/sysroot/lib/libc.a" ] || die "no musl sysroot next to echoc ($echo_dir)"
    sysroot=$(mktemp -d)
    trap 'rm -rf "$sysroot"' EXIT
    cp -r "$echo_dir/sysroot/." "$sysroot/"
    cp -r "$deps/include/." "$sysroot/include/"
    cp "$deps/lib/"*.a "$sysroot/lib/"

    (cd client && epm install)
    cd client/ingest
    MUSL_SYSROOT=$sysroot echoc build --release --target-libc musl --define static_curl \
        --link "search:$sysroot/lib"
    strip ecobuild/sediment-ingest
    file ecobuild/sediment-ingest
    ./ecobuild/sediment-ingest pipe --dry-run < /dev/null
    echo "ingest-static: client/ingest/ecobuild/sediment-ingest"
}

case "${1:-}" in
    deps) [ $# -eq 2 ] || die "usage: $0 deps DIR"; deps "$2" ;;
    build) [ $# -eq 2 ] || die "usage: $0 build DIR"; build "$2" ;;
    *) die "usage: $0 deps DIR | build DIR" ;;
esac
