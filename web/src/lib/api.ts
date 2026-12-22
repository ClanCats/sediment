// The sediment API: every request signed with this browser's session, JSON in and out, problems
// (RFC 9457) turned into ApiError with the field errors kept.

import { session, setSession, sign, syncClock } from './session'

export type Send = { method?: string; accept?: string; body?: string; headers?: Record<string, string>; signal?: AbortSignal }

/**
 * Sends one request, signed when somebody is signed in. A signature refused for its time is made
 * again, once, on the server's clock; any other 401 on a signed request signs out.
 */
export async function send(path: string, init: Send = {}): Promise<Response> {
  const { method = 'GET', accept = 'application/json', body, signal } = init
  const s = session()
  const once = () => {
    const headers: Record<string, string> = { Accept: accept, ...init.headers }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (s) headers.Authorization = sign(s, method, path, body)
    return fetch(path, { method, headers, body, signal })
  }
  let res = await once()
  if (s && res.status === 401 && parse(await res.clone().text())?.reason === 'signature_stale' && syncClock(res.headers.get('Date'))) {
    res = await once()
  }
  // a late answer to an older session leaves the one signed in since alone
  if (s && res.status === 401 && session()?.id === s.id) forget()
  return res
}

/** Ends the session on the server, and forgets it here whether or not that worked. */
export function signOut() {
  if (session()) send('/v1/auth/session', { method: 'DELETE' }).catch(() => {})
  forget()
}

function forget() {
  setSession(null)
  window.dispatchEvent(new Event('sediment:signed-out'))
}

export type FieldError = { field: string; code: string; message: string }

export class ApiError extends Error {
  status: number
  fields: FieldError[]
  constructor(status: number, message: string, fields: FieldError[] = []) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const body = init.body === undefined ? undefined : JSON.stringify(init.body)
  const res = await send(path, { method: init.method, body })
  if (res.status === 204) return undefined as T
  const doc = parse(await res.text())
  if (!res.ok) throw failure(res, doc)
  return doc as T
}

// a file to save, such as an export; fails the way `api` does
export async function download(path: string): Promise<Blob> {
  const res = await send(path, { accept: '*/*' })
  if (!res.ok) throw failure(res, parse(await res.text()))
  return res.blob()
}

function parse(text: string): any {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

// a refused request as an ApiError, with the problem's detail and field errors
function failure(res: Response, doc: any): ApiError {
  const fields: FieldError[] = (doc?.errors ?? doc?.fields ?? []).map((e: any) => ({
    field: e.field ?? e.name ?? '',
    code: e.code ?? '',
    message: e.message ?? e.detail ?? '',
  }))
  const message = doc?.detail || doc?.title || `${res.status} ${res.statusText}`
  return new ApiError(res.status, message, fields)
}

export const get = <T,>(path: string) => api<T>(path)
export const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body })
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body })
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body })
export const del = (path: string) => api<void>(path, { method: 'DELETE' })

// every answer but a page of events holds its model or list in `data`: these hand back what it holds
type Data<T> = { data: T }
export const getData = <T,>(path: string) => get<Data<T>>(path).then((r) => r.data)
export const postData = <T,>(path: string, body: unknown = {}) => post<Data<T>>(path, body).then((r) => r.data)
export const patchData = <T,>(path: string, body: unknown) => patch<Data<T>>(path, body).then((r) => r.data)
export const putData = <T,>(path: string, body: unknown) => put<Data<T>>(path, body).then((r) => r.data)

/** The field a refused request names first; empty when it names none. */
export function fieldOf(e: unknown): string {
  return e instanceof ApiError ? (e.fields[0]?.field ?? '') : ''
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.fields.length) return e.fields.map((f) => f.message || f.field).join(' · ')
    return e.message
  }
  if (e instanceof Error) return e.message
  return String(e)
}
