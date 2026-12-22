// What jsdom lacks and the app reads at import or in hooks.

import { vi } from 'vitest'

if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as MediaQueryList
}

class NoResize {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', window.ResizeObserver ?? NoResize)

// jsdom lays nothing out, so it has no scrolling either
Element.prototype.scrollIntoView ??= () => {}
