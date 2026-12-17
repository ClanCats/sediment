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

source scripts/lib.sh check
SEND=./client/ecobuild/sediment-send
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
res=$(curl -s "$URL/api/events?trace=one&limit=1" -H "Authorization: Bearer $USER" | python3 -c '
import json, sys
e = json.load(sys.stdin)["events"][0]
print(bool(e.get("instance")), "pid" in e["attrs"], "program" in e["attrs"])')
[ "$res" = "True True True" ] || fail "the resource did not arrive: $res"
echo "ok   every event carries the resource: instance, pid and program"

stop
out=$($SEND "$URL" "$TOKEN" 300 "$T/spool" two 1500 || true)
echo "$out" | grep -q "sent=0" || fail "nothing should be sent while down: $out"
first=$(ls "$T"/spool/*.batch 2>/dev/null | head -1)
[ -n "$first" ] || fail "no batch spooled"
cp "$first" "$T/again.json"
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
