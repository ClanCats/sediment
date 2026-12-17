import { useCallback, useEffect, useRef, useState } from 'react'
import { stream } from '@/lib/sse'
import { SETTLE_MS } from '@/lib/motion'
import type { LogEvent } from '@/lib/types'
import { readGap, type Gap } from './gap'

const CAP = 5000
// a batch bigger than this arrives without an afterglow: forty rows lighting up at once is a strobe
const GLOW_MAX = 40

/**
 * The live tail for the API filter `params`: accepted events as they arrive, newest first, at most
 * 5000. While paused, arrivals are counted and kept back; resuming shows them. A `gap` (events the
 * server could no longer replay after a reconnect) calls `onGap` with where the hole is, so the
 * screen can fill it with a query. A stream the server will not give (403, 404, 410) ends for
 * good: `ended` holds its status. `fresh` holds the seqs that just arrived (for `SETTLE_MS`), not counting the
 * backlog a connection starts with.
 */
export function useTail(params: string, enabled: boolean, onGap: (gap: Gap) => void) {
  const [events, setEvents] = useState<LogEvent[]>([])
  const [connected, setConnected] = useState(false)
  const [ended, setEnded] = useState<number | null>(null)
  const [paused, setPausedState] = useState(false)
  const [held, setHeld] = useState(0)
  const [fresh, setFresh] = useState<ReadonlySet<number>>(() => new Set())
  const primed = useRef(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const buf = useRef<LogEvent[]>([])
  const pausedRef = useRef(false)
  const frame = useRef(0)
  const gap = useRef(onGap)
  gap.current = onGap

  const flush = useCallback(() => {
    frame.current = 0
    if (pausedRef.current) {
      setHeld(buf.current.length)
      return
    }
    if (!buf.current.length) return
    const batch = buf.current.reverse()
    buf.current = []
    setEvents((old) => {
      const seen = new Set(batch.map((e) => e.seq))
      const next = batch.concat(old.filter((e) => !seen.has(e.seq)))
      return next.length > CAP ? next.slice(0, CAP) : next
    })
    setHeld(0)
    if (!primed.current) {
      primed.current = true
    } else if (batch.length <= GLOW_MAX) {
      const seqs = batch.map((e) => e.seq)
      setFresh((f) => new Set([...f, ...seqs]))
      timers.current.push(
        setTimeout(() => {
          timers.current.shift()
          setFresh((f) => {
            const next = new Set(f)
            for (const q of seqs) next.delete(q)
            return next
          })
        }, SETTLE_MS),
      )
    }
  }, [])

  useEffect(() => {
    setEvents([])
    buf.current = []
    setHeld(0)
    primed.current = false
    timers.current.forEach(clearTimeout)
    timers.current = []
    setFresh(new Set())
    setEnded(null)
    if (!enabled) return
    const stop = stream(
      `/v1/tail?${params}${params ? '&' : ''}backlog=200`,
      (m) => {
        if (m.event === 'log') {
          try {
            buf.current.push(JSON.parse(m.data) as LogEvent)
          } catch {
            return
          }
          if (buf.current.length > CAP) buf.current.splice(0, buf.current.length - CAP)
          if (!frame.current) frame.current = requestAnimationFrame(flush)
        } else if (m.event === 'gap') {
          const g = readGap(m.data)
          if (g) gap.current(g)
        }
      },
      setConnected,
      setEnded,
    )
    return () => {
      stop()
      timers.current.forEach(clearTimeout)
      timers.current = []
      if (frame.current) cancelAnimationFrame(frame.current)
      frame.current = 0
      setConnected(false)
    }
  }, [params, enabled, flush])

  const setPaused = useCallback(
    (p: boolean) => {
      pausedRef.current = p
      setPausedState(p)
      if (!p) flush()
    },
    [flush],
  )

  const merge = useCallback((older: LogEvent[]) => {
    setEvents((old) => {
      const seen = new Set(old.map((e) => e.seq))
      const next = old.concat(older.filter((e) => !seen.has(e.seq))).sort((a, b) => b.seq - a.seq)
      return next.length > CAP ? next.slice(0, CAP) : next
    })
  }, [])

  return { events, fresh, connected, ended, paused, held, setPaused, merge, clear: () => setEvents([]) }
}
