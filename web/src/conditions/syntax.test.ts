import { describe, expect, it } from 'vitest'
import { complete, counts, literal, parse, withOp, write, type Row } from './syntax'

const back = (text: string) => {
  const p = parse(text)
  return p.condition ? write(p.condition) : `text: ${p.why}`
}
const rows = (text: string): Row[] => {
  const c = parse(text).condition
  if (c?.kind !== 'event') throw new Error('no event rows')
  return c.rows
}

describe('conditions as rows', () => {
  it.each([
    "http.host == regex('^[0-9]+(\\.[0-9]+){3}(:[0-9]+)?$')",
    "seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')",
    'count() > 10000',
    'count(http.status == 404) > 200',
    'count() > 10k',
    "http.path == '/login'",
    'http.method == POST',
    "http.path !~ '*.env*'",
    "http.ip == cidr('10.0.0.0/8')",
    "http.method in ['POST', 'PUT']",
    "http.path ~ ['*.env*', '*.git*']",
    "http.path != ['/a', '/b']",
    'http.status in [403, 404]',
    'http.status >= 500',
    'severity >= err',
    'exists(http.referer)',
    "http.method == POST and http.path ~ '*/v1/auth/sessions'",
    'severity >= err or http.status >= 500 or exists(x)',
    "seen(http.path ~ '*.env*' or http.path ~ '*.git*')",
    "http.status == '404'",
  ])('writes %s back as it was', (text) => expect(back(text)).toBe(text))

  it('reads the other spellings', () => {
    expect(back('a = "b" && c == d')).toBe("a == 'b' and c == d")
    expect(back('A == 1 OR b IN x')).toBe('A == 1 or b in [x]')
  })

  it.each([
    'not exists(a)',
    '!exists(a)',
    '(a == 1 or b == 2) and c == 3',
    'a == 1 and b == 2 or c == 3',
    "a == regex('x', 'i')",
    "a in [regex('x')]",
    'true',
    "a == 'open",
    'a ==',
    'a == 1 b',
    'a',
    'count(a == 1)',
    'seen()',
    'seen(a == 1) and b == 2',
    'b == 2 and seen(a == 1)',
    'seen(count() > 3)',
    'a > [1, 2]',
    'a == []',
    'a # b',
  ])('leaves %s to be edited as text', (text) => {
    const p = parse(text)
    expect(p.condition).toBeNull()
    expect(p.why).toBeTruthy()
  })

  it.each(["it's", 'a\\', 'a\\\\b', "\\'", '\\*', '\\.', '"', '\\\\\\', "a\\'b"])('keeps the text %s through its quotes', (text) => {
    const written = write({ kind: 'event', join: 'and', rows: [{ path: 'a', op: 'is', values: [{ kind: 'text', text }] }] })
    expect(rows(written)[0].values).toEqual([{ kind: 'text', text }])
  })

  it('knows a number from text', () => {
    expect(literal('404', 'http.status', 'is').kind).toBe('number')
    expect(literal('007', 'id', 'is').kind).toBe('text')
    expect(literal('10m', 'age', 'is').kind).toBe('text')
    expect(literal('10k', 'size', 'gt')).toEqual({ kind: 'number', text: '10k' })
    expect(literal('err', 'severity', 'ge').kind).toBe('word')
    expect(literal('404', 'path', 'like').kind).toBe('text')
    // it stood in quotes before
    expect(literal('405', 'http.status', 'is', { kind: 'text', text: '404' }).kind).toBe('text')
  })

  it('keeps the values another operator takes', () => {
    const [r] = rows("a in ['x', 'y']")
    expect(withOp(r, 'likeAny').values).toHaveLength(2)
    expect(withOp(r, 'is').values).toEqual([{ kind: 'text', text: 'x' }])
    expect(withOp(r, 'exists').values).toEqual([])
  })

  it('says when a row is half filled, and leaves it out', () => {
    expect(complete({ kind: 'event', join: 'and', rows: [{ path: '', op: 'is', values: [] }] })).toBe(true)
    const half = { kind: 'event' as const, join: 'and' as const, rows: [...rows('a == 1'), { path: 'b', op: 'is' as const, values: [] }] }
    expect(complete(half)).toBe(false)
    expect(write(half)).toBe('a == 1')
  })

  it('sees whether a text counts', () => {
    expect(counts('not (count(a == 1) > 3)')).toBe(true)
    expect(counts("message == 'count(x)'")).toBe(false)
  })
})
