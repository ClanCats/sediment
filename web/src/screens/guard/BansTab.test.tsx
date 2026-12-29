import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const TOTAL = 650
let fail = false
const ban = (id: number) => ({ id, kind: 'ip', value: `ban-${id}`, source: 'manual', state: 'active', banned_at: 1, last_strike_at: 1, releases_at: null, note: '', actor_id: null })

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getData: async () => [],
  get: async (path: string) => {
    const p = new URL(path, 'http://x').searchParams
    if (p.has('since')) return { data: [], next: null, total: 612 }
    const before = Number(p.get('before') ?? TOTAL + 1)
    if (fail && p.has('before')) throw new Error('no more today')
    const n = Math.min(Number(p.get('limit')), before - 1)
    const data = Array.from({ length: n }, (_, i) => ban(before - 1 - i))
    return { data, next: before - 1 > n ? data[n - 1].id : null, total: TOTAL }
  },
}))

const { BansTab } = await import('./BansTab')

// the end of the list, brought into view by hand
let reach: (() => void) | null = null

beforeEach(() => {
  fail = false
  vi.stubGlobal('IntersectionObserver', class {
    constructor(on: (seen: { isIntersecting: boolean }[]) => void) {
      reach = () => on([{ isIntersecting: true }])
    }
    observe() {}
    disconnect() {
      reach = null
    }
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><BansTab /></MemoryRouter></QueryClientProvider>)
const rows = () => screen.queryAllByText(/^ban-/).map((e) => e.textContent)
const scroll = async () => {
  await waitFor(() => expect(reach).not.toBeNull())
  act(() => reach!())
}

it('loads every ban page by page, and counts them all', async () => {
  open()
  await screen.findByText('200 of 650')
  expect(await screen.findByText('650')).toBeTruthy()
  expect(screen.getByText('612')).toBeTruthy()
  for (const shown of ['400 of 650', '600 of 650', '650 shown']) {
    await scroll()
    await screen.findByText(shown)
  }
  expect(rows()).toEqual(Array.from({ length: TOTAL }, (_, i) => `ban-${TOTAL - i}`))
  expect(reach).toBeNull()
})

it('keeps the rows when a later page fails, and tries again when asked', async () => {
  open()
  await screen.findByText('200 of 650')
  fail = true
  await scroll()
  const retry = await screen.findByText('Retry')
  expect(rows()).toHaveLength(200)
  fail = false
  act(() => retry.click())
  await screen.findByText('400 of 650')
})
