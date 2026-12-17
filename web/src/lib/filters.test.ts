import { describe, expect, it } from 'vitest'
import { apiParams, EMPTY, localInput, readFilters, writeFilters, type Filters } from './filters'

const some: Filters = {
  ...EMPTY,
  services: ['billing', 'web'],
  range: '24h',
  sev: 'warn',
  q: 'timeout',
  exact: true,
  trace: 'r7',
  attrs: [
    { key: 'user', value: '42' },
    { key: 'user', value: '43' },
  ],
}

describe('filters in the URL', () => {
  it('read back what they wrote', () => {
    expect(readFilters(writeFilters(some))).toEqual(some)
    const custom = { ...EMPTY, range: 'custom', from: '2026-12-17T10:00:00', to: '2026-12-17T11:00:00' }
    expect(readFilters(writeFilters(custom))).toEqual(custom)
  })

  it('leave out the default hour and read nothing as the last hour', () => {
    expect(writeFilters({ ...EMPTY, range: '1h' }).toString()).toBe('')
    expect(readFilters(new URLSearchParams()).range).toBe('1h')
    // a from without a range is a custom one
    expect(readFilters(new URLSearchParams('from=2026-12-17T10:00:00')).range).toBe('custom')
  })

  it('give the API times it takes, and none for the live tail', () => {
    expect(apiParams(some).get('from')).toBe('24h')
    expect(apiParams(some, true).get('from')).toBeNull()
    expect(apiParams({ ...EMPTY, range: 'all' }).toString()).toBe('')
    const custom = apiParams({ ...EMPTY, range: 'custom', from: '2026-12-17T10:00:00', to: '' })
    expect(custom.get('from')).toBe('2026-12-17T10:00:00.000Z')
    expect(custom.get('to')).toBeNull()
    expect(apiParams(some).getAll('attr.user')).toEqual(['42', '43'])
    expect(apiParams(some).get('exact')).toBe('1')
  })

  it('write a time for a datetime-local input', () => {
    expect(localInput(Date.UTC(2026, 11, 17, 9, 5, 7))).toBe('2026-12-17T09:05:07')
  })
})
