import { describe, expect, it } from 'vitest'
import { changesOf, megabytes } from './ServiceSettings'

const was = { days: '30', quota: String(300_000 / 1048576), filter: 'quick' as const, rules: [{ name: 'a', value: 'b' }], guard: true, attr: 'http.ip', kind: 'ip' }

describe('what a service form sends', () => {
  it('is nothing when nothing changed', () => expect(changesOf(was, { ...was })).toEqual({}))
  it('is only what changed, so an odd quota stays', () => expect(changesOf(was, { ...was, days: '7' })).toEqual({ retention_days: 7 }))
  it('empties a limit', () => expect(changesOf(was, { ...was, days: '', quota: '' })).toEqual({ retention_days: 0, quota_bytes_day: 0 }))
  it('takes the service out of Guard', () => expect(changesOf(was, { ...was, guard: false })).toEqual({ actor_attr: '' }))
  it('ignores a redaction row with no pattern', () => expect(changesOf(was, { ...was, rules: [...was.rules, { name: '', value: 'x' }] })).toEqual({}))
})

it('shows a quota as the shortest number of MB that is the same bytes', () => {
  expect(megabytes(0)).toBe('')
  expect(megabytes(500 * 1048576)).toBe('500')
  expect(megabytes(314573)).toBe('0.3')
  for (const n of [1, 300_000, 500_000_000]) expect(Math.round(Number(megabytes(n)) * 1048576)).toBe(n)
})
