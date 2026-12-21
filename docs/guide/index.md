---
description: Build sediment, send your first events with curl, and find them again in the web UI, the search API and the live tail.
---

# Getting started

## Introduction

sediment is a log server. Your apps send it events over HTTP, it keeps them compressed on disk for as long as you like, and you search them later from a web UI, a small HTTP API, or your AI assistant.

The best way to get a feel for it is to run one and push a few events through. Let's do exactly that: we'll build sediment on your machine, create a user and a token, send a couple of events with `curl`, and then find them again three different ways. It takes about five minutes, and nothing here touches anything outside a local folder.

::: tip Going straight to a server?
If you would rather install sediment on a Linux server right away, [Installing on a server](./installation.md) has a one-line installer. You can come back here afterwards; every step below works the same against a server.
:::

## What you'll need

sediment is written in [Echo](https://echoc.dev), so building it needs the Echo compiler (`echoc` 0.18 or newer, with `epm`) and the C libraries it links:

```bash
brew install zstd                                                      # macOS (zlib comes with it)
sudo apt install libzstd-dev zlib1g-dev libsqlite3-dev libcurl4-openssl-dev   # Debian, Ubuntu
```

## Step 1: Build it

Clone the repository, fetch its Echo dependencies, and build:

```bash
git clone https://github.com/ClanCats/sediment
cd sediment
epm install
echoc build
```

This writes one binary, `ecobuild/sediment`. That binary is the whole server: the API, the storage engine and the web UI are all inside it.

## Step 2: Make a user and an ingest token

Everything sediment keeps lives in one data folder, named by `SEDIMENT_DATA`. For now, let's use `var` in the repository:

```bash
export SEDIMENT_DATA=var
./ecobuild/sediment user:create --email you@example.com --password 'a long password' --admin
```

That is the account you will sign in with. Next, the app that sends logs needs a token of its own. sediment groups logs into **services** (one per app, usually), and an ingest token always belongs to exactly one service. Let's make one for a `billing` service:

```bash
./ecobuild/sediment token:create --service billing --name laptop
```

It prints the token, something like `sed_cd5f7c61e683_e1d10b...`. The service is created on the spot if it does not exist yet. Keep the token in a variable for the next steps:

```bash
export INGEST_TOKEN=sed_...
```

An ingest token can send logs and do nothing else, so it is safe to hand to an app. We'll talk about the other kinds of tokens in [Users, roles and tokens](./access.md).

## Step 3: Start the server

```bash
NEXUS_LISTEN=127.0.0.1:3290 SEDIMENT_FLUSH_AGE=200ms ./ecobuild/sediment serve
```

`NEXUS_LISTEN` says where to listen. `SEDIMENT_FLUSH_AGE` is only there to make this tour snappier: by default sediment waits up to five seconds to fill a block before it writes it, and an event becomes searchable once its block is written. In production the default is what you want. (The live tail shows events the moment they arrive either way.)

Leave it running and open a second terminal for the next steps.

## Step 4: Send your first events

An event is a small JSON object: a level, a message, and anything else you would like to find it by later. Let's send two events about the same failed payment:

```bash
curl -X POST localhost:3290/v1/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '{
    "producer": "laptop",
    "batch": 1,
    "events": [
      {"level": "error", "msg": "payment declined", "trace": "req-3f9a", "attrs": {"order": 58397, "code": "card_declined"}},
      {"level": "info", "msg": "retrying payment", "trace": "req-3f9a", "attrs": {"order": 58397, "attempt": 2}}
    ]
  }'
```

sediment answers once both events are safely on disk:

```json
{"data":{"accepted":2,"first_seq":1,"last_seq":2,"duplicate":false}}
```

So, what are `producer` and `batch` for? They make retries safe. Run the exact same command again and you will see `"duplicate":true`: sediment recognised the batch and stored nothing new. Your senders may therefore retry a failed request as often as they like without ever doubling a line. [The ingest protocol](./sending.md) explains every field.

## Step 5: Find them again

### In the web UI

Open <http://127.0.0.1:3290/> and sign in as `you@example.com`. **Explore** lists your two events. Click one to see its attributes, the rest of its trace, and the events around it. Try typing `declined` into the search box, or filter on the `order` attribute.

### With the search API

The same search is one request away. First, sign in to get a token for yourself (the web UI does exactly this behind the scenes):

```bash
curl -X POST localhost:3290/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email": "you@example.com", "password": "a long password"}'
```

```json
{"data":{"token":"sed_807e7d3e6f36_9d3dbc..."}}
```

```bash
export USER_TOKEN=sed_807e7d3e6f36_9d3dbc...
```

Now ask for every event about order 58397, at warning level or above:

```bash
curl "localhost:3290/v1/events?service=billing&attr.order=58397&sev=warn" \
  -H "Authorization: Bearer $USER_TOKEN"
```

```json
{
  "next": null,
  "partial": false,
  "data": [
    {
      "seq": 1,
      "t": "2026-12-17T15:33:38.631718Z",
      "service": "billing",
      "severity": "error",
      "instance": "laptop",
      "trace": "req-3f9a",
      "message": "payment declined",
      "attrs": {"order": 58397, "code": "card_declined"}
    }
  ]
}
```

(The real answer carries a few more fields, such as the time in nanoseconds and some query statistics. [Searching your logs](./querying.md) covers all of them.)

Notice that we never sent an `instance`: sediment filled it in from the producer name. And since the events had no time `t`, they are stamped with the moment sediment received them.

### As a live stream

Finally, let's watch events as they arrive. `/v1/tail` is a stream of server-sent events, so `curl -N` will keep it open:

```bash
curl -N "localhost:3290/v1/tail?sev=error" -H "Authorization: Bearer $USER_TOKEN"
```

In your other terminal, send one more error:

```bash
curl -X POST localhost:3290/v1/ingest -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '[{"level": "error", "msg": "card expired", "attrs": {"order": 58400}}]'
```

It shows up in the tail straight away. This time we sent a bare array of events, which is fine too: `producer` and `batch` are optional, they only make retries safe.

## What you just built

We have now traced the whole path. An app sent a batch with an ingest token, sediment wrote it to its journal and acknowledged it, packed the events into a compressed block for the `billing` service, and answered three different kinds of questions about them.

If you peek at **Services** in the web UI, you may notice the compression ratio is below 1. Don't worry, that is expected for three tiny events: compression needs volume to work with, and on real traffic the ratio climbs into the tens and hundreds.

## Where to next

- **Real logs from a real app.** Pick the page for what you have: [log files or a program's output](./ingest.md), [PHP with Monolog](./php.md), [Echo or nexus](./echo.md), or [anything that speaks HTTP](./sending.md).
- **A server.** [Installing on a server](./installation.md) sets sediment up under systemd with a TLS proxy in front.
- **The mental model.** [How sediment works](./how-it-works.md) explains journals, blocks and segments, and why lookups by one id stay cheap over months.

When you are done with this tour, stop the server with `Ctrl-C`. Everything it kept is in `var/`, and deleting that folder starts you fresh.
