---
description: Every sediment command with its options. serve, user:create, token:create, check, rebuild-catalog, backup, restore and bench.
---

# Commands

The `sediment` binary is the server and its own toolbox. Every command reads the same [settings](./configuration.md), so run it with the server's environment loaded. On a server, that means as the service user (see [the `as_sediment` helper](./installation.md#the-first-admin-and-ingest-token)).

Commands next to a running server are safe: only `serve` starts the write path. `rebuild-catalog` is the one that wants the server stopped, and it says so if it is not.

`sediment --help` lists the commands, and `sediment <command> --help` explains one. Every command also takes `--env-file <path>` to read settings from a file, and `--mode`.

## Running

#### serve

Answers requests until it is stopped. On start, it recovers: it replays the journal, and [rebuilds the catalog](./troubleshooting.md#the-catalog-is-damaged-or-lost) if it needs to. On stop (SIGTERM), it publishes everything it accepted before it exits.

```bash
sediment serve
sediment serve --listen 127.0.0.1:3290
```

`--listen` overrides `NEXUS_LISTEN`.

## Users and tokens

#### user:create

Adds a user: an admin, or a reader of every service or only of some.

```bash
sediment user:create --email you@example.com --password 'a long password' --admin
sediment user:create --email dana@example.com --password 'a long password' --scope billing --scope shop
```

| Option | What it does |
|---|---|
| `--email` | What they sign in with. |
| `--password` | 10 to 200 bytes. |
| `--admin` | Makes an admin. Without it, a reader. |
| `--scope <service>` | Limits a reader to this service. Repeat for more. The service must exist. |

#### token:create

Makes a token that never expires, and prints it. Exactly one of `--service`, `--user` or `--blocklist`:

```bash
sediment token:create --service billing --name billing-prod     # an ingest token
sediment token:create --user you@example.com --name prometheus  # a personal token
sediment token:create --blocklist --name edge-firewall           # a list token for Guard's blocklist
```

| Option | What it does |
|---|---|
| `--service <name>` | An ingest token for this service. The service is created if it is new. |
| `--user <email>` | A personal token that reads as this user. |
| `--blocklist` | A list token, which reads [Guard's blocklist](./guard.md#fetching-the-blocklist) and nothing else. |
| `--name <name>` | What the token is for, so you know what to revoke later. Default `cli`. |

[Users, roles and tokens](./access.md#tokens) explains the kinds of tokens.

## Checking and repairing

#### check

Reads every published block back and compares it with the catalog. It prints each problem, then a summary, and exits with `1` if there was any problem. Safe beside a running server.

```bash
sediment check
```

```txt
5 blocks, 7 events checked, 0 problem(s)
```

#### rebuild-catalog

Makes the catalog again from the segment files, with the server stopped. The old catalog is kept as `catalog.broken-<ns>.sqlite`. [When something goes wrong](./troubleshooting.md#the-catalog-is-damaged-or-lost) explains when you would want this.

```bash
sediment rebuild-catalog
```

Every other command except `restore` refuses to run on a damaged catalog, and points you here.

## Backups

#### backup

Copies the data folder (catalog, segments, journal, `secret.key`) into a new or empty folder, beside a running server. Exits with `1` if the copy is incomplete, most often because a segment expired while it ran; run it again.

```bash
sediment backup /var/backups/sediment/2026-12-17T013000Z
```

#### restore

Restores a backup into a new data folder and checks every block of it.

```bash
sediment restore /var/backups/sediment/2026-12-17T013000Z /var/lib/sediment-restored
```

[Backups and restores](./backups.md) walks through both.

## Tuning

#### bench

Stores a service's events (or a file of events) every way there is, and compares: for each block size, zstd level and codec, how small they got and how fast they were written and read. It changes nothing.

```bash
sediment bench --service billing
sediment bench events.ndjson --blocks 1m,4m --levels 3,9,19
```

| Option | What it does |
|---|---|
| `<events.ndjson>` | A file of events to measure, instead of a service's. |
| `--service <name>` | The service whose stored events to measure. |
| `--blocks` | Block sizes to try. Default `256k,1m,4m,8m`. |
| `--levels` | zstd levels to try. Default `1,3,6,9,19`. |
| `--needles 'a\|b'` | Also measure what text filters would cost and skip for these searches. |
| `--json` | Answer JSON instead of a table. |

## From nexus

A few more commands come from nexus:

- **`env`** lists every setting, its default, and whether it is set.
- **`routes`** lists the HTTP routes.
- **`doctor`** checks that the app boots with the current settings.
- **`auth:prune`** deletes expired tokens, sessions and sign-in grants.
