#!/usr/bin/env bash
#
# sediment-ingest against a real server: `send` twice (the second run stores nothing), then
# `follow` through appends, a new daily file, a multi-line record, a truncation and a stop and
# restart in the middle, counting what the server stored. Needs a built server (echoc build) and
# ingester (cd client/ingest && echoc build).
#
#   scripts/ingest-check.sh

set -euo pipefail
cd "$(dirname "$0")/.."
root=$(pwd)
work=$(mktemp -d)
server=0
follower=0
# a pid of 0 would signal the whole process group, this shell included
cleanup() {
    [ "$follower" -gt 0 ] && kill "$follower" 2>/dev/null
    [ "$server" -gt 0 ] && kill "$server" 2>/dev/null
    rm -rf "$work"
}
trap cleanup EXIT

export SEDIMENT_DATA="$work/data"
port=$((20000 + RANDOM % 20000))
"$root/ecobuild/sediment" user:create --email check@example.com --admin --password 'check check check' >/dev/null
token=$("$root/ecobuild/sediment" token:create --service checked --name ingest-check | tail -1)
# blocks published within half a second, so what was sent is soon searchable
SEDIMENT_FLUSH_AGE=500ms NEXUS_LISTEN="127.0.0.1:$port" "$root/ecobuild/sediment" serve >"$work/server.log" 2>&1 &
server=$!
for _ in $(seq 50); do curl -sf "http://127.0.0.1:$port/" >/dev/null && break; sleep 0.1; done
admin=$(curl -sf -X POST "http://127.0.0.1:$port/api/auth/login" -H 'Content-Type: application/json' \
    -d '{"email":"check@example.com","password":"check check check"}' | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')

export SEDIMENT_URL="http://127.0.0.1:$port" SEDIMENT_TOKEN="$token"
ingest="$root/client/ingest/ecobuild/sediment-ingest"

# how many events the server has whose message contains $1
count() {
    sleep 3
    curl -sf -G "http://127.0.0.1:$port/api/events" -H "Authorization: Bearer $admin" \
        --data-urlencode service=checked --data-urlencode range=all --data-urlencode limit=5000 \
        --data-urlencode "q=$1" | python3 -c 'import json,sys; print(len(json.load(sys.stdin)["events"]))'
}

expect() {
    local got
    got=$(count "$1")
    if [ "$got" != "$2" ]; then
        echo "FAIL: '$1' expected $2 events, the server has $got"
        exit 1
    fi
    echo "ok   $3 ($got)"
}

line() { printf '[%s] app.%s: %s {"campaign":%s} []\n' "$(date -u +%Y-%m-%dT%H:%M:%S.000000+00:00)" "$1" "$2" "$3"; }

# send, twice
for i in $(seq 1 300); do line INFO "sent-$i" "$i"; done >"$work/old.log"
"$ingest" send --format monolog "$work/old.log"
"$ingest" send --format monolog "$work/old.log"
expect sent- 300 "send stores a file once, however often it runs"

# follow: what is there, appends, a new daily file, a multi-line record
mkdir "$work/logs"
for i in $(seq 1 50); do line ERROR "fol-a-$i" 7; done >"$work/logs/error-1.log"
"$ingest" follow --format monolog --state "$work/state.json" "$work/logs/error-*.log" 2>"$work/follow.log" &
follower=$!
sleep 1
for i in $(seq 51 100); do line ERROR "fol-a-$i" 7; done >>"$work/logs/error-1.log"
for i in $(seq 1 30); do line WARNING "fol-b-$i" 8; done >"$work/logs/error-2.log"
{ line ERROR "fol-multi first" 9; printf '#0 /var/www/src/A.php(12): b()\n#1 {main}\n'; } >>"$work/logs/error-2.log"
expect fol-a- 100 "follow reads a file and what is appended"
expect fol-b- 30 "follow picks up a new file under the pattern"
expect '#1 {main}' 1 "continuation lines stay in their record"

# stop in the middle, write while stopped, start again
kill -TERM $follower; wait $follower || true
for i in $(seq 1 40); do line ERROR "fol-c-$i" 10; done >>"$work/logs/error-2.log"
"$ingest" follow --format monolog --state "$work/state.json" "$work/logs/error-*.log" 2>>"$work/follow.log" &
follower=$!
expect fol-c- 40 "a restart goes on where the state says"
expect fol-a- 100 "and resends nothing"

# truncation: the file starts over
: >"$work/logs/error-1.log"
for i in $(seq 1 20); do line ERROR "fol-d-$i" 11; done >>"$work/logs/error-1.log"
expect fol-d- 20 "a truncated file is read again from its start"

kill -TERM $follower; wait $follower || true
follower=0

# pipe: a program's output, copied through with --tee
teed=$( { for i in $(seq 1 25); do echo "{\"level\":\"info\",\"msg\":\"piped-$i\",\"req\":\"r-$i\"}"; done; } | "$ingest" pipe --tee | wc -l | tr -d ' ')
[ "$teed" = 25 ] || { echo "FAIL: --tee copied $teed lines, not 25"; exit 1; }
expect piped- 25 "pipe sends what comes on stdin and --tee passes it on"
echo "all ingest checks passed"
