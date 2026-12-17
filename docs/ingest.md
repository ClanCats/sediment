# Sending logs to sediment

Sediment speaks one protocol, its own, over two transports: `POST /v1/ingest` (HTTP, batches,
acknowledged) and the TCP line intake (one line per event, no answer). The server knows no
logger. A client library or the ingester turns a logger's records into sediment events:

| You have | Use |
|---|---|
| Log files, or a program's stdout | [`sediment-ingest`](#sediment-ingest): `send`, `follow` or `pipe` |
| PHP with Monolog 2 or 3 | [`sediment/monolog`](#php-with-monolog) (`client/php/`) |
| An Echo program, a nexus app | [`sediment-client`](#echo) (`client/`), `sediment-client-nexus` |
| Anything else that makes HTTP requests | [the protocol](#the-protocol), below; [curl](#curl) |

## The protocol

### The token

Each producer sends with an **ingest token**. A token belongs to exactly one service, so the
service is never part of the request body: the token decides it. Make one in the web UI
(Admin → Ingest tokens) or on the server:

```sh
sediment token:create --service billing --name billing-prod-1
```

Send it as `Authorization: Bearer sed_...`. An ingest token can send logs and do nothing else.

### An event

One JSON object:

| Field | What |
|---|---|
| `t` | When it happened: RFC 3339 (`2026-12-17T00:00:23.435589+01:00`; a space for the `T` and a missing zone, taken as UTC, are fine too), or a unix number in seconds, milliseconds, microseconds or nanoseconds (told apart by size). Missing: when the server got it. |
| `level` | `trace`, `debug`, `info`, `warn`, `error`, `fatal`; `warning`, `err`, `notice`, `critical`, `alert`, `emergency` and `panic` map to the nearest. Any other word is kept as it was, beside `info`. |
| `msg` | The text, kept exactly, line breaks included. |
| `trace` | Groups the events of one request, job or build. The UI and `get_trace` follow it. |
| `instance` | The machine, pod or process it came from. |
| `stream` | `stdout`, `stderr`, `app`, or anything else. |
| `attrs` | An object of attributes. Strings, numbers, booleans, null, and nested objects and arrays are all kept as they are. |

Every other member becomes an attribute too, so `{"msg": "x", "user": 42}` and
`{"msg": "x", "attrs": {"user": 42}}` are the same event. No other names are read: `message`,
`time` or a Monolog `context` arrive as attributes called that. Turning a logger's own shape into
these fields is the client's job.

### A batch

```http
POST /v1/ingest
Authorization: Bearer sed_...
Content-Type: application/json

{
  "producer": "billing-prod-1",
  "batch": 4711,
  "resource": {"instance": "web-1", "pid": 3121, "env": "prod", "version": "1.4.2"},
  "events": [
    {"t": "2026-12-16T10:00:00.123Z", "level": "error", "msg": "payment declined",
     "trace": "req-3f9a", "attrs": {"user": 42, "code": "card_declined"}},
    {"level": "info", "msg": "retrying", "trace": "req-3f9a", "attempt": 2}
  ]
}
```

The answer comes once the batch is safe on disk (fsynced):

```json
{"accepted": 2, "first_seq": 1201, "last_seq": 1202, "duplicate": false}
```

`resource` is what every event of the batch shares, sent once instead of on every event:
`instance`, `stream` and `trace` fill those fields of an event that has none, every other member
becomes an attribute of each event that does not have it already. Clients put the host, the
process and the program there.

Other shapes:

- A bare JSON array of events, without producer, batch and resource.
- NDJSON, one event per line, with `Content-Type: application/x-ndjson`. Producer, batch and
  resource go in the `X-Sediment-Producer`, `X-Sediment-Batch` and `X-Sediment-Resource` (a JSON
  object) headers.
- Either one gzipped: `Content-Encoding: gzip`. Logs shrink five to ten times (repetitive error
  logs far more), so on a slow link this is the biggest saving there is. `SEDIMENT_MAX_BATCH`
  counts the inflated bytes.

### Producer and batch: sending twice is safe

`producer` is a name that stays the same for one sender: a host name plus the program is fine,
and a random id written to a file once is better. `batch` is a number that is different for each
batch from that producer. When a request fails or times out, **send the same body again, with the
same producer and batch**. If the server already stored it, it answers `200` with
`"duplicate": true` and stores nothing new. Retries are recognised for 24 hours
(`SEDIMENT_DEDUP_WINDOW`). Without `producer` and `batch`, every request is stored, so a retry
after a lost answer can store the batch twice.

### Answers

| Status | Meaning | What to do |
|---|---|---|
| `200` | Stored (or already stored: `duplicate`). | Next batch. |
| `400` | Not JSON, not a batch, a `resource` that is not an object, or a time that is not one; the answer says where. | Fix the sender. Do not retry the same body. |
| `401`, `403` | No token, an unknown or revoked one, or a reader's token. | Fix the token. Keep the batch and retry later. |
| `413` | One event is bigger than `SEDIMENT_MAX_EVENT` (1 MiB), or the batch bigger than `SEDIMENT_MAX_BATCH` (8 MiB, inflated when gzipped), or its `resource` repeated on every event comes to more than `SEDIMENT_MAX_BATCH`. `index` names the event when one is too big. Nothing of the batch was stored, and nothing is ever cut short. | Split the batch, or shorten the event or the resource. |
| `415` | A `Content-Encoding` other than `gzip`. | Send gzip, or nothing. |
| `429` | The service sent its daily quota (`quota_bytes_day`, events as they weigh, counted per UTC day). Nothing of the batch was stored. `Retry-After` is the seconds until midnight UTC. | Keep the batch (spool it) and retry after that. |
| `503` | Busy (`Retry-After: 1`), not running (`5`), or the disk at its critical mark (`30`, "the disk is full"). | Retry the same body after that. |
| `500` | The journal could not write. | Retry the same body later. |

Retry with backoff: wait about half a second, double the wait after each failure up to about 30
seconds, and add some randomness so many senders don't retry at the same moment. Keep batches
between a few hundred KB and a few MB, and send one every second or so when there is traffic,
rather than a request per line.

### Where an event came from

Each event has its service (the token's), the time it happened and the time sediment accepted it.
Its `instance` is what the event or its batch's resource says; when neither says anything, the
server uses the producer name, else the sender's address. The clients fill the resource on their
own: the host name and process (and the file, for the ingester; the SAPI, for PHP). Add what
tells your deployments apart (`env`, `version`, `region`) as resource members.

Explore offers the instances each service has sent from as its host picker, and `/v1/events`,
`/v1/tail` and the MCP tools `search_logs` and `tail_recent` filter by them
(`instance=web-1,web-2`). An instance filter has no Bloom filter of its own: it narrows what a
scan keeps, so pair it with a time range.

### Finding things later

The trace and the attributes are what you filter by (`trace=req-3f9a`, `attr.campaign=58397`).
Each stored block keeps a Bloom filter of its traces and attribute values (up to 128 bytes, not
objects or arrays), and a query with a trace or attribute filter skips every block that cannot
hold the value. "Everything about campaign 58397 over 90 days" therefore opens only the few
blocks that mention it. Use the same names for the same things everywhere: `user`, `order`,
`campaign`, `customer` for the business objects, `http.method`, `http.path`, `http.status` for a
request, `exception.class`, `exception.file`, `exception.line` for an error.

## Secrets

Secrets are filtered before anything is written, at a level:

| Level | What is masked |
|---|---|
| `off` | Nothing. |
| `quick` (default) | The values of secret-looking attribute keys, in nested objects and arrays too: a key that, with camelCase split, contains `password` or `secret`, or is or ends in `token`, `authorization`, `auth`, `cookie`, `api_key`, `apikey`, `private_key`, `session`, `credential(s)`, `signature`, `passwd`, `pwd` (`db_password`, `X-Api-Key`, `accessToken`). Reads keys only, so it costs next to nothing. |
| `heavy` | Quick, and the message and every text value are searched for secrets written into the text: `token=`/`access_token=`/`password=`... in URLs and forms, `key: value` and `print_r`'s `[key] => value`, `"password": "..."` in JSON (escaped JSON too), `Bearer`/`Basic` credentials, the password in `user:pass@host`, JWTs, private key blocks, and AWS, GitHub, Slack, Stripe, Google, OpenAI/Anthropic and sediment token shapes. Only the secret is replaced (`access_token=[redacted]`), so the text stays readable. Ordinary words are left alone: after `Bearer`/`Basic`/`Digest`/`token` only a credential-looking value (8 or more characters with a digit, an upper-case letter, `+`, `/` or `=`) is masked, and a token shape counts only as a word of its own (`disk-usage-...` holds no `sk-` token). Costs CPU on long messages: about 5 MB/s on one core for 35 KB PHP error lines. |

Every client filters before an event leaves the process (`quick` by default), and the server
filters again at each service's level (Admin → Services, or `PATCH /v1/admin/services/{name}`
with `{"filter": "heavy"}`). The same rules run everywhere (`client/filter/`, `sediment-filter`;
the PHP client has its own port of them). A service's own redaction rules (POSIX regular
expressions, Admin → Services → Redaction) apply on top at every level, `off` included.

## sediment-ingest

One binary (`client/ingest/`, `cd client/ingest && echoc build`) for logs that are files or a
program's output:

```sh
# upload files as they are now, then exit; running it again stores nothing new (for 24 hours)
sediment-ingest send /var/log/app/error-2026-12-15.log /var/log/app/error-2026-12-16.log

# follow files as loggers write them, including files that appear later under the pattern
sediment-ingest follow '/var/www/var/logs/error-*.log' --format monolog --filter heavy

# a program's output; --tee passes it on to stdout
NEXUS_LOG_FORMAT=json ./app serve 2>&1 | sediment-ingest pipe --tee
```

The server and token come from `SEDIMENT_URL` and `SEDIMENT_TOKEN` (or `--url` and `--token`,
which the process list shows). `--dry-run` prints the events as sediment JSON instead of sending
them, which is the quickest way to see how a log will be read.

| Option | Default | What |
|---|---|---|
| `--format` | `auto` | `sediment` (passed on as is), `json` (any logger's JSON: the usual names for the time, level, message, trace and host, numeric levels of syslog, pino, bunyan and Monolog, Monolog's `context`/`extra`), `monolog` (`LineFormatter` lines, their context and extra split out into attributes, and `JsonFormatter` lines), `text` (the line is the message; a leading time and a level word are read). `auto` decides per line. |
| `--join` | `auto` | Lines that continue an event join it: after a Monolog line every line that is not one (stack traces), after any other line a line starting with a space or tab. `none`: one event a line. |
| `--filter` | `quick` | `off`, `quick` or `heavy`, before sending. |
| `--resource K=V` | | Added to every event (repeat it): `--resource env=prod --resource app=pjas`. |
| `--extract K=REGEX` | | An attribute out of the message: the first group of the first match of the POSIX extended regular expression (repeat it). Numbers stay numbers. |
| `--instance` | host name | The instance events name. |
| `--state` | `~/.local/state/sediment-ingest/follow-<id>.json` | `follow`: where the offsets are kept. |
| `--from` | `start` | `follow`: where a file seen for the first time is read from, `start` or `end`. |
| `--batch-bytes` | 1048576 | Events per request, in bytes. |
| `--spool` | | `pipe`: keep unsent batches in this folder across restarts. |
| `--tee` | | `pipe`: copy the input to stdout as well. |

What it adds on its own: the resource names the instance and the file (`log.file`), and a Monolog
exception becomes `exception.class`, `exception.code`, `exception.file` and `exception.line`
(the original text stays). A time it cannot read stays an attribute (`time`), and an event that
alone would pass the server's 1 MiB is cut there, saying so.

How it never loses or doubles a line: a batch is a range of a file's bytes, cut at an event's end,
and numbered from that range (file, start, end), so the same bytes always make the same batch.
`follow` writes the range to its state before sending and the new offset after the server
acknowledged, so after a crash or a stop it sends exactly that range again and the server drops the
copy. A batch the server refuses as malformed is reported and skipped; anything else is retried
until it goes. `follow` keeps each file open, so a file renamed away is still read to its end, and
a truncated file (`copytruncate`) is read again from its start. The last event of a file is sent
once the file has been quiet for a second, because a stack trace may still be joining it. `pipe`
goes through the Echo client instead: a slow or absent server never holds the program up, batches
wait in memory (or in `--spool`), and the oldest are dropped when they pass 64 MiB.

A systemd unit for `follow`:

```ini
[Unit]
Description=sediment-ingest for PJAS
After=network-online.target

[Service]
User=www-data
Environment=SEDIMENT_URL=https://logs.example.com
EnvironmentFile=/etc/sediment-ingest/pjas.env
ExecStart=/usr/local/bin/sediment-ingest follow /var/www/var/logs/error-*.log --format monolog --filter heavy --state /var/lib/sediment-ingest/pjas.json --resource env=prod --resource app=pjas
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

(`pjas.env` holds `SEDIMENT_TOKEN=sed_...`, readable by root only; SIGTERM stops it cleanly.)

`scripts/ingest-check.sh` runs `send`, `follow` (appends, a new daily file, a stack trace, a stop
and restart, a truncation) and `pipe` against a real server.

## PHP with Monolog

`sediment/monolog` (`client/php/`, Monolog 2 and 3, PHP 8.1+): `SedimentHandler` batches records
in memory and sends one gzipped batch at the end of the request (or at 1000 records, 1 MiB, or
when the oldest is a second old), retried with the same number and spooled to disk while the
server is away. `SedimentFormatter` makes each record a sediment event (the exception as
`exception.*` attributes), `RequestProcessor` puts the request id on every record as its trace
(taken from `X-Request-Id`, else made, and sent back as the `X-Request-Id` response header) with
`http.method`, `http.path` and `http.ip`, and `ScopeProcessor` adds what `Scope` holds (the order,
campaign or user being worked on) to every record.

```php
$log = new Logger('shop', [
    new SedimentHandler('https://logs.example.com', getenv('SEDIMENT_TOKEN'),
        spool: '/var/tmp/sediment-spool', filter: 'heavy', resource: ['env' => 'prod']),
], [new RequestProcessor(), new ScopeProcessor()]);

Scope::set('user', $user->id);
Scope::run(['campaign' => $campaign->id], fn () => $publisher->publish($campaign));
```

Laravel, Symfony, the TCP intake with Monolog's stock `LogEntriesHandler` and every option:
[client/php/README.md](../client/php/README.md).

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
            $ch = curl_init(rtrim($this->url, '/') . '/v1/ingest');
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
sed_... {"t":"2026-12-16T10:00:00Z","level":"error","msg":"payment declined","attrs":{"user":42}}
sed_... any other text is the message of an info event
```

Each line is an ingest token, a space, and an event: a sediment JSON event as above, or any other
text. An event without an instance gets the sender's address. Lines from every connection are
grouped per service and journaled at 1000 events, 1 MiB or 200 ms. Nothing is sent back, and
there is no batch, so no resource and no deduplication: put what a resource would say into each
event. A line with a token that is not a valid ingest token, or longer than `SEDIMENT_MAX_EVENT`,
is dropped and counted, and a connection that sends 100 bad tokens is closed. While the journal is
busy the intake stops reading, so a fast sender waits on its socket rather than losing lines. A
clean stop reads every connection until it is quiet, journals what came and closes them, so
senders that reconnect lose nothing; a crash loses what was not yet journaled.
`SEDIMENT_INTAKE_CONNS` (1024) caps the open connections.

Monolog's stock `LogEntriesHandler` writes exactly these lines once `SedimentFormatter` formats
them (see [client/php/README.md](../client/php/README.md#the-tcp-intake)).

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
$o = Sediment::Client::Options('https://logs.example.com', $token, spool: 'var/sediment-spool');
$o->filter = .heavy;                       // quick by default
$o->resource['env'] = 'prod';              // instance, pid and program are added on their own
$c = Sediment::Client::Client($o);
$e = Sediment::Client::Event('error', 'payment declined', trace: $requestId);
$e->with('user', 42);
$c->push($e);
$c->close();   // sends what is left, a few seconds at most

// a nexus app: sediment-client-nexus (client/nexus), one line in Extensions.eco
Sediment::Client::Nexus::Extension(),
// plus SEDIMENT_URL, SEDIMENT_TOKEN and optionally SEDIMENT_SPOOL in the environment
```

The client batches on its own thread, sends each batch gzipped (packed once, at its first try),
retries it with the same number until the server takes it, and keeps unsent batches in a bounded
spool. The spool is on disk with `spool`, so the
batches survive a restart. When the spool is full the oldest batches are dropped and counted, or,
with `Overflow::block`, `push` waits for room.

## curl

```sh
curl -sS -X POST https://logs.example.com/v1/ingest \
  -H "Authorization: Bearer $SEDIMENT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"producer":"deploy-script","batch":'"$(date +%s%N)"',"resource":{"instance":"'"$(hostname)"'"},"events":[{"level":"info","msg":"deploy finished","attrs":{"version":"1.4.2"}}]}'
```

## Example: PJAS

PJAS is a Hydrogen app on Monolog 2. Today it writes only errors, to
`/var/www/var/logs/error-YYYY-MM-DD.log` (`LineFormatter`), with no request id. Two steps, the
first without touching the app:

1. **Its error files, now.** `sediment-ingest follow` on the server reads the daily files as they
   are written, with the last 30 days on the first start. `--extract` lifts the ids the pipeline's
   task dumps carry into attributes, so errors can be found by campaign, order or task:

   ```sh
   sediment-ingest follow '/var/www/var/logs/error-*.log' --format monolog --filter heavy \
     --state /var/lib/sediment-ingest/pjas.json --resource env=prod --resource app=pjas \
     --extract 'campaign=\[channel:protected\] => campaign:([0-9]+)' \
     --extract 'order=\[channel:protected\] => job:([0-9]+)' \
     --extract 'task=\[id:protected\] => ([0-9]+)' \
     --extract 'campaign=campaigns[^0-9]{1,4}([0-9]+)'
   ```

   `heavy` keeps the activity service's `access_token` (in nearly every line of those files) out
   of storage. On two real days (3,810 events, 116 MB) this stored 1.2 MB, a ratio of 94, and a
   lookup of one campaign over all of it opened 2 of 111 blocks.

2. **Everything, with request ids.** The PJAS branch `feature/sediment-logging` adds
   `app/services/sediment.ctn`, turned on in `app.ctn.env`: `SedimentHandler` at info and up
   (warnings and info reach sediment, not just errors), `RequestProcessor` and `ScopeProcessor`.
   A request's id comes from `X-Request-Id` (nginx: `fastcgi_param HTTP_X_REQUEST_ID
   $request_id;`) and goes back in the response header; its path names its `order`, `campaign`
   or `customer`, the signed-in client its `client`, `user` and `customer_account`; a pipeline task
   runs with the trace `task-<id>`, its `task`, `action`, and the `campaign` or `order` of its
   channel. It needs `sediment/monolog` installed (`composer require`).
