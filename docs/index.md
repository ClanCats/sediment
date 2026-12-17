---
layout: home
description: sediment is a compression-first log server. One binary keeps months of logs on a small disk and finds one id across all of it.
hero:
  name: sediment
  text: Logs that settle in, and stay findable
  tagline: A compression-first log server. Send it batches over HTTP, keep months of logs on a small disk, and find every line about one order, user or request in a blink.
  actions:
    - theme: brand
      text: Get started
      link: /guide/
    - text: Install on a server
      link: /guide/installation
    - text: How it works
      link: /guide/how-it-works
features:
  - title: Small on disk
    details: Events are packed into zstd blocks per service and rewritten even tighter at night. Repetitive application logs often end up a hundred times smaller than their text.
    link: /guide/how-it-works
  - title: Nothing lost, nothing doubled
    details: A batch is acknowledged only once it is fsynced. Retry it as often as you like with the same number, and it is stored exactly once.
    link: /guide/sending
  - title: One id, months of logs
    details: Every block keeps a Bloom filter of its traces and attribute values, so "everything about order 58397" opens only the few blocks that mention it.
    link: /guide/querying
---

You have a few apps, a server or two, and logs that you would like to keep for longer than the disk would normally allow. You also want to answer "what happened to order 58397?" without grepping through gigabytes. That is the job sediment was built for.

```bash
# send an event
curl -X POST https://logs.example.com/v1/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -d '{"events":[{"level":"error","msg":"payment declined","attrs":{"order":58397}}]}'

# find it again, months later
curl "https://logs.example.com/v1/events?service=billing&attr.order=58397&from=90d" \
  -H "Authorization: Bearer $USER_TOKEN"
```

You may follow log files, pipe a program's output, or ship straight from [Monolog](./guide/php.md), [Echo](./guide/echo.md) or anything that speaks HTTP, and secrets are filtered before anything is written.

sediment is a single binary with a web UI built in, an MCP endpoint for your AI assistant, and an SQLite catalog beside your segment files. There is no cluster to run and no schema to design. [Getting started](./guide/index.md) has it running on your machine in a few minutes.
