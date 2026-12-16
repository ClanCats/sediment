// What this browser remembers for its person: the theme, the workspace last opened, whether the
// project inspector is open. Storage can be missing (private mode); everything has a default.

import { useEffect, useState } from 'react'

export type Theme = 'system' | 'dark' | 'light'

/** What this browser keeps under `key`; null when nothing, or when storage is off. */
export function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Keeps `value` under `key` (null forgets it) and tells the `usePref`s of `key`. */
export function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // remembered for this page only
  }
  window.dispatchEvent(new CustomEvent('sediment:pref', { detail: key }))
}

/**
 * A remembered string, kept in step across the components that use it.
 */
export function usePref(key: string, fallback: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => read(key) ?? fallback)
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent).detail === key) setValue(read(key) ?? fallback)
    }
    window.addEventListener('sediment:pref', on)
    return () => window.removeEventListener('sediment:pref', on)
  }, [key, fallback])
  return [value, (v: string) => write(key, v)]
}

export function theme(): Theme {
  const t = read('sediment.theme')
  return t === 'light' || t === 'system' ? t : 'dark'
}

/**
 * Writes the theme to <html data-theme>, following the system while it is `system`.
 */
export function applyTheme() {
  const t = theme()
  const light = t === 'light' || (t === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
}

export function setTheme(t: Theme) {
  write('sediment.theme', t)
  applyTheme()
}
