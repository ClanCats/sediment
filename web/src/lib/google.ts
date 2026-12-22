// Signing in with Google. nexus-connect does the middle: it hands out Google's address and a
// binding that stays in this tab, and sends the browser back to `/signed-in` with the attempt and a
// proof. Attempt, proof and binding together are traded for a session, once.

import { getData, post, postData } from './api'
import { setSession, type Session } from './session'

/** Where Google sends the browser back to, through the server. */
export const RETURN = '/signed-in'

const KEY = 'sediment.google'

type Kept = { binding: string; back: string }

/** Whether the server offers Google; false as well when it does not say. */
export async function googleOffered(): Promise<boolean> {
  try {
    return (await getData<{ google: boolean }>('/v1/auth/methods')).google === true
  } catch {
    return false
  }
}

/** Starts a sign in: the address at Google to send the browser to. */
export async function startGoogle(): Promise<string> {
  const { url, binding } = await post<{ url: string; binding: string }>('/auth/connect/google')
  const here = location.pathname === RETURN ? '/' : location.pathname + location.search + location.hash
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ binding, back: here } satisfies Kept))
  } catch {
    throw new Error('Signing in with Google needs this browser to allow site storage.')
  }
  return url
}

// an attempt is claimed once, and React runs effects twice in development
let finishing: Promise<void> | null = null

/** Finishes the sign in the browser came back from: the session is set, and either way the address is back where it started. */
export function finishGoogle(): Promise<void> {
  finishing ??= finish().finally(() => {
    finishing = null
  })
  return finishing
}

async function finish() {
  const q = new URLSearchParams(location.search)
  // the proof is a secret: it stays out of the history
  history.replaceState(null, '', RETURN)
  const kept = take()
  try {
    const error = q.get('error')
    if (error) throw new Error(said(error))
    const attempt = q.get('attempt')
    const proof = q.get('proof')
    if (!attempt || !proof || !kept) throw new Error(said('expired'))
    const { id, secret } = await postData<Session>('/v1/auth/google', { attempt, proof, binding: kept.binding })
    setSession({ id, secret })
  } finally {
    // refused as well: signing in with the password goes on where this started
    history.replaceState(null, '', local(kept?.back ?? '/'))
  }
}

function said(error: string): string {
  if (error === 'access_denied') return 'Google sign-in was cancelled.'
  if (error === 'expired') return 'This Google sign-in has expired. Try again.'
  return 'Google sign-in did not work. Try again.'
}

// what the start kept, forgotten as it is read
function take(): Kept | null {
  try {
    const text = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    const k = JSON.parse(text ?? 'null')
    return typeof k?.binding === 'string' ? { binding: k.binding, back: String(k.back ?? '/') } : null
  } catch {
    return null
  }
}

/** `path` when it is an address of this site, else the start page. */
export function local(path: string): string {
  try {
    const u = new URL(path, location.origin)
    return u.origin === location.origin && u.pathname !== RETURN && !u.pathname.startsWith('//') ? u.pathname + u.search + u.hash : '/'
  } catch {
    return '/'
  }
}
