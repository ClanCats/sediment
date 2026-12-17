# Sending logs to sediment

One HTTP endpoint takes everything: `POST /api/ingest`. Anything that can make an HTTP request
can send logs. Echo programs have a client package for it, PHP apps a Monolog handler (both
below). For senders that would rather keep a TCP connection open and write lines, such as
Monolog's stock `LogEntriesHandler`, there is also the [line intake](#the-line-intake-tcp).

## The token

Each producer sends with an **ingest token**. A token belongs to exactly one service, so the
service is never part of the request body: the token decides it. Make one in the web UI
(Admin → Ingest tokens) or on the server:

```sh
sediment token:create --service billing --name billing-prod-1
```

Send it as `Authorization: Bearer sed_...`. An ingest token can send logs and do nothing else.

## A batch

```http
POST /api/ingest
Authorization: Bearer sed_...
Content-Type: application/json

{
  "producer": "billing-prod-1",
  "batch": 4711,
  "events": [
    {"t": "2026-12-16T10:00:00.123Z", "level": "error", "msg": "payment declined",
     "trace": "req-3f9a", "instance": "web-1", "attrs": {"user": 42, "code": "card_declined"}},
    {"level": "info", "msg": "retrying", "trace": "req-3f9a", "attempt": 2}
  ]
}
```

The answer comes once the batch is safe on disk (fsynced):

```json
{"accepted": 2, "first_seq": 1201, "last_seq": 1202, "duplicate": false}
```

### Fields of an event

| Field | Also read from | What |
|---|---|---|
| `t` | `time`, `timestamp`, `ts` | When it happened: RFC 3339, or a unix number in seconds, milliseconds, microseconds or nanoseconds (told apart by size). Missing: when the server got it. |
| `level` | `lvl`, `severity`, `sev` | `trace`, `debug`, `info`, `warn`, `error`, `fatal`. Any other word (`NOTICE`, `critical`) is kept as it was, beside the nearest of the six. |
| `msg` | `message` | The text, kept exactly, line breaks included. |
| `trace` | `trace_id`, `req`, `request_id` | Groups the events of one request, job or build. The UI and `get_trace` follow it. |
| `instance` | `host` | The machine, pod or process. |
| `stream` | | `stdout`, `stderr`, `app`, or anything else. |
| `attrs` | | An object of attributes. Strings, numbers, booleans, null, and nested objects and arrays are all kept as they are. |

Every other top-level field becomes an attribute too, so `{"msg": "x", "user": 42}` and
`{"msg": "x", "attrs": {"user": 42}}` are the same event.

### Producer and batch: sending twice is safe

`producer` is a name that stays the same for one sender: a host name plus the program is fine,
and a random id written to a file once is better. `batch` is a number that is different for each
batch from that producer. When a request fails or times out, **send the same body again, with the
same producer and batch**. If the server already stored it, it answers `200` with
`"duplicate": true` and stores nothing new. Retries are recognised for 24 hours
(`SEDIMENT_DEDUP_WINDOW`).

Without `producer` and `batch`, every request is stored, so a retry after a lost answer can store
the batch twice.

### Other shapes

- A bare JSON array of events, without producer and batch.
- NDJSON, one event per line, with `Content-Type: application/x-ndjson`. Producer and batch go in
  the `X-Sediment-Producer` and `X-Sediment-Batch` headers. A nexus app's log with
  `NEXUS_LOG_FORMAT=json` is already in this shape:

  ```sh
  NEXUS_LOG_FORMAT=json ./app serve 2>&1 | curl -X POST https://logs.example.com/api/ingest \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/x-ndjson' --data-binary @-
  ```

- Monolog's records as its `JsonFormatter` writes them: `datetime` is the time, `level_name` (or
  Monolog's level number) the level, and `context` and `extra` become attributes, one per key. A
  `trace`, `trace_id`, `request_id` or `req` in them, and the `uid` that Monolog's `UidProcessor`
  puts in `extra`, becomes the trace.

### Compressed bodies

Send `Content-Encoding: gzip` and a gzipped body (any of the shapes above). Logs shrink five to
ten times, so on a slow link this is the biggest saving there is. `SEDIMENT_MAX_BATCH` counts the
inflated bytes.

## Answers

| Status | Meaning | What to do |
|---|---|---|
| `200` | Stored (or already stored: `duplicate`). | Next batch. |
| `400` | Not JSON, or not a batch; the answer says where. | Fix the sender. Do not retry the same body. |
| `401`, `403` | No token, an unknown or revoked one, or a reader's token. | Fix the token. Keep the batch and retry later. |
| `413` | One event is bigger than `SEDIMENT_MAX_EVENT` (1 MiB), or the batch bigger than `SEDIMENT_MAX_BATCH` (8 MiB, inflated when gzipped). `index` names the event. Nothing of the batch was stored, and nothing is ever cut short. | Split the batch, or shorten the event. |
| `415` | A `Content-Encoding` other than `gzip`. | Send gzip, or nothing. |
| `503` | Busy, or the disk is full. `Retry-After` says when to come back. | Retry the same body after that. |
| `500` | The journal could not write. | Retry the same body later. |

Retry with backoff: wait about half a second, double the wait after each failure up to about 30
seconds, and add some randomness so many senders don't retry at the same moment.

Keep batches between a few hundred KB and a few MB. Send one every second or so when there is
traffic, rather than a request per line.

## Secrets

Mask secrets before they leave the sender: passwords, tokens, `Authorization` headers, cookies.
The Echo client does that by key name. An admin can also add regular-expression rules per service
(Admin → Services → Redaction). The server applies them before anything is written, so only the
masked text is ever stored.

## curl

```sh
curl -sS -X POST https://logs.example.com/api/ingest \
  -H "Authorization: Bearer $SEDIMENT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"producer":"deploy-script","batch":'"$(date +%s%N)"',"events":[{"level":"info","msg":"deploy finished","attrs":{"version":"1.4.2"}}]}'
```

## PHP with Monolog

Two ways, both with Monolog 3:

| | `SedimentHandler` (HTTPS) | `LogEntriesHandler` (line intake) |
|---|---|---|
| Package | `sediment/monolog` (`client/php/`) | none: it ships with Monolog |
| A log call costs | an array append; one gzipped request per batch | one write on a socket that stays open |
| Delivery | acknowledged, retried, stored once, spooled to disk while the server is away | no answer: what is in flight when the server crashes is lost |
| Needs | HTTPS to sediment | the line intake on, TLS in front of it, port 443 |

Take `SedimentHandler` unless you cannot add a package. Both work the same under PHP-FPM and in
long-running workers (queue workers, Octane, RoadRunner).

### SedimentHandler

```sh
composer require sediment/monolog
```

```php
use Monolog\Logger;
use Monolog\Processor\UidProcessor;
use Sediment\Monolog\SedimentHandler;

$log = new Logger('shop', [
    new SedimentHandler('https://logs.example.com', getenv('SEDIMENT_TOKEN'), spool: '/var/tmp/sediment-spool'),
], [new UidProcessor()]);
```

Records collect in memory and go as one gzipped NDJSON request when 1000 are waiting, at 1 MiB,
once the oldest is a second old, at the end of the PHP request, and when a worker resets its
logger between jobs. Under PHP-FPM the last batch goes after the response (after
`fastcgi_finish_request()`, which Symfony and Laravel call), and on PHP 8.5+ the connection and
its TLS session are kept across requests, so a request pays no handshake. A batch that cannot be
sent is retried with the same batch number (the server stores it once), then written to `spool`
and sent first next time; without a spool it is dropped. Passwords, tokens, cookies and API keys
in context and extra are masked by key name. The handler never throws into the app; trouble goes
to PHP's error log once per kind. Its options are in `client/php/README.md`.

Laravel, `config/logging.php` (the handler always sends JSON, so Laravel's formatter is ignored):

```php
'sediment' => [
    'driver' => 'monolog',
    'handler' => Sediment\Monolog\SedimentHandler::class,
    'handler_with' => [
        'url' => env('SEDIMENT_URL'),
        'token' => env('SEDIMENT_TOKEN'),
        'spool' => storage_path('sediment-spool'),
    ],
    'processors' => [Monolog\Processor\UidProcessor::class],
    'level' => env('LOG_LEVEL', 'debug'),
],
```

Symfony, `config/services.yaml` and `config/packages/monolog.yaml`:

```yaml
services:
    Sediment\Monolog\SedimentHandler:
        arguments:
            $url: '%env(SEDIMENT_URL)%'
            $token: '%env(SEDIMENT_TOKEN)%'
            $spool: '%kernel.project_dir%/var/sediment-spool'

monolog:
    handlers:
        sediment:
            type: service
            id: Sediment\Monolog\SedimentHandler
```

### LogEntriesHandler

Monolog's own handler for the LogEntries protocol: one line per record, `<token> <record>`, on a
TCP connection it keeps open (`persistent: true`, so each PHP-FPM worker keeps one across
requests). It only ever connects to port 443 with TLS, or 80 without, so it needs the
[line intake](#the-line-intake-tcp) behind a proxy on 443:

```php
use Monolog\Formatter\JsonFormatter;
use Monolog\Handler\LogEntriesHandler;
use Monolog\Handler\WhatFailureGroupHandler;

$tcp = new LogEntriesHandler(getenv('SEDIMENT_TOKEN'), useSSL: true, host: 'intake.logs.example.com',
    persistent: true, connectionTimeout: 1.0, writingTimeout: 1.0);
$tcp->setFormatter(new JsonFormatter());
// a socket that fails must not fail the request
$log = new Logger('shop', [new WhatFailureGroupHandler([$tcp])], [new UidProcessor()]);
```

The `JsonFormatter` keeps context and extra as attributes; without it the line arrives as text
and only its time, channel and level are read. Nothing masks secrets on this path except the
server's redaction rules. A short `writingTimeout` matters: while the journal is busy the intake
stops reading, and the write waits up to that long. Symfony's `logentries` handler type cannot
set the host, so declare the handler as a service there (`type: service`).

## PHP without Monolog

A small sender that batches in memory, flushes at the end of the request (or when the batch is
big), and retries the same batch with backoff:

```php
<?php

final class SedimentLogger
{
    private array $events = [];
    private int $bytes = 0;

    public function __construct(
        private string $url,           // https://logs.example.com
        private string $token,         // an ingest token
        private string $producer,      // stays the same for this sender, e.g. gethostname() . '-shop'
        private int $maxBytes = 512 * 1024,
    ) {
        register_shutdown_function([$this, 'flush']);
    }

    public function log(string $level, string $message, array $attrs = [], ?string $trace = null): void
    {
        $event = ['t' => (int) (microtime(true) * 1e6), 'level' => $level, 'msg' => $message, 'attrs' => self::mask($attrs)];
        if ($trace !== null) {
            $event['trace'] = $trace;
        }
        $this->events[] = $event;
        $this->bytes += strlen(json_encode($event));
        if ($this->bytes >= $this->maxBytes) {
            $this->flush();
        }
    }

    public function flush(): void
    {
        if (!$this->events) {
            return;
        }
        // one number per batch, kept for every retry of it
        $body = json_encode([
            'producer' => $this->producer,
            'batch' => hrtime(true),
            'events' => $this->events,
        ]);
        $this->events = [];
        $this->bytes = 0;

        $wait = 0.5;
        for ($try = 1; $try <= 5; $try++) {
            $ch = curl_init(rtrim($this->url, '/') . '/api/ingest');
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $this->token, 'Content-Type: application/json'],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 10,
            ]);
            curl_exec($ch);
            $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            if ($status >= 200 && $status < 300) {
                return;
            }
            if (in_array($status, [400, 413, 422], true)) {
                error_log("sediment refused a batch: HTTP {$status}");
                return;
            }
            usleep((int) (($wait / 2 + mt_rand() / mt_getrandmax() * $wait / 2) * 1e6));
            $wait = min($wait * 2, 30);
        }
        error_log('sediment: batch dropped after 5 tries');
    }

    private static function mask(array $attrs): array
    {
        foreach ($attrs as $key => $value) {
            $k = strtolower(str_replace('-', '_', (string) $key));
            if (preg_match('/(password|secret|^token$|_token$|authorization|cookie|api_?key)/', $k)) {
                $attrs[$key] = '[redacted]';
            } elseif (is_array($value)) {
                $attrs[$key] = self::mask($value);
            }
        }
        return $attrs;
    }
}

$log = new SedimentLogger('https://logs.example.com', getenv('SEDIMENT_TOKEN'), gethostname() . '-shop');
$log->log('error', 'payment declined', ['user' => 42, 'code' => 'card_declined'], trace: $_SERVER['HTTP_X_REQUEST_ID'] ?? null);
```

A long-running PHP worker should call `flush()` every second or so. A sender that must not lose
logs while sediment is down should write unsent batches to a file and send them later, as the Echo
client does.

## The line intake (TCP)

For senders that keep a connection open instead of making requests. Turn it on with
`SEDIMENT_INTAKE=127.0.0.1:3291` (empty, the default, leaves it off) and write lines:

```
sed_... {"message":"payment declined","level_name":"ERROR","context":{"user":42}}
sed_... [2026-12-16T10:00:00+00:00] shop.ERROR: payment declined {"user":42} []
```

Each line is an ingest token, a space, and an event: a JSON object read like any event above, or
a text line (a Monolog `LineFormatter` line gives its time, channel and level, anything else is
an `info` message). Lines from every connection are grouped per service and journaled at 1000
events, 1 MiB or 200 ms. Nothing is sent back. A line with a token that is not a valid ingest
token, or longer than `SEDIMENT_MAX_EVENT`, is dropped and counted, and a connection that sends
100 bad tokens is closed. While the journal is busy the intake stops reading, so a fast sender
waits on its socket rather than losing lines. A clean stop reads every connection until it is
quiet, journals what came and closes them, so senders that reconnect lose nothing; a crash loses
what was not yet journaled. `SEDIMENT_INTAKE_CONNS` (1024) caps the open connections.

The intake speaks plain TCP. Put TLS in front of it. With an address of its own, that is one
`stream` server (`listen <ip>:443 ssl; proxy_pass 127.0.0.1:3291;`). To share port 443 with the
HTTPS site, let nginx's stream module choose by host name before any TLS is ended:

```nginx
stream {
    map $ssl_preread_server_name $to {
        intake.logs.example.com  127.0.0.1:3443;   # the intake's TLS ends in the server below
        default                  127.0.0.1:8443;   # the HTTPS site, its listener moved off 443
    }
    server {
        listen 443;
        ssl_preread on;
        proxy_pass $to;
    }
    server {
        listen 127.0.0.1:3443 ssl;
        ssl_certificate     /etc/ssl/intake.logs.example.com.pem;
        ssl_certificate_key /etc/ssl/intake.logs.example.com.key;
        proxy_pass 127.0.0.1:3291;
    }
}
```

## Echo

```echo
// any Echo program: sediment-client (client/)
$c = Sediment::Client::Client('https://logs.example.com', $token, spool: 'var/sediment-spool');
$e = Sediment::Client::Event('error', 'payment declined', trace: $requestId);
$e->with('user', 42);
$c->push($e);
$c->close();   // sends what is left, a few seconds at most

// a nexus app: sediment-client-nexus (client/nexus), one line in Extensions.eco
Sediment::Client::Nexus::Extension(),
// plus SEDIMENT_URL, SEDIMENT_TOKEN and optionally SEDIMENT_SPOOL in the environment
```

The client batches on its own thread, retries each batch with the same number until the server
takes it, and keeps unsent batches in a bounded spool. The spool is on disk with `spool`, so the
batches survive a restart. When the spool is full the oldest batches are dropped and counted, or,
with `Overflow::block`, `push` waits for room.
