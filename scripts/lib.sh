# The harness the end-to-end checks share: a sediment on a temp folder ($T), an admin, an ingest
# token for service $1 ($TOKEN) and a personal token for reading ($USER), and serve / stop / fail.
# Source it after `cd` to the repository root and the build:
#
#   source scripts/lib.sh check
#
# The port is a free one unless PORT is set, so checks can run side by side. `serve` passes the
# environment on, so export SEDIMENT_INTAKE and the like before calling it (`free_port` gives one).

free_port() { python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'; }
T=$(mktemp -d)
PORT=${PORT:-$(free_port)}
URL=http://127.0.0.1:$PORT
export SEDIMENT_DATA=$T/var
export SEDIMENT_FLUSH_AGE=200ms   # stored events are searchable within half a second
S=./ecobuild/sediment
$S user:create --email check@example.test --password 'check password 123' --admin >/dev/null
TOKEN=$($S token:create --service "$1" --name check | tail -1)
USER=$($S token:create --user check@example.test --name check | tail -1)
PID=
serve() {
    NEXUS_LISTEN=127.0.0.1:$PORT $S serve >>"$T/server.log" 2>&1 & PID=$!
    for _ in $(seq 50); do curl -s -o /dev/null "$URL" && return; sleep 0.1; done
    fail "the server did not start"
}
stop() { kill -TERM "$PID"; wait "$PID" 2>/dev/null || true; }
trap 'kill -TERM $PID 2>/dev/null || true' EXIT
fail() { echo "FAIL: $*"; echo "--- server log"; tail -20 "$T/server.log"; exit 1; }
