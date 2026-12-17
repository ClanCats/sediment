---
description: How long sediment keeps logs, how a daily quota protects it from a runaway sender, how it guards the disk, and when compaction squeezes old data further.
---

# Retention, quotas and disk

## Introduction

A log server's disk only ever fills up. sediment looks after that on its own while it runs: it lets old data go when its time is up, stops a single noisy service from taking everything, keeps the disk from running full, and squeezes old data further at night. You decide the limits; sediment does the housekeeping.

Most of these are set **per service**, so a chatty debug service and a quiet audit trail may be treated differently.

## Per-service settings

Each service has four settings. You may change them in the web UI under **Admin**, then **Services**, or with the admin API, sending only the fields you want to change:

```bash
curl -X PATCH https://logs.example.com/v1/admin/services/billing \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"retention_days": 365, "quota_bytes_day": 2000000000}'
```

| Field | What it does |
|---|---|
| `retention_days` | How long events are kept, 0 to 36500. `0` uses the server's default (`SEDIMENT_RETENTION_DAYS`, 90). |
| `quota_bytes_day` | The most raw bytes the service may send per UTC day. `0` means no quota. |
| `filter` | The secret filter level: `off`, `quick` or `heavy`. See [Keeping secrets out](./secrets.md). |
| `redact` | The service's own redaction rules. Also on [that page](./secrets.md#your-own-redaction-rules). |

Changes apply to what arrives from then on, except retention, which the next check (within a minute) applies to everything stored.

## Retention

Once a minute, sediment lets go of every sealed [segment](./how-it-works.md#keeping-segments) whose newest event arrived longer ago than its service keeps data. Segments go whole, never partly, so an event may stay a little longer than its retention: at most about a day, since segments are sealed at least daily.

Nothing is deleted while a search is still reading it. The files of an expired segment are removed once no running query needs them.

## Quotas

A misbehaving app can log the same line thousands of times a second. A daily quota stops that from crowding out every other service. When a service has sent its `quota_bytes_day` for the current UTC day (counted as raw event bytes), further batches get `429` with a `Retry-After` of the seconds until midnight UTC, and nothing of them is stored.

The clients keep refused batches and try again later, so nothing needs to be done on their side. If the volume is real rather than a bug, raise the quota. The count survives restarts, so a restart does not hand out a second day's worth. Batches arriving at the same instant may each still fit, so a service can go over by at most a batch.

## The disk guard

sediment measures its disk every ten seconds against two marks:

- At the **high-water mark** (85% by default, `SEDIMENT_HIGH_WATER`), it expires the oldest sealed segments of any service, oldest first, until usage is 5 points under the mark. You lose the oldest logs early, but you keep taking new ones.
- At the **critical mark** (95%, `SEDIMENT_CRITICAL`), ingestion answers `503` ("the disk is full", `Retry-After: 30`). Senders keep their batches and retry; sediment takes them again within ten seconds of dropping under the mark.

By default the marks are percentages of the whole file system the data folder is on. If sediment shares the disk with other things, give it a budget of its own in bytes, and the marks apply to that instead:

```bash
SEDIMENT_DISK_BUDGET=200000000000    # 200 GB for sediment's own files
```

Only sealed segments can expire, and the journal always needs some room. If the disk fills with something other than sediment's archive, the guard cannot free it. [When something goes wrong](./troubleshooting.md#ingestion-answers-503) has what to do then.

## Compaction

Fresh blocks are written quickly, at zstd level 9 in blocks of about 4 MiB, because events are arriving and the write path must keep up. Once a segment is sealed, nothing more is ever added to it, so there is time to do better.

In the quiet hours, 02:00 to 06:00 UTC by default, **compaction** rewrites sealed segments into 8 MiB column blocks at zstd level 19. It picks segments whose blocks are below that level or small. The result is noticeably smaller, and searches read fewer, bigger blocks. Nothing is lost: on the Server tab, such segments show up as expired for the reason "compacted".

You may move the window, or turn compaction off, with `SEDIMENT_COMPACT_AT`:

```bash
SEDIMENT_COMPACT_AT=01-05     # 01:00 to 05:00 UTC
SEDIMENT_COMPACT_AT=          # never
```

## Seeing what it did

The **Server** tab of the Admin page shows the disk against its marks, what expired in the last 30 days and why (age, disk or compacted), and the last compaction. The same numbers are in [`/metrics`](./monitoring.md) for alerting.

## Tuning compression

The defaults are good for most logs. If you are curious what other block sizes or levels would do with your own events, `sediment bench` measures it without changing anything:

```bash
sediment bench --service billing
```

It prints, for each block size, zstd level and codec, how small the events got and how fast they were written and read. [Commands](./commands.md#bench) has its options, and [Settings](./configuration.md#storage) lists the knobs.
