# sediment

A compression-first log server on nexus. Producers push batches over HTTP; a batch is
acknowledged once it is in the fsynced journal. A pipeline packs each service's events into zstd
blocks, appends them to that service's segment files, and publishes them in an SQLite catalog,
which queries, the live tail, retention and compaction work from.

Plan, every decision, formats and status: [docs/plan.md](docs/plan.md).

## Run it

```sh
export SEDIMENT_DATA=var
echoc build
./ecobuild/sediment user:create --email you@example.com --password 'a long password' --admin
./ecobuild/sediment token:create --service billing --name billing-prod   # an ingest token
NEXUS_LISTEN=127.0.0.1:3290 ./ecobuild/sediment serve
```

Send logs:

```sh
curl -X POST localhost:3290/api/ingest -H "Authorization: Bearer $TOKEN" \
  -d '{"producer":"host-1","batch":1,"events":[{"level":"error","msg":"boom","req":"r1","user":42}]}'

# or a nexus app's JSON log, as it is
NEXUS_LOG_FORMAT=json ./app serve 2>&1 | curl -X POST localhost:3290/api/ingest \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/x-ndjson' --data-binary @-
```

From another language: [docs/ingest.md](docs/ingest.md) (fields, retries, answers, gzip, curl and
PHP). PHP apps with Monolog: the `sediment/monolog` handler in `client/php/` (batched, gzipped,
deduplicated, spooled over HTTPS), or Monolog's stock `LogEntriesHandler` on the line intake
(`SEDIMENT_INTAKE=127.0.0.1:3291`: one `<token> <event>` line per record on a TCP connection that
stays open, TLS in front).
From Echo: the client package in `client/` (`sediment-client`) and, for nexus apps, one line
with `client/nexus` (`sediment-client-nexus`):

```echo
Sediment::Client::Nexus::Extension(),   // in Extensions.eco; then SEDIMENT_URL, SEDIMENT_TOKEN, SEDIMENT_SPOOL
```

Read them (`POST /api/auth/login` gives a browser token; `token:create --user` a personal one):

```sh
curl "localhost:3290/api/events?service=billing&sev=warn&q=timeout&from=1h" -H "Authorization: Bearer $USER_TOKEN"
curl "localhost:3290/api/export?service=billing&from=2026-12-16T00:00:00Z&format=text" -H "Authorization: Bearer $USER_TOKEN"
```

Watch them arrive (server-sent events, filters as above, `Last-Event-ID` resumes):

```sh
curl -N "localhost:3290/api/tail?sev=error" -H "Authorization: Bearer $USER_TOKEN"
```

## Web UI and assistants

Open `http://127.0.0.1:3290/` and sign in: **Explore** (filters, paging as you scroll, an
event's trace and the events around it, export, and a **Live** switch), **Services** (volume and
compression per service), **Admin** (users, ingest tokens, retention/quota/redaction per service,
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
| `journal/*.wal` | accepted batches not yet in a published block; deleted as soon as they are |
| `segments/<service>/<id>.seg` | the archive: a header, then self-describing checksummed blocks |
| `LOCK` | held by the running server |

## Commands

`serve`, `user:create`, `token:create`, `check` (read every block back), `rebuild-catalog`
(find every block again from the segment files; server stopped), plus nexus' own (`env`,
`routes`, `doctor`).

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
