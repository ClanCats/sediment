import { afterEach, describe, expect, it, vi } from 'vitest'
import { ago, attrText, bytes, count, eventTime, ratio, span, stamp } from './format'

describe('format', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('prints spans in their largest whole unit', () => {
    expect(span(14 * 86400)).toBe('14d')
    expect(span(7200)).toBe('2h')
    expect(span(90)).toBe('90s')
    expect(span(600)).toBe('10m')
    expect(span(null)).toBe('never')
  })

  it('prints sizes, counts and ratios', () => {
    expect(bytes(0)).toBe('0 B')
    expect(bytes(1023)).toBe('1023 B')
    expect(bytes(1536)).toBe('1.5 KB')
    expect(bytes(150 * 1024 * 1024)).toBe('150 MB')
    expect(bytes(null)).toBe('–')
    expect(count(1234567)).toBe('1,234,567')
    expect(count(undefined)).toBe('–')
    expect(ratio(94.5)).toBe('95×')
    expect(ratio(3.14)).toBe('3.1×')
    expect(ratio(null)).toBe('–')
  })

  it('prints event times as a clock today and with a date before', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T15:00:00Z'))
    expect(eventTime('2026-12-17T14:03:22.418Z')).toBe('14:03:22.418')
    expect(eventTime('2026-12-17T14:03:22.4Z')).toBe('14:03:22.400')
    expect(eventTime('2026-12-17T14:03:22Z')).toBe('14:03:22.000')
    expect(eventTime('2026-12-14T08:00:00.5Z')).toBe('Dec 14 08:00:00.500')
    expect(eventTime('not a time')).toBe('not a time')
  })

  it('prints how long ago, roughly', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T15:00:00Z'))
    expect(ago('2026-12-17T14:59:30Z')).toBe('30s ago')
    expect(ago('2026-12-17T14:30:00Z')).toBe('30m ago')
    expect(ago('2026-12-17T10:00:00Z')).toBe('5h ago')
    expect(ago('2026-12-10T15:00:00Z')).toBe('7d ago')
    expect(ago('2026-12-17T16:00:00Z')).toBe('0s ago')
    expect(ago(null)).toBe('never')
    expect(stamp(0)).toBe('–')
    expect(stamp(1797415200)).toBe('Dec 16, 2026 10:00')
  })

  it('prints any attribute value on one line', () => {
    expect(attrText('plain')).toBe('plain')
    expect(attrText(42)).toBe('42')
    expect(attrText({ a: [1, null] })).toBe('{"a":[1,null]}')
  })
})
