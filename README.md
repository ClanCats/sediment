<p align="center">
  <img src="web/public/favicon.svg" width="96" height="96" alt="sediment">
</p>

<h1 align="center">sediment</h1>

<p align="center">
  <a href="https://github.com/ClanCats/sediment/actions/workflows/ci.yml"><img src="https://github.com/ClanCats/sediment/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/ClanCats/sediment/releases/latest"><img src="https://img.shields.io/github/v/release/ClanCats/sediment" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

A compression-first log server. Your apps send it batches over HTTP, it keeps months of logs on a small disk, and it finds every line about one order, user or request in a blink.

- **Small on disk.** Events are packed into zstd blocks per service and rewritten even tighter at night. Repetitive application logs often end up a hundred times smaller than their text.
- **Nothing lost, nothing doubled.** A batch is acknowledged only once it is fsynced, and a retried batch is stored exactly once.
- **One id, months of logs.** Every block keeps a Bloom filter of its traces and attribute values, so a search for one id skips every block that cannot hold it.
- **One binary.** The server, its storage, a web UI and an MCP endpoint for your AI assistant, with an SQLite catalog beside the segment files. No cluster, no schema.

**Documentation: [clancats.github.io/sediment](https://clancats.github.io/sediment)** (also readable right here in [`docs/guide/`](docs/guide/index.md)).

## How small?

Thirty days of Monolog error logs from five production instances of a PHP web app: 167,533 errors, a quarter of them over 10 KB each, 1.48 GiB of text.

| Stored as | Size | Smaller by | Searchable |
|---|--:|--:|:-:|
| Log files | 1.48 GiB | 1× | |
| `gzip -9` | 94.2 MiB | 16× | no |
| `zstd -19` | 5.5 MiB | 278× | no |
| **sediment**, as written | **7.6 MiB** | **199×** | yes |
| **sediment**, after nightly compaction | **5.8 MiB** | **262×** | yes |

sediment keeps each instance as a service, cut into blocks that can each be read on their own, and its sizes include every block's Bloom filter. One `zstd -19` stream over a whole file is a little smaller still, but to find one error in it you unpack all of it. To see what your own logs would do, run [`sediment bench`](docs/guide/commands.md#bench) on a service or a file of events. It changes nothing.

## Install

On a Linux server (amd64 or arm64, glibc: Debian 12+, Ubuntu 22.04+, Fedora, RHEL 10), as root:

```bash
curl -fsSL https://raw.githubusercontent.com/ClanCats/sediment/master/scripts/install.sh \
  | sudo sh -s -- --url https://logs.example.com
```

It installs the newest release as a systemd service on `127.0.0.1:3290`. Put a TLS proxy in front, create the first admin, and you are ready. [Installing on a server](docs/guide/installation.md) walks through it, and [Getting started](docs/guide/index.md) runs sediment on your own machine instead.

## Send and search

```bash
# send an event with an ingest token
curl -X POST https://logs.example.com/v1/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '{"events":[{"level":"error","msg":"payment declined","trace":"req-3f9a","attrs":{"order":58397}}]}'

# find it again, months later, with a user's token
curl "https://logs.example.com/v1/events?service=billing&attr.order=58397&from=90d" \
  -H "Authorization: Bearer $USER_TOKEN"
```

Or open `https://logs.example.com` and search in the web UI, or connect Claude to `https://logs.example.com/mcp`.

## Sending from your apps

- **Log files and program output:** [`sediment-ingest`](docs/guide/ingest.md) uploads files, follows them as loggers write, or reads stdin. It understands JSON, Monolog and plain text.
- **PHP with Monolog 2 or 3:** [`clancats/sediment-monolog`](docs/guide/php.md), a batched, retried, spooled handler with request ids and scopes.
- **Echo and nexus:** [`sediment-client`](docs/guide/echo.md), or one line in a nexus app's `Extensions.eco`.
- **Anything that speaks HTTP:** [the ingest protocol](docs/guide/sending.md) fits on one page.

Secrets are filtered before anything is stored, in every client and again in the server ([Keeping secrets out](docs/guide/secrets.md)).

## Working on sediment

```bash
epm install && (cd client && epm install)
scripts/dev.sh          # server and web UI with hot reload
scripts/test.sh         # every test; --all adds the end-to-end checks
```

[Working on sediment](docs/guide/contributing.md) has the details.

## License

MIT. See [LICENSE](LICENSE).
