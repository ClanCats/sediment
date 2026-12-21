// The arithmetic of a metric chart: scales, ticks, paths and what counts as unusual. No DOM.

import type { Resolution, SeriesBucket } from '@/lib/types'

/** The smallest of 1, 2, 2.5, 5 × 10^k at or above `v`, so axis steps read as round numbers. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1
  const k = Math.pow(10, Math.floor(Math.log10(v)))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * k >= v) return m * k
  return 10 * k
}

/** The top of the y axis: room for every count and every band edge. */
export function yMax(buckets: SeriesBucket[]): number {
  let top = 0
  for (const b of buckets) top = Math.max(top, b.n, b.high ?? 0, b.expected ?? 0)
  return niceMax(top)
}

/** Evenly spaced values from 0 to `max`, `steps` of them past 0. */
export function yTicks(max: number, steps = 4): number[] {
  return Array.from({ length: steps + 1 }, (_, i) => (max * i) / steps)
}

/** A bucket's x within a plot `width` wide, `n` buckets spread from edge to edge. */
export function xAt(i: number, n: number, width: number): number {
  return n <= 1 ? width / 2 : (i * width) / (n - 1)
}

/** SVG path through `points`, skipping the gaps (`null`). */
export function linePath(points: ([number, number] | null)[]): string {
  let d = ''
  let open = false
  for (const p of points) {
    if (!p) {
      open = false
      continue
    }
    d += `${open ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
    open = true
  }
  return d
}

/** SVG path of the band between `upper` and `lower`, both in the same x order. */
export function bandPath(upper: [number, number][], lower: [number, number][]): string {
  if (upper.length === 0) return ''
  const top = upper.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  const bottom = [...lower].reverse().map((p) => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  return `${top}${bottom}Z`
}

/**
 * Whether a bucket counted outside its band and at least `minDelta` events off what it expected,
 * as the metric judges its window: above is `up`, below `down`. A stray 4 where 0.8 was expected
 * is chance, not news.
 */
export function unusual(b: SeriesBucket, minDelta = 0): 'up' | 'down' | null {
  if (b.expected === undefined || b.high === undefined || b.low === undefined) return null
  if (Math.abs(b.n - b.expected) < minDelta) return null
  if (b.n > b.high) return 'up'
  if (b.n < b.low) return 'down'
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A bucket start (unix seconds) as its axis label: `14:05` for minutes and hours, `Dec 14` for days. */
export function timeLabel(t: number, res: Resolution): string {
  const d = new Date(t * 1000)
  if (res === 'day') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A bucket start as a tooltip says it: the day too, and the bucket's span. */
export function bucketLabel(t: number, res: Resolution): string {
  const d = new Date(t * 1000)
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  if (res === 'day') return day
  const end = new Date((t + (res === 'hour' ? 3600 : 60)) * 1000)
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}–${pad(end.getHours())}:${pad(end.getMinutes())}`
}

/** About `want` evenly spaced bucket indexes to label on the x axis. */
export function xTicks(n: number, want = 6): number[] {
  if (n <= 0) return []
  if (n <= want) return Array.from({ length: n }, (_, i) => i)
  const every = Math.ceil(n / want)
  const out: number[] = []
  for (let i = 0; i < n; i += every) out.push(i)
  return out
}

/** How far a count is from what was expected, the way people say it: `+300%`, `-40%`. */
export function change(ratio: number): string {
  const pct = Math.round((ratio - 1) * 100)
  return `${pct >= 0 ? '+' : ''}${pct}%`
}

/** An expected count as a readout: whole above 10, else one decimal. */
export function amount(v: number | undefined): string {
  if (v === undefined) return '–'
  return v >= 10 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1)
}

/** An axis value: whole numbers as they are, the rest with one decimal. */
export function tick(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toFixed(1)
}

/** The RFC 3339 window of one bucket, for its events. */
export function windowOf(t: number, step: number): { from: string; to: string } {
  return { from: new Date(t * 1000).toISOString(), to: new Date((t + step) * 1000).toISOString() }
}

/** The span a series of `res` shows by default, and the ones to choose from. */
export const SPANS: Record<Resolution, { id: string; label: string }[]> = {
  minute: [
    { id: '1h', label: '1h' },
    { id: '6h', label: '6h' },
    { id: '24h', label: '24h' },
  ],
  hour: [
    { id: '24h', label: '1d' },
    { id: '7d', label: '7d' },
    { id: '30d', label: '30d' },
  ],
  day: [
    { id: '30d', label: '30d' },
    { id: '90d', label: '90d' },
    { id: '365d', label: '1y' },
  ],
}
