---
description: Send logs from any Echo program with sediment-client, or from a nexus app with one line in Extensions.eco.
---

# Echo and nexus

## Introduction

If your program is written in [Echo](https://echoc.dev), you may send to sediment directly from it. There are two packages, both in the sediment repository:

- **`sediment-client`** (`client/`) for any Echo program. You build events and push them; it does the rest.
- **`sediment-client-nexus`** (`client/nexus/`) for [nexus](https://echopack.github.io/nexus) apps. One line in `Extensions.eco` ships everything your app's loggers already write.

Either way, the client batches on a thread of its own, gzips each batch, retries it with the same number until sediment takes it, and keeps unsent batches in a bounded spool. A slow or absent sediment never holds your program up.

## Adding the client

The client packages are not on the Echo package registry yet, so you add them from a checkout of sediment:

```bash
git clone https://github.com/ClanCats/sediment ../sediment
epm add --path ../sediment/client           # any Echo program
epm add --path ../sediment/client/nexus     # a nexus app
epm install
```

## Sending from any Echo program

Here is the whole life of a client: make it, push events, close it.

```echo plain
use Sediment::Client::{Client, Options};

$o = Options('https://logs.example.com', $token);
$c = Client($o);

$c->push(.error('payment declined', trace: $requestId, attrs: ['order' => 58397, 'code' => 'card_declined']));
$c->push(.info('retrying payment', trace: $requestId, attrs: ['order' => 58397, 'attempt' => 2]));

$c->close();
```

`push` returns at once. The event joins the current batch, and a batch goes out when it reaches 512 KB or 2000 events, or when its oldest event has waited a second, whichever comes first.

`close` sends what is left and stops the sender thread. It waits up to five seconds by default; pass another duration if you would like it to wait longer or shorter, for example `$c->close(.secs(2))`.

### Building events

The shorthand `.error(...)`, `.info(...)` and friends exist for every level: `trace`, `debug`, `info`, `warn`, `error` and `fatal`. Each takes the message, then optionally a `trace`, `attrs`, and a time `t` in unix nanoseconds (zero, the default, means "when it was pushed").

When you gather attributes as you go, it is often more convenient to build the event first and add to it:

```echo plain
use Sediment::Client::Event;

$e = Event::error('payment declined', trace: $requestId);
$e->with('order', 58397);
$e->with('code', 'card_declined');
$e->with('retryable', false);
$c->push($e);
```

`with` takes strings, integers, floats, booleans and `json::Value`s. You may also set `$e->instance` and `$e->stream` directly when one event comes from somewhere else than the rest.

### Describing where events come from

Every batch carries a [resource](./sending.md#sharing-a-resource) that sediment applies to each of its events. The client fills in `instance` (your host name), `pid` and `program` for you. You may add what tells your deployments apart:

```echo plain
$o = Options('https://logs.example.com', $token);
$o->resource['env'] = 'prod';
$o->resource['version'] = '1.4.2';
```

### Keeping batches across restarts

By default, batches waiting to be sent live in memory, so they are gone if the process exits while sediment is away. If those logs matter, give the client a spool folder and they are kept on disk instead:

```echo plain
$o = Options('https://logs.example.com', $token, spool: 'var/sediment-spool');
```

The next client that starts with the same folder sends them first, oldest to newest.

### When the spool fills up

The spool holds up to 64 MiB (`maxBytes`). So, what happens past that? By default, the oldest batches are dropped to make room, and counted in `stats()`. If you would rather slow your program down than lose a line, ask `push` to wait for room instead:

```echo plain
use Sediment::Client::Overflow;

$o->overflow = Overflow::block;
```

### Flushing and stats

Sometimes you want to know the events really arrived, for example at the end of a batch job. `flush` sends everything waiting and returns once sediment acknowledged it, or reports why it could not:

```echo plain
$flushed = $c->flush(.secs(10));
if ($flushed->failed()) {
    // timed out, or the client was stopped
}
```

`stats()` tells you how the client is doing:

```echo plain
$s = $c->stats();
echo "sent={$s->sent} queued={$s->queued} dropped={$s->dropped} refused={$s->refused}";
```

`refused` counts batches sediment turned away as malformed or too big (answers 400, 413, 415 and 422). Those are never retried. `lastError` holds the most recent problem as text.

### Filtering secrets

Before an event leaves the process, the client masks the values of secret-looking keys such as `password`, `token` or `api_key` (the `quick` level). You may ask for the `heavy` level, which also searches messages and text values, and add keys of your own:

```echo plain
$o->filter = .heavy;
$o->redact = ['iban', 'birthdate'];
```

[Keeping secrets out](./secrets.md) explains what each level catches.

### All the options

| Option | Default | What it does |
|---|---|---|
| `url` | | The server's base URL. A path on it (`https://example.com/logs`) is kept. |
| `token` | | An ingest token of the service the events belong to. |
| `spool` | `null` | A folder for waiting batches. `null` keeps them in memory. |
| `maxBytes` | 64 MiB | How much may wait before `overflow` applies. |
| `overflow` | `Overflow::dropOldest` | `dropOldest`, or `block` to make `push` wait for room. |
| `batchBytes` | 512 KiB | A batch is cut at this many bytes. |
| `batchCount` | 2000 | A batch is cut at this many events. |
| `flushAfter` | 1 second | A batch is cut when its oldest event has waited this long. |
| `filter` | `.quick` | `.off`, `.quick` or `.heavy`. |
| `redact` | `[]` | Extra keys whose values are masked: as JSON keys, and with `heavy` also as `key=value` in text. |
| `instance` | host name | The instance events carry when they name none. |
| `resource` | `{}` | What every event of a batch shares. |
| `timeout` | 15 seconds | How long one try of a batch may take. |
| `maxBackoff` | 30 seconds | The longest wait between two tries. |

## Shipping a nexus app's logs

A nexus app already logs everything that matters: requests, tasks, errors. `sediment-client-nexus` taps the app's root logger, so every logger derived from it is shipped too, with no change to your code. Add one line to `Extensions.eco`:

```echo plain
Sediment::Client::Nexus::Extension(),
```

Then tell it where to send, in the environment or the app's `.env`:

```bash
SEDIMENT_URL=https://logs.example.com
SEDIMENT_TOKEN=sed_...
SEDIMENT_SPOOL=var/sediment-spool
```

Without a URL and a token, the extension does nothing at all, so it is safe to leave in place in development.

Each log entry becomes one event: its level, message and time, the request id (`req`) as the trace, the span as the `span` attribute, and every other field as a typed attribute. The extension's own messages never reach sediment, so it cannot feed back on itself. On shutdown it gives the client three seconds to send what is left.

### Settings

| Variable | Default | What it does |
|---|---|---|
| `SEDIMENT_URL` | | The sediment server. |
| `SEDIMENT_TOKEN` | | An ingest token of the app's service. |
| `SEDIMENT_SPOOL` | | A folder that keeps unsent batches across restarts. Empty keeps them in memory. |
| `SEDIMENT_LEVEL` | `debug` | The lowest level shipped. |
| `SEDIMENT_INSTANCE` | host name | The instance the events name. |
| `SEDIMENT_SPOOL_BYTES` | 67108864 | How much may wait (64 MiB) before the oldest batches are dropped. |
| `SEDIMENT_FILTER` | `quick` | How hard secrets are kept out: `off`, `quick` (values of secret-looking keys) or `heavy` (also tokens inside text). |
| `SEDIMENT_RESOURCE` | | What every batch carries besides the host, process id and program, as `key=value` pairs: `app=shop,env=prod`. A pair without a key or a value is left out with a warning. |

## Using the filter on its own

The secret filter is a package of its own, `sediment-filter` (`client/filter/`), with no dependency on the client. If you would like the same rules somewhere else in your program:

```echo plain
use Sediment::Filter::Filter;

$f = Filter(.heavy);
$f->secret('db_password');                        // true
$f->text('GET /x?access_token=abc123')->text;     // GET /x?access_token=[redacted]
```
