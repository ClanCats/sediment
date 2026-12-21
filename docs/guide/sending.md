---
description: sediment's ingest protocol. Tokens, events, batches, shared resources, safe retries, what each answer means, and how to name attributes so they are easy to find.
---

# The ingest protocol

## Introduction

sediment speaks one protocol, its own, and it is small enough to fit on this page. A sender posts a batch of JSON events to `POST /v1/ingest` with an ingest token, and sediment answers once the batch is safely on disk.

The server knows nothing about any particular logger. Turning a logger's records into sediment events is the client's job, and for the common cases that job is already done:

| You have | Use |
|---|---|
| Log files, or a program's output | [`sediment-ingest`](./ingest.md): `send`, `follow` or `pipe` |
| PHP with Monolog 2 or 3 | [`clancats/sediment-monolog`](./php.md) |
| An Echo program or a nexus app | [`sediment-client`](./echo.md) |
| A connection you keep open, one line per event | [The TCP line intake](./line-intake.md) |
| Anything else that makes HTTP requests | This page |

If you are writing your own sender, or you are simply curious what the clients do for you, read on.

## The token

Every sender authenticates with an **ingest token**. A token belongs to exactly one service, so the service is never part of the request: the token decides it. You may create one in the web UI (**Admin**, then **Ingest tokens**) or on the server:

```bash
sediment token:create --service billing --name billing-prod-1
```

Send it as a bearer token:

```http
Authorization: Bearer sed_...
```

An ingest token can send logs and nothing else. It cannot read a single line, so it is safe to put in an app's environment. Make one per app or machine, and you may revoke one without disturbing the others.

## An event

An event is one JSON object. Every field is optional, though an event without a message is rarely useful:

```json
{
  "t": "2026-12-16T10:00:00.123Z",
  "level": "error",
  "msg": "payment declined",
  "trace": "req-3f9a",
  "instance": "web-1",
  "stream": "app",
  "attrs": {"order": 58397, "user": 42, "code": "card_declined"}
}
```

| Field | What it holds |
|---|---|
| `t` | When it happened. RFC 3339 (`2026-12-17T00:00:23.435589+01:00`; a space instead of the `T` is fine, and a missing zone is read as UTC), or a unix number in seconds, milliseconds, microseconds or nanoseconds, told apart by size. Left out, it is the moment sediment received the event. |
| `level` | `trace`, `debug`, `info`, `warn`, `error` or `fatal`. Common synonyms (`warning`, `err`, `notice`, `critical`, `crit`, `alert`, `emergency`, `emerg`, `panic`) map to the nearest. Any other word is kept as it was and searched as `info`. |
| `msg` | The text, kept exactly, line breaks included. |
| `trace` | Groups the events of one request, job or build. The web UI and the assistants follow it. |
| `instance` | The machine, pod or process the event came from. |
| `stream` | `stdout`, `stderr`, `app`, or whatever you like. |
| `attrs` | An object of attributes. Strings, numbers, booleans, null, nested objects and arrays are all kept as they are. |

For convenience, every other member of the object becomes an attribute too, so these two events are the same:

```json
{"msg": "payment declined", "order": 58397}
{"msg": "payment declined", "attrs": {"order": 58397}}
```

Only the names above are read. A `message`, a `time` or a Monolog `context` arrives as an attribute with that name, not as the message or the time. If your logger uses other names, map them in the sender (or let [`sediment-ingest --format json`](./ingest.md#formats) do it).

## A batch

A batch wraps events with three optional members:

```http
POST /v1/ingest
Authorization: Bearer sed_...
Content-Type: application/json
```

```json
{
  "producer": "billing-prod-1",
  "batch": 4711,
  "resource": {"instance": "web-1", "pid": 3121, "env": "prod", "version": "1.4.2"},
  "events": [
    {"t": "2026-12-16T10:00:00.123Z", "level": "error", "msg": "payment declined",
     "trace": "req-3f9a", "attrs": {"order": 58397, "code": "card_declined"}},
    {"level": "info", "msg": "retrying", "trace": "req-3f9a", "attempt": 2}
  ]
}
```

The answer comes once the whole batch is fsynced:

```json
{"data": {"accepted": 2, "first_seq": 1201, "last_seq": 1202, "duplicate": false}}
```

### Sharing a resource

Often every event of a batch comes from the same place: the same host, process and deployment. Rather than repeating that on every event, you may send it once as the `resource`. sediment applies it to each event like this:

- `instance`, `stream` and `trace` fill those fields on any event that has none of its own.
- Every other member becomes an attribute of each event that does not have it already.

So, in the batch above, both events get `instance: web-1` and the attributes `pid`, `env` and `version`. The clients put the host name, the process and the program in the resource for you. It is a good place for whatever tells your deployments apart, such as `env`, `version` or `region`.

### Other shapes

You are not limited to the batch object. sediment also accepts:

- **A bare JSON array** of events, without producer, batch or resource.
- **NDJSON**, one event per line, with `Content-Type: application/x-ndjson`. The producer, batch and resource then travel in the `X-Sediment-Producer`, `X-Sediment-Batch` and `X-Sediment-Resource` (a JSON object) headers.
- **Either one gzipped**, with `Content-Encoding: gzip`. Logs shrink five to ten times this way, so on a slow link it is the biggest saving there is. The size limit counts the bytes after inflating.

## Sending twice is safe

Networks fail at the worst moments. A request may time out after sediment stored the batch but before you saw the answer. Did it arrive? You do not have to guess.

`producer` is a name that stays the same for one sender. A host name plus the program works; a random id written to a file once works even better. `batch` is a number that is different for each batch from that producer. When a request fails or times out, **send the same body again, with the same producer and batch number**. If sediment already stored it, it answers `200` with `"duplicate": true` and stores nothing new.

Retries are recognised for 24 hours (`SEDIMENT_DEDUP_WINDOW`). Without `producer` and `batch`, every request is stored, so a retry after a lost answer may store the batch twice.

## Answers

Every answer tells the sender exactly what to do next:

| Status | What it means | What to do |
|---|---|---|
| `200` | Stored, or already stored (`"duplicate": true`). | Send the next batch. |
| `400` | Not JSON, not a batch, a `resource` that is not an object, or a time that is not a time. The answer says where. | Fix the sender. Retrying the same body will not help. |
| `401`, `403` | No token, an unknown or revoked token, or a token that is not an ingest token. | Fix the token. Keep the batch and retry later. |
| `413` | An event is bigger than 1 MiB (`SEDIMENT_MAX_EVENT`), the batch is bigger than 8 MiB (`SEDIMENT_MAX_BATCH`, counted inflated), or its resource repeated on every event would be. When one event is too big, `index` names it. | Split the batch, or shorten the event or the resource. |
| `415` | A `Content-Encoding` other than `gzip`. | Send gzip, or nothing. |
| `429` | The service has sent its daily quota. `Retry-After` is the number of seconds until midnight UTC. | Keep the batch and retry after that. |
| `503` | Busy (`Retry-After: 1`), not running (`5`), or the disk is at its critical mark (`30`). | Retry the same body after that. |
| `500` | The journal could not write. | Retry the same body later. |

Two promises hold for every refusal: **nothing of a refused batch is stored, and nothing is ever cut short.** A batch is either kept whole or not at all.

### Retrying well

When you retry, back off: wait about half a second, double the wait after each failure up to about 30 seconds, and add some randomness so many senders do not all retry at the same instant. Honour `Retry-After` when it is there.

For the batches themselves, aim for a few hundred KB to a few MB, sent about once a second while there is traffic. That is far kinder to both ends than one request per log line.

## Where an event came from

Each stored event knows its service (from the token), the time it happened, and the time sediment accepted it. Its `instance` comes from the event, else from its batch's resource. When neither says anything, sediment uses the producer name, and failing that, the sender's address.

The web UI offers the instances each service has sent from as its host picker, and you may filter by them in every search (`instance=web-1,web-2`).

## Naming attributes so you find them later

What you put in `trace` and `attrs` is what you will search by, months from now. Each stored block keeps a Bloom filter of its traces and short attribute values (up to 128 bytes, not objects or arrays), so a search for one value skips every block that cannot hold it. "Everything about order 58397 over 90 days" opens only the few blocks that mention it.

That only works if the same thing has the same name everywhere. A few conventions that serve well:

- Business objects by their plain name: `user`, `order`, `customer`, `invoice`.
- A request as `http.method`, `http.path` and `http.status`.
- An error as `exception.class`, `exception.file` and `exception.line`.

The clients follow these conventions already, so if your senders do too, one search finds an order's story across every app.

## A sender in one line

For a deploy script or a cron job, `curl` is all you need:

```bash
curl -sS -X POST https://logs.example.com/v1/ingest \
  -H "Authorization: Bearer $SEDIMENT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"producer":"deploy-script","batch":'"$(date +%s%N)"',"resource":{"instance":"'"$(hostname)"'"},"events":[{"level":"info","msg":"deploy finished","attrs":{"version":"1.4.2"}}]}'
```

For anything long-running, one of the clients will serve you better: they batch, compress, retry with the same number and spool to disk while sediment is away, so you never have to think about any of the above.
