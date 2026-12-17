# sediment

[![CI](https://github.com/ClanCats/sediment/actions/workflows/ci.yml/badge.svg)](https://github.com/ClanCats/sediment/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ClanCats/sediment)](https://github.com/ClanCats/sediment/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A compression-first log server on nexus. Producers push batches over HTTP; a batch is
acknowledged once it is in the fsynced journal. A pipeline packs each service's events into zstd
blocks, appends them to that service's segment files, and publishes them in an SQLite catalog,
which queries, the live tail, retention and compaction work from.

Running it on a server: [docs/runbook.md](docs/runbook.md). Sending logs: [docs/ingest.md](docs/ingest.md).

## Install on a server

On a Linux server (amd64 or arm64, glibc: Debian 12+, Ubuntu 22.04+, Fedora, RHEL 10), as root:

```sh
curl -fsSL https://raw.githubusercontent.com/ClanCats/sediment/master/scripts/install.sh | sudo sh -s -- --url https://logs.example.com
```

It downloads the newest [release](https://github.com/ClanCats/sediment/releases/latest), checks
it against `SHA256SUMS`, installs the libraries it needs (libzstd, zlib, libsqlite3, libcurl),
creates a `sediment` system user, writes `/etc/sediment/sediment.env` (once; it never overwrites
it) and starts the systemd service on `127.0.0.1:3290`. Put a TLS proxy in front of it and create
the first admin; the installer prints how. `--with-backups` adds the nightly backup timer,
`--version vX.Y.Z` pins a release, `--help` lists the rest.

Updates:

```sh
sudo sediment-update            # to the newest release; puts the old binary back if it does not answer
sudo sediment-update --check    # is there a newer one?
sudo sediment-update --rollback # back to the binary the last update replaced
```

Every push to `master` that passes CI becomes a release (`.github/workflows/release.yml`).
[docs/runbook.md](docs/runbook.md) has the rest: watching it, backups, restores, what to do when
something is wrong.

## Run it from source

```sh
export SEDIMENT_DATA=var
echoc build
./ecobuild/sediment user:create --email you@example.com --password 'a long password' --admin
./ecobuild/sediment token:create --service billing --name billing-prod   # an ingest token
NEXUS_LISTEN=127.0.0.1:3290 ./ecobuild/sediment serve
```

Or all of it at once for development: `scripts/dev.sh` builds, makes a dev admin and ingest token
on the first run (kept in `var/dev.env`), and runs the server with the UI on hot reload
(`--no-web` for the server only).

Send logs, as sediment's protocol has them (one JSON object per event: `t`, `level`, `msg`,
`trace`, `instance`, `stream`, `attrs`; a batch may carry a `resource` every event shares):

```sh
curl -X POST localhost:3290/v1/ingest -H "Authorization: Bearer $TOKEN" \
  -d '{"producer":"host-1","batch":1,"resource":{"instance":"web-1"},"events":[{"level":"error","msg":"boom","trace":"r1","attrs":{"user":42}}]}'
```

The server knows no logger; clients turn their logger's records into events:

- **Files and pipes**: `sediment-ingest` (`client/ingest/`) uploads finished files, follows files
  a logger appends to (across rotation and truncation, resuming where it stopped without sending
  twice), or reads a program's output on stdin. It reads sediment, JSON (pino, bunyan, zap, nexus,
  Monolog's JSON...), Monolog `LineFormatter` and plain text, joins stack traces into their
  event, and filters secrets before sending.

  ```sh
  sediment-ingest follow '/var/www/var/logs/error-*.log' --format monolog --filter heavy
  NEXUS_LOG_FORMAT=json ./app serve 2>&1 | sediment-ingest pipe --tee
  ```

- **PHP with Monolog 2 or 3**: `sediment/monolog` (`client/php/`), a handler (batched, gzipped,
  deduplicated, spooled over HTTPS), request id and scope processors, and a formatter that also
  turns Monolog's stock `LogEntriesHandler` into a sender for the TCP line intake
  (`SEDIMENT_INTAKE=127.0.0.1:3291`, TLS in front).
- **Echo**: the client package in `client/` (`sediment-client`) and, for nexus apps, one line with
  `client/nexus` (`sediment-client-nexus`):

  ```echo
  Sediment::Client::Nexus::Extension(),   // in Extensions.eco; then SEDIMENT_URL, SEDIMENT_TOKEN, SEDIMENT_SPOOL
  ```

Every client and the server filter secrets at a level, `off`, `quick` (values of secret-looking
keys) or `heavy` (also tokens and passwords written into the text), with the same rules
(`client/filter/`, `sediment-filter`). The protocol, the clients and their options:
[docs/ingest.md](docs/ingest.md).

Read them (`POST /v1/auth/login` gives a browser token; `token:create --user` a personal one):

```sh
curl "localhost:3290/v1/events?service=billing&sev=warn&q=timeout&from=1h" -H "Authorization: Bearer $USER_TOKEN"
curl "localhost:3290/v1/export?service=billing&from=2026-12-16T00:00:00Z&format=text" -H "Authorization: Bearer $USER_TOKEN"
```

Watch them arrive (server-sent events, filters as above, `Last-Event-ID` resumes):

```sh
curl -N "localhost:3290/v1/tail?sev=error" -H "Authorization: Bearer $USER_TOKEN"
```

## Web UI and assistants

Open `http://127.0.0.1:3290/` and sign in: **Explore** (filters by service, host, time, severity, text, trace and attributes, paging as you scroll, an
event's trace and the events around it, export, and a **Live** switch), **Services** (volume and
compression per service), **Admin** (users, ingest tokens, retention/quota/filter level/redaction per service,
server state) and **Settings** (personal tokens, connected apps).

MCP: add `http://<host>/mcp` as a connector in Claude or another MCP client; it signs in through
OAuth in the browser and reads what that user may read. Tools: `search_logs`, `get_trace`,
`tail_recent`, `list_services`, `service_stats`.

The UI is React in `web/`, built into `web/dist` and embedded in the binary through
`src/Web/Assets.eco`. After changing it: `scripts/web.sh`, then `echoc build`. While working on
it, `npm run dev` in `web/` proxies to a running sediment (`SEDIMENT_URL`, default port 3290).
`web/dist` and `Assets.eco` are committed, so building the server needs no Node.

## Layout of the data folder

| Path | What |
|---|---|
| `catalog.sqlite` | users, services, tokens, producers' batch numbers, segments, blocks, statistics |
| `catalog.snapshot.sqlite` | a copy of the catalog taken at every start and every `SEDIMENT_SNAPSHOT_EVERY` (24h); holds the same password and token hashes, so guard it like the catalog |
| `catalog.broken-<ns>.sqlite` | a catalog a rebuild replaced, kept for inspection; delete it when done |
| `journal/*.wal` | accepted batches not yet in a published block; deleted as soon as they are |
| `segments/<service>/<id>.seg` | the archive: a header, then self-describing checksummed blocks |
| `segments/<service>/service.json` | the service's name and settings, written on every change, so a rebuild can name it again |
| `secret.key` | signs browser sessions (made at the first start unless `NEXUS_AUTH_KEY` is set) |
| `LOCK` | held by the running server |

If the catalog is lost or damaged, `serve` notices at start (it does not open, fails SQLite's
check, or misses blocks the segments hold) and rebuilds it from the segment headers before taking
traffic. It never deletes a segment that holds a block. Users, tokens and services come from the
old catalog where it still reads, else from the snapshot, and service names also from
`service.json`. `rebuild-catalog` does the same by hand.

What it keeps is looked after while it runs: segments past their service's retention expire, the
oldest go first when the disk reaches `SEDIMENT_HIGH_WATER` (at `SEDIMENT_CRITICAL` ingestion
answers 503), services over their daily quota get 429, and at night compaction rewrites sealed
segments into bigger blocks at zstd level 19. Every setting is in [docs/runbook.md](docs/runbook.md#settings).

## Commands

`serve`, `user:create`, `token:create`, `check` (read every block back), `rebuild-catalog`
(make the catalog again from the segment files, also when it does not open; server stopped),
`backup <dir>` (a consistent copy beside the running server), `restore <backup> <dir>` (into a new
data folder, checked), `bench` (every codec, block size and level on a service's events; with
`--needles` also what text filters would cost and skip), plus nexus' own (`env`, `routes`,
`doctor`).

## Running it on a server

`scripts/install.sh` and `scripts/update.sh` (see [Install on a server](#install-on-a-server))
install the releases with what is in `deploy/`: a systemd unit, an environment file to start from,
and a nightly backup timer. `docs/runbook.md` says how to install by hand, watch (`/metrics`), back
up, restore and what to do when something is wrong.

## Tests

`scripts/test.sh`: unit (formats, codecs, zstd and file shims) and integration (the app in
process, including a crash at every step of the commit protocol via `SEDIMENT_FAULT`, plus
redaction, reader scoping, the admin API and the MCP tools), then the client and its nexus
extension, then the PHP handler (`client/php`, when php and its `composer install` are there).
`scripts/client-check.sh` runs the client against a real server: sending, spooling while the
server is down, draining, and a resent batch stored once. `scripts/monolog-check.sh` does the same
for PHP: real Monolog through the line intake across a server restart, and through
`SedimentHandler` up, down and back.

Building needs libzstd and zlib: `brew install zstd` on macOS (zlib comes with it),
`apt install libzstd-dev zlib1g-dev` on Debian/Ubuntu.
