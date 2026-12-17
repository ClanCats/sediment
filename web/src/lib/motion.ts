// The motion that needs script: text that decodes to its value, a list that knows when it is new,
// things that just arrived. Everything else is CSS (motion.css).

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

export const SETTLE_MS = 1200

/** Whether the person asked for less motion. */
export function reduced(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

const DIGITS = '0123456789'
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/**
 * `text`, decoding into place whenever it changes: the characters that changed show noise and
 * resolve left to right within `ms`. With `onMount` it also decodes in the first time. Only
 * letters and digits are scrambled, so separators and width hold still in a mono face.
 */
export function useDecode(text: string, { ms = 220, onMount = false }: { ms?: number; onMount?: boolean } = {}): string {
  const [out, setOut] = useState(onMount && !reduced() ? scramble(text, '', 0) : text)
  const prev = useRef(onMount ? '' : text)

  useEffect(() => {
    const from = prev.current
    prev.current = text
    if (from === text || reduced()) {
      setOut(text)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = (now - t0) / ms
      if (p >= 1) {
        setOut(text)
        return
      }
      setOut(scramble(text, from, p))
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [text, ms])

  return out
}

function scramble(text: string, from: string, p: number): string {
  const settled = Math.floor(p * text.length)
  let s = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (i < settled || c === from[i]) s += c
    else if (c >= '0' && c <= '9') s += DIGITS[(Math.random() * 10) | 0]
    else if (/[a-z]/i.test(c)) {
      const r = LETTERS[(Math.random() * 26) | 0]
      s += c === c.toUpperCase() ? r.toUpperCase() : r
    } else s += c
  }
  return s
}

/**
 * True for a moment (`ms`) each time `key` changes, the first render included: the time a list
 * that just got new contents may cascade in. Rows drawn later (scrolled to) do not replay it.
 */
export function useArrival(key: string, ms = 400): boolean {
  const [at, setAt] = useState(key)
  const [on, setOn] = useState(true)
  if (key !== at) {
    setAt(key)
    setOn(true)
  }
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setOn(false), ms)
    return () => clearTimeout(t)
  }, [on, at, ms])
  return on
}

/**
 * The ids of `rows` that were not there before, for `SETTLE_MS` after they showed up: what was
 * just created, to give an afterglow. The first list seen counts as already there.
 */
export function useNewIds(rows: readonly { id: string | number }[] | undefined): Set<string | number> {
  return useNew(useMemo(() => rows?.map((r) => r.id), [rows]))
}

/** The ids in `ids` that were not there before (see useNewIds). */
export function useNew(ids: readonly (string | number)[] | undefined): Set<string | number> {
  const seen = useRef<Set<string | number> | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const [fresh, setFresh] = useState<Set<string | number>>(() => new Set())
  useEffect(() => {
    if (!ids) return
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const added = ids.filter((id) => !seen.current!.has(id))
    seen.current = new Set(ids)
    if (!added.length) return
    setFresh((f) => new Set([...f, ...added]))
    timers.current.push(setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !added.includes(id)))), SETTLE_MS))
  }, [ids])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  return fresh
}

/**
 * The props of row `i` of a list: it cascades in when drawn, and glows if `fresh` (just created).
 * `className` is the row's own classes.
 */
export function arrive(i: number, fresh: boolean, className = ''): { className: string; style: CSSProperties } {
  return { className: `${className} relative cascade${fresh ? ' afterglow' : ''}`, style: { '--i': i } as CSSProperties }
}
