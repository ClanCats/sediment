---
description: sediment-ingest uploads log files, follows files as loggers write them, and reads a program's output, turning JSON, Monolog and plain text lines into sediment events.
---

# Log files and pipes

## Introduction

Plenty of software already writes perfectly good logs: to files, or to its own output. You should not have to touch that software to get its logs into sediment. `sediment-ingest` reads them where they are and sends them for you.

It does three jobs:

- **`send`** uploads files as they are now, then exits. Good for backfilling old logs.
- **`follow`** watches files as loggers append to them, across rotation and truncation, and resumes exactly where it stopped after a restart.
- **`pipe`** reads a program's output on stdin, for apps that log to stdout and stderr.

Along the way it understands JSON from most loggers, Monolog's line format and plain text, joins stack traces into the event they belong to, and filters secrets before anything leaves the machine.

## Getting the binary

Every release carries `sediment-ingest-linux-amd64.tar.gz` and `sediment-ingest-linux-arm64.tar.gz`, listed in its `SHA256SUMS` like the server's archives. The binary inside is static: it brings its own libc, libcurl, OpenSSL and zlib, so it runs on any Linux of its architecture, old ones included (Ubuntu 20.04, Debian 10, Alpine). For HTTPS it reads the CA bundle at `/etc/ssl/certs/ca-certificates.crt`, which the `ca-certificates` package provides on Debian, Ubuntu and Alpine.

```bash
curl -fsSLO https://github.com/ClanCats/sediment/releases/latest/download/sediment-ingest-linux-amd64.tar.gz
curl -fsSLO https://github.com/ClanCats/sediment/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
tar -xzf sediment-ingest-linux-amd64.tar.gz
sudo install -m 755 sediment-ingest/sediment-ingest /usr/local/bin/
```

### Building it yourself

With the Echo compiler (`echoc` 0.18 or newer), the same as for [building sediment](./installation.md#building-from-source):

```bash
cd client
epm install
cd ingest
echoc build            # writes ecobuild/sediment-ingest
```

That binary links this machine's libc and libcurl, so build it on the same OS (or an older one) as the machine it will run on. `scripts/ingest-static.sh` builds the static one the releases carry; it needs Docker for the libraries.

## Telling it where to send

The server and the ingest token come from the environment:

```bash
export SEDIMENT_URL=https://logs.example.com
export SEDIMENT_TOKEN=sed_...
```

You may pass `--url` and `--token` instead, but keep in mind that other users can see command-line arguments in the process list. The environment is the safer home for a token.

## Try it first with --dry-run

Before sending anything, you may want to see how sediment-ingest will read your logs. `--dry-run` prints the events as sediment JSON instead of sending them, and it needs no server or token:

```bash
sediment-ingest send /var/www/var/logs/error.log --format monolog --filter heavy --dry-run
```

```json
{"t":"2026-12-16T10:00:00.123456+01:00","level":"error","msg":"Payment failed","trace":"a1b2c3","attrs":{"channel":"shop","exception":"[object] (RuntimeException(code: 402): card declined at /var/www/src/Billing.php:88)","order":58397,"exception.class":"RuntimeException","exception.code":402,"exception.file":"/var/www/src/Billing.php","exception.line":88}}
{"t":"2026-12-16T10:00:01.000000+01:00","level":"info","msg":"Retrying payment access_token=[redacted]","attrs":{"channel":"shop","order":58397}}
```

As you can see, the Monolog context became attributes, the exception was split into `exception.*` fields, the UidProcessor's `uid` became the trace, and `--filter heavy` caught a token written into the message. This is the quickest way to tune your options before you point the tool at a real server.

## Uploading files with send

To upload files as they are right now:

```bash
sediment-ingest send /var/log/app/error-2026-12-15.log /var/log/app/error-2026-12-16.log
```

It prints a summary when it is done. Running it again on the same files stores nothing new (for 24 hours), because every batch is numbered by the bytes it came from. So if an upload is interrupted, you may simply run it again.

## Following files with follow

To keep sending as loggers write, give `follow` one or more glob patterns. Quote them, so the shell does not expand them, because files that appear later under the pattern are picked up too:

```bash
sediment-ingest follow '/var/www/var/logs/error-*.log' --format monolog --filter heavy
```

`follow` remembers how far it has read each file in a state file. By default that lives in `~/.local/state/sediment-ingest/`, and you may choose another with `--state`. A file seen for the first time is read from its start; use `--from end` to skip what it already holds.

It copes with the usual life of a log file:

- **Rotation by rename.** The file stays open, so a file renamed away is still read to its end.
- **Truncation** (`copytruncate`). The file is read again from its start.
- **A stop or a crash.** It resumes where it stopped, without sending anything twice.

One small thing you might notice: the last event of a file is sent once the file has been quiet for a second. That pause is on purpose, because a stack trace may still be on its way to join that event.

### Running it under systemd

Here is a unit that follows an app's daily error files:

```ini
# /etc/systemd/system/sediment-ingest-shop.service
[Unit]
Description=sediment-ingest for the shop
After=network-online.target

[Service]
User=www-data
Environment=SEDIMENT_URL=https://logs.example.com
EnvironmentFile=/etc/sediment-ingest/shop.env
ExecStart=/usr/local/bin/sediment-ingest follow '/var/www/var/logs/error-*.log' \
  --format monolog --filter heavy \
  --state /var/lib/sediment-ingest/shop.json \
  --resource env=prod --resource app=shop
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

`/etc/sediment-ingest/shop.env` holds `SEDIMENT_TOKEN=sed_...` and should be readable by root only. The user the unit runs as must be able to read the log files and write the state file. SIGTERM stops it cleanly.

## Reading output with pipe

When a program logs to stdout or stderr, pipe it straight in:

```bash
NEXUS_LOG_FORMAT=json ./app serve 2>&1 | sediment-ingest pipe --tee
```

`--tee` passes every line on to stdout as well, so you still see the output (and so does whatever collects it after you).

`pipe` never holds the program up. If sediment is slow or away, batches wait in memory, and the oldest are dropped past 64 MiB. If those logs matter across a restart, give it a folder with `--spool` and unsent batches are kept on disk instead.

## Formats

`--format auto`, the default, decides line by line, so mixed output is fine. You may pin a format when you know what you have:

| Format | What it reads |
|---|---|
| `sediment` | sediment JSON events, passed on as they are. |
| `json` | Any logger's JSON: pino, bunyan, zap, nexus, Monolog's `JsonFormatter` and the like. The usual names for the time, level, message, trace and host are recognised, numeric levels from syslog, pino, bunyan and Monolog are mapped, and Monolog's `context` and `extra` become attributes. |
| `monolog` | Monolog `LineFormatter` lines, with their context and extra split out into attributes, plus `JsonFormatter` lines. |
| `text` | Anything else. The line is the message; a leading time and a level word are read when they are there. |

### Joining stack traces

A stack trace is one event spread over many lines. With `--join auto` (the default), lines that continue an event are joined to it: after a Monolog line, every line that is not itself a Monolog line; after any other line, a line that starts with a space or a tab. If every line really is its own event, pass `--join none`.

## Masking keys of your own

The [filter](./secrets.md) knows the usual secret names. For names only your logs use, `--redact` adds a key, and you may repeat it. Its value is masked wherever it is a JSON key, and with `--filter heavy` also wherever it is written as `key=value` in text, such as a query string:

```bash
sediment-ingest follow /var/log/nginx/access.json --format sediment --filter heavy \
  --redact code --redact report_access
```

`GET /callback?code=4/0AY0e&page=2` is then sent as `GET /callback?code=[redacted]&page=2`. A key is matched as you wrote it and with camelCase read as `_` (`reportAccess` also catches `report_access`), case ignored. In text, only keys of letters, digits, `_`, `.` and `-` are looked for.

## Adding attributes

### The same values on every event

`--resource` adds a value to every event, and you may repeat it. It is the natural place for what tells your deployments apart:

```bash
sediment-ingest follow '/var/log/shop/*.log' --resource env=prod --resource app=shop
```

### Pulling ids out of the message

Sometimes the id you want to search by is buried in the text. `--extract K=REGEX` lifts it into an attribute: the first group of the first match of a POSIX extended regular expression. Numbers stay numbers. Repeat it for several attributes:

```bash
sediment-ingest follow '/var/log/shop/error-*.log' --format monolog \
  --extract 'order=order ([0-9]+)' \
  --extract 'invoice=invoice #([0-9]+)'
```

Now "Payment failed for order 58397" can be found with `attr.order=58397`, and the [Bloom filters](./how-it-works.md#finding-things) make that lookup cheap over months.

## What it adds on its own

- The batch resource names the instance (your host name, unless you pass `--instance`) and the file the event came from (`log.file`).
- A Monolog exception becomes `exception.class`, `exception.code`, `exception.file` and `exception.line`, and the original text stays as it was.
- A time it cannot read stays an attribute called `time`.
- An event that alone would be over sediment's 1 MiB limit is cut there, and says so, rather than being refused.

## Options

| Option | Default | What it does |
|---|---|---|
| `--url`, `--token` | `SEDIMENT_URL`, `SEDIMENT_TOKEN` | The server and the ingest token. |
| `--format` | `auto` | `auto`, `sediment`, `json`, `monolog` or `text`. See [Formats](#formats). |
| `--join` | `auto` | `auto` joins continuation lines into their event; `none` makes one event per line. |
| `--filter` | `quick` | `off`, `quick` or `heavy`. See [Keeping secrets out](./secrets.md). |
| `--redact KEY` | | A key to mask besides the built-in secret words. Repeatable. See [Masking keys of your own](#masking-keys-of-your-own). |
| `--resource K=V` | | Added to every event. Repeatable. |
| `--extract K=REGEX` | | An attribute taken out of the message. Repeatable. |
| `--instance` | host name | The instance the events name. |
| `--state FILE` | `~/.local/state/sediment-ingest/follow-<id>.json` | `follow`: where read offsets are kept. |
| `--from` | `start` | `follow`: where a file seen for the first time is read from, `start` or `end`. |
| `--batch-bytes` | 1048576 | The size of one request's events, in bytes (1024 to 8000000). |
| `--spool DIR` | | `pipe`: keep unsent batches in this folder across restarts. |
| `--tee` | | `pipe`: copy the input to stdout as well. |
| `--dry-run` | | Print the events as sediment JSON instead of sending them. |

## How it never loses or doubles a line

You may be wondering how `follow` can promise "exactly once" across crashes. Here is the trick. A batch is a range of one file's bytes, cut at an event's end, and its batch number is derived from that range (file, start, end). The same bytes therefore always make the same batch with the same number.

`follow` writes the range to its state file before sending, and the new offset only after sediment acknowledged it. After a crash, it sends exactly that range again, and sediment, recognising the number, [drops the copy](./sending.md#sending-twice-is-safe). A batch sediment refuses as malformed is reported and skipped; anything else is retried until it goes through.
