---
description: What to do when sediment answers 503 or 429, when the catalog is damaged or lost, when a segment is damaged, and when the data folder moved.
---

# When something goes wrong

## Introduction

Most problems with a log server come down to a few causes: the disk, a sender that sends too much, or a file that got damaged. sediment is built so that none of them loses data it acknowledged, and so that each one tells you what it is. This page goes through them one at a time.

Before anything else, two places usually tell you what is going on: the **Server** tab of the Admin page, and the log (`journalctl -u sediment`). See [Watching it](./monitoring.md).

## Ingestion answers 503

A `503` means "not right now". Senders keep their batches and retry, so nothing is lost while you look into it. The answer says which of three things it is.

### "busy"

More batches are waiting for the disk than `SEDIMENT_JOURNAL_QUEUE` (1024) allows. Short bursts are fine: clients retry after a second, and the queue drains. If it happens steadily, the disk is too slow for the volume, and a faster disk is the real fix.

### "the disk is full"

Disk usage is over `SEDIMENT_CRITICAL`. sediment has already been expiring the oldest segments since the high-water mark, but it can only expire sealed segments, and the journal still needs room. To get going again, you may:

- free space on the disk, if something else filled it;
- give sediment a bigger `SEDIMENT_DISK_BUDGET`, if it has one;
- shorten some services' retention, which takes effect within a minute.

Within ten seconds of usage dropping under the mark, sediment takes batches again. [Retention, quotas and disk](./storage.md#the-disk-guard) explains the marks.

### "ingestion is not running"

The write path stopped because a write failed. It stops on purpose, so nothing is ever published out of order. The log says what failed, and it is usually the disk. Fix the cause, then restart:

```bash
systemctl restart sediment
```

At start, recovery replays the journal. Nothing that was acknowledged is lost.

## Ingestion answers 429

A service has sent its daily quota (`quota_bytes_day`). It may send again at midnight UTC; the `Retry-After` header says how many seconds that is. If the volume is a bug in the app (a log line in a loop, say), fix the app. If the volume is real, raise the quota under **Admin**, then **Services**.

## The catalog is damaged or lost

This sounds scary, but sediment has your back. Every segment file describes its own blocks, so the catalog can always be rebuilt from them. `serve` checks the catalog at every start; when it is missing, will not open, fails SQLite's check, or is missing blocks the segments hold, it rebuilds it before taking any traffic. The old file is kept as `catalog.broken-<ns>.sqlite` for you to look at.

You may also rebuild by hand, with the server stopped:

```bash
systemctl stop sediment
as_sediment sediment rebuild-catalog
systemctl start sediment
```

Users, tokens and services come back from the old catalog where it still reads, otherwise from the daily snapshot (`catalog.snapshot.sqlite`), and service names also from each segment folder's `service.json`. A rebuild never deletes a segment that holds a block, and never touches `guard.sqlite`, so Guard's rules and bans stay as they were.

## A segment is damaged

A segment whose blocks fail their checksums is marked damaged and left out of searches; searches that would have read it say so in `errors`. To find out which segments are affected, read every block back:

```bash
as_sediment sediment check
```

It prints each problem, then a summary, and exits with `1` if there were any. It is safe to run beside the server.

To repair a damaged segment, copy its file back from a [backup](./backups.md) and let the catalog pick it up again:

```bash
systemctl stop sediment
cp /var/backups/sediment/2026-12-17T013000Z/segments/billing/42.seg /var/lib/sediment/segments/billing/42.seg
chown sediment:sediment /var/lib/sediment/segments/billing/42.seg
as_sediment sediment rebuild-catalog
systemctl start sediment
as_sediment sediment check
```

## The data folder moved

New disk, restored elsewhere, renamed? Start the server on the new folder. It notices that the catalog names another place and points it at the new one by itself.

## A sender's events are not showing up

A few things to check, in order:

1. **Did sediment accept them?** The sender's own log, or `stats()` in the [PHP](./php.md#staying-out-of-the-way) and [Echo](./echo.md#flushing-and-stats) clients, says whether batches were sent or refused.
2. **Are you looking at the right service and time?** An event's time is the time it says it happened, which may be hours off if the sender's clock or time zone is. Try a wider time range, or search by `trace`.
3. **Is it just very fresh?** Stored events become searchable once their block is written, up to five seconds after they arrive (`SEDIMENT_FLUSH_AGE`). The Live switch in Explore shows them at once.
4. **Do you have access?** A reader limited to some services does not see the others.
