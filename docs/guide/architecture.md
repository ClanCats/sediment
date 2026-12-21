---
description: How sediment's server code is laid out, and the few places where it deliberately departs from the nexus app layout, with the reason for each.
---

# How the code is laid out

## Introduction

sediment is a nexus app, and most of it follows the nexus app layout: thin doors, rules in services, carbon for the app's records, transformers for every answer. This page shows where each part lives, so a change lands in the right file. It also lists the places where sediment departs from that layout on purpose, so a reviewer doesn't take them for oversights.

## Where each part lives

| Folder | What it holds |
|---|---|
| `src/Actions/` | One HTTP endpoint per file. It reads its input, calls a service and answers through a transformer. |
| `src/Tools/` | The MCP tools. They call the same services and shape the transformer's JSON into compact text (`src/Shape/`). |
| `src/Commands/` | The command line. Each command is a `nexus::Cli` with an input struct, except `restore` (see below). |
| `src/Inputs/` | `#[nexus::input]` structs, one per purpose, with their rules. Query strings use them too, through `nexus::QueryOf<T>`. |
| `src/Rules/` | Input rules that need the app, such as `KnownServices`. |
| `src/Services/` | The rules. Every public method answers `result<T, nexus::Problem>` or `status<nexus::Problem>`. |
| `src/Transformers/` | How each model or value looks in an answer. Every JSON answer has its model under `data`. |
| `src/DB/` | The app's database: carbon models, migrations, and the one-time move of records out of an old catalog. |
| `src/Providers/` | One provider per resource. Each binds its repositories, services, transformers, actions, tools and commands. |
| `src/Logs/` | One `#[nexus::log]` record per log line. |
| `src/Config/` | One `#[nexus::config]` struct per area. Each class is handed only the structs it reads. |
| `src/Types/` | Plain values the layers hand each other: filters, results and the transformers' context. |
| `src/Expr/` | The expression language Guard's rules and the metrics share: lexer, parser and the compiled `Program`. |
| `src/Guard/` | Guard's engine half: the judge, the rules compiled for it and the thread that counts actors. |
| `src/Meter/` | The metrics' engine half: the classifier the encoders run, the meter that keeps the counts, the trainer and the learned rates. |

`App.eco` builds only what the whole app shares (the catalog, the engine, the query readers, the live tail and the metrics) and registers the providers.

## Where sediment departs from the layout

Each of these is deliberate. Please keep them as they are unless the reason given no longer holds.

### The engine core

`Journal`, `Pipeline`, `Store`, `Codec`, `Native`, `Query`, `Tail`, `Intake` and `Lifecycle` are a storage engine, not a web app. They run on threads of their own and keep their state in the catalog (`catalog.sqlite`): segments, blocks, batch numbers, progress, totals, daily statistics, expiries, producers and instances. That state sits on the ingest path, so it stays hand-written SQLite rather than carbon.

The engine classes still take a `nexus::Logger` and their config structs through their constructors. The one exception is the catalog's own rollback, which logs through the process logger because a catalog is opened before any container exists.

### Services stay in the catalog

Users, tokens and OAuth grants moved to the app's database. Services did not: the engine reads them at every turn. A rebuild names them from the sidecars beside the segments, the keeper joins them for retention, and `/metrics` totals them. Segments, blocks and producers refer to a service by its id across the two databases, with no foreign key between them. `Directory` is the cache the engine reads.

### Guard runs on its own thread

Guard counts actors on the same groups of events as the live tail. If it ever falls behind, it drops counts, never events. For that reason it has its own thread and mailbox, and writes through its repositories directly (`BanWriter`) rather than through a nexus task queue backed by the database.

### The meter counts across two databases

The encoders sort every block's events into the metrics that count them, and the coordinator hands what they matched to the meter once the catalog holds the block. The meter writes its counts to the app's database, in a transaction of its own. Each metric remembers how far it counted each service by sequence number, so a block it never heard of (the server stopped between the two commits, or too many waited) is read from the store instead, and nothing is counted twice. The counts are written with query builder statements rather than models, since one flush adds to thousands of buckets. Like Guard, the meter has its own thread and mailbox.

### Answers that are not a `data` envelope

- `/metrics` is Prometheus text, at the path Prometheus expects.
- `/v1/export` and `/v1/tail` are streams: lines of NDJSON or text, and server-sent events. Each line is an event as `Render::event` writes it, with the same fields as `EventTransformer`.
- `/mcp` speaks JSON-RPC, as MCP requires.
- `/v1/guard/blocklist` is a plain list for firewalls, with an `ETag`.

### One raw SQL statement in a migration

`CreateGuardBans` creates the unique index of active bans with a raw `CREATE UNIQUE INDEX … WHERE state = 'active'`. carbon's schema builder has no partial indexes.

### Migrations run at every boot

`Sediment::DB::Migrate` runs the pending migrations before the app takes traffic, so an upgrade is a restart. `migrate` and its friends still work, for looking at what ran.

### The development binary

`sediment-dev` (`dev/main.eco`) is the server with the nexus debug console. Its target only exists with `--define SEDIMENT_DEV`: `nexus gen` writes code for one executable target per manifest, so the second one is hidden from it. CI builds both.

### Tests without nexus-carbon-testing

nexus-carbon-testing pulls in the MySQL driver. Instead, the integration tests boot the real app on SQLite in a temp folder, and `tests/unit/FakeRig.eco` uses carbon's fake driver for the races a real database can't stage on demand.

### `restore` is written by hand

`restore` fills a data folder that no server has opened yet, so it must not boot the app. Booting would open the very files it is about to write. It is a `nexus::Command`, not a `nexus::Cli`.
