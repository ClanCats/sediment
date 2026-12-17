---
description: Ship Monolog 2 and 3 logs to sediment with sediment/monolog. A batched, retried, spooled handler, request ids, scopes, Laravel, Symfony and the TCP intake.
---

# PHP and Monolog

## Introduction

`sediment/monolog` connects Monolog 2 and 3 to sediment. It gives you four things:

- **`SedimentHandler`**, which batches records and ships them over HTTPS, retries without doubling, and spools to disk while sediment is away.
- **`RequestProcessor`**, which puts a request id on every record, so one request's logs show up together.
- **`ScopeProcessor`**, which adds the order, user or campaign you are working on to every record, without passing it to each log call.
- **`SedimentFormatter`**, which also turns Monolog's stock `LogEntriesHandler` into a sender for the [TCP line intake](./line-intake.md).

It needs PHP 8.1 or newer with the `curl` and `zlib` extensions.

## Installing

The package lives in the sediment repository under `client/php` and is not on Packagist yet. Until it is, you may install it from a checkout with a Composer path repository:

```json
{
    "repositories": [
        {"type": "path", "url": "../sediment/client/php"}
    ],
    "require": {
        "sediment/monolog": "*@dev"
    }
}
```

```bash
composer update sediment/monolog
```

## Basic usage

Add the handler and the two processors to a logger:

```php
use Monolog\Logger;
use Sediment\Monolog\RequestProcessor;
use Sediment\Monolog\ScopeProcessor;
use Sediment\Monolog\SedimentHandler;

$log = new Logger('shop', [
    new SedimentHandler(
        'https://logs.example.com',
        getenv('SEDIMENT_TOKEN'),
        spool: '/var/tmp/sediment-spool',
        resource: ['env' => 'prod'],
    ),
], [new RequestProcessor(), new ScopeProcessor()]);

$log->error('payment declined', ['order' => 58397, 'code' => 'card_declined']);
```

That is all most apps need. A log call costs no more than appending to an array; the network is only involved when a batch goes out.

## What the handler does for you

### Batching

Records are collected in memory and sent to `/v1/ingest` as one gzipped batch when any of these happens:

- 1000 records are waiting (`maxRecords`), or they reach 1 MiB (`maxBytes`).
- The oldest waiting record is a second old (`flushSeconds`, checked as records come in).
- The PHP request ends (`close()`), or a worker resets its logger between jobs (`reset()`).

Under PHP-FPM, the last batch goes out after the response has been sent, through `fastcgi_finish_request()`, which Symfony and Laravel already call. Your users never wait for your logs. On PHP 8.5 and newer, the connection and its TLS session also outlive the request, so the next request sends without a new handshake.

### Turning records into events

`SedimentFormatter` makes each record a sediment event:

- The message and level as they are, and the time with microseconds.
- The channel, context and extra as attributes. When a key is in both, the context wins.
- An exception as `exception.class`, `exception.message`, `exception.code`, `exception.file`, `exception.line`, `exception.trace` and `exception.previous`.
- The trace from the first of `trace`, `trace_id`, `request_id` or `req` it finds, or the UidProcessor's `uid`.

Every batch also carries a [resource](./sending.md#sharing-a-resource) with the host name, the process id and the SAPI, plus whatever you pass as `resource`. sediment applies it to each event, so it costs a few bytes per batch rather than per record.

### Retrying without doubling

Each batch carries a producer name and a batch number. A failed request is retried with the same number (`attempts`, 3 by default, with backoff and jitter), and sediment stores a batch once however often it arrives.

### Surviving an outage

So, what happens when sediment is down for a while? With a `spool` folder, a batch that cannot be sent is written there, resource and all, and sent first next time, exactly as it was. Every process sharing the folder then waits `downSeconds` before trying again, so a dead server does not collect a pile of hanging requests from every PHP worker. Without a spool, unsent batches are dropped.

### Staying out of the way

The handler never throws into your application. If something goes wrong, it says so in PHP's error log, once per kind of problem and process. And `stats()` tells you how many batches were sent and spooled and how many records were dropped:

```php
$handler->stats();   // ['sent' => 12, 'dropped' => 0, 'spooled' => 0]
```

### Filtering secrets

`filter: 'quick'`, the default, masks the values of secret-looking keys (`password`, `token`, `secret`, `authorization`, `cookie`, `api_key`, nested arrays and camelCase included). `'heavy'` also searches the message and every text value for secrets written into the text, such as `access_token=...` in a URL or a `Bearer` header in a dump:

```php
new SedimentHandler($url, $token, filter: 'heavy');
```

`'off'` sends everything. sediment's own filter and redaction rules apply on top. [Keeping secrets out](./secrets.md) covers what each level catches.

## Request ids

When a customer reports an error, the most useful thing they can give you is an id that leads straight to that request's logs. `RequestProcessor` makes that possible. It puts `RequestId::current()` on every record as its trace, and sends the same id back to the client as the `X-Request-Id` response header.

The id is the request's own `X-Request-Id` header when it has a usable one, and a fresh one otherwise. nginx can set it for you:

```nginx
fastcgi_param HTTP_X_REQUEST_ID $request_id;
```

In a web request the processor also adds `http.method`, `http.path` (without the query string) and `http.ip`. On the command line it adds `cli.command`.

You may start a new id yourself where a request or a job begins. Do it before any output, so the response header can still be sent:

```php
use Sediment\Monolog\RequestId;

RequestId::begin($job->id);   // or RequestId::begin() for a fresh one
```

A long-running worker should call `RequestId::begin()` (or `RequestId::reset()`) for every job, so jobs do not share an id.

## Scopes

Imagine a request that publishes campaign 58397. Dozens of log calls happen along the way, in code that has no idea which campaign it is working for. Later you want all of them. `ScopeProcessor` adds whatever `Scope` holds to every record, so each of those calls logs `campaign=58397` without passing it:

```php
use Sediment\Monolog\Scope;

Scope::set('user', $user->id);                     // for the rest of the request

Scope::run(['campaign' => $campaign->id, 'order' => $campaign->orderId],
    fn () => $publisher->publish($campaign));      // just for this call

Scope::clear();                                    // between jobs in a worker
```

Now one search, `attr.campaign=58397`, finds the whole story, and sediment's Bloom filters keep that search cheap over months. Use the same names in every app (`user`, `order`, `campaign`), since they are what you will filter by.

## Laravel

Add a channel in `config/logging.php`. Every option is a named constructor argument, so `handler_with` can set any of them:

```php
'sediment' => [
    'driver' => 'monolog',
    'handler' => Sediment\Monolog\SedimentHandler::class,
    'handler_with' => [
        'url' => env('SEDIMENT_URL'),
        'token' => env('SEDIMENT_TOKEN'),
        'spool' => storage_path('sediment-spool'),
        'resource' => ['env' => env('APP_ENV')],
    ],
    'processors' => [
        Sediment\Monolog\RequestProcessor::class,
        Sediment\Monolog\ScopeProcessor::class,
    ],
    'level' => env('LOG_LEVEL', 'debug'),
],
```

Then add `sediment` to your `stack` channel, or set `LOG_CHANNEL=sediment`. Laravel sets a line formatter on every handler; this handler quietly ignores formatters that are not a `SedimentFormatter`, so you do not need to undo that.

## Symfony

Register the handler and the processors as services:

```yaml
# config/services.yaml
services:
    Sediment\Monolog\SedimentHandler:
        arguments:
            $url: '%env(SEDIMENT_URL)%'
            $token: '%env(SEDIMENT_TOKEN)%'
            $spool: '%kernel.project_dir%/var/sediment-spool'
    Sediment\Monolog\RequestProcessor:
        tags: [monolog.processor]
    Sediment\Monolog\ScopeProcessor:
        tags: [monolog.processor]
```

```yaml
# config/packages/monolog.yaml
monolog:
    handlers:
        sediment:
            type: service
            id: Sediment\Monolog\SedimentHandler
```

Messenger workers reset the logger between messages, which sends whatever is waiting.

## Sending over the TCP intake

Some apps cannot add a handler that makes HTTP requests, but already use Monolog's stock `LogEntriesHandler`, which keeps one TCP connection open and writes one line per record. sediment's [line intake](./line-intake.md) reads exactly those lines once `SedimentFormatter` formats them:

```php
use Monolog\Handler\LogEntriesHandler;
use Monolog\Handler\WhatFailureGroupHandler;
use Sediment\Monolog\SedimentFormatter;

$tcp = new LogEntriesHandler(getenv('SEDIMENT_TOKEN'), useSSL: true, host: 'intake.logs.example.com',
    persistent: true, connectionTimeout: 1.0, writingTimeout: 1.0);
$tcp->setFormatter(new SedimentFormatter('quick', ['instance' => gethostname(), 'env' => 'prod']));

$log = new Logger('shop', [new WhatFailureGroupHandler([$tcp])], [new RequestProcessor()]);
```

This path has no batches, so the resource goes into every line. Keep in mind that nothing is acknowledged on it: records in flight when the server crashes are lost. When you can, prefer `SedimentHandler`.

## Without Monolog

If your app does not use Monolog, you may still send to sediment with a few lines of plain PHP. Here is a small sender that batches in memory, flushes at the end of the request, and retries the same batch with backoff:

```php
final class SedimentLogger
{
    private array $events = [];

    public function __construct(
        private string $url,        // https://logs.example.com
        private string $token,      // an ingest token
        private string $producer,   // stable for this sender, like gethostname() . '-shop'
    ) {
        register_shutdown_function([$this, 'flush']);
    }

    public function log(string $level, string $message, array $attrs = [], ?string $trace = null): void
    {
        $this->events[] = array_filter([
            't' => (int) (microtime(true) * 1e6),
            'level' => $level,
            'msg' => $message,
            'trace' => $trace,
            'attrs' => $attrs,
        ], fn ($v) => $v !== null);
    }

    public function flush(): void
    {
        if (!$this->events) {
            return;
        }
        // one number per batch, kept for every retry of it
        $body = json_encode(['producer' => $this->producer, 'batch' => hrtime(true), 'events' => $this->events]);
        $this->events = [];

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
            if ($status >= 200 && $status < 300) {
                return;
            }
            if (in_array($status, [400, 413, 415], true)) {
                error_log("sediment refused a batch: HTTP {$status}");
                return;
            }
            usleep((int) ($wait * (0.5 + mt_rand() / mt_getrandmax() / 2) * 1e6));
            $wait = min($wait * 2, 30);
        }
        error_log('sediment: batch dropped after 5 tries');
    }
}
```

```php
$log = new SedimentLogger('https://logs.example.com', getenv('SEDIMENT_TOKEN'), gethostname() . '-shop');
$log->log('error', 'payment declined', ['order' => 58397], trace: $_SERVER['HTTP_X_REQUEST_ID'] ?? null);
```

It leaves out what the real handler adds: secret filtering, gzip and a disk spool. A long-running worker should call `flush()` every second or so. [The ingest protocol](./sending.md) explains every answer this loop reacts to.

## Options

Every option is a named constructor argument of `SedimentHandler`:

| Option | Default | What it does |
|---|---|---|
| `url` | | The sediment server, like `https://logs.example.com`. |
| `token` | | An ingest token (`sed_...`). It decides the service. |
| `level` | `debug` | The lowest level sent. |
| `bubble` | `true` | Monolog's usual bubbling. |
| `producer` | host name + `-php` | Names this sender for deduplication. Keep it stable. |
| `filter` | `quick` | `off`, `quick` or `heavy`. |
| `resource` | `[]` | What every event shares. Host, pid and SAPI are added for you. |
| `maxRecords` | 1000 | Send when this many records are waiting. |
| `maxBytes` | 1 MiB | Send when the waiting records reach this size. |
| `flushSeconds` | 1.0 | Send when the oldest waiting record is this old. |
| `timeout` | 3.0 | Seconds per request. |
| `connectTimeout` | 1.0 | Seconds for connecting. |
| `attempts` | 3 | Tries per batch before it is spooled. |
| `spool` | none | A folder for unsent batches. Without one, they are dropped. |
| `spoolBytes` | 16 MiB | The most the spool holds. The oldest batches go first. |
| `downSeconds` | 5.0 | After a failure, how long to spool without trying. |
| `maxRecordBytes` | 1 MiB | A bigger record is dropped here, since sediment would refuse it. |
