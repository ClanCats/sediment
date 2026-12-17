#!/usr/bin/env bash
#
# The client against a real server, end to end: a sediment on a temp folder, then
#   1. 2000 events sent while it runs: all acknowledged, stored once, `password` masked;
#   2. 300 events while it is down: spooled to disk, nothing sent;
#   3. the server back: the spool drains, the 300 are stored once;
#   4. a batch sent again as it was: answered `duplicate`, stored once.
# Leaves nothing behind but its temp folder.

set -euo pipefail
cd "$(dirname "$0")/.."
echoc build >/dev/null
(cd client && echoc build >/dev/null)

T=$(mktemp -d)
PORT=${PORT:-3299}
URL=http://127.0.0.1:$PORT
export SEDIMENT_DATA=$T/var
export SEDIMENT_FLUSH_AGE=200ms   # stored events are searchable within half a second
S=./ecobuild/sediment
SEND=./client/ecobuild/sediment-send
$S user:create --email check@example.test --password 'check password 123' --admin >/dev/null
TOKEN=$($S token:create --service check --name check | tail -1)
USER=$($S token:create --user check@example.test --name check | tail -1)
PID=
serve() {
    NEXUS_LISTEN=127.0.0.1:$PORT $S serve >>"$T/server.log" 2>&1 & PID=$!
    for _ in $(seq 50); do curl -s -o /dev/null "$URL" && return; sleep 0.1; done
    fail "the server did not start"
}
stop() { kill -TERM "$PID"; wait "$PID" 2>/dev/null || true; }
trap 'kill -TERM $PID 2>/dev/null || true' EXIT
fail() { echo "FAIL: $*"; exit 1; }
# "<events> <distinct i> <all masked>" of run $1 once it is "$2", or what it is after 10 s
count() {
    local got=
    for _ in $(seq 40); do
        got=$(curl -s "$URL/api/events?trace=$1&limit=5000" -H "Authorization: Bearer $USER" | python3 -c '
import json, sys
ev = json.load(sys.stdin)["events"]
masked = all(e["attrs"].get("password") == "[redacted]" for e in ev)
print(len(ev), len({e["attrs"]["i"] for e in ev}), masked)')
        [ "$got" = "$2" ] && break
        sleep 0.25
    done
    echo "$got"
}

serve
$SEND "$URL" "$TOKEN" 2000 "" one >/dev/null
[ "$(count one "2000 2000 True")" = "2000 2000 True" ] || fail "sending while up"
echo "ok   sent 2000 while up, stored once, masked"

stop
out=$($SEND "$URL" "$TOKEN" 300 "$T/spool" two 1500 || true)
echo "$out" | grep -q "sent=0" || fail "nothing should be sent while down: $out"
ls "$T/spool"/*.batch >/dev/null || fail "no batch spooled"
cp "$T"/spool/*.batch "$T/again.json"
echo "ok   300 spooled while down"

serve
$SEND "$URL" "$TOKEN" 0 "$T/spool" drain 20000 | grep -q "sent=300" || fail "the spool did not drain"
[ "$(count two "300 300 True")" = "300 300 True" ] || fail "draining"
echo "ok   spool drained, 300 stored once"

curl -s "$URL/api/ingest" -H "Authorization: Bearer $TOKEN" --data-binary @"$T/again.json" | grep -q '"duplicate":true' || fail "a batch sent again was not a duplicate"
sleep 1   # a duplicate stored by mistake would be searchable by now
[ "$(count two "300 300 True")" = "300 300 True" ] || fail "a duplicate was stored"
echo "ok   a batch sent again is a duplicate, stored once"
stop
rm -rf "$T"
