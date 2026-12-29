---
description: Guard counts the clients of your services, bans them by rules you write over whatever your logs hold, shows why each one was banned, and serves the bans as a plain-text list for your firewall or proxy.
---

# Guard: actors, rules and a blocklist

## Introduction

Point any web server at the internet, and within the hour something asks it for `/.env`, `/.git/config` and `/wp-login.php`. Your access log sees every one of those requests. Since that log already flows into sediment, sediment may as well do something about it.

That is what **Guard** does. It is optional and off until you turn it on for a service. Once it is on, it:

- keeps statistics about every client of the service: when it was first and last seen, how many events it caused, per day and per service;
- runs **rules** you write over whatever your logs contain, such as "asked for `.env` and `.git`" or "more than 10,000 requests in a day";
- bans a client whose behaviour matches a rule, and keeps the reason: which rule, when, and the very requests that matched;
- releases a ban once the client has been quiet for as long as you said, and keeps its history;
- serves every active ban as a plain-text list, one per line, which your firewall or nginx fetches every few minutes.

Guard never blocks anything itself, and a banned client's requests are still logged. sediment decides who is banned; enforcing that is the job of whatever fetches the list.

## Actors

Guard calls the thing it keeps statistics about an **actor**. Most of the time, that is an IP address, but nothing about Guard is tied to IP addresses. An actor is a **kind** and a **value**: `ip 203.0.113.7`, or `user 4211`, or `tenant acme`.

Which attribute of an event names the actor is a setting of each service, the **actor attribute**. For an nginx access log that is the client's address, say `http.ip`. For your app it might be `client_ip`, or `user` for actors of kind `user`. A service without an actor attribute is not looked at by Guard at all, and costs nothing.

Two services with the same kind share their actors. If nginx names `http.ip` and your app names `client_ip`, both of kind `ip`, then `203.0.113.7` is one actor with the events of both, and one rule may count over both of them.

For the `ip` kind, values are written one way, so the same address is always the same actor: IPv6 lower case and shortened (`2001:db8::1`), and an IPv4 address mapped into IPv6 written as plain IPv4. A value that is no address is not counted, and shows up as `unnamed` in the [metrics](#watching-guard).

### Naming the actor attribute

In the web UI, open **Admin**, then **Services**, click the service, switch **Guard** on, and name the attribute (and the **Kind**, if it is not `ip`). Or with the admin API:

```bash
curl -X PATCH https://logs.example.com/v1/admin/services/nginx \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"actor_attr": "http.ip", "actor_kind": "ip"}'
```

From then on, Guard counts the service's events as they arrive. An empty `actor_attr` turns Guard off for the service again.

### An access log with the attributes Guard needs

Rules can only look at what your events carry, so it pays to send the access log with its parts as attributes. Here is one way to do it with nginx and [sediment-ingest](./ingest.md). Give nginx a log format with the host in it:

```nginx
log_format sediment '$remote_addr $host "$request" $status $body_bytes_sent "$http_user_agent"';
access_log /var/log/nginx/sediment.log sediment;
```

Then let sediment-ingest pull out the parts with [`--extract`](./ingest.md#pulling-ids-out-of-the-message):

```bash
sediment-ingest follow /var/log/nginx/sediment.log --format text --join none \
  --extract 'http.ip=^([^ ]+) ' \
  --extract 'http.host=^[^ ]+ ([^ ]+) ' \
  --extract 'http.path="[A-Z]+ ([^ ?"]+)' \
  --extract 'http.status=" ([0-9]{3}) ' \
  --extract 'http.ua="([^"]*)"$'
```

Try it with `--dry-run` first. A probe for `/.env` comes out like this:

```json
{"msg":"203.0.113.7 shop.example.com \"GET /.env HTTP/1.1\" 404 153 \"Mozilla/5.0 (compatible; scan)\"","attrs":{"http.ip":"203.0.113.7","http.host":"shop.example.com","http.path":"/.env","http.status":404,"http.ua":"Mozilla/5.0 (compatible; scan)"}}
```

Behind a reverse proxy or a load balancer, make sure `$remote_addr` is the client and not the proxy (nginx's `real_ip` module does that). Otherwise, all of your traffic is one actor, and the first rule it trips bans your own proxy.

## Writing rules

A rule is a condition over an actor's events, with a name. You may manage rules in the web UI under **Guard**, then **Rules**, with the admin API, or have an [assistant](./mcp.md) try them for you.

Here are the three rules most people start with:

| Name | When | Within | Release after |
|---|---|---|---|
| direct-ip | `http.host == regex('^[0-9]+(\.[0-9]+){3}(:[0-9]+)?$')` | | 30d |
| secret-probing | `seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')` | 1d | 14d |
| flood | `count() > 10000` | 1d | 1d |

The first bans anyone who asks for your site by its IP address rather than its name, which browsers never do and scanners do all the time. The second bans whoever asked for both a `.env` and a `.git` path within a day. The third bans anyone with more than 10,000 events in a day, with `unless: http.ua ~ '*Googlebot*'` and your office on the [allow list](#the-allow-list).

### Conditions on one event

A condition reads a **field** of the event and compares it:

- An attribute by its whole key, dots and all: `http.path`, `client_ip`.
- If no attribute has that key, a path into an attribute that holds JSON: `http.path` also finds `path` in an attribute `http` holding `{"path": "/.env"}`.
- The event's own fields: `message`, `level`, `severity`, `instance`, `stream`, `trace` and `service`.

These are the comparisons:

| Write | Holds when |
|---|---|
| `http.path == '/login'` | The text is exactly that, with ASCII case ignored. `!=` is the opposite. A single word needs no quotes: `http.method == POST`. |
| `http.path ~ '*.env*'` | The text matches a glob: `*` is any run, `?` any one character, case ignored, and `\*` is a literal star. `!~` is the opposite. |
| `http.host == regex('^[0-9.]+$')` | A POSIX extended regular expression matches. `regex('...', 'i')` ignores case. |
| `http.ip == cidr('10.0.0.0/8')` | The address lies in the range. |
| `http.method in ['POST', 'PUT']` | It equals any of them. `http.path ~ ['*.env*', '*.git*']` matches any of the globs. |
| `http.status >= 500` | A number compares: `<`, `<=`, `>` and `>=`. `10k` and `2m` are 10,000 and 2,000,000. |
| `severity >= err` | The event is at least that serious. `severity` and `level` compare in order of seriousness, with the usual names (`warn`, `warning`, `err`, `error`, `crit`, `fatal`). |
| `exists(http.referer)` | The event has that field at all. |

Combine them with `and`, `or`, `not` and parentheses. A field the event does not have is never equal to anything, so `http.path ~ '*.env*'` does not hold for an event without a path, and `http.path != '/health'` does.

Text in quotes may use `'` or `"`. Only the quote itself and the backslash are escapes inside it (`\'`, `\\`), so a regex is written the way you would write it anywhere else: `regex('^[0-9]+(\.[0-9]+){3}$')`. In JSON, as for the API, the backslash is doubled again: `"regex('^[0-9]+(\\.[0-9]+){3}$')"`.

A rule of conditions only, like `direct-ip`, strikes on the first event that matches. A scanner sending a hundred such requests a second still makes at most one strike a minute per rule, which keeps the history readable and its ban from ending all the same.

### Counting in a window

Some behaviour is only visible across many events. `count()` and `seen()` look at all of an actor's events within the rule's **window**, which `within` sets (`10m`, `1h`, `1d`):

- `count(condition)` is how many of them match, and `count()` is how many there are at all. It is compared with a number: `count(http.status == 404) > 200`.
- `seen(condition)` holds when at least one matches. It is short for `count(condition) >= 1`.

A rule with counts compares counts at the top level, so conditions on one event go inside them: `seen(http.path ~ '*.env*')`, not `http.path ~ '*.env*' and count() > 10`. When a rule strikes, the actor's counts for that rule start again, so the next strike needs new events of its own.

The window is a sliding one, and it is estimated rather than counted event by event. Guard counts the current stretch of `within` exactly, and weighs the stretch before it by how much of it still lies inside the window, as if its events had been spread evenly. For steady traffic, that is exact; for bursts, it is close. In return, each rule keeps a few numbers per actor whether its threshold is 10 or 10 million.

### unless

`unless` is a condition on one event, and events that match it are not counted at all, as if they had never arrived. The `flood` rule uses it to leave Google's crawler alone:

```txt
unless: http.ua ~ '*Googlebot*'
```

::: warning Anyone can say they are Googlebot
A User-Agent is whatever the client writes into it, and scanners like to write Googlebot. `unless` on the User-Agent is fine for keeping a count honest. To be sure a crawler is never banned, put the address ranges Google publishes for it on the [allow list](#the-allow-list) instead.
:::

### Which services a rule looks at

A rule looks at actors of one kind (`ip` unless you say otherwise), and by default at every service whose actors are of that kind. Give it `services` to narrow that down, such as only `nginx` for a rule about `http.path`.

### Saving a rule

In the web UI, **New rule** offers the three rules above as starting points. You can put the condition together from rows, or switch to **Text** and write it as above. With the API:

```bash
curl -X POST https://logs.example.com/v1/admin/guard/rules \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name": "secret-probing",
       "when": "seen(http.path ~ '\''*.env*'\'') and seen(http.path ~ '\''*.git*'\'')",
       "within": "1d", "release_after": "14d", "services": ["nginx"], "mode": "watch"}'
```

Rules are checked when you save them. A rule that does not parse is refused with a `422` saying where and why, like `'==' at 9 is not expected there`, or `a rule with count() or seen() needs a window: within like 10m or 1d`.

Changing a rule takes effect from its next strike. The bans it made keep the release time they had. Deleting a rule stops it, but its bans stay and are released on time, and its strikes keep the rule's name and text as it was when they were made.

## Trying a rule first

A rule that is too eager bans your customers, so it is worth seeing what it would do before it does it. There are two ways.

**Try it on stored logs.** Beside the rule you are editing, **Try** replays the rule over the events of the last hour, day or week, exactly as Guard would have seen them, and lists the actors it would have struck, when, and on which events. Nothing is kept and nobody is banned. The API does the same:

```bash
curl -X POST https://logs.example.com/v1/admin/guard/rules/trials \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"when": "count() > 10000", "within": "1d", "from": "7d"}'
```

`from` goes back up to `30d`, and the answer holds up to `limit` strikes (200 by default). A replay is a search like any other, so on a busy service it may stop at the [query budget](./querying.md#partial-pages) and say so with `partial`.

**Let it watch.** A rule in `watch` mode runs on live traffic and records its strikes, with all their evidence, but bans nobody. Leave it for a few days, look at whom it struck on the **Actors** tab, and switch it to `ban` once you trust it.

## Why an actor was banned

The **Bans** tab lists the active bans (or the released ones, or all), with what is banned, by which rule or by whom, and until when. Click one, or any actor on the **Actors** tab, and you get the whole story of that actor:

- its first and last event, its totals, and a bar of events per day;
- every ban it ever had, active or released, with when and why it ended;
- under each ban, the **strikes** that made and extended it: when, which rule and what that rule said at the time, how many events matched each part of it, and the first and the newest few of those events, with their time, service, trace, message and the attributes the rule read;
- a link that opens the actor's events in Explore, filtered by its attribute. That search stays quick over months, because the [Bloom filters](./how-it-works.md#finding-things) skip every block that cannot hold the address.

The API has the same: `GET /v1/admin/guard/actors/{id}`.

## How bans end

Each rule says how long its bans last with `release_after`: `14d`, `12h`, or `never`. When a rule does not say, it is `7d`.

That time runs from the actor's **last** strike, not from the ban. An actor that keeps scanning while it is banned keeps striking, because its requests still reach your logs, and each strike moves its release further out. So `release_after: 14d` means "released after 14 days without any further violation". When a rule that never releases strikes an actor that is already banned, the ban stays for good.

Guard checks once a minute and releases every ban whose time has come. A released ban stays in the actor's history with `quiet` as its reason, and if the actor comes back to its old habits, the next strike makes a new ban.

To release a ban yourself, use **Release** on the ban or the actor. You will be asked for a note, which is kept with the ban, along with who released it:

```bash
curl -X POST https://logs.example.com/v1/admin/guard/bans/42/releases \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"note": "customer behind a shared NAT"}'
```

## Banning by hand

Sometimes you already know whom you want gone. **Ban** on the Bans tab takes an actor, or for `ip` a whole range:

```bash
curl -X POST https://logs.example.com/v1/admin/guard/bans \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"kind": "ip", "value": "198.51.100.0/24", "note": "abuse report #812", "release_after": "30d"}'
```

A range is written with its host bits cleared, so `198.51.100.7/24` becomes `198.51.100.0/24`, and goes into the list as one line. Without `release_after`, a ban made by hand lasts until someone releases it.

### Listing bans

`GET /v1/admin/guard/bans` lists the bans, newest first, 100 at a time or up to 1000 with `limit`. `total` says how many match on all pages, and `next` is the id to pass as `before` for the following page, `null` on the last one:

```bash
curl "https://logs.example.com/v1/admin/guard/bans?state=active&limit=1000&before=4211" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

`state` is `active` (the default), `released` or `all`. `kind`, `q` (part of a value) and `since` (Unix seconds) narrow it further.

## The allow list

Some actors must never be banned by a rule: your office, your monitoring, your own servers, a partner's crawler. Put them on the allow list, under **Guard**, then **Allow list**, as single actors or, for `ip`, as ranges:

```bash
curl -X POST https://logs.example.com/v1/admin/guard/allowed \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"kind": "ip", "value": "203.0.113.0/24", "note": "the office"}'
```

Guard still counts an allowed actor's events, so you see what it does, but its rules never strike it. Bans made by hand still apply to it, on the assumption that you meant it.

## Fetching the blocklist

The list of active bans is at `GET /v1/guard/blocklist`, one value per line, sorted, and nothing else:

```txt
198.51.100.0/24
2001:db8::1
203.0.113.7
```

`?kind=user` gives the bans of another kind; `ip` is the default. The answer carries an `ETag`. Send it back in `If-None-Match`, and while nothing changed you get an empty `304`. With `Accept-Encoding: gzip`, the list comes gzipped. sediment keeps the list ready and only rebuilds it when a ban changes, so you may fetch it every minute without a second thought.

### List tokens

The blocklist is read with a **list token**, which may read the blocklist and nothing else: not a single log line, not the admin API. That makes it safe to keep on a firewall or a proxy. Make one under **Guard**, then **List tokens**, which also shows a `curl` command for it, or on the server:

```bash
sediment token:create --blocklist --name edge-firewall
```

List tokens never expire. Revoke one under **List tokens**, and whatever fetches with it gets `401` from then on. An admin's own token may read the list too, which is handy for a quick look.

### A fetch script

Here is a small script for cron. It fetches the list only when it changed, keeps the last good copy, and hands it to one of the snippets below:

```bash
#!/bin/sh
# /usr/local/bin/sediment-blocklist, run every 2 minutes from cron
set -eu
dir=/var/lib/sediment-blocklist
mkdir -p "$dir"
touch "$dir/etag"
code=$(curl -sS --compressed -o "$dir/new.txt" -w '%{http_code}' \
  --etag-compare "$dir/etag" --etag-save "$dir/etag" \
  -H "Authorization: Bearer $SEDIMENT_LIST_TOKEN" \
  'https://logs.example.com/v1/guard/blocklist?kind=ip')
case "$code" in
  200) mv "$dir/new.txt" "$dir/blocklist.txt" ;;
  304) exit 0 ;;
  *) echo "sediment blocklist: HTTP $code" >&2; exit 1 ;;
esac
# apply "$dir/blocklist.txt" here
```

If sediment cannot be reached, the script fails and your firewall keeps the last list it had, rather than an empty one.

::: tip Keep yourself on the allow list
Before you wire the list into a firewall, put your own addresses on the [allow list](#the-allow-list), and keep a way into the machine that does not go through that firewall.
:::

### nginx

nginx's `deny` takes single addresses and ranges, IPv4 and IPv6 alike:

```bash
sed 's/.*/deny &;/' "$dir/blocklist.txt" > /etc/nginx/sediment-deny.conf
nginx -t && nginx -s reload
```

with `include /etc/nginx/sediment-deny.conf;` in the `server` blocks you want to protect. Banned clients then get a `403`.

### nftables

Make a table with two sets once:

```txt
table inet sediment {
  set banned4 { type ipv4_addr; flags interval; auto-merge; }
  set banned6 { type ipv6_addr; flags interval; auto-merge; }
  chain input {
    type filter hook input priority -10; policy accept;
    ip saddr @banned4 drop
    ip6 saddr @banned6 drop
  }
}
```

and fill the sets on every change. `nft -f` applies the whole file at once, so there is never a moment without a list:

```bash
v4=$(grep -v ':' "$dir/blocklist.txt" | paste -sd, - || true)
v6=$(grep ':' "$dir/blocklist.txt" | paste -sd, - || true)
{
  echo 'flush set inet sediment banned4'
  echo 'flush set inet sediment banned6'
  if [ -n "$v4" ]; then echo "add element inet sediment banned4 { $v4 }"; fi
  if [ -n "$v6" ]; then echo "add element inet sediment banned6 { $v6 }"; fi
} > "$dir/sediment.nft"
nft -f "$dir/sediment.nft"
```

### ipset and iptables

Make the set and the rule once:

```bash
ipset create sediment hash:net family inet
iptables -I INPUT -m set --match-set sediment src -j DROP
```

and swap in a fresh copy on every change:

```bash
{
  echo 'create sediment-new hash:net family inet -exist'
  echo 'flush sediment-new'
  grep -v ':' "$dir/blocklist.txt" | sed 's/^/add sediment-new /;s/$/ -exist/'
} | ipset restore
ipset swap sediment-new sediment
ipset destroy sediment-new
```

For IPv6, do the same with a second set of `family inet6`, fed by `grep ':'`, and `ip6tables`.

## What to know about how it runs

- **Guard never slows ingestion down.** It reads events after they are safely in the journal, on a thread of its own. If it falls behind by more than `SEDIMENT_GUARD_QUEUE` events, it skips the rest and counts them as `dropped`. Your logs are stored either way.
- **It counts every event once.** A batch a producer retries is recognised as a retry before Guard sees it, so it is not counted twice. Guard sees events after [secrets are filtered](./secrets.md), so evidence never holds a password the event did not.
- **Windows start fresh at a restart.** What a rule counted so far lives in memory, and is gone after a restart. Statistics, strikes and bans are written every `SEDIMENT_GUARD_FLUSH` (2 seconds) and survive it. Guard keeps windows for the `SEDIMENT_GUARD_ACTORS` most recently active actors (200,000), and forgets the idlest first.
- **Daily statistics are kept for `SEDIMENT_GUARD_KEEP_DAYS`** (90). Actors without any bans or strikes are forgotten when they were last seen before then. Bans and strikes are kept for good.

## Where Guard keeps its data

Guard keeps its rules, actors, statistics, strikes, bans and allow list in the app's database, `app.sqlite` in the data folder (see [`NEXUS_DATABASE_URL`](./configuration.md#nexus_database_url)). It is not part of the catalog, so a [catalog rebuild](./how-it-works.md#when-the-catalog-breaks) leaves it alone. [Backups](./backups.md) include it, and a restore brings it back. List tokens are ordinary tokens, so they live in the same database with the others.

## Watching Guard

The [metrics](./monitoring.md#prometheus-metrics) have a few Guard lines:

- `sediment_guard_events_total{result}`: events Guard looked at (`seen`), those whose actor attribute named no actor (`unnamed`), and those it skipped because it fell behind (`dropped`).
- `sediment_guard_strikes_total`: strikes its rules made.
- `sediment_guard_blocklist_fetches_total{result}`: fetches of the list, by whether it had `changed`.

A rising `dropped` means Guard cannot keep up. Raise `SEDIMENT_GUARD_QUEUE`, or look for a rule that is expensive, such as many regexes on a busy service. A blocklist that has not been fetched for a while means a firewall lost its way to sediment.

## Assistants

Admins' [assistants](./mcp.md#guard-admins) get Guard tools too: they can list bans and actors, explain why an actor was banned, list and try rules, and ban or release when you ask. "Why is 203.0.113.7 blocked?" and "would `count(http.status == 404) > 300` within an hour have caught anyone this week?" are good questions to start with.
