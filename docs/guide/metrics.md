---
description: Metrics count the events a condition matches per minute, hour and day, learn the rate to expect at each hour of the week, and say when the rate is off, with the events behind every count one click away.
---

# Metrics: counts, expected rates and the unusual

## Introduction

Your logs already know how many people logged in this morning, how many payments failed and how many requests answered 500. Ask sediment the same question every day, though, and it has to read every event again. Worse, a count on its own does not tell you much. Is 230 logins in fifteen minutes a lot? At 3 a.m. on a Sunday, certainly. At 9 a.m. on a Monday, maybe not.

A **metric** answers both questions. You give it a condition, say `severity >= err` or "a POST to the sessions endpoint", and from then on sediment:

- counts every event that matches, per minute, hour and day, as it is stored, so a chart of weeks answers at once;
- remembers which events those were, so every count opens on the events behind it;
- learns the rate it should expect at each hour of each weekday, from what it counted;
- compares the last fifteen minutes with that expectation, and says so when they are far apart: "230 sessions where 11 were expected, +1926%".

Metrics are not the same thing as [`/metrics`](./monitoring.md), which reports how sediment itself is doing. These are about your services.

## Defining a metric

In the web UI, open **Metrics** and choose **New metric** (admins only). Or with the admin API:

```bash
curl -X POST https://logs.example.com/v1/admin/metrics \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name": "session_creation", "title": "Sessions created",
       "when": "http.method == POST and http.path ~ '\''*/v1/auth/sessions'\''",
       "services": ["web"]}'
```

| Field | What it does |
|---|---|
| `name` | Lower case letters, digits, `.`, `_` and `-`, starting with a letter. |
| `when` | The condition an event must meet to count. See [Writing the condition](#writing-the-condition). |
| `services` | The services it counts. Empty means every service, including those that appear later. |
| `window_mins` | How many minutes the current rate is judged over. Default `15`. |
| `sensitivity` | How many deviations from what it expects count as unusual. Default `4`. |
| `min_delta` | How many events off it must also be. Default `5`, so a 4 where 0.8 were expected stays quiet. |
| `backfill_days` | How far back it counts the events already stored. Default `28`. |
| `keep_hits` | Whether it keeps which events it counted, to list them. Default `true`; the counts are kept either way. |
| `title`, `note`, `enabled` | For you, and an off switch that keeps everything. |

Before you keep one, try the condition on the stored logs: the **Try** button beside the form, `POST /v1/admin/metrics/trials` with `{"when": "...", "from": "24h"}`, or the `test_metric` tool. It says how many events it matched of how many it read, and shows the newest few. Nothing is kept.

### Writing the condition

A metric uses the same language as [Guard's rules](./guard.md#writing-rules), one event at a time:

| Write | Holds when |
|---|---|
| `severity >= err` | The event is at least that serious. `warn`, `warning`, `err`, `error`, `crit` and `fatal` all work. |
| `http.method == POST` | The text is exactly that, case ignored. One word needs no quotes. |
| `http.path ~ '*/v1/auth/sessions'` | A glob matches: `*` is any run, `?` any one character. `!~` is the opposite. |
| `http.status >= 500` | A number compares. |
| `http.host == regex('^api\.')`, `http.ip == cidr('10.0.0.0/8')` | A regular expression, an address range. |
| `http.method in [POST, PUT]` | Any of them. |
| `exists(user)` | The event has that field. |

Combine them with `and`, `or`, `not` and parentheses. `count()` and `seen()` belong to Guard, so a metric refuses them.

## Counting: once, and from the start

A new metric does not wait for new events. It first counts the stored events of its last `backfill_days` (as far as the service's retention still holds them), then counts each new block as it is published. While it reads the store, it shows **catching up**. Even a month of logs usually takes seconds to a few minutes.

Each event is counted exactly once. That also holds if the server stops at the worst moment, if publishing runs ahead of the counting, or if you turn a metric off and on again: sediment notices which blocks a metric has not seen and reads them from the store.

A new condition or new services start a metric's counts over, the backfill included. Its rate is then learned anew. A new title, sensitivity, window or note keeps everything.

Counts are kept per minute for 14 days, per hour for about a year (400 days) and per day for good (`SEDIMENT_METER_MINUTE_DAYS`, `SEDIMENT_METER_HOUR_DAYS`). An event counts at its own time, unless that time lies more than five minutes after it arrived, in which case it counts when it arrived. The events behind the counts can be listed for as long as the service keeps its logs.

## Learning what to expect

Once a metric has counted a week of hours, it learns its **expected rate**: a small neural network, one per metric, that has seen how many events each hour of the week usually brings. It looks only at the time of day and the day of the week, never at the minutes just before. That is on purpose: a baseline that followed the last few minutes would follow the very burst it should point out.

It learns from up to the last eight weeks, the recent ones counting more, and learns again every night at `SEDIMENT_METER_TRAIN_AT` (00:15 UTC by default). Admins can also choose **Learn now**, or call `POST /v1/admin/metrics/{id}/trainings`. Until then a metric says **learning**.

Learning takes well under a second. It also tells you how good the guess was: how far it was off, on average, on hours it was not trained on.

## Reading the score

Every minute, each metric compares what it counted over its window (the last fifteen whole minutes, ending a minute ago so the last blocks are in) with what it expected there:

- **ratio** and **change** say how many times as many it counted: a ratio of 4 is `+300%`.
- **z** says how unlikely that is, in deviations. It allows for both chance (a handful of events jumps around a lot) and how far the learned rate is usually off.
- **unusual** (`abnormal` in the API) means `|z|` is at least the metric's sensitivity and the count is at least `min_delta` events off. Otherwise it is **normal**.

When a metric turns unusual, sediment opens an **episode**. The episode keeps the furthest the metric went, and closes after five calm checks in a row. Episodes are listed under the chart and at `GET /v1/metrics/{id}/episodes`. Alerts will build on them.

A word of care: while sediment itself is down, nothing is counted, and those hours look quiet. The learning shrugs off the odd stretch like that, but a long outage does show in the curve for a while.

## The chart

Open a metric in the web UI. The chart shows its counts per minute, hour or day as a line, and once it learned its rate, the expected curve (dashed) inside the **usual range** a count normally stays in. Counts outside it, and far enough off, are marked. Hover for the numbers, and click a bucket to list the events it counted below the chart, as Explore lists them. An event opens beside the list, and its trace or its neighbourhood opens in Explore.

## The API

Everyone sees the metrics whose services they may read. A metric of every service is visible only to those who may read every service.

```bash
GET  /v1/metrics                                   # every metric, with its state and score now
GET  /v1/metrics/series                            # every metric's last 24 hours by the hour, as one series each
GET  /v1/metrics/{id}
GET  /v1/metrics/{id}/series?res=hour&from=7d      # buckets: t, n, and expected, low, high once learned
GET  /v1/metrics/{id}/events?from=2h&to=&cursor=   # the events it matched, like /v1/events
GET  /v1/metrics/{id}/episodes
POST   /v1/admin/metrics                           # admins
PATCH  /v1/admin/metrics/{id}
DELETE /v1/admin/metrics/{id}
POST   /v1/admin/metrics/trials
POST   /v1/admin/metrics/{id}/trainings
```

`res` is `minute`, `hour` or `day`. `from` and `to` take an age (`6h`, `7d`), RFC 3339 or a unix number. A series answers at most 5000 buckets.

## With an assistant

The [MCP tools](./mcp.md#metrics) `list_metrics`, `metric_series` and `metric_events` let an assistant answer "is anything unusual right now?" or "what happened with logins at 9?". Admins' assistants also get `test_metric`, `define_metric` and `update_metric`.
