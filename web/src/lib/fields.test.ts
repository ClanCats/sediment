import { expect, it } from 'vitest'
import { fieldsOf } from './fields'
import type { LogEvent } from './types'

it('names the fields a condition can read, nested ones too', () => {
  const event = (attrs: Record<string, unknown>) => ({ seq: 1, t: '', t_ns: 0, ingest: '', service: 'web', severity: 'info', message: 'm', attrs }) as LogEvent
  const seen = fieldsOf([event({ 'http.status': 200, client: { geo: { country: 'CH' } }, 'odd name': 1, tags: ['a'] }), event({ 'http.status': 404 }), event({ 'http.status': 404 })])
  expect(seen.find((f) => f.path === 'http.status')?.values).toEqual(['404', '200'])
  expect(seen.find((f) => f.path === 'client.geo.country')?.values).toEqual(['CH'])
  expect(seen.some((f) => f.path === 'odd name' || f.path === 'tags')).toBe(false)
  expect(seen.find((f) => f.path === 'service')?.values).toEqual(['web'])
  expect(seen.some((f) => f.path === 'message')).toBe(true)
})
