import { useEffect, useState } from 'react'

/**
 * Keeps the last `value` drawn for `ms` after it went away, so it can play its way out.
 * `leaving` is true during that time; `shown` is what to draw (null once it is gone).
 */
export function usePresence<T>(value: T | null, ms: number): { shown: T | null; leaving: boolean } {
  const [kept, setKept] = useState<T | null>(value)
  useEffect(() => {
    if (value !== null) {
      setKept(value)
      return
    }
    const t = setTimeout(() => setKept(null), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  if (value !== null) return { shown: value, leaving: false }
  return { shown: kept, leaving: kept !== null }
}
