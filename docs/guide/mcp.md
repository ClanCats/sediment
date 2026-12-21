---
description: Connect Claude or another MCP client to sediment at /mcp. Sign in through OAuth, and let your assistant search logs, follow traces and read service numbers.
---

# Assistants (MCP)

## Introduction

Some of the best questions about logs are fuzzy ones: "why did checkout fail for this customer yesterday?", "is this error new?", "what changed in billing after the deploy?". An AI assistant is good at turning those into a series of searches, reading the results and following the leads.

sediment speaks the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, so you may connect Claude or any other MCP client to it. The assistant signs in as you and sees exactly what you may see. For readers it can only read; for admins it can also set up services and ingest tokens, and look after [Guard](./guard.md).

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

There are five tools for reading logs and three for [metrics](./metrics.md), which everyone gets, and five for setting up producers, seven for [Guard](./guard.md) and three more for metrics, which only admins get. You never need to call them yourself, but knowing them helps you ask good questions.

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

### Compact answers

Every token an answer takes is a token the assistant cannot spend thinking, so the tools answer in compact text rather than JSON. A page of events looks like this:

```txt
day: 2026-12-01
service: billing
sev: error
events[2|]{time|instance|trace|message|attrs}:
  10:00:00|web-1|r7|charge failed|user=42 path="/pay now"
  10:00:01.500|web-2|r8|retry|
read: 1 of 1 blocks, 0 skipped by their filters, 3095 bytes
```

The table header names the `|`-separated columns. A value every event shares, such as the day, service, severity or trace, is written once above the table instead of in every row. Times are UTC, attributes are `k=v` pairs, and empty fields are left out. Below the table, `next: cursor=…` means there are more events, and `partial:` says why a scan stopped early. On a page of 30 typical events, this is about a third of the size of the same page as JSON.

The assistant can choose what it sees with `fields`:

- `fields=message,attrs.user` shows only those.
- `fields=+seq,-attrs` adds to or takes away from the default columns.
- `fields=all` shows everything that is not empty.
- `fields=?` lists the field names there are, with how many events fill each.

`format=json` gives the whole answer as JSON, with the fields the [search API](./querying.md) answers, the events under `events`.

### Long messages

Stack traces and request dumps can be very long, and an assistant does not usually need all of them to understand what happened. By default, the tools cut each message and text attribute at 2000 bytes, mark how much was cut, and add a `cut:` line below the table. When the assistant needs the whole thing, it asks again with `full`, or names the field in `fields`.

### Setting up producers (admins)

Admins also get tools to set up producers. These tools are not offered to readers at all, so a reader's assistant never tries them.

#### create_service

Makes a service, optionally with its retention, daily quota, filter level and redaction rules. It refuses a name that is taken or invalid. It checks the settings before it makes anything, so a refused setting leaves no half-made service behind.

#### update_service

Changes a service's `retention_days`, `quota_bytes_day`, `filter`, `redact` rules, `actor_attr` or `actor_kind`, given in `changes` next to its `name`. Only what is given changes, with the same checks as the [admin API](./access.md#services), which takes the same fields.

#### create_ingest_token

Makes an ingest token for a service, and the service too when it does not exist yet. The answer holds the token itself, which is shown only this once, plus a `curl` command and the `SEDIMENT_URL`/`SEDIMENT_TOKEN` lines for [sediment-ingest](./ingest.md), ready to copy.

Because the token passes through the conversation, ask for one only where you would be fine pasting it, and keep it as a secret afterwards.

#### list_ingest_tokens

The ingest tokens, newest first, with their id, name, service and when they were made. A token's text is never shown again.

#### revoke_ingest_token

Revokes a token by its id. The producer using it gets 401 from its next batch, and nothing it sent before is touched.

The assistant uses these tools only when you ask, so "set up logging for our new shop-api, keep its logs 30 days" is all it takes.

### Guard (admins)

Admins' assistants may also read and work [Guard](./guard.md):

#### list_bans

The bans, newest first: what is banned, by hand or by which rule, and since and until when. Its `filter` takes what `GET /v1/admin/guard/bans` does: `state` is `active` (the default), `released` or `all`, and `q` finds part of a value.

#### list_actors

The actors Guard counted, with their events, strikes and whether they are banned. Its `filter` takes what `GET /v1/admin/guard/actors` does: `sort` is `last_seen`, `events`, `strikes` or `recent` (the busiest of the last `days`).

#### get_actor

One actor, by its `id` or by `value` and `kind`, with everything Guard knows about it: its events per day and service, and every ban it had with the strikes that made it, the rule as it read then, and samples of the matching events. This is the one for "why is 203.0.113.7 blocked?".

#### list_guard_rules

The rules, with what each looks for, its window, what it never counts, its mode and how long its bans last.

#### test_guard_rule

Tries a rule on the logs already stored, without keeping it or banning anyone, and answers whom it would have struck and on which events. A good way to let the assistant help you write a rule.

#### ban_actor and release_ban

Bans an actor or a range by hand, or releases a ban by its id. The assistant uses them only when you ask.

### Metrics

[Metrics](./metrics.md) count the events a condition matches and know what rate to expect:

#### list_metrics

Every metric you may see, with its state (`normal`, `abnormal`, `learning` or `catching_up`) and how it stands over its window now: counted against expected, the ratio and change (`+300%`) and how many deviations away. "Is anything unusual right now?" starts here.

#### metric_series

One metric over time, per `minute`, `hour` or `day` (its `query` takes what `GET /v1/metrics/{id}/series` does), each bucket with what it counted and, once learned, what it expected and the usual range.

#### metric_events

The events a metric matched in a window, as `search_logs` lists them.

#### test_metric, define_metric and update_metric (admins)

Try a condition on the stored logs, define a metric, or change one. The assistant defines or changes metrics only when you ask.

## Asking good questions

The assistant does best when your question carries something it can filter by. A few examples that work well:

- "Show me everything about order 58397 in the last 30 days."
- "What errors did billing log in the hour after 14:00 yesterday?"
- "Find the trace for the request that returned 500 at 09:12 and walk me through it."
- "Is `card_declined` happening more this week than last week?"

Attribute and trace lookups stay quick over long periods, so do not hesitate to ask about months at a time. Broad questions over long periods ("any errors this quarter?") are slower, and the assistant may come back with partial pages; a narrower time range helps.

## Who sees what

The assistant acts as the person who connected it. A reader [limited to some services](./access.md#limiting-a-reader-to-some-services) gets an assistant limited to the same services. Asking `search_logs` for a service it may not see is refused, rather than answered with silence. A misspelled service name is answered with the close names the person may read, never with others.

Only admins get the tools that create and change services and tokens, and the Guard tools. Anyone else's assistant does not see them in its tool list, and is told when it connects that it may only read.
