---
description: Take consistent backups of a running sediment, keep the newest seven with a nightly timer, and restore one into a fresh data folder.
---

# Backups and restores

## Introduction

sediment already survives crashes and can rebuild its catalog from its segments. What it cannot survive on its own is losing the disk, or a mistake that deletes the data folder. For that, you want backups, and ideally a copy somewhere other than the machine itself.

The good news: backing up a running sediment is one command, it does not get in the way of the server, and restoring is just as short.

## Taking a backup

```bash
sediment backup /var/backups/sediment/2026-12-17T013000Z
```

That copies the data folder into a new (or empty) folder while the server keeps running:

- a consistent copy of the catalog,
- every segment it names and the `service.json` files beside them,
- the journal, so batches not yet in a block are not lost,
- `secret.key`,
- a consistent copy of the app's database, `app.sqlite`, with [Guard](./guard.md)'s rules, bans and statistics (from wherever `NEXUS_DATABASE_URL` points; a restore puts it in the data folder),
- and a `manifest.json` with every file's size and checksum.

It prints how many files, segments and bytes it copied. If it exits with `1`, the backup is not complete; most often a segment expired while it ran. Simply run it again.

Remember to run it [as the service user](./installation.md#the-first-admin-and-ingest-token) (`as_sediment sediment backup ...`), so it reads the same settings and data folder as the server.

::: warning Backups hold secrets
A backup contains `app.sqlite`, with its password and token hashes, and `secret.key`. Keep backups as private as the logs.
:::

## Nightly backups

The release ships a small script and a systemd timer that take a backup every night into `/var/backups/sediment/<date>` and keep the newest seven. The installer sets them up with `--with-backups`; by hand, from the release folder:

```bash
install -m 0755 deploy/sediment-backup.sh /usr/local/bin/
install -m 0644 deploy/sediment-backup.service deploy/sediment-backup.timer /etc/systemd/system/
install -d -o sediment -g sediment -m 0750 /var/backups/sediment
systemctl daemon-reload && systemctl enable --now sediment-backup.timer
```

A backup on the same disk protects you from a broken catalog or a deleted folder, but not from a broken disk. Copy the backup folders off the machine too, with rsync, restic or whatever you already use.

## Restoring

Restoring is two steps: restore into a new folder, then point the server at it. Let's walk through it.

First, restore the backup into a new, empty folder. This does not touch the running server:

```bash
sediment restore /var/backups/sediment/2026-12-17T013000Z /var/lib/sediment-restored
```

`restore` refuses a backup whose files are not what `backup` wrote, and reads every block back before it says it is done. So when it finishes without complaint, you know the copy is good.

Now swap it in:

```bash
systemctl stop sediment
mv /var/lib/sediment /var/lib/sediment-old
mv /var/lib/sediment-restored /var/lib/sediment
chown -R sediment:sediment /var/lib/sediment
systemctl start sediment
```

On its first start, the server replays the journal from the backup, so batches that were accepted but not yet in a block at backup time are published too. It also notices that the data folder moved and points the catalog at the new place by itself.

Keep `/var/lib/sediment-old` until you are satisfied, then delete it.

### Practise it

A restore nobody has tried is a hope, not a plan. Now and then, restore last night's backup into a spare folder and check it:

```bash
sediment restore /var/backups/sediment/2026-12-17T013000Z /tmp/restore-drill
SEDIMENT_DATA=/tmp/restore-drill sediment check
```

It takes a few minutes, and it turns "we have backups" into "we can restore".
