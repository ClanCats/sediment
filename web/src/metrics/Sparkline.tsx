import type { SeriesBucket } from '@/lib/types'
import { linePath, unusual, xAt, yMax } from './chart'

/** A metric's last hours in a row of a list: its counts, what it expected (faint), the last bucket marked. */
export function Sparkline({ buckets, minDelta = 0, width = 96, height = 22 }: { buckets: SeriesBucket[]; minDelta?: number; width?: number; height?: number }) {
  if (buckets.length < 2) return <span className="inline-block" style={{ width, height }} />
  const top = yMax(buckets)
  const y = (v: number) => 2 + (height - 4) - (v / top) * (height - 4)
  const x = (i: number) => 2 + xAt(i, buckets.length, width - 4)
  const last = buckets.length - 1
  const odd = unusual(buckets[last], minDelta)
  return (
    <svg width={width} height={height} aria-hidden="true" className="block">
      <path d={linePath(buckets.map((b, i) => (b.expected === undefined ? null : [x(i), y(b.expected)])))} fill="none" stroke="var(--faint)" strokeWidth={1} strokeDasharray="2 2" />
      <path d={linePath(buckets.map((b, i) => [x(i), y(b.n)]))} fill="none" stroke="var(--primary)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(buckets[last].n)} r={2.5} fill={odd ? 'var(--warning)' : 'var(--primary)'} />
    </svg>
  )
}
