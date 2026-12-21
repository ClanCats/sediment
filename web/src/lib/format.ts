// Numbers and times the way the screens print them.

export function bytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '–'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

export function count(n: number | null | undefined): string {
  if (n === null || n === undefined) return '–'
  return n.toLocaleString('en-US')
}

export function ratio(r: number | null | undefined): string {
  if (r === null || r === undefined) return '–'
  return `${r >= 10 ? Math.round(r) : r.toFixed(1)}×`
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** A day as `Dec 14`. Local time. */
export const monthDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** A time of day as `14:03`. Local time. */
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** An event time: `14:03:22.418` today, `Dec 14 14:03:22.418` before. Local time. */
export function eventTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const ms = iso.match(/\.(\d{1,3})/)?.[1]?.padEnd(3, '0') ?? '000'
  const time = `${clock(d)}:${pad(d.getSeconds())}.${ms}`
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return time
  return `${monthDay(d)} ${time}`
}

/** A unix seconds stamp as a date and time. */
export function stamp(secs: number | null | undefined): string {
  if (!secs) return '–'
  const d = new Date(secs * 1000)
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} ${clock(d)}`
}

/** How long ago an RFC 3339 time was, roughly. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${Math.round(s)}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

/** An attribute value as one line. */
export function attrText(v: unknown): string {
  if (typeof v === 'string') return v
  return JSON.stringify(v)
}

/** Seconds as the largest whole unit Guard's spans use: `14d`, `12h`, `10m`, `30s`; `never` for none. */
export function span(secs: number | null | undefined): string {
  if (secs === null || secs === undefined) return 'never'
  if (secs === 0) return '0s'
  if (secs % 86400 === 0) return `${secs / 86400}d`
  if (secs % 3600 === 0) return `${secs / 3600}h`
  if (secs % 60 === 0) return `${secs / 60}m`
  return `${secs}s`
}
