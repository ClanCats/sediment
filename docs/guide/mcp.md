---
description: Connect Claude or another MCP client to sediment at /mcp. Sign in through OAuth, and let your assistant search logs, follow traces and read service numbers.
---

# Assistants (MCP)

## Introduction

Some of the best questions about logs are fuzzy ones: "why did checkout fail for this customer yesterday?", "is this error new?", "what changed in billing after the deploy?". An AI assistant is good at turning those into a series of searches, reading the results and following the leads.

sediment speaks the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, so you may connect Claude or any other MCP client to it. The assistant signs in as you, sees exactly what you may see, and can only read.

## Connecting

Add your server's MCP address as a connector in your client. You will find the address, with a copy button, in the web UI under **Settings**, then **Assistants (MCP)**:

```txt
https://logs.example.com/mcp
```

There is no token to paste. The first time the client connects, it opens sediment in your browser: you sign in, sediment asks whether you would like to allow that app, and you confirm. That is the whole setup.

For the sign-in links to work, sediment needs to know its public address, which is `NEXUS_APP_URL` in its settings. The installer's `--url` sets it; see [Installing on a server](./installation.md#the-quick-way).

### Disconnecting

Every app you allowed is listed under **Settings**, then **Connected apps**. Disconnecting one stops it at once. Changing your password disconnects all of them, and so does an admin removing your account.

## What the assistant can do

There are five tools, all read-only. You never need to call them yourself, but knowing them helps you ask good questions.

#### list_services

The services the assistant may read, with their volume and compression. Assistants usually start here to learn the service names.

#### search_logs

Finds stored events, with the same filters as the [search API](./querying.md#filters): `service`, `from` and `to`, `sev`, `trace`, `instance`, a substring `q` (with `exact` for case), and attribute filters as an object, such as `{"order": "58397"}`. Pages hold 50 events by default (up to 500) and continue with `cursor`.

#### get_trace

Every event of one request, job or build, oldest first, over all time. Given a time `at`, it looks within an hour of it (`window` changes that), which is faster on a busy server.

#### tail_recent

The newest events, straight from the live tail's memory, including ones that arrived seconds ago and are not searchable yet. It takes `service`, `sev`, `q`, `trace` and `instance`.

#### service_stats

A service's daily numbers over the last 7 days (up to 90): events, raw and stored bytes, refused batches, redactions and expired bytes, plus the totals.

### Long messages

Stack traces and request dumps can be very long, and an assistant does not usually need all of them to understand what happened. By default, the tools cut each message and text attribute at 2000 bytes and say how long the original was. When the assistant needs the whole thing, it asks again with `full`.

## Asking good questions

The assistant does best when your question carries something it can filter by. A few examples that work well:

- "Show me everything about order 58397 in the last 30 days."
- "What errors did billing log in the hour after 14:00 yesterday?"
- "Find the trace for the request that returned 500 at 09:12 and walk me through it."
- "Is `card_declined` happening more this week than last week?"

Attribute and trace lookups stay quick over long periods, so do not hesitate to ask about months at a time. Broad questions over long periods ("any errors this quarter?") are slower, and the assistant may come back with partial pages; a narrower time range helps.

## Who sees what

The assistant acts as the person who connected it. A reader [limited to some services](./access.md#limiting-a-reader-to-some-services) gets an assistant limited to the same services. Asking `search_logs` for a service it may not see is refused, rather than answered with silence.
