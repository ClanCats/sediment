import { useCallback, useEffect, useRef, useState } from 'react'
import { stream } from '@/lib/sse'
import type { LogEvent } from '@/lib/types'

const CAP = 5000

/**
 * The live tail for the API filter `params`: accepted events as they arrive, newest first, at most
 * 5000. While paused, arrivals are counted and kept back; resuming shows them. A `gap` (events the
 * server could no longer replay after a reconnect) calls `onGap`, so the screen can fill the hole
 * with a query.
 */
export function useTail(params: string, enabled: boolean, onGap: () => void) {
  const [events, setEvents] = useState<LogEvent[]>([])
  const [connected, setConnected] = useState(false)
  const [paused, setPausedState] = useState(false)
  const [held, setHeld] = useState(0)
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
    const fresh = buf.current.reverse()
    buf.current = []
    setEvents((old) => {
      const seen = new Set(fresh.map((e) => e.seq))
      const next = fresh.concat(old.filter((e) => !seen.has(e.seq)))
      return next.length > CAP ? next.slice(0, CAP) : next
    })
    setHeld(0)
  }, [])

  useEffect(() => {
    setEvents([])
    buf.current = []
    setHeld(0)
    if (!enabled) return
    const stop = stream(
      `/api/tail?${params}${params ? '&' : ''}backlog=200`,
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
          gap.current()
        }
      },
      setConnected,
    )
    return () => {
      stop()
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

  return { events, connected, paused, held, setPaused, merge, clear: () => setEvents([]) }
}
