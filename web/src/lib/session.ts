// The signed session of this browser: an id and a secret, given once at sign-in. The secret signs
// every request and is never sent again (nexus-auth's `Nexus-Sig`). Hashing is done here rather
// than with Web Crypto, which browsers offer on https and localhost only.

import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { read, write } from './prefs'

export type Session = { id: string; secret: string }

const KEY = 'sediment.session'

// without storage (private mode) the session lasts as long as the page
let memory: Session | null = null

// how many seconds the server's clock is ahead of this one
let ahead = 0

// the bearer token the UI kept before it signed its requests
write('sediment.token', null)

/** A session written `<id>:<secret>`, as it is stored; null when it is none. */
export function parseSession(text: string | null): Session | null {
  const m = /^([0-9a-f]+):([0-9a-f]+)$/.exec(text ?? '')
  return m ? { id: m[1], secret: m[2] } : null
}

export function session(): Session | null {
  memory = parseSession(read(KEY)) ?? memory
  return memory
}

export function setSession(s: Session | null) {
  memory = s
  write(KEY, s && `${s.id}:${s.secret}`)
}

/** Takes the server's time from the `Date` of an answer; false when it has none. */
export function syncClock(date: string | null): boolean {
  const at = Date.parse(date ?? '')
  if (Number.isNaN(at)) return false
  ahead = Math.round((at - Date.now()) / 1000)
  return true
}

/**
 * The `Authorization` of one request: the method, the path and query as the browser sends them,
 * the time and the body's hash, signed with the secret of `s`.
 */
export function sign(s: Session, method: string, url: string, body = ''): string {
  // cut from the whole address: `search` would drop a bare `?`, which the browser does send
  const u = new URL(url, location.href)
  const target = u.href.slice(u.origin.length).split('#')[0]
  const ts = Math.floor(Date.now() / 1000) + ahead
  const text = `${method}\n${target}\n${ts}\n${bytesToHex(sha256(utf8ToBytes(body)))}`
  const sig = bytesToHex(hmac(sha256, utf8ToBytes(s.secret), utf8ToBytes(text)))
  return `Nexus-Sig id=${s.id},ts=${ts},sig=${sig}`
}
