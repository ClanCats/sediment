---
description: A tour of sediment's built-in web UI. Explore and Live, Services, Guard, Admin and Settings.
---

# The web UI

## Introduction

sediment ships with a web UI inside its binary, so there is nothing extra to install or host. Open your server's address (`https://logs.example.com`, or `http://127.0.0.1:3290` on your machine), sign in with your email and password (or [with Google](./access.md#sign-in-with-google), if it is set up), and you land in **Explore**.

There are five pages in the sidebar: **Explore**, **Services**, **Guard** and **Admin** (both for admins), and **Settings**. Let's walk through them.

## Explore

Explore is where you will spend most of your time. It is a search over your stored events, newest first, with more loading as you scroll.

### Filtering

The filter bar across the top holds every filter the [search API](./querying.md) knows:

- **Services and hosts.** Pick one or more of each. The host list offers the instances each service has sent from.
- **Time range.** From the last 15 minutes to all time, or a custom range.
- **Severity.** The lowest level to show.
- **Text.** Type into the search box and press Enter. The `Aa` toggle makes the match case-sensitive.
- **Trace and attributes.** Add them as chips with **Attribute or trace**: type `order=58397` for an attribute or `trace:req-3f9a` for a trace.

The filters live in the page's address, so you may bookmark a search or paste it to a colleague, and they will see the same thing (as far as their access allows).

### Opening an event

Click an event and it opens on the right, with its whole message as it was sent, its fields and its attributes. From there, you may go on in a few directions:

- **Its trace**: every event of the same request or job, across services.
- **The events around it**: what else happened at that moment.
- **Filter by a value**: hover an attribute or the host and click the filter button next to it.
- **Copy as JSON**, for a bug report or a chat message.

### Exporting

The download button exports everything that matches the current filters, as NDJSON or as text lines. It uses the same [export](./querying.md#exporting) as the API, so it is not limited to what you have scrolled through.

### Live

Flip the **Live** switch and Explore turns into a live tail with the same filters: events appear the moment sediment accepts them. If your connection drops for a while, the page fills in what it missed from storage when it reconnects, and tells you so. Pause it when you would like to read something without it moving.

## Services

Services lists every service you may see, with how many events it holds, how much they took raw and how much they take on disk, the compression ratio, and when its last event arrived. It is the quickest way to answer "is this app still sending?" and "how much room are we using?".

## Metrics

Metrics lists every [metric](./metrics.md) you may see, with its state, how it stands over the last minutes, and its last 24 hours as a sparkline. Open one for its chart: counts per minute, hour or day, the expected curve inside the usual range once it learned its rate, and the unusual buckets marked. Click a bucket to list the events it counted, below the chart. The unusual stretches it went through are listed too. Admins define and edit metrics here, each on a page of its own, and can have a metric learn its rate now.

The editor lets you build the condition from rows: pick an attribute (it suggests those your latest events have), how to compare it, and a value. **Text** shows the same condition as text, which can also say what rows cannot, such as `not` and parentheses. Beside the form, **Try** runs the condition on the stored logs and stays in sight while you change it. Leaving with unsaved changes asks first.

## Guard

Admins see [Guard](./guard.md), which keeps an eye on the clients of the services that name an actor attribute. It has five tabs:

- **Bans.** How many bans are in force and how many rules are on, then what is banned now (or was), by which rule or by whom, and until when. **Ban** bans an actor or a range by hand; **Release** ends a ban, with a note.
- **Actors.** Every client Guard counted, latest or busiest first, with a search box. Click one for its page: events per day, every ban it ever had, and under each ban the strikes that made it, with the rule as it read then and the very events that matched. A link opens its events in Explore.
- **Rules.** The rules, which you may switch on and off. Click one to edit it, in the same kind of editor as a metric; a new one can start from one of three examples. **Try** replays a rule over the last hour, day or week and shows whom it would have struck, without banning anyone.
- **Allow list.** Actors and ranges no rule may ban, such as your office.
- **List tokens.** Tokens for the firewalls and proxies that fetch the blocklist, each shown once, with a `curl` command to copy.

## Admin

Admins also see a page with four tabs:

- **Users.** Add people, choose their role (reader or admin), limit a reader to some services, reset a password, or remove someone. [Users, roles and tokens](./access.md) explains what each choice means.
- **Ingest tokens.** Make a token for each app or machine that sends logs, and revoke one when it is no longer needed. Naming a service that does not exist yet creates it. Service names may use `a-z`, `0-9`, `.`, `-` and `_`.
- **Services.** Click a service for its settings: how long to keep its events, a daily quota, its secret filter level, its redaction rules, the attribute [Guard](./guard.md#actors) counts its clients by, and its ingest tokens. See [Retention, quotas and disk](./storage.md) and [Keeping secrets out](./secrets.md). Changes apply to what arrives from then on.
- **Server.** Anything that needs your attention first, then the state of the write path, what is stored, what expired in the last 30 days and why, the last compaction, the disk against its marks, and the settings the server runs with. [Watching it](./monitoring.md) explains each one.

## Settings

Settings is about you:

- **Account and theme.** Light, dark, or following your system.
- **Personal tokens.** Long-lived tokens for scripts and tools that read logs as you. [Personal tokens](./access.md#personal-tokens) has more.
- **Assistants (MCP).** The address to add to Claude or another MCP client, with a copy button. See [Assistants (MCP)](./mcp.md).
- **Connected apps.** The assistants you have allowed in. Disconnecting one stops it at once.
