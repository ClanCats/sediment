---
description: How sediment keeps passwords, tokens and keys out of your logs. The off, quick and heavy filter levels, where they run, and per-service redaction rules.
---

# Keeping secrets out

## Introduction

Sooner or later, a log line will contain something it should not: a password in a request dump, an access token in a URL, an API key in an exception's context. Once it is stored, it sits in your archive for months and in every backup. The better place to stop it is before it is ever written.

sediment filters secrets **before anything is stored**, at one of three levels, and the very same rules run in every client and in the server. On top of that, you may add redaction rules of your own for anything specific to your domain.

## The three levels

### off

Nothing is masked. Choose it only for a service you know never logs anything sensitive.

### quick (the default)

`quick` masks the **values of secret-looking keys**, in nested objects and arrays too. It reads keys only, so it costs next to nothing:

```json
{"msg": "login", "attrs": {"user": 42, "password": "hunter2", "db": {"api_key": "k-123"}}}
```

becomes

```json
{"msg": "login", "attrs": {"user": 42, "password": "[redacted]", "db": {"api_key": "[redacted]"}}}
```

A key counts as secret when, with camelCase split and `-` read as `_`, it contains `password` or `secret`, or it is (or ends in `_` and) one of: `token`, `auth`, `authorization`, `cookie`, `session`, `api_key`, `apikey`, `private_key`, `credential`, `credentials`, `signature`, `passwd`, `pwd`. So `db_password`, `X-Api-Key` and `accessToken` are all caught.

### heavy

`heavy` does everything `quick` does, and also searches **the message and every text value** for secrets written into the text:

- `token=`, `access_token=`, `password=` and the like in URLs and form bodies.
- `key: value` pairs, and `print_r`'s `[key] => value`.
- `"password": "..."` inside JSON, escaped JSON included.
- `Bearer` and `Basic` credentials, and the password in `user:pass@host`.
- JWTs and private key blocks.
- The shapes of AWS, GitHub, Slack, Stripe, Google, OpenAI and Anthropic keys, and sediment's own tokens.

Only the secret itself is replaced, so the text stays readable:

```txt
GET /oauth/callback?code=x&access_token=abc123DEF456ghi    becomes
GET /oauth/callback?code=x&access_token=[redacted]
```

It takes care not to mangle ordinary words. After `Bearer`, `Basic`, `Digest` or `token`, only a value that looks like a credential (8 or more characters with a digit, an upper-case letter, `+`, `/` or `=`) is masked. A token shape counts only as a word of its own, so `disk-usage-report` is not mistaken for an `sk-` key.

`heavy` does cost CPU on long messages: roughly 5 MB/s on one core for 35 KB PHP error lines. For most services that is nothing; for a very chatty one, you may want to measure first.

## Where filtering happens

Filtering runs twice, and that is on purpose:

1. **In the client**, before an event leaves the process. Every client filters at `quick` by default, and you may raise it: `--filter heavy` for [`sediment-ingest`](./ingest.md), `filter: 'heavy'` for [PHP](./php.md#filtering-secrets), `$o->filter = .heavy` for [Echo](./echo.md#filtering-secrets).
2. **In the server**, at each service's own level, before the event reaches the journal. Even a sender that filters nothing cannot store a secret past it.

You may set a service's level in the web UI (**Admin**, then **Services**) or with the admin API:

```bash
curl -X PATCH https://logs.example.com/v1/admin/services/billing \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"filter": "heavy"}'
```

A change applies to what arrives from then on. Events already stored stay as they were.

## Extra keys in the clients

Every client also takes keys of your own to mask besides the built-in words: `--redact` for [`sediment-ingest`](./ingest.md#masking-keys-of-your-own), `redact` for [Echo](./echo.md#filtering-secrets), the second argument of the PHP `Filter`. Their values are masked as JSON keys at `quick`, and at `heavy` also where the key is written as `key=value` in text:

```bash
echo 'GET /callback?code=4/0AY0e&page=2' | sediment-ingest pipe --filter heavy --redact code --dry-run
```

```json
{"msg":"GET /callback?code=[redacted]&page=2"}
```

## Your own redaction rules

The built-in rules know about secrets in general. They cannot know that your app logs IBANs, or customer numbers you would rather not keep. For that, each service may have **redaction rules**: POSIX extended regular expressions, each with a replacement. Every match in the message, in every text attribute and in every JSON attribute is replaced.

You may manage them in **Admin**, then **Services**, under **Secrets** in the settings of a service, or send them with the admin API:

```bash
curl -X PATCH https://logs.example.com/v1/admin/services/billing \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"redact": [
        {"pattern": "CH[0-9]{2}[0-9A-Z ]{15,30}[0-9A-Z]", "replace": "[iban]"},
        {"pattern": "[0-9]{3}\\.[0-9]{4}\\.[0-9]{4}\\.[0-9]{2}", "replace": "[ahv]"}
      ]}'
```

With these rules, `refund to CH93 0076 2011 6238 5295 7 for 756.1234.5678.97` is stored as `refund to [iban] for [ahv]`.

Rules are compiled when you save them, so a broken pattern is refused right away with a `422` (naming the rule and what is wrong with it) rather than discovered later. They run at every level, `off` included, and like the level, they apply to batches accepted from then on.

## Checking what a filter does

The quickest way to see a filter at work is `sediment-ingest --dry-run`, which prints events after filtering, without sending anything:

```bash
echo 'GET /callback?access_token=abc123DEF456ghi' | sediment-ingest pipe --filter heavy --dry-run
```

```json
{"msg":"GET /callback?access_token=[redacted]"}
```
