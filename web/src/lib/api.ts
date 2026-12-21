// The sediment API: a bearer token kept in this browser after signing in, JSON in and out (or a
// multipart form for uploads), problems (RFC 9457) turned into ApiError with the field errors kept.

import { read, write } from './prefs'

const KEY = 'sediment.token'

export function token(): string | null {
  return read(KEY)
}

export function setToken(t: string | null) {
  write(KEY, t || null)
  // without storage (private mode) the session lasts as long as the page
  memory = t
}

let memory: string | null = null

export function bearer(): string | null {
  return token() ?? memory
}

export function authHeaders(accept: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept }
  const t = bearer()
  if (t) headers.Authorization = `Bearer ${t}`
  return headers
}

export function signOut() {
  setToken(null)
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
  const headers = authHeaders('application/json')
  let body: string | FormData | undefined
  if (init.body instanceof FormData) {
    // the browser sets the multipart boundary itself
    body = init.body
  } else if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(init.body)
  }
  const res = await fetch(path, { method: init.method ?? 'GET', headers, body })
  if (res.status === 204) return undefined as T
  const doc = parse(await res.text())
  if (!res.ok) throw failure(res, headers, doc)
  return doc as T
}

// a file to save, such as an export; fails the way `api` does
export async function download(path: string): Promise<Blob> {
  const headers = authHeaders('*/*')
  const res = await fetch(path, { headers })
  if (!res.ok) throw failure(res, headers, parse(await res.text()))
  return res.blob()
}

function parse(text: string): any {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

// a refused request as an ApiError, with the problem's detail and field errors; a 401 on a
// request that carried a token signs out
function failure(res: Response, headers: Record<string, string>, doc: any): ApiError {
  if (res.status === 401 && headers.Authorization) signOut()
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
