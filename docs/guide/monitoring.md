---
description: Keep an eye on a running sediment. The health check, the Admin page's Server tab, Prometheus metrics with alerts worth having, and the log.
---

# Watching it

## Introduction

sediment looks after itself most of the time, but you will sleep better knowing it would tell you when it cannot. There are four places to look, from the simplest to the most thorough: a health check, the Admin page, Prometheus metrics, and its own log.

## The health check

`GET /v1/health` answers `{"ok":true}` while the process is up. It needs no token, so it is the natural target for an uptime monitor or a load balancer:

```bash
curl -fsS https://logs.example.com/v1/health
```

Keep in mind that it only says the process answers. Whether it is *accepting* logs is something the metrics below tell you.

## The Server tab

In the web UI, **Admin**, then **Server**, shows the state of things at a glance:

- **Write path.** Whether sediment is accepting batches, cutting blocks and writing segments. If a write ever fails, the write path stops on purpose, so nothing is published out of order, and ingestion answers `503` until a restart.
- **Stored.** Every block on disk, and the compression ratio by codec.
- **Expired.** What was let go of in the last 30 days, and why: past retention (age), to keep the disk under its mark (disk), or rewritten by compaction (compacted, nothing lost).
- **Compaction.** What the last compaction did.
- **Disk.** Usage against the high-water and critical marks.
- **Settings.** What the server runs with.

## Prometheus metrics

`GET /metrics` serves Prometheus text to an admin's token. Make a personal token for your Prometheus as an admin:

```bash
sediment token:create --user you@example.com --name prometheus
```

```yaml
# prometheus.yml
scrape_configs:
  - job_name: sediment
    scheme: https
    authorization:
      credentials: sed_...
    static_configs:
      - targets: [logs.example.com]
```

### Alerts worth having

You do not need to watch every number. These few cover the situations where sediment needs you:

| Alert | What it means |
|---|---|
| `sediment_up == 0` | The write path stopped after a failed write. Ingestion answers `503` until a restart. |
| `sediment_disk_state > 0` | Over the high-water mark (1, expiring old data) or the critical one (2, refusing batches). |
| `rate(sediment_ingest_batches_total{result=~"busy\|disk_full\|over_quota"}[5m]) > 0` | Senders are being turned away. |
| `sediment_segments{state="damaged"} > 0` | A segment failed its checksums. |
| `sediment_journal_queue` near `sediment_journal_queue_limit` | The disk is not keeping up with the batches. |

### What else is there

The rest is for dashboards and curiosity:

- **Ingestion**: `sediment_ingest_batches_total{result}` (accepted, duplicate, too_large, over_quota, disk_full, busy, down, bad, failed), `sediment_ingest_events_total`, `sediment_ingest_bytes_total`.
- **Per service**: `sediment_events`, `sediment_raw_bytes`, `sediment_stored_bytes` and `sediment_published_seq`, each with a `service` label.
- **Storage**: `sediment_codec_blocks` and `sediment_codec_stored_bytes` by codec, `sediment_segments` by state, `sediment_expired_bytes` by reason, `sediment_disk_used_bytes` and `sediment_disk_limit_bytes`.
- **Compaction**: `sediment_compactions_total`, `sediment_compaction_bytes_total{direction}`.
- **Queries**: `sediment_queries_total`, `sediment_query_blocks_total{result}` (read or skipped, which shows how much the Bloom filters save), `sediment_query_partial_total`.
- **Guard**: `sediment_guard_events_total{result}` (seen, unnamed, dropped), `sediment_guard_strikes_total`, `sediment_guard_blocklist_fetches_total{result}` (changed, unchanged). See [Watching Guard](./guard.md#watching-guard).
- **Metrics**: `sediment_meter_blocks_total{via}` (published, dropped, store), `sediment_meter_events_total`, `sediment_meter_trainings_total`. See [Metrics](./metrics.md).
- **Live tail**: `sediment_tail_subscribers`.
- **Line intake** (when it runs): `sediment_intake_*`.

The same numbers, as JSON, are at `GET /v1/admin/stats` for an admin.

## The log

sediment writes its own log to the systemd journal:

```bash
journalctl -u sediment -f
```

Every start says what recovery replayed and cut, and every expiry, compaction and problem gets a line. When something looks wrong on the Server tab, the log usually says why.

While it serves, sediment also keeps that log in a service of its own, `sediment`, so you can search, tail and trace it like any producer's log:

```bash
curl -s 'https://logs.example.com/v1/events?service=sediment&sev=warn&from=2h' -H "Authorization: Bearer $USER_TOKEN"
```

The access lines of answered requests stay out of it. 5xx access lines stay in, since they are warnings. [`SEDIMENT_SELF_LOG`](./configuration.md#sediment_self_log) names the service, or turns this off when empty. [`SEDIMENT_SELF_LOG_LEVEL`](./configuration.md#sediment_self_log_level) sets the least level. The service has the same retention, quota and redaction as every other service. A few cases never reach it:
- lines from booting, before recovery starts;
- lines from after the server has stopped;
- lines from while ingestion refuses batches, for example when the disk is full.

Those stay in the journal only, so journalctl is still the place to look when sediment itself is in trouble.
