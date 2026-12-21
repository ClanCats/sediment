---
description: Work on sediment itself. Run it locally with the web UI on hot reload, run the tests and end-to-end checks, and how CI turns every green push into a release.
---

# Working on sediment

## Introduction

Thank you for wanting to improve sediment! This page gets you from a fresh clone to a running development server, shows where things live, and explains how a change becomes a release.

## Getting set up

You will need:

- the Echo compiler, `echoc` 0.18 or newer, with `epm` ([installing Echo](https://echoc.dev/guide/installation));
- libzstd and zlib, plus libsqlite3 and libcurl on Linux (`brew install zstd` on macOS; `apt install libzstd-dev zlib1g-dev libsqlite3-dev libcurl4-openssl-dev` on Debian and Ubuntu);
- Node 22, only if you change the web UI;
- PHP 8.1 or newer with Composer, only if you change the PHP client.

`client/php` is a git submodule ([ClanCats/sediment-monolog](https://github.com/ClanCats/sediment-monolog), the Composer package). Clone with `--recurse-submodules`, or fetch it later with `git submodule update --init`.

Then fetch the Echo dependencies. `client/` is a workspace of its own, and its install covers the filter, the ingester and the nexus extension too:

```bash
epm install
(cd client && epm install)
```

## Running it locally

`scripts/dev.sh` does everything at once:

```bash
scripts/dev.sh
```

It builds sediment, and on the first run creates an admin (`dev@example.test`, password `devpassword`) and an ingest token for a `dev` service, kept in `var/dev.env`. Then it starts the server on <http://127.0.0.1:3290> and the web UI with hot reload on <http://localhost:5173>, and prints a `curl` command to send a first event. `Ctrl-C` stops both.

Blocks are written after 200 ms instead of five seconds here, so what you send is searchable almost at once. If you are not touching the web UI, `scripts/dev.sh --no-web` runs only the server. `SEDIMENT_DATA`, `PORT` and `SEDIMENT_FLUSH_AGE` override the defaults.

## Where things live

| Path | What it is |
|---|---|
| `src/` | The server: `Journal`, `Pipeline`, `Store`, `Catalog` and `Lifecycle` are the write path and housekeeping, `Query` and `Tail` the read side, and `Actions`, `Tools` and `Commands` the doors onto the services. [How the code is laid out](./architecture.md) has every folder. |
| `client/` | The Echo client, with `filter/` (the secret filter), `ingest/` (`sediment-ingest`), `nexus/` (the nexus extension) and `php/` (the Monolog package, a submodule). |
| `web/` | The web UI, in React. |
| `c/` | Small C shims for zstd, zlib and file I/O. |
| `deploy/` | The systemd units and the settings file a release ships. |
| `scripts/` | Development, test, install and update scripts. |
| `docs/` | These docs. |

## The web UI

The web UI lives in `web/`. It is built into `web/dist` and embedded in the binary through `src/Web/Assets.eco`. Both are committed, so building the server never needs Node.

While you work on it, `scripts/dev.sh` serves it with hot reload. You may also run Vite on its own against any running sediment:

```bash
cd web
SEDIMENT_URL=http://127.0.0.1:3290 npm run dev
```

When you are done, rebuild the bundle and the server, and commit both:

```bash
scripts/web.sh
echoc build
```

CI checks that the committed bundle matches its sources, so a forgotten `scripts/web.sh` fails the build rather than shipping a stale UI.

## Tests

```bash
scripts/test.sh
```

This runs, in order: the unit tests (formats, codecs, the zstd and file shims), the integration tests (the app in process on a temporary folder, including a crash at every step of the commit protocol, redaction, reader scoping, the admin API and the MCP tools), then the secret filter, the Echo client, the ingester and the nexus extension. If PHP and the PHP client's Composer dependencies are there, the Monolog handler's tests run too.

`scripts/test.sh --all` adds the end-to-end checks, each against a real server:

- `scripts/client-check.sh`: the Echo client sending, spooling while the server is down, draining, and a resent batch stored once.
- `scripts/ingest-check.sh`: `sediment-ingest` with appends, a new daily file, a stack trace, a stop and restart, and a truncation.
- `scripts/monolog-check.sh`: real Monolog through the line intake across a server restart, and through `SedimentHandler` up, down and back.

The web UI has its own checks in `web/`: `npm run typecheck` and `npm test`. For the PHP client, `php client/php/tests/run.php` runs its tests on Monolog 3, and `scripts/monolog2-check.sh` on Monolog 2. Commit PHP changes in the submodule and push them to sediment-monolog first, then commit the moved submodule pointer here. A release of the package is a tag in sediment-monolog.

## The docs

These docs are built with [ecodoc](https://github.com/echolang/ecodoc). From the repository root:

```bash
ecodoc dev       # serves them on http://localhost:3246 and rebuilds on save
```

Every page is a Markdown file in `docs/guide/`, and the sidebar is in `docs/docs.eco`. A push to `master` publishes them to GitHub Pages.

## CI and releases

Every push and pull request runs CI: the Echo tests (with `--all`) on Linux and macOS, the PHP client on PHP 8.1 and 8.4 against Monolog 3 and 2, and the web UI's checks.

Every push to `master` that passes CI becomes a release on its own. The release workflow builds sediment for Linux amd64 and arm64, installs each build with `scripts/install.sh` in a bare Debian and checks that it serves, then tags the commit and publishes both archives with their `SHA256SUMS`.

The version comes from `#[version]` in `module.eco`. The first release of a version is exactly that version (say `v0.2.0`); every release after it is the next patch (`v0.2.1`, `v0.2.2`, ...). To start a new minor or major version, raise `#[version]`.
