---
description: Install sediment on a Linux server with the one-line installer or by hand, put a TLS proxy in front, and create the first admin and ingest token.
---

# Installing on a server

## Introduction

sediment is one binary and one data folder, so putting it on a server is mostly a matter of giving it a user, a systemd unit and a TLS proxy. You may let the installer do all of that in one line, or do each step by hand when you want to know exactly what goes where. Both end in the same place.

Releases are built for Linux on amd64 and arm64 with glibc: Debian 12 and newer, Ubuntu 22.04 and newer, Fedora, and RHEL 10 all work. Every push to `master` that passes CI becomes a [release](https://github.com/ClanCats/sediment/releases).

## The quick way

As root on the server:

```bash
curl -fsSL https://raw.githubusercontent.com/ClanCats/sediment/master/scripts/install.sh \
  | sudo sh -s -- --url https://logs.example.com
```

The `--url` is the public address your TLS proxy will serve sediment on. sediment builds absolute links on it, which matters most for signing in [assistants over MCP](./mcp.md).

Here is what the installer does for you:

1. Downloads the newest release for your architecture and checks it against the release's `SHA256SUMS`.
2. Installs the libraries sediment links (libzstd, zlib, libsqlite3, libcurl), only the ones that are missing.
3. Creates a `sediment` system user, with its data in `/var/lib/sediment`.
4. Installs the binary as `/usr/local/bin/sediment`, plus `sediment-update` for [upgrades](./upgrades.md).
5. Writes `/etc/sediment/sediment.env`, but only if there is none yet. It never overwrites your settings.
6. Installs and starts the systemd unit, then waits until `/v1/health` answers.

When it is done, it prints the next steps, which are the rest of this page. Running the installer again reinstalls the binary and keeps your settings and data, so it is safe to repeat.

### Installer options

| Option | What it does |
|---|---|
| `--url URL` | Sets `NEXUS_APP_URL` when the settings file is written for the first time. |
| `--version vX.Y.Z` | Installs that release instead of the newest. |
| `--with-backups` | Also installs the nightly [backup timer](./backups.md). |
| `--no-start` | Installs everything but does not enable or start the service. |
| `--no-systemd` | Installs no unit at all, for containers and other init systems. |
| `--archive FILE` | Installs from a release tarball you downloaded yourself. |

## Putting TLS in front

sediment listens on `127.0.0.1:3290` and speaks plain HTTP. That is on purpose: your proxy handles certificates, and sediment never has to. Any reverse proxy works. With Caddy, it is two lines and the certificate is taken care of:

```txt
logs.example.com {
    reverse_proxy 127.0.0.1:3290
}
```

With nginx, there are two things worth knowing. The live tail is a long-lived stream, so the proxy should not buffer it. And batches may be up to 8 MiB, which is more than nginx accepts by default:

```nginx
server {
    listen 443 ssl;
    server_name logs.example.com;
    ssl_certificate     /etc/ssl/logs.example.com.pem;
    ssl_certificate_key /etc/ssl/logs.example.com.key;

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3290;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;          # the live tail streams
        proxy_read_timeout 1h;
    }
}
```

If you would like sediment to see your senders' real addresses (it uses them as a last resort to name an event's instance), tell it which proxy to trust in `/etc/sediment/sediment.env`:

```bash
NEXUS_HTTP_TRUSTED_PROXIES=127.0.0.1
```

## The first admin and ingest token

sediment has no sign-up page, so the first admin is made on the command line. Run commands as the `sediment` user with its settings loaded, so they use the same data folder as the server and the files stay its own. A small shell function makes that painless:

```bash
as_sediment() { runuser -u sediment -- sh -c 'set -a; . /etc/sediment/sediment.env; set +a; exec "$@"' sh "$@"; }
```

Now create yourself and a first ingest token:

```bash
as_sediment sediment user:create --email you@example.com --password 'a long password' --admin
as_sediment sediment token:create --service billing --name billing-prod
```

Open `https://logs.example.com`, sign in, and you are in. From here on you may create users and tokens in the web UI's **Admin** page instead. Every other `sediment` command in these docs runs the same way, for example `as_sediment sediment check`.

Don't worry about running commands next to the live server: they never start the write path, so they cannot get in its way.

## Settings

The server reads `/etc/sediment/sediment.env`. The installer writes a short one to start from:

```bash
NEXUS_MODE=prod
NEXUS_LISTEN=127.0.0.1:3290
NEXUS_APP_URL=https://logs.example.com
SEDIMENT_DATA=/var/lib/sediment

#SEDIMENT_INTAKE=127.0.0.1:3291
#SEDIMENT_DISK_BUDGET=0
#SEDIMENT_HIGH_WATER=85
#SEDIMENT_CRITICAL=95
#SEDIMENT_RETENTION_DAYS=90
#SEDIMENT_COMPACT_AT=02-06
```

The defaults are sensible, so you may leave the commented lines alone at first. Users, tokens and Guard's records live in the app's database, `app.sqlite` in `SEDIMENT_DATA`, unless you point [`NEXUS_DATABASE_URL`](./configuration.md#nexus_database_url) elsewhere. After a change, run `systemctl restart sediment`. Every setting is described in [Settings](./configuration.md).

## Installing by hand

If you would rather see every step, or you are on a machine the installer does not know, here is the same install by hand. First, the libraries sediment needs at runtime:

```bash
apt install libzstd1 zlib1g libsqlite3-0 libcurl4
```

Take the binary from a [release](https://github.com/ClanCats/sediment/releases) tarball, which also holds the `deploy/` files used below:

```bash
curl -fsSLO https://github.com/ClanCats/sediment/releases/latest/download/sediment-linux-amd64.tar.gz
tar -xzf sediment-linux-amd64.tar.gz
cd sediment
```

Then, as root:

```bash
useradd --system --home /var/lib/sediment --shell /usr/sbin/nologin sediment
install -m 0755 sediment /usr/local/bin/sediment
install -d -m 0750 /etc/sediment
install -m 0640 -o root -g sediment deploy/sediment.env.example /etc/sediment/sediment.env
$EDITOR /etc/sediment/sediment.env       # NEXUS_APP_URL at least
install -m 0644 deploy/sediment.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now sediment
```

The unit runs `sediment serve` as the `sediment` user, with the file system locked down to `/var/lib/sediment`. On stop it finishes what it has accepted before it exits, so it may take a few seconds to shut down. That is sediment keeping its promise, not hanging.

### Building from source

Building needs the Echo compiler (`echoc` 0.18 or newer) and the development headers:

```bash
apt install libzstd-dev zlib1g-dev libsqlite3-dev libcurl4-openssl-dev
epm install
echoc build             # writes ecobuild/sediment
```

The web UI is already compiled into the repository, so you do not need Node to build the server. [Working on sediment](./contributing.md) has more on that.

## Where to next

- [Send logs to it](./sending.md) from your apps.
- [Watch it](./monitoring.md) with `/metrics` and a few alerts worth having.
- [Back it up](./backups.md), ideally before you need to.
