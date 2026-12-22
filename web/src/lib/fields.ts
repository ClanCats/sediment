import { SEVERITIES, type LogEvent } from './types'

/** A field a condition can read, with values it was seen to have, the most frequent first. */
export type FieldSeen = { path: string; values: string[] }

const OWN = ['message', 'severity', 'level', 'instance', 'stream', 'trace', 'service'] as const

/** The fields of `events` as conditions name them: attributes, paths into JSON, then their own. */
export function fieldsOf(events: LogEvent[]): FieldSeen[] {
  const seen = new Map<string, Map<string, number>>()
  const add = (path: string, v: unknown, depth: number) => {
    if (v === null || v === undefined || Array.isArray(v)) return
    if (typeof v === 'object') {
      if (depth < 3) for (const [k, inner] of Object.entries(v)) add(`${path}.${k}`, inner, depth + 1)
      return
    }
    // the condition language reads such names only
    if (!/^[a-z_@][\w@.:-]*$/i.test(path)) return
    const values = seen.get(path) ?? new Map<string, number>()
    const text = String(v)
    if (text.length <= 80) values.set(text, (values.get(text) ?? 0) + 1)
    seen.set(path, values)
  }
  for (const e of events) for (const [k, v] of Object.entries(e.attrs)) add(k, v, 0)
  const attrs = [...seen.keys()].sort()
  for (const e of events) for (const k of OWN) if (k !== 'message' && k !== 'trace' && !attrs.includes(k)) add(k, e[k], 0)
  const top = (path: string) => [...(seen.get(path) ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([v]) => v)
  const own = OWN.filter((k) => !attrs.includes(k))
  return [...attrs.map((path) => ({ path, values: top(path) })), ...own.map((path) => ({ path, values: path === 'severity' ? [...SEVERITIES] : top(path) }))]
}
