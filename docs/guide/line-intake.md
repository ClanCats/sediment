---
description: The TCP line intake takes one event per line over a connection you keep open, for senders that cannot make HTTP requests, such as Monolog's LogEntriesHandler.
---

# The TCP line intake

## Introduction

Most senders should use [`POST /v1/ingest`](./sending.md): it batches, it acknowledges, and it never doubles a line. Some senders, though, would rather keep one TCP connection open and write a line per event. Monolog's stock `LogEntriesHandler` is the best-known example, and plenty of small scripts and appliances work the same way.

For them, sediment has a **line intake**. It is simpler than HTTP and trades some guarantees for that simplicity, so it is worth reading the [guarantees](#what-you-get-and-what-you-dont) below before you reach for it.

## Turning it on

The intake is off by default. Give it an address in `/etc/sediment/sediment.env`:

```bash
SEDIMENT_INTAKE=127.0.0.1:3291
```

Then `systemctl restart sediment`. Up to 1024 connections may be open at once (`SEDIMENT_INTAKE_CONNS`); past that, new ones are closed as they arrive.

## Writing lines

Each line is an ingest token, a space, and an event:

```txt
sed_... {"t":"2026-12-16T10:00:00Z","level":"error","msg":"payment declined","attrs":{"order":58397}}
sed_... any other text becomes the message of an info event
```

The event may be a [sediment JSON event](./sending.md#an-event), or any other text, which becomes the message of an `info` event. You may try it with `nc`:

```bash
echo "$SEDIMENT_TOKEN {\"level\":\"warn\",\"msg\":\"disk almost full\"}" | nc 127.0.0.1 3291
```

Lines from every connection are grouped per service and written to the journal at 1000 events, 1 MiB, or every 200 ms, whichever comes first.

There is no batch on this path, which means there is no resource and no deduplication. Put whatever a resource would say (`instance`, `env`, and so on) into each event. An event without an instance gets the sender's address.

## What you get, and what you don't

- **Nothing is sent back.** The sender never learns whether a line was stored.
- **Bad lines are dropped, not answered.** A line whose token is not a valid ingest token, or that is longer than `SEDIMENT_MAX_EVENT` (1 MiB), is dropped and counted. A connection that sends 100 bad tokens is closed.
- **Back-pressure instead of loss.** While the journal is busy, the intake stops reading, so a fast sender waits on its socket rather than losing lines.
- **A clean stop loses nothing.** On shutdown, sediment reads every connection until it is quiet, journals what came, and then closes it. Senders that reconnect lose nothing.
- **A crash loses what was not yet journaled.** That is at most the last 200 ms or so. If that matters, use `POST /v1/ingest` instead.

## Putting TLS in front

The intake speaks plain TCP, so when producers reach it over a network, put TLS in front of it. If the intake gets an address of its own, one nginx `stream` server is enough:

```nginx
stream {
    server {
        listen 443 ssl;
        ssl_certificate     /etc/ssl/intake.logs.example.com.pem;
        ssl_certificate_key /etc/ssl/intake.logs.example.com.key;
        proxy_pass 127.0.0.1:3291;
    }
}
```

### Sharing port 443 with the web UI

Often you would like both the HTTPS site and the intake on port 443. nginx's stream module can pick the destination by host name before any TLS is ended:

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

Your HTTPS `server` block then listens on `127.0.0.1:8443` instead of 443.

## Sending from Monolog

`LogEntriesHandler` writes exactly these lines once `SedimentFormatter` formats them. [PHP and Monolog](./php.md#sending-over-the-tcp-intake) has the setup.
