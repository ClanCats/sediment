// The Explore filters, kept in the URL (after the #) so a view can be linked and reloaded.

import type { Severity } from './types'

export type Filters = {
  services: string[]
  instances: string[] // hosts: the events' `instance`
  range: string // an age like 1h, or 'custom'
  from: string
  to: string
  sev: Severity | ''
  q: string
  exact: boolean
  trace: string
  attrs: { key: string; value: string }[]
}

/** No filters: every service and host, all time. */
export const EMPTY: Filters = { services: [], instances: [], range: 'all', from: '', to: '', sev: '', q: '', exact: false, trace: '', attrs: [] }

export const RANGES = [
  { id: '15m', label: 'Last 15 minutes' },
  { id: '1h', label: 'Last hour' },
  { id: '6h', label: 'Last 6 hours' },
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom range' },
]

export function readFilters(p: URLSearchParams): Filters {
  const attrs: { key: string; value: string }[] = []
  for (const [k, v] of p) if (k.startsWith('attr.')) attrs.push({ key: k.slice(5), value: v })
  return {
    services: (p.get('service') ?? '').split(',').filter(Boolean),
    instances: (p.get('instance') ?? '').split(',').filter(Boolean),
    range: p.get('range') ?? (p.get('from') ? 'custom' : '1h'),
    from: p.get('from') ?? '',
    to: p.get('to') ?? '',
    sev: (p.get('sev') as Severity) ?? '',
    q: p.get('q') ?? '',
    exact: p.get('exact') === '1',
    trace: p.get('trace') ?? '',
    attrs,
  }
}

export function writeFilters(f: Filters): URLSearchParams {
  return params(f, (p) => {
    if (f.range === 'custom') {
      if (f.from) p.set('from', f.from)
      if (f.to) p.set('to', f.to)
    } else if (f.range !== '1h') p.set('range', f.range)
  })
}

/** The API's query parameters for these filters (times as the server takes them). */
export function apiParams(f: Filters, live = false): URLSearchParams {
  return params(f, (p) => {
    if (live) return
    if (f.range === 'custom') {
      if (f.from) p.set('from', new Date(f.from).toISOString())
      if (f.to) p.set('to', new Date(f.to).toISOString())
    } else if (f.range !== 'all') p.set('from', f.range)
  })
}

// the filters the URL and the API spell the same way; `range` writes the time span between
function params(f: Filters, range: (p: URLSearchParams) => void): URLSearchParams {
  const p = new URLSearchParams()
  if (f.services.length) p.set('service', f.services.join(','))
  if (f.instances.length) p.set('instance', f.instances.join(','))
  range(p)
  if (f.sev) p.set('sev', f.sev)
  if (f.q) p.set('q', f.q)
  if (f.exact) p.set('exact', '1')
  if (f.trace) p.set('trace', f.trace)
  for (const a of f.attrs) p.append(`attr.${a.key}`, a.value)
  return p
}

/** `datetime-local` text for a time, local. */
export function localInput(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
