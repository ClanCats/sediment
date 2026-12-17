import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SseMessage } from '@/lib/sse'

// the hook's stream, driven by hand: each open keeps its callbacks
type Open = { url: string; on: (m: SseMessage) => void; state?: (live: boolean) => void; end?: (status: number) => void; stopped: boolean }
const opens: Open[] = []
vi.mock('@/lib/sse', () => ({
  stream: (url: string, on: (m: SseMessage) => void, state?: (live: boolean) => void, end?: (status: number) => void) => {
    const o: Open = { url, on, state, end, stopped: false }
    opens.push(o)
    return () => {
      o.stopped = true
    }
  },
}))

const { useTail } = await import('./useTail')

function log(seq: number) {
  return { event: 'log', id: String(seq), data: JSON.stringify({ seq, t: '', t_ns: 0, ingest: '', service: 'billing', severity: 'info', message: `m${seq}`, attrs: {} }) }
}

// what the stream sends, then the frame that shows it
function send(o: Open, ...ms: SseMessage[]) {
  act(() => {
    for (const m of ms) o.on(m)
    vi.advanceTimersByTime(20)
  })
}

describe('useTail', () => {
  beforeEach(() => {
    opens.length = 0
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 16) as unknown as number)
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('opens the tail with its filters and shows events newest first, each once', () => {
    const { result } = renderHook(() => useTail('service=billing', true, () => {}))
    expect(opens[0].url).toBe('/v1/tail?service=billing&backlog=200')
    send(opens[0], log(1), log(2))
    send(opens[0], log(3))
    // a reconnect replays what it had: nothing twice
    send(opens[0], log(2), log(3), log(4))
    expect(result.current.events.map((e) => e.seq)).toEqual([4, 3, 2, 1])
    act(() => opens[0].state?.(true))
    expect(result.current.connected).toBe(true)
  })

  it('keeps at most 5000 events, the newest', () => {
    const { result } = renderHook(() => useTail('', true, () => {}))
    send(opens[0], ...Array.from({ length: 5200 }, (_, i) => log(i + 1)))
    expect(result.current.events).toHaveLength(5000)
    expect(result.current.events[0].seq).toBe(5200)
    expect(result.current.events[4999].seq).toBe(201)
  })

  it('holds arrivals back while paused and shows them on resume', () => {
    const { result } = renderHook(() => useTail('', true, () => {}))
    send(opens[0], log(1))
    act(() => result.current.setPaused(true))
    send(opens[0], log(2), log(3))
    expect(result.current.events.map((e) => e.seq)).toEqual([1])
    expect(result.current.held).toBe(2)
    act(() => result.current.setPaused(false))
    expect(result.current.events.map((e) => e.seq)).toEqual([3, 2, 1])
    expect(result.current.held).toBe(0)
  })

  it('lights up small batches after the first, for a while', () => {
    const { result } = renderHook(() => useTail('', true, () => {}))
    // the backlog a connection starts with does not glow
    send(opens[0], log(1), log(2))
    expect(result.current.fresh.size).toBe(0)
    send(opens[0], log(3))
    expect([...result.current.fresh]).toEqual([3])
    act(() => vi.advanceTimersByTime(1300))
    expect(result.current.fresh.size).toBe(0)
    // a flood does not strobe
    send(opens[0], ...Array.from({ length: 41 }, (_, i) => log(10 + i)))
    expect(result.current.fresh.size).toBe(0)
  })

  it('hands a gap on with where it is', () => {
    const gaps: unknown[] = []
    renderHook(() => useTail('', true, (g) => gaps.push(g)))
    send(opens[0], { event: 'gap', data: '{"after":5,"floor":90}' }, { event: 'gap', data: 'garbage' })
    expect(gaps).toEqual([{ after: 5, floor: 90 }])
  })

  it('says when the server ended the tail for good, until the filters change', () => {
    const { result, rerender } = renderHook(({ q }) => useTail(q, true, () => {}), { initialProps: { q: 'service=billing' } })
    act(() => opens[0].end?.(403))
    expect(result.current.ended).toBe(403)
    send(opens[0], log(1))
    rerender({ q: 'service=web' })
    expect(opens[0].stopped).toBe(true)
    expect(opens[1].url).toBe('/v1/tail?service=web&backlog=200')
    expect(result.current.ended).toBeNull()
    expect(result.current.events).toEqual([])
  })

  it('opens nothing while off', () => {
    renderHook(() => useTail('', false, () => {}))
    expect(opens).toHaveLength(0)
  })
})
