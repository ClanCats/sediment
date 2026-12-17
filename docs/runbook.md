# sediment runbook

How to run sediment on a Linux server, back it up, and what to do when something goes wrong. The
design and every setting are in `docs/plan.md`; sending logs is in `docs/ingest.md`.

## Install

sediment is one binary. Build it where `echoc` is (`echoc build`, then `ecobuild/sediment`); the
machine it runs on needs libzstd and zlib:

```sh
apt install libzstd1 zlib1g          # to run
apt install libzstd-dev zlib1g-dev   # to build
```

Then, as root, with the files from `deploy/`:

```sh
useradd --system --home /var/lib/sediment --shell /usr/sbin/nologin sediment
install -m 0755 ecobuild/sediment /usr/local/bin/sediment
install -d -m 0750 /etc/sediment
install -m 0640 -o root -g sediment deploy/sediment.env.example /etc/sediment/sediment.env
$EDITOR /etc/sediment/sediment.env             # NEXUS_APP_URL, the intake, the disk
install -m 0644 deploy/sediment.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now sediment
```

sediment listens on `127.0.0.1:3290` and speaks plain HTTP: put a TLS proxy (nginx, Caddy) in
front of it, and of the line intake when producers reach it over a network.

The first admin and the first ingest token, as the service user so the files stay its own:

```sh
as_sediment() { sudo -u sediment sh -c 'set -a; . /etc/sediment/sediment.env; set +a; exec "$@"' sh "$@"; }
as_sediment sediment user:create --email you@example.com --password '...' --admin
as_sediment sediment token:create --service billing --name prod
```

Every `sediment` command below runs this way (`as_sediment sediment check`), so it reads the same
settings and data folder as the server.

Commands beside the running server are safe: they never start the write path.

## What is where

Everything is in `SEDIMENT_DATA` (`/var/lib/sediment`):

| Path | What |
|---|---|
| `catalog.sqlite` (+ `-wal`, `-shm`) | users, tokens, services, segments, blocks, statistics |
| `catalog.snapshot.sqlite` | a copy of the catalog, daily; a rebuild takes users and tokens from it |
| `journal/*.wal` | accepted batches not yet published; deleted once they are |
| `segments/<service>/<id>.seg` | the archive |
| `segments/<service>/service.json` | the service's name and settings, for a rebuild |
| `secret.key` | signs browser sessions |
| `LOCK` | held by the running server |

The catalog, its snapshot, `secret.key` and every backup hold password and token hashes: keep them
as private as the logs.

## Watching it

- `GET /api/health`: `{"ok":true}` while the process answers.
- The Admin page, server tab: the write path, the journal queue, what is stored, the disk with its
  marks, what expired, the last compaction.
- `GET /metrics` with an admin token (`sediment token:create --user you@example.com --name
  prometheus`): Prometheus text. Worth alerting on:
  - `sediment_up == 0`: the write path stopped (a fault); ingestion answers 503 until a restart.
  - `sediment_disk_state > 0`: over the high-water mark (expiring) or the critical one (refusing).
  - `rate(sediment_ingest_batches_total{result=~"busy|disk_full|over_quota"}[5m]) > 0`.
  - `sediment_segments{state="damaged"} > 0`.
  - `sediment_journal_queue` near `sediment_journal_queue_limit`.
- The log (`journalctl -u sediment`): recovery at every start says what it replayed and cut, and
  every expiry, compaction and problem is a line.

## Backups

`sediment backup <dir>` copies the data folder into a new folder beside the running server: the
journal, a consistent copy of the catalog, every segment it names, the sidecars, `secret.key`, and
a `manifest.json` with every file's size and crc32c. Exit 1 means it is not complete (most often:
a segment expired while it ran); run it again.

The nightly timer keeps the newest seven:

```sh
install -m 0755 deploy/sediment-backup.sh /usr/local/bin/
install -m 0644 deploy/sediment-backup.service deploy/sediment-backup.timer /etc/systemd/system/
install -d -o sediment -g sediment -m 0750 /var/backups/sediment
systemctl daemon-reload && systemctl enable --now sediment-backup.timer
```

A backup on the same disk survives a broken catalog, not a broken disk: copy the folders off the
machine (rsync, restic) too.

**Restore** into a new, empty folder, then point the server at it:

```sh
sediment restore /var/backups/sediment/2026-12-17T013000Z /var/lib/sediment-restored
systemctl stop sediment
mv /var/lib/sediment /var/lib/sediment-old && mv /var/lib/sediment-restored /var/lib/sediment
chown -R sediment:sediment /var/lib/sediment
systemctl start sediment
```

`restore` refuses a backup whose files are not what `backup` wrote, and reads every block back
before it says it is done. The first start replays the journal's unpublished events. Practise it
now and then on a spare folder: a restore nobody tried is a hope.

## When something is wrong

**Ingestion answers 503.** The answer says why:

- *busy*: more batches than `SEDIMENT_JOURNAL_QUEUE` wait for the disk. Short bursts are fine
  (clients retry); steady, the disk is too slow.
- *the disk is full*: usage is over `SEDIMENT_CRITICAL`. Expiry runs at `SEDIMENT_HIGH_WATER`
  already, oldest first, but only sealed segments expire and the journal still needs room. Free
  space, give a bigger `SEDIMENT_DISK_BUDGET`, or shorten services' retention; it takes batches
  again within 10 s of being under the mark.
- *ingestion is not running*: the write path stopped after a write failed (the log says what).
  Fix the cause (usually the disk), then `systemctl restart sediment`: recovery replays the
  journal, nothing accepted is lost.

**Ingestion answers 429.** A service sent its `quota_bytes_day`. It may send again at midnight UTC
(`Retry-After`); raise the quota on the Admin page if the volume is real.

**The catalog is damaged or lost.** `serve` notices at start and rebuilds it from the segments
(the old file is kept as `catalog.broken-<ns>.sqlite`). By hand, server stopped:
`sediment rebuild-catalog`. Users and tokens come from the old catalog or the snapshot.

**A segment is damaged.** `sediment check` reads every block and says which. A damaged segment
stays out of queries. Copy its file back from a backup (`segments/<service>/<id>.seg`) with the
server stopped, run `sediment rebuild-catalog` (which takes the segment from the file again), then
`check`.

**The data folder moved** (new disk, restored elsewhere): start the server on it; it points the
catalog at the new place by itself.

## Upgrades

Stop, replace the binary, start. The catalog's schema moves forward by itself at the first start
(`meta.schema`). An older binary on a newer catalog is not supported: take a backup before an
upgrade if you might go back.
