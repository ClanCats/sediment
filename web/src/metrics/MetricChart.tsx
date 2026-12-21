import { useEffect, useMemo, useRef, useState } from 'react'
import type { MetricSeries } from '@/lib/types'
import { count } from '@/lib/format'
import { amount, bandPath, bucketLabel, change, linePath, tick, timeLabel, unusual, xAt, xTicks, yMax, yTicks } from './chart'

const M = { top: 10, right: 14, bottom: 24, left: 46 }

/**
 * A metric over time: what it counted per bucket (the signal line), and once it learned its rate,
 * what it expected (dashed) inside the band a usual count stays in. Buckets outside the band are
 * marked (when also `minDelta` events off, as the metric judges) and named in the tooltip. The crosshair snaps to the nearest bucket; a click picks it.
 */
export function MetricChart({ series, minDelta = 0, picked, onPick, height = 240 }: { series: MetricSeries; minDelta?: number; picked: number | null; onPick: (i: number | null) => void; height?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const b = series.buckets
  const w = width - M.left - M.right
  const h = height - M.top - M.bottom
  const top = yMax(b)
  const y = (v: number) => M.top + h - (v / top) * h
  const x = (i: number) => M.left + xAt(i, b.length, w)
  const learned = b.some((p) => p.expected !== undefined)

  const paths = useMemo(() => {
    const actual = linePath(b.map((p, i) => [x(i), y(p.n)]))
    const expected = linePath(b.map((p, i) => (p.expected === undefined ? null : [x(i), y(p.expected)])))
    const known = b.map((p, i) => ({ p, i })).filter(({ p }) => p.high !== undefined)
    const band = bandPath(
      known.map(({ p, i }) => [x(i), y(p.high ?? 0)]),
      known.map(({ p, i }) => [x(i), y(p.low ?? 0)]),
    )
    return { actual, expected, band }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, width, height])

  const odd = b.map((p, i) => ({ i, way: unusual(p, minDelta) })).filter((o) => o.way)
  const near = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r || b.length === 0) return null
    const px = clientX - r.left - M.left
    const i = Math.round((px / Math.max(w, 1)) * (b.length - 1))
    return Math.min(b.length - 1, Math.max(0, i))
  }
  const at = hover ?? picked
  const tip = at !== null && b[at] ? b[at] : null
  const tipWay = tip ? unusual(tip, minDelta) : null

  return (
    <div className="space-y-2">
      <Legend learned={learned} odd={odd.length > 0} />
      <div ref={box} className="relative select-none" style={{ height }}>
        <svg width={width} height={height} role="img" aria-label={`${count(b.length)} ${series.res} buckets, ${count(b.reduce((a, p) => a + p.n, 0))} events${odd.length ? `, ${odd.length} unusual` : ''}`} className="block overflow-visible">
          {yTicks(top).map((v) => (
            <g key={v}>
              <line x1={M.left} x2={M.left + w} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={1} />
              <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-faint font-mono text-[10.5px] tabular-nums">
                {tick(v)}
              </text>
            </g>
          ))}
          {xTicks(b.length, Math.max(2, Math.floor(w / 110))).map((i) => (
            <text key={i} x={x(i)} y={M.top + h + 16} textAnchor="middle" className="fill-faint font-mono text-[10.5px] tabular-nums">
              {timeLabel(b[i].t, series.res)}
            </text>
          ))}
          {picked !== null && b[picked] && <rect x={x(picked) - Math.max(2, w / b.length / 2)} y={M.top} width={Math.max(4, w / b.length)} height={h} fill="var(--accent)" opacity={0.6} />}
          {learned && <path d={paths.band} fill="var(--accent)" opacity={0.85} />}
          {learned && <path d={paths.expected} fill="none" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />}
          <path d={paths.actual} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          {odd.map(({ i }) => (
            <circle key={i} cx={x(i)} cy={y(b[i].n)} r={4} fill="var(--warning)" stroke="var(--background)" strokeWidth={2} />
          ))}
          {hover !== null && b[hover] && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + h} stroke="var(--faint)" strokeWidth={1} opacity={0.6} />
              <circle cx={x(hover)} cy={y(b[hover].n)} r={4} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
            </>
          )}
          <rect
            x={M.left - 12}
            y={M.top}
            width={w + 24}
            height={h}
            fill="transparent"
            className="cursor-crosshair"
            onMouseMove={(e) => setHover(near(e.clientX))}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => {
              const i = near(e.clientX)
              onPick(i === picked ? null : i)
            }}
          />
        </svg>
        {tip && at !== null && (
          <div
            className="pointer-events-none absolute z-10 w-max min-w-[150px] rounded-xs border border-border bg-popover px-2.5 py-1.5 font-mono text-[11.5px] shadow-sm"
            style={{ left: Math.min(Math.max(x(at) + 12, 0), width - 190), top: M.top }}
          >
            <div className="mb-1 text-faint">{bucketLabel(tip.t, series.res)}</div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">counted</span>
              <span className="text-foreground tabular-nums">{count(tip.n)}</span>
            </div>
            {tip.expected !== undefined && (
              <>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">expected</span>
                  <span className="text-foreground tabular-nums">{amount(tip.expected)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">usual</span>
                  <span className="text-foreground tabular-nums">
                    {amount(tip.low)}–{amount(tip.high)}
                  </span>
                </div>
              </>
            )}
            {tipWay && (
              <div className="mt-1 flex items-center gap-1.5 text-foreground">
                <span className="inline-block size-2 rounded-full" style={{ background: 'var(--warning)' }} />
                unusual {tip.expected ? change(tip.n / Math.max(tip.expected, 0.01)) : ''}
              </div>
            )}
            {hover !== null && <div className="mt-1 text-faint">click for its events</div>}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Counts per {series.res}</caption>
        <thead>
          <tr>
            <th>Bucket</th>
            <th>Counted</th>
            <th>Expected</th>
            <th>Usual from</th>
            <th>Usual to</th>
          </tr>
        </thead>
        <tbody>
          {b.map((p) => (
            <tr key={p.t}>
              <td>{bucketLabel(p.t, series.res)}</td>
              <td>{p.n}</td>
              <td>{amount(p.expected)}</td>
              <td>{amount(p.low)}</td>
              <td>{amount(p.high)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Legend({ learned, odd }: { learned: boolean; odd: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <svg width="18" height="8" aria-hidden="true">
          <line x1="1" x2="17" y1="4" y2="4" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" />
        </svg>
        counted
      </span>
      {learned ? (
        <>
          <span className="flex items-center gap-1.5">
            <svg width="18" height="8" aria-hidden="true">
              <line x1="1" x2="17" y1="4" y2="4" stroke="var(--muted-foreground)" strokeWidth="2" strokeDasharray="5 4" strokeLinecap="round" />
            </svg>
            expected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-[2px]" style={{ background: 'var(--accent)' }} aria-hidden="true" />
            usual range
          </span>
          {odd && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: 'var(--warning)' }} aria-hidden="true" />
              unusual
            </span>
          )}
        </>
      ) : (
        <span className="text-faint">no expected rate yet: it learns one from a week of hours</span>
      )}
    </div>
  )
}
