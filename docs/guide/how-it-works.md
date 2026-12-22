---
description: The life of a batch in sediment, from the fsynced journal to compressed blocks, segments and the catalog, and why lookups by one id stay cheap over months.
---

# How sediment works

## Introduction

You can use sediment for a long time without knowing any of this. Still, when you understand how a tool works, you trust it more, you tune it better, and the odd number on the admin page stops looking mysterious. This page follows one batch from the moment it arrives until, months later, it expires.

If not every detail clicks on the first read, that is perfectly fine. The words introduced here (journal, block, segment, catalog) come back throughout the docs, and they will feel familiar soon enough.

## The life of a batch

### Arriving: the journal

A producer sends a batch to `POST /v1/ingest`. sediment parses it, filters secrets out of it, checks the service's quota, and appends it to the **journal**: plain files in `journal/` that exist for one reason, durability.

The journal gathers batches for a couple of milliseconds and then makes one `fsync` cover all of them. Only after that sync does the producer get its `200`. That is the whole promise: **an acknowledged batch survives a crash, a power cut, or a `kill -9`.** If the server dies a moment later, the next start replays the journal and nothing acknowledged is lost.

This is also where retries are recognised. When a batch carries a `producer` and a `batch` number that sediment has already stored, it answers `"duplicate": true` and writes nothing. See [The ingest protocol](./sending.md#sending-twice-is-safe) for how senders use this.

### Packing: blocks

Next, the pipeline collects each service's events into a **block**. A block is written when it holds about 4 MiB of raw events (`SEDIMENT_BLOCK_BYTES`) or when its oldest event has waited five seconds (`SEDIMENT_FLUSH_AGE`), whichever comes first. That wait is why a fresh event takes a few seconds to show up in a search. The live tail shows it at once, because the tail reads straight from what was just accepted.

Encoding a block is where the compression happens. sediment tries two layouts and keeps whichever comes out smaller:

- **Frames** (codec 1): events one after another, close to how they arrived.
- **Columns** (codec 2): every field stored together, times with times, messages with messages, and repeated message shapes turned into templates. Log lines repeat themselves endlessly, so this usually wins by a wide margin.

The result is then compressed with zstd. Think of it as two passes: the encoder makes the data boring, and zstd makes boring data tiny.

Every block also gets a small **Bloom filter**, a compact summary that can answer "does this block possibly contain X?" with a certain "no" or a "maybe". It records the block's traces, its short attribute values (like `order=58397`) and the words of its text. We'll see why that matters in a moment.

### Keeping: segments

Blocks are appended to the service's current **segment**, a file in `segments/<service>/`. A segment is sealed when it reaches 256 MiB or is a day old (`SEDIMENT_SEGMENT_BYTES`, `SEDIMENT_SEGMENT_AGE`), and a new one begins.

Each block in a segment carries its own header and checksum, so a segment file describes itself completely. You will see in a minute why that is reassuring.

### Publishing: the catalog

Finally, the block is published in the **catalog**, an SQLite database (`catalog.sqlite`) that knows every block: its service, its time range, its sequence numbers, its size and its Bloom filter. The catalog also holds service settings. Users, tokens and OAuth grants live beside it, in the app's database (`app.sqlite`).

Once a block is published, the journal entries it came from are no longer needed, and their files are deleted. We've now traced the whole write path: **journal for safety, blocks for size, segments for storage, catalog for finding things.**

## Finding things

So, how does a query avoid reading months of logs? It asks the catalog first. Say you search for `attr.order=58397` over 90 days:

1. The catalog picks the blocks of the right services whose time range overlaps the 90 days.
2. For each one, it asks the Bloom filter whether `order=58397` might be inside. Most blocks answer a certain "no" and are skipped without being opened.
3. Only the few remaining blocks are decompressed and scanned.

That is why "everything about one order, user or request" stays fast no matter how long you keep logs. The same goes for a `trace`, and, a little less sharply, for words in a text search. A search for just a time range and a severity has nothing to skip by, so it reads every block in that range. Narrow the time when you can. [Searching your logs](./querying.md) has tips for writing queries that skip a lot.

## Settling: compaction and expiry

Logs that have stopped arriving still have room to shrink. In the quiet hours (02:00 to 06:00 UTC by default, `SEDIMENT_COMPACT_AT`), **compaction** rewrites sealed segments into bigger 8 MiB column blocks at zstd level 19. It is slower to write but much tighter, and sealed segments are never written to again, so the time is spent only once.

Eventually, data leaves. A sealed segment **expires** as a whole when it is older than its service's retention (90 days unless you choose otherwise), or earlier when the disk crosses its high-water mark, oldest first. [Retention, quotas and disk](./storage.md) has the details.

## The data folder

Everything above lives in one folder, `SEDIMENT_DATA` (`/var/lib/sediment` on a server):

| Path | What it holds |
|---|---|
| `catalog.sqlite` | Services, producers' batch numbers, segments, blocks and statistics. |
| `catalog.snapshot.sqlite` | A copy of the catalog, taken at every start and once a day (`SEDIMENT_SNAPSHOT_EVERY`). |
| `catalog.broken-<ns>.sqlite` | A catalog that a rebuild replaced, kept for you to inspect. Delete it when you are done. |
| `journal/*.wal` | Accepted batches that are not yet in a published block. Deleted as soon as they are. |
| `segments/<service>/<id>.seg` | The archive: a header, then self-describing, checksummed blocks. |
| `segments/<service>/service.json` | The service's name and settings, rewritten on every change. |
| `app.sqlite` | The app's database: users, browser sessions, every token (password and token hashes, never a session's secret), OAuth clients and grants, [Guard](./guard.md)'s rules, actors, statistics, strikes, bans and allow list, and the [metrics](./metrics.md) with their counts, the events they point to, their learned rates and episodes. Not part of the catalog, so a rebuild leaves it alone. Elsewhere when `NEXUS_DATABASE_URL` says so. |
| `secret.key` | Signs browser sessions. Made at the first start unless `NEXUS_AUTH_KEY` is set. |
| `LOCK` | Held by the running server, so two servers never share one folder. |

::: warning Guard the catalog like the logs
`app.sqlite`, `secret.key` and every backup contain password and token hashes. Keep them as private as the logs themselves.
:::

## When the catalog breaks

Here is the reassuring part we promised. Because every segment describes itself, the catalog can always be rebuilt from the segment files. If the catalog is missing, will not open, fails SQLite's own check, or is missing blocks that the segments hold, `serve` notices at start and rebuilds it before it takes any traffic. Services come from the old catalog where it still reads, otherwise from the snapshot, and service names also from each `service.json`. Users and tokens are in `app.sqlite`, which a rebuild never touches.

A rebuild never deletes a segment that holds a block. You may also run it by hand with the server stopped: `sediment rebuild-catalog`. [When something goes wrong](./troubleshooting.md) walks through it.
