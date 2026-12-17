#!/usr/bin/env bash
#
# Monolog against a real server, end to end. Needs php with curl and zlib, and client/php's
# dependencies (`composer install` there). A sediment on a temp folder with the line intake on, then
#   1. 10000 records through Monolog's stock LogEntriesHandler with SedimentFormatter, the server restarted cleanly
#      halfway while the PHP process keeps its persistent socket: all stored, levels kept;
#   2. 10000 records through SedimentHandler: all stored once, `password` masked;
#   3. 300 records while the server is down: spooled, then sent once when it is back.
# Leaves nothing behind but its temp folder.

set -euo pipefail
cd "$(dirname "$0")/.."
command -v php >/dev/null || { echo "skip: no php"; exit 0; }
[ -f client/php/vendor/autoload.php ] || { echo "skip: run composer install in client/php"; exit 0; }
echoc build >/dev/null

T=$(mktemp -d)
PORT=${PORT:-3298}
INTAKE=127.0.0.1:${INTAKE_PORT:-3297}
URL=http://127.0.0.1:$PORT
export SEDIMENT_DATA=$T/var
export SEDIMENT_FLUSH_AGE=200ms
S=./ecobuild/sediment
P="php scripts/monolog-check.php"
$S user:create --email check@example.test --password 'check password 123' --admin >/dev/null
TOKEN=$($S token:create --service php --name check | tail -1)
USER=$($S token:create --user check@example.test --name check | tail -1)
PID=
serve() {
    SEDIMENT_INTAKE=$INTAKE NEXUS_LISTEN=127.0.0.1:$PORT $S serve >>"$T/server.log" 2>&1 & PID=$!
    for _ in $(seq 50); do curl -s -o /dev/null "$URL" && return; sleep 0.1; done
    fail "the server did not start"
}
stop() { kill -TERM "$PID"; wait "$PID" 2>/dev/null || true; }
trap 'kill -TERM $PID 2>/dev/null || true' EXIT
fail() { echo "FAIL: $*"; echo "--- server log"; tail -20 "$T/server.log"; exit 1; }
# "<events> <distinct i> <errors> <all masked>" of run $1 once it is "$2", or what it is after 15 s
count() {
    local got=
    for _ in $(seq 60); do
        # export streams every event (a page of /api/events stops at 5000)
        got=$(curl -s "$URL/api/export?service=php&trace=$1&from=1h&format=ndjson" -H "Authorization: Bearer $USER" | python3 -c '
import json, sys
ev = [json.loads(l) for l in sys.stdin if l.strip()]
masked = all(e["attrs"].get("password") == "[redacted]" for e in ev)
print(len(ev), len({e["attrs"]["i"] for e in ev}), sum(e["severity"] == "error" for e in ev), masked)')
        [ "$got" = "$2" ] && break
        sleep 0.25
    done
    echo "$got"
}

serve
$P tcp "$INTAKE" "$TOKEN" tcp 10000 "$T/half" "$T/go" & PHP=$!
for _ in $(seq 100); do [ -f "$T/half" ] && break; sleep 0.1; done
[ -f "$T/half" ] || fail "the PHP sender did not get halfway"
stop
serve
touch "$T/go"
wait $PHP || fail "the PHP sender failed"
# SedimentFormatter filters on this path too: the password is masked before it leaves PHP
[ "$(count tcp "10000 10000 2500 True")" = "10000 10000 2500 True" ] || fail "line intake: $(count tcp x)"
echo "ok   10000 over the line intake, a clean restart halfway, all stored, masked"

out=$($P http "$URL" "$TOKEN" http 10000)
echo "$out" | grep -q '"dropped":0' || fail "SedimentHandler dropped: $out"
[ "$(count http "10000 10000 2500 True")" = "10000 10000 2500 True" ] || fail "https: $(count http x)"
echo "ok   10000 through SedimentHandler, stored once, masked ($out)"

stop
out=$($P http "$URL" "$TOKEN" spooled 300 "$T/spool")
echo "$out" | grep -q '"spooled":1' || fail "nothing spooled while down: $out"
serve
sleep 0.6   # past the handler's down time
$P http "$URL" "$TOKEN" spooled 0 "$T/spool" >/dev/null
[ "$(count spooled "300 300 75 True")" = "300 300 75 True" ] || fail "spool: $(count spooled x)"
ls "$T/spool"/*.json.gz >/dev/null 2>&1 && fail "the spool was not emptied"
echo "ok   300 spooled while down, sent once when back"
stop
grep -q "line intake stopped" "$T/server.log" || fail "the intake did not report its stop"
rm -rf "$T"
