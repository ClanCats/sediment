import { describe, expect, it } from 'vitest'
import { FALLBACK_MS, fillGap, gapStart, readGap, SLACK_MS } from './gap'
import type { EventPage, LogEvent } from '@/lib/types'

function ev(seq: number, ms: number): LogEvent {
  return { seq, t: new Date(ms).toISOString(), t_ns: ms * 1e6, ingest: '', service: 'billing', severity: 'info', message: `m${seq}`, attrs: {} }
}

const NOW = Date.UTC(2026, 11, 17, 12, 0, 0)

describe('a tail gap', () => {
  it('is read from the server event, and nothing else is', () => {
    expect(readGap('{"after":10,"floor":40}')).toEqual({ after: 10, floor: 40 })
    expect(readGap('{"after":"10"}')).toBeNull()
    expect(readGap('not json')).toBeNull()
  })

  it('is searched from a minute before the newest event held before it', () => {
    const held = [ev(12, NOW - 1000), ev(10, NOW - 300_000), ev(9, NOW - 400_000)]
    // seq 12 came after the gap (a later replay), 10 is the last one before it
    expect(gapStart({ after: 10, floor: 40 }, held, NOW)).toBe(NOW - 300_000 - SLACK_MS)
    expect(gapStart({ after: 10, floor: 40 }, [], NOW)).toBe(NOW - FALLBACK_MS)
  })

  it('is filled page by page with the tail filters, keeping only what came after', async () => {
    const stored = Array.from({ length: 1200 }, (_, i) => ev(i + 1, NOW - 600_000 + i))
    const asked: URLSearchParams[] = []
    const page = async (p: URLSearchParams): Promise<EventPage> => {
      asked.push(p)
      const from = Number(p.get('cursor') ?? 0)
      const events = stored.slice(from, from + Number(p.get('limit')))
      const next = from + events.length < stored.length ? String(from + events.length) : null
      return { data: events, next, partial: false, stats: { candidates: 0, opened: 0, scanned_bytes: 0 } }
    }
    const got = await fillGap(page, 'service=billing&sev=warn', { after: 100, floor: 900 }, [ev(100, NOW - 600_000 + 99)], 5000, NOW)
    expect(got).toHaveLength(1100)
    expect(got[0].seq).toBe(101)
    expect(got[got.length - 1].seq).toBe(1200)
    expect(asked).toHaveLength(3)
    expect(asked[0].get('service')).toBe('billing')
    expect(asked[0].get('sev')).toBe('warn')
    expect(asked[0].get('order')).toBe('asc')
    expect(asked[0].get('cursor')).toBeNull()
    expect(asked[1].get('cursor')).toBe('500')
  })

  it('stops at its limit', async () => {
    const page = async (): Promise<EventPage> => ({ data: Array.from({ length: 500 }, (_, i) => ev(1000 + i, NOW)), next: 'more', partial: false, stats: { candidates: 0, opened: 0, scanned_bytes: 0 } })
    const got = await fillGap(page, '', { after: 1, floor: 2 }, [], 800, NOW)
    expect(got).toHaveLength(800)
  })
})
