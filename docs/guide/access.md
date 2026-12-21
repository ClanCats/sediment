---
description: Admins and readers, limiting readers to some services, and the kinds of tokens sediment hands out. With the admin API for scripting all of it.
---

# Users, roles and tokens

## Introduction

sediment keeps the people who read logs and the apps that send them strictly apart. People are **users** with a role; apps hold **ingest tokens** that can send to one service and nothing more. This page covers both, and the handful of admin endpoints you may use to script them.

## Roles

Every user is one of two roles:

- **Admin** sees every service and manages everything: users, tokens, services and their settings.
- **Reader** reads logs. That is all a reader can do, which makes it the right role for almost everyone.

The first admin is made on the command line (see [Installing on a server](./installation.md#the-first-admin-and-ingest-token)). After that, admins add people in the web UI under **Admin**, then **Users**, or on the command line:

```bash
sediment user:create --email dana@example.com --password 'a long password'
```

Without `--admin`, the new user is a reader.

### Limiting a reader to some services

Sometimes a reader should only see their own team's logs. You may limit a reader to a list of services; an empty list means all of them:

```bash
sediment user:create --email dana@example.com --password 'a long password' --scope billing --scope shop
```

The services must exist already. In the web UI, choose them under **Limited to** when you edit the user.

The limit holds everywhere: in Explore, in the search API, in exports, in the live tail and for [assistants](./mcp.md#who-sees-what). Searches quietly leave out services the reader may not see; asking the tail or an assistant for one by name is refused. Admins are never limited.

## Tokens

All of sediment's tokens look alike (`sed_` followed by an id and a secret) and go in the same header:

```http
Authorization: Bearer sed_...
```

What a token may do depends on whom it belongs to.

### Ingest tokens

An ingest token belongs to one service. It may send logs to that service and do nothing else: it cannot read a single line. Make one per app or machine, so you can revoke one without disturbing the rest:

```bash
sediment token:create --service billing --name billing-prod-1
```

The service is created if it does not exist yet. The name is for you, so you know later what to revoke. Ingest tokens never expire; revoke them under **Admin**, then **Ingest tokens**.

### Login tokens

When you sign in, in the web UI or with `POST /v1/auth/login`, you get a token that lasts 30 days (`NEXUS_AUTH_TOKENS`):

```bash
curl -X POST https://logs.example.com/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email": "you@example.com", "password": "a long password"}'
```

```json
{"data": {"token": "sed_..."}}
```

A wrong email and a wrong password get the same answer, so the login does not reveal who has an account.

### Personal tokens

For scripts, dashboards and tools that read logs as you, a token that expires in a month is a nuisance. Personal tokens never expire. Make one in **Settings**, then **Personal tokens**, or on the server:

```bash
sediment token:create --user you@example.com --name grafana
```

A personal token may do exactly what you may do. To revoke one, delete it in **Settings**.

To see who a token belongs to, ask `/v1/me`:

```bash
curl https://logs.example.com/v1/me -H "Authorization: Bearer $USER_TOKEN"
```

```json
{"data": {"id": 1, "email": "you@example.com", "role": "admin", "created_at": 1797521617, "services": [], "service_names": [], "visible": [1]}}
```

### List tokens

A list token reads [Guard's blocklist](./guard.md#fetching-the-blocklist) and nothing else. It is meant for a firewall or a proxy, which should not be able to read a single log line if the machine is ever broken into:

```bash
sediment token:create --blocklist --name edge-firewall
curl https://logs.example.com/v1/guard/blocklist -H "Authorization: Bearer $LIST_TOKEN"
```

Admins also make and revoke them in the web UI under **Guard**, then **List tokens**. They never expire.

### When tokens end

- **Changing a password** ends every token that user has, including assistants' connections.
- **Removing a user** removes their tokens and connections with them.
- **Revoking a list token** stops whatever fetches the blocklist with it, with `401`.
- **Revoking an ingest token** stops that sender at its next batch. It gets `401` and keeps its batches for when it has a new token, if it spools.

## Scripting with the admin API

Everything the Admin page does is also an HTTP endpoint, for an admin's token. A few you may find handy:

### Users

```bash
# list
curl https://logs.example.com/v1/admin/users -H "Authorization: Bearer $ADMIN_TOKEN"

# add a reader limited to billing
curl -X POST https://logs.example.com/v1/admin/users -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"email": "dana@example.com", "password": "a long password", "role": "reader", "services": ["billing"]}'

# change a role, the services or the password
curl -X PATCH https://logs.example.com/v1/admin/users/2 -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"services": ["billing", "shop"]}'

# remove
curl -X DELETE https://logs.example.com/v1/admin/users/2 -H "Authorization: Bearer $ADMIN_TOKEN"
```

To keep you from locking yourself out, you cannot remove your own admin role or delete yourself (`409`).

### Ingest tokens

```bash
# make one (and the service, if it is new); the answer holds the token
curl -X POST https://logs.example.com/v1/admin/keys -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"service": "billing", "name": "billing-prod-2"}'

# list, then revoke one by its id
curl https://logs.example.com/v1/admin/keys -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X DELETE https://logs.example.com/v1/admin/keys/cd5f7c61e683 -H "Authorization: Bearer $ADMIN_TOKEN"
```

### Services

Services are created with their first ingest token, or explicitly with `POST /v1/admin/services` and `{"name": "billing"}`. Their settings are changed with `PATCH /v1/admin/services/{name}`, which [Retention, quotas and disk](./storage.md#per-service-settings) describes.
