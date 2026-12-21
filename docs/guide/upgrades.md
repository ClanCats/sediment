---
description: Upgrade sediment with sediment-update, roll back if a release misbehaves, or upgrade by hand.
---

# Upgrading

## Introduction

Every push to sediment's `master` that passes CI becomes a release, so new versions come often and in small steps. Upgrading is meant to be boring: one command, with a way back if something is off.

## With sediment-update

The installer also installed `sediment-update`. As root:

```bash
sediment-update
```

That fetches the newest release, if there is one, and installs it. Here is what happens along the way:

1. The download is checked against the release's `SHA256SUMS`.
2. The running binary is kept as `/usr/local/bin/sediment.prev`.
3. The new release's own installer runs, which restarts the service and waits for `/v1/health`.
4. If the new binary does not answer within a minute, the old one is put back and started again.

Your settings and data are never touched by the installer.

A few variations you may find useful:

```bash
sediment-update --check              # only say whether there is a newer release
sediment-update --backup             # take a backup into /var/backups/sediment/pre-update-* first
sediment-update --version v0.2.0     # a specific release
sediment-update --rollback           # back to the binary the last update replaced
```

## The catalog and the app's database only move forward

At its first start, a new release may move the catalog's schema forward, and run the migrations of the app's database (`app.sqlite`). It does both by itself; there is nothing to run. `sediment migrate:status` shows which migrations ran. An older binary cannot read a newer catalog, though, so `--rollback` after such a change may not start.

The release that brought `app.sqlite` moves users, the services readers are limited to, every token and every connected assistant out of the catalog into it, with the ids they had, at its first start. Tokens and passwords keep working. A binary from before that cannot find them any more, so take a backup before that upgrade.

That is why `--backup` exists. If an upgrade is a big step, or you think you might want to go back, take a backup first:

```bash
sediment-update --backup
```

Should you need to go back, [restore that backup](./backups.md#restoring) with the old binary.

## By hand

If you installed without the installer, an upgrade is: stop, replace the binary, start.

```bash
systemctl stop sediment
install -m 0755 sediment /usr/local/bin/sediment
systemctl start sediment
```

Stopping takes a few seconds, because sediment first publishes everything it has accepted. The same rule about the catalog applies: take a backup first if you might want to go back.
