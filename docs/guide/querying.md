---
description: Search sediment's logs over HTTP. Filters by service, time, severity, text, trace, attributes and instance, paging, exports, and the live tail.
---

# Searching your logs

## Introduction

Logs are only worth keeping if you can find things in them. sediment gives you three ways to ask:

- **`/v1/events`** answers a search, one page at a time. This is what the web UI's Explore uses.
- **`/v1/export`** streams every matching event, for when you want all of them in a file.
- **`/v1/tail`** keeps a connection open and sends events as they arrive.

All three take the same filters, so once you know how to write one query you know all three. Every request needs a user's token: a login token, a [personal token](./access.md#personal-tokens), or one an assistant got over [OAuth](./mcp.md). An ingest token cannot read.

## A first search

Let's start with the question you will ask most often: "what went wrong in billing in the last hour?"

```bash
curl "https://logs.example.com/v1/events?service=billing&sev=error&from=1h" \
  -H "Authorization: Bearer $USER_TOKEN"
```

```json
{
  "next": null,
  "partial": false,
  "stats": {"candidates": 12, "skipped": 9, "opened": 3, "scanned_bytes": 4113202},
  "data": [
    {
      "seq": 1201,
      "t": "2026-12-16T10:00:00.123Z",
      "t_ns": 1797415200123000000,
      "ingest": "2026-12-16T10:00:00.150Z",
      "service": "billing",
      "severity": "error",
      "instance": "web-1",
      "trace": "req-3f9a",
      "message": "payment declined",
      "attrs": {"order": 58397, "code": "card_declined"}
    }
  ]
}
```

Like every answer of the API, the events are under `data`; what the page says about the search comes before it. Events come newest first. Each one always has `seq` (its place in sediment's order of arrival), `t` and `t_ns` (when it happened), `ingest` (when sediment accepted it), `service`, `severity`, `message` and `attrs`. `level`, `instance`, `stream` and `trace` appear when they are set. `level` is only there when the sender used a level word sediment does not know, such as `audit`; the event is then searched as `info`, and `level` keeps the original word.

`stats` tells you how much work the search took: how many blocks were in the time range (`candidates`), how many the Bloom filters ruled out (`skipped`), and how many were actually opened. We'll see why that matters [below](#writing-fast-queries).

## Filters

Every filter is optional, and all the filters you give must match.

### Services

`service` takes one name or several, separated by commas:

```txt
?service=billing
?service=billing,shop
```

Without it, the search covers every service you are allowed to see. A name that does not exist is an error (`400`, "there is no service 'x'"), so a typo never quietly returns nothing.

### Time

`from` and `to` bound the time an event happened. `from` is included and `to` is not. Each may be:

- **An age before now**: `15m`, `2h`, `7d` (seconds `s`, minutes `m`, hours `h` and days `d`).
- **An RFC 3339 time**: `2026-12-16T10:00:00Z` or `2026-12-16T11:00:00+01:00`. A space instead of the `T` is fine, and no zone means UTC.
- **A unix number** in seconds, milliseconds, microseconds or nanoseconds, told apart by size.

```txt
?from=1h
?from=2026-12-16T00:00:00Z&to=2026-12-17T00:00:00Z
```

A bare date such as `2026-12-16` is not a time on its own; add `T00:00:00Z`.

Without `from`, a search reaches back over everything you keep. That is fine for a trace or an attribute (the Bloom filters make it cheap), but for a broad search a time range is the single best way to keep it fast.

### Severity

`sev` is the **lowest** severity you want: `trace`, `debug`, `info`, `warn`, `error` or `fatal`. So `sev=warn` returns warnings, errors and fatals. The usual synonyms work too (`warning`, `err`, `critical`, `notice` and so on), in any case.

### Text

`q` finds events whose message, or any text attribute, contains the given text:

```txt
?q=card declined
```

It is a plain substring match, not a query language: no `AND`, no quotes, no wildcards. It ignores case, so `q=Card Declined` finds the same events. When case matters, add `exact=1`:

```txt
?q=PaymentGateway&exact=1
```

### Trace

`trace` returns every event of one request, job or build, in any service:

```txt
?trace=req-3f9a
```

It is an exact match. This is the fastest search there is, because a block that does not contain the trace is never opened.

### Attributes

`attr.<key>=<value>` matches events whose attribute has that value. You may repeat it, and all of them must match:

```txt
?attr.order=58397
?attr.customer=1207&attr.http.status=500
```

The value is compared as text: a string as it is, a number or a boolean as JSON writes it. So `attr.order=58397` finds `"order": 58397` as well as `"order": "58397"`. A nested object or array is compared as its JSON.

### Instance

`instance` narrows the search to events from some machines or processes, separated by commas:

```txt
?instance=web-1,web-2
```

There is no Bloom filter for instances, so pair it with a time range. To see which instances a service has sent from, ask `/v1/instances`:

```bash
curl "https://logs.example.com/v1/instances?service=billing" -H "Authorization: Bearer $USER_TOKEN"
```

```json
{"data":[{"name":"web-1","last_seen":"2026-12-16T10:00:00Z"},{"name":"web-2","last_seen":"2026-12-16T09:58:12Z"}]}
```

## Paging through results

A page holds 100 events by default. You may ask for anywhere from 1 to 5000 with `limit`. When there is more, the answer's `next` holds a cursor. Pass it back to get the following page:

```bash
curl "https://logs.example.com/v1/events?service=billing&sev=warn&cursor=1797521950748942000.4" \
  -H "Authorization: Bearer $USER_TOKEN"
```

Keep every other parameter the same and only add the cursor. When `next` is `null`, you have seen everything.

Results are newest first. `order=asc` turns that around, which is handy when you want to read a story from its beginning.

### Partial pages

So, what happens when a search would read a huge amount of data? Every search has a budget: 2 GiB of decompressed data and 30 seconds (`SEDIMENT_QUERY_MAX_BYTES`, `SEDIMENT_QUERY_TIMEOUT`). When the budget runs out, you get what was found so far, with `"partial": true`, a `reason`, and a `next` cursor that continues exactly where the search stopped. Nothing is lost; you may simply ask for the next page. Or, usually better, narrow the search.

If some blocks could not be read at all (a damaged segment, say), the answer lists them in `errors` and still returns everything else. [When something goes wrong](./troubleshooting.md#a-segment-is-damaged) explains what to do about that.

## Writing fast queries

As [How sediment works](./how-it-works.md#finding-things) explains, a search first picks the blocks in its time range, then asks each block's Bloom filter whether it could possibly hold a match. A "no" means the block is skipped without being opened. A few habits make the most of that:

- **Search by trace or attribute when you can.** `trace` and `attr.*` values up to 128 bytes are in the filters, so `attr.order=58397` over 90 days opens only the handful of blocks that mention that order.
- **Give text searches more than one word.** The filters also know the words in each block, but a search only asks about the *inner* words of `q`, the ones with a separator on both sides (the first and last may be cut off mid-word). `q=card declined for order` can skip blocks by `declined` and `for`; `q=declined` alone has no inner word and reads every block in range.
- **Bound the time.** A search with only `sev` or `instance` has nothing to skip by, so it reads everything in its range.

`stats` shows the effect: a good query has `skipped` close to `candidates`.

## Exporting

`/v1/export` takes the same filters, but returns every matching event in one stream, oldest first, with no page limit and no budget. It is meant for saving results to a file or feeding another tool.

The default format is NDJSON, one event per line:

```bash
curl "https://logs.example.com/v1/export?service=billing&from=2026-12-16T00:00:00Z&to=2026-12-17T00:00:00Z" \
  -H "Authorization: Bearer $USER_TOKEN" > billing-2026-12-16.ndjson
```

For reading with your own eyes, or with `grep`, `format=text` gives one line per event:

```bash
curl "https://logs.example.com/v1/export?service=billing&trace=req-3f9a&format=text" \
  -H "Authorization: Bearer $USER_TOKEN"
```

```txt
2026-12-16T10:00:00.123Z ERROR billing payment declined trace=req-3f9a order=58397 code=card_declined
2026-12-16T10:00:01.002Z INFO billing retrying payment trace=req-3f9a order=58397 attempt=2
```

Since an export has no budget, a broad one over months may take a while. If some blocks could not be read, the stream ends with `{"error": ...}` lines that say which.

## Watching live

`/v1/tail` is a stream of [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events). It takes the same filters as a search (except `from` and `to`, since it is always "now") and sends each matching event the moment sediment accepts it, without waiting for blocks to be written:

```bash
curl -N "https://logs.example.com/v1/tail?service=billing&sev=error" \
  -H "Authorization: Bearer $USER_TOKEN"
```

```txt
event: hello
data: {"seq":5,"floor":0}

id: 6
event: log
data: {"seq":6,"t":"2026-12-16T10:00:00.123Z","service":"billing","severity":"error","message":"payment declined",...}
```

The stream opens with a `hello`, then first sends the newest matching events (100 by default; choose with `backlog`, from 0 to 1000), oldest first, so you have some context. After that, each new event is one `log` message whose `id` is its `seq`.

### Resuming after a disconnect

Connections drop. When a client reconnects with the `Last-Event-ID` header (browsers' `EventSource` does this for you) or `?after=<seq>`, it receives every matching event it missed, as long as sediment still has it in memory. The tail keeps the most recent 64 MiB of events for this (`SEDIMENT_TAIL_BYTES`).

If the client was away too long, or the server restarted in between, sediment cannot fill the whole hole from memory. It then sends one `gap` message with the range it could not cover, and carries on:

```txt
event: gap
data: {"after":1180,"floor":1201}
```

A careful client fills that gap with an ordinary search. The web UI's Live switch does exactly that.

A client that reads too slowly to keep up is disconnected, and is expected to reconnect with `Last-Event-ID`. Nothing is lost that way.

## Who sees what

An admin sees every service. A reader may be [limited to some services](./access.md#limiting-a-reader-to-some-services). For a reader:

- `/v1/events` and `/v1/export` quietly leave out services the reader may not see, as if they were not there.
- `/v1/tail` answers `403` when it names a service the reader may not see, since a stream that silently shows nothing would be confusing.

`/v1/services` lists the services you may see, with their volume and compression:

```bash
curl https://logs.example.com/v1/services -H "Authorization: Bearer $USER_TOKEN"
```

```json
{"data":[{"id":1,"name":"billing","retention_days":0,"quota_bytes_day":0,"redact":[],"filter":"quick","actor_attr":"","actor_kind":"ip","created_at":1797415200,"events":48210,"raw_bytes":612368384,"stored_bytes":5537792,"blocks":152,"expired_bytes":0,"ratio":110.58,"last_event":"2026-12-16T10:00:00.123Z"}]}
```
