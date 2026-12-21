import { describe, expect, it } from 'vitest'
import { bandPath, change, linePath, niceMax, unusual, windowOf, xAt, xTicks, yMax, yTicks } from './chart'

describe('chart', () => {
  it('rounds the axis up to a round number', () => {
    expect(niceMax(0)).toBe(1)
    expect(niceMax(7)).toBe(10)
    expect(niceMax(13)).toBe(20)
    expect(niceMax(21)).toBe(25)
    expect(niceMax(480)).toBe(500)
    expect(yMax([{ t: 0, n: 3 }, { t: 60, n: 1, expected: 2, low: 0, high: 17 }])).toBe(20)
    expect(yTicks(20, 4)).toEqual([0, 5, 10, 15, 20])
  })

  it('spreads buckets edge to edge and labels a few', () => {
    expect(xAt(0, 3, 100)).toBe(0)
    expect(xAt(2, 3, 100)).toBe(100)
    expect(xAt(0, 1, 100)).toBe(50)
    expect(xTicks(4)).toEqual([0, 1, 2, 3])
    expect(xTicks(60, 6)).toEqual([0, 10, 20, 30, 40, 50])
  })

  it('draws lines with gaps and closed bands', () => {
    expect(linePath([[0, 1], [2, 3], null, [4, 5]])).toBe('M0.0,1.0L2.0,3.0M4.0,5.0')
    expect(bandPath([[0, 1], [2, 1]], [[0, 5], [2, 5]])).toBe('M0.0,1.0L2.0,1.0L2.0,5.0L0.0,5.0Z')
    expect(bandPath([], [])).toBe('')
  })

  it('finds counts outside their band, and only once a rate is learned', () => {
    expect(unusual({ t: 0, n: 30, expected: 6, low: 1, high: 12 })).toBe('up')
    expect(unusual({ t: 0, n: 0, expected: 60, low: 40, high: 80 })).toBe('down')
    expect(unusual({ t: 0, n: 7, expected: 6, low: 1, high: 12 })).toBeNull()
    expect(unusual({ t: 0, n: 900 })).toBeNull()
    // outside the band but fewer than min_delta off: chance
    expect(unusual({ t: 0, n: 4, expected: 0.8, low: 0, high: 3 }, 5)).toBeNull()
    expect(unusual({ t: 0, n: 31, expected: 0.8, low: 0, high: 3 }, 5)).toBe('up')
  })

  it('says how far off a count is and which events a bucket holds', () => {
    expect(change(4)).toBe('+300%')
    expect(change(0.6)).toBe('-40%')
    expect(windowOf(60, 60)).toEqual({ from: '1970-01-01T00:01:00.000Z', to: '1970-01-01T00:02:00.000Z' })
  })
})
