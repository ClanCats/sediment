#!/usr/bin/env bash
#
# sediment-ingest against a real server: `send` twice (the second run stores nothing), then
# `follow` through appends, a new daily file, a multi-line record, a truncation and a stop and
# restart in the middle, counting what the server stored. Builds the server and the ingester first.
#
#   scripts/ingest-check.sh

set -euo pipefail
cd "$(dirname "$0")/.."
echoc build >/dev/null
(cd client/ingest && echoc build >/dev/null)

source scripts/lib.sh checked
work=$T
follower=0
# a pid of 0 would signal the whole process group, this shell included
cleanup() {
    [ "$follower" -gt 0 ] && kill "$follower" 2>/dev/null
    [ -n "$PID" ] && kill -TERM "$PID" 2>/dev/null
    rm -rf "$T"
}
trap cleanup EXIT
serve

export SEDIMENT_URL="$URL" SEDIMENT_TOKEN="$TOKEN"
ingest=./client/ingest/ecobuild/sediment-ingest

# how many events the server has whose message contains $1
count() {
    curl -sf -G "$URL/api/events" -H "Authorization: Bearer $USER" \
        --data-urlencode service=checked --data-urlencode limit=5000 \
        --data-urlencode "q=$1" | python3 -c 'import json,sys; print(len(json.load(sys.stdin)["events"]))'
}

# $1 in messages is $2 events within 10 s (then still, a second later: nothing came twice)
expect() {
    local got=
    for _ in $(seq 40); do
        got=$(count "$1")
        [ "$got" = "$2" ] && break
        sleep 0.25
    done
    if [ "$got" = "$2" ]; then
        sleep 1
        got=$(count "$1")
    fi
    [ "$got" = "$2" ] || fail "'$1' expected $2 events, the server has $got"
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
[ "$teed" = 25 ] || fail "--tee copied $teed lines, not 25"
expect piped- 25 "pipe sends what comes on stdin and --tee passes it on"
echo "all ingest checks passed"
