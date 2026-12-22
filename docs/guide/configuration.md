---
description: Every setting sediment reads, with its default. The SEDIMENT_* settings and the NEXUS_* ones that matter for running it.
---

# Settings

sediment reads its settings from the environment, or from a `.env` file in its working directory. Under systemd, that is `/etc/sediment/sediment.env` (see [Installing on a server](./installation.md#settings)). The defaults suit most servers, so you only need to set what you want to change.

To see every setting with its default and whether it is set, ask the binary:

```bash
sediment env
```

Sizes are plain numbers of bytes (`4194304` for 4 MiB). Durations are written like `200ms`, `5s`, `15m` or `24h`.

## The server

These come from nexus, the framework sediment is built on.

#### NEXUS_MODE

`prod` on a server. Default `dev`.

#### NEXUS_LISTEN

Where the HTTP server listens. The installer sets `127.0.0.1:3290`; without it, the default is `127.0.0.1:3246`.

#### NEXUS_APP_URL

The public address a proxy serves sediment on, like `https://logs.example.com`. Absolute links are built on it, including the sign-in links for [assistants](./mcp.md).

#### NEXUS_AUTH_KEY

The server secret browser sessions are signed with, at least 32 characters. Without it, sediment makes one at its first start and keeps it in `secret.key` in the data folder. Changing it signs everyone out.

#### NEXUS_DATABASE_URL

Where the app's database is: everything sediment keeps beside the log store itself, like [Guard](./guard.md)'s rules and bans. An SQLite file, written `sqlite:/var/lib/sediment/app.sqlite`. Default `app.sqlite` in the data folder. sediment brings it up to date by itself at every start; `sediment migrate:status` shows what ran.

#### NEXUS_AUTH_TOKENS

How long a token from `POST /v1/auth/login` lives. Default `720h` (30 days). Personal and ingest tokens never expire.

#### NEXUS_AUTH_SESSIONS

How long a browser stays signed in to the web UI after its last request. Default `720h` (30 days).

#### NEXUS_CONNECT_GOOGLE_CLIENT_ID and NEXUS_CONNECT_GOOGLE_CLIENT_SECRET

The OAuth client for [signing in with Google](./access.md#sign-in-with-google). Default empty, which leaves Google off. With an id and no secret, sediment does not start.

#### NEXUS_HTTP_TRUSTED_PROXIES

The addresses of the reverse proxies in front of sediment, comma separated (an address or a range such as `10.0.0.0/8`). A request from one of them is taken to come from the client its `X-Forwarded-For` names.

#### NEXUS_HTTP_MAX_BODY

The largest request body accepted, in bytes. Default `8388608` (8 MiB). If you raise `SEDIMENT_MAX_BATCH`, raise this too.

#### NEXUS_HTTP_MAX_CONNECTIONS

Open connections at most, live tails included. Default `1024`.

#### NEXUS_SHUTDOWN_GRACE

How long a stopping server lets requests in flight finish. Default `30s`.

#### NEXUS_LOG and NEXUS_LOG_FORMAT

The lowest level sediment writes to its own log (default `info`), and its format: `pretty`, `logfmt` or `json` (default `pretty` in dev, `json` in prod).

## Storage

#### SEDIMENT_DATA

The folder that holds everything: the catalog, the journal, the segments, the secret key and the app's database (`app.sqlite`). Default `var`, relative to the working directory; `/var/lib/sediment` on a server.

#### SEDIMENT_BLOCK_BYTES

How many raw bytes a block collects before it is compressed. Default `4194304` (4 MiB). Bigger blocks compress better and cost more to open for a search.

#### SEDIMENT_FLUSH_AGE

The longest a block waits for more events before it is written anyway, which is how long until an accepted event is searchable. Default `5s`. The live tail shows events at once regardless.

#### SEDIMENT_LEVEL

The zstd level blocks are written at. Default `9`.

#### SEDIMENT_CODEC

How blocks are laid out before zstd. Default `auto`, which tries frames (`1`) and columns (`2`) and keeps the smaller. Set `1` or `2` to use only that one, for hosts short of CPU.

#### SEDIMENT_WORKERS

Threads that compress blocks and scan them for searches. Default `0`, meaning half the cores.

#### SEDIMENT_SEGMENT_BYTES and SEDIMENT_SEGMENT_AGE

When a service's open segment is sealed and a new one started: at this size, or this age. Defaults `268435456` (256 MiB) and `24h`.

#### SEDIMENT_SNAPSHOT_EVERY

How often the catalog is copied to `catalog.snapshot.sqlite` (also once at every start), for a rebuild to take services and their settings from. Default `24h`; `0` takes none.

## Ingestion

#### SEDIMENT_MAX_EVENT and SEDIMENT_MAX_BATCH

The largest event and the largest batch accepted. Defaults `1048576` (1 MiB) and `8388608` (8 MiB, counted after gzip is inflated). Bigger ones are refused with `413`, never cut short.

#### SEDIMENT_DEDUP_WINDOW

How long a producer's batch numbers are remembered, so a retry within it is acknowledged without being stored twice. Default `24h`.

#### SEDIMENT_JOURNAL_GROUP and SEDIMENT_JOURNAL_GROUP_BYTES

How long the journal gathers batches before one sync covers them all, and the most bytes one sync waits for. Defaults `2ms` and `4194304` (4 MiB).

#### SEDIMENT_JOURNAL_FILE_BYTES

When a journal file is closed and the next one started. Default `67108864` (64 MiB).

#### SEDIMENT_JOURNAL_QUEUE

How many batches may wait for the journal before ingestion answers `503` ("busy"). Default `1024`.

## Retention, disk and compaction

#### SEDIMENT_RETENTION_DAYS

How long a service's events are kept when the service has no retention of its own. Default `90`.

#### SEDIMENT_DISK_BUDGET

The most bytes sediment may use on disk. Default `0`, meaning the marks below apply to the whole file system.

#### SEDIMENT_HIGH_WATER

At this percentage of the disk (or budget), the oldest sealed segments expire to make room. Default `85`.

#### SEDIMENT_CRITICAL

At this percentage, ingestion answers `503` ("the disk is full"). Default `95`.

#### SEDIMENT_COMPACT_AT

The hours (UTC, `from-to`, `to` not included) compaction runs in. Default `02-06`; empty never runs it.

#### SEDIMENT_COMPACT_LEVEL and SEDIMENT_COMPACT_BLOCK_BYTES

Compaction rewrites sealed segments whose blocks are below this level, or small, into column blocks of this size at this level. Defaults `19` and `8388608` (8 MiB).

[Retention, quotas and disk](./storage.md) explains how these work together.

## Queries and the live tail

#### SEDIMENT_QUERY_MAX_BYTES and SEDIMENT_QUERY_TIMEOUT

What one search may cost: raw bytes decompressed, and time. Defaults `2147483648` (2 GiB) and `30s`. A search that runs out answers a [partial page](./querying.md#partial-pages) you may continue.

#### SEDIMENT_TAIL_BYTES

How many raw bytes of recent events the live tail keeps for clients that resume. Default `67108864` (64 MiB).

## Guard

[Guard](./guard.md) runs only for services with an actor attribute. These settings tune it.

#### SEDIMENT_GUARD_FLUSH

How often Guard writes what it counted, and the strikes and bans its rules made. Default `2s`.

#### SEDIMENT_GUARD_QUEUE

The most events that may wait for Guard. Beyond it, Guard skips events (they are stored all the same), so it never holds up ingestion. Default `100000`.

#### SEDIMENT_GUARD_ACTORS

The most actors whose rule windows Guard keeps in memory. The idlest are forgotten first. Default `200000`.

#### SEDIMENT_GUARD_KEEP_DAYS

How many days of daily statistics per actor Guard keeps. Bans and strikes are kept for good. Default `90`.

## Metrics

[Metrics](./metrics.md) count on a thread of their own. These settings tune them.

#### SEDIMENT_METER_FLUSH

How often what the metrics counted is written. Default `1s`.

#### SEDIMENT_METER_QUEUE

The most published blocks whose counts may wait. Beyond it, their counts are read from the store a moment later instead, so metrics never hold up publishing and nothing is missed. Default `20000`.

#### SEDIMENT_METER_STEP

How many stored blocks one step of catching up reads: a new metric's backfill, or after a restart. Default `64`.

#### SEDIMENT_METER_MINUTE_DAYS and SEDIMENT_METER_HOUR_DAYS

How many days of minute counts and of hour counts are kept. Day counts are kept for good. Defaults `14` and `400`.

#### SEDIMENT_METER_TRAIN_AT

When, in UTC, every metric learns its rate again each day, as `HH:MM`. Default `00:15`.

## The line intake

#### SEDIMENT_INTAKE

Where the [TCP line intake](./line-intake.md) listens, such as `127.0.0.1:3291`. Default empty, which leaves it off.

#### SEDIMENT_INTAKE_CONNS

The most connections the line intake keeps open at once. Default `1024`.

## The self log

#### SEDIMENT_SELF_LOG

The service sediment keeps [its own log](./monitoring.md#the-log) in while it serves, as well as writing it to stdout or stderr. sediment makes the service when it does not exist yet. Default `sediment`. Empty turns it off.

#### SEDIMENT_SELF_LOG_LEVEL

The least level of sediment's own log that goes into that service: `trace`, `debug`, `info`, `warn` or `error`. The access line of every request answered below 500 is left out at any level, so producer traffic doesn't fill the service. A 5xx access line is a warning and is kept. Default `info`.

## Testing

#### SEDIMENT_FAULT

For sediment's own recovery tests only: crash on purpose at `after-journal`, `after-segment` or `after-catalog`. Leave it unset.
