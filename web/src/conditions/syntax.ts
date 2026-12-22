// Conditions as rows: reads the text of a rule or metric (the language of src/Expr/Expr.eco) into
// rows a form can show, and writes rows back as text. Rows hold the common shapes only; `parse`
// says why when a text has another one, and the text is then edited as text.

/** A value as the text wrote it: in quotes, a bare word or a number, which compare differently. */
export type Literal = { kind: 'text' | 'word' | 'number'; text: string }

export type Op = 'is' | 'not' | 'in' | 'notIn' | 'like' | 'unlike' | 'likeAny' | 'unlikeAny' | 'regex' | 'notRegex' | 'cidr' | 'notCidr' | 'ge' | 'gt' | 'le' | 'lt' | 'exists'

/** One comparison on one event. `values` is empty until filled in, and for `exists`. */
export type Row = { path: string; op: Op; values: Literal[] }

export type Join = 'and' | 'or'

export type NumberOp = '>' | '>=' | '<' | '<=' | '==' | '!='

/** What is counted over a window: `seen(rows)`, or `count(rows)` against a number. */
export type Tally = { fn: 'seen' | 'count'; join: Join; rows: Row[]; op: NumberOp; number: string }

export type Condition = { kind: 'event'; join: Join; rows: Row[] } | { kind: 'window'; join: Join; tallies: Tally[] }

export type Parsed = { condition: Condition; why?: undefined } | { condition: null; why: string }

export const OPS: { id: Op; label: string }[] = [
  { id: 'is', label: 'is' },
  { id: 'not', label: 'is not' },
  { id: 'like', label: 'matches' },
  { id: 'unlike', label: 'does not match' },
  { id: 'in', label: 'is one of' },
  { id: 'notIn', label: 'is none of' },
  { id: 'likeAny', label: 'matches any of' },
  { id: 'unlikeAny', label: 'matches none of' },
  { id: 'ge', label: 'is at least' },
  { id: 'gt', label: 'is more than' },
  { id: 'le', label: 'is at most' },
  { id: 'lt', label: 'is less than' },
  { id: 'regex', label: 'matches regex' },
  { id: 'notRegex', label: 'fails regex' },
  { id: 'cidr', label: 'is in range' },
  { id: 'notCidr', label: 'is not in range' },
  { id: 'exists', label: 'exists' },
]

const SYMBOL: Partial<Record<Op, string>> = { is: '==', not: '!=', like: '~', unlike: '!~', likeAny: '~', unlikeAny: '!~', notIn: '!=', ge: '>=', gt: '>', le: '<=', lt: '<', regex: '==', notRegex: '!=', cidr: '==', notCidr: '!=' }
const LISTS: Op[] = ['in', 'notIn', 'likeAny', 'unlikeAny']
const ORDERED: Op[] = ['ge', 'gt', 'le', 'lt']

export const takesList = (op: Op) => LISTS.includes(op)
export const isRanked = (path: string) => ['severity', 'level'].includes(path.toLowerCase())

export const emptyRow = (): Row => ({ path: '', op: 'is', values: [] })
export const emptyTally = (): Tally => ({ fn: 'seen', join: 'and', rows: [emptyRow()], op: '>', number: '100' })
export const emptyCondition = (): Condition => ({ kind: 'event', join: 'and', rows: [emptyRow()] })

/**
 * What somebody typed as the literal it should be for `path` and `op`. `was` is the literal it
 * replaces: a number that stood in quotes stays in quotes.
 */
export function literal(text: string, path: string, op: Op, was?: Literal): Literal {
  if (ORDERED.includes(op)) {
    if (/^-?\d+(\.\d+)?[km]?$/.test(text)) return { kind: 'number', text }
    if (isRanked(path) && /^[a-z]+$/i.test(text)) return { kind: 'word', text }
    return { kind: 'text', text }
  }
  const compares = op === 'is' || op === 'not' || op === 'in' || op === 'notIn'
  const quoted = was?.kind === 'text' && /^-?[\d.]+$/.test(was.text)
  // 007 and 1.20 are names, not numbers
  if (compares && !quoted && /^-?(0|[1-9]\d*)$/.test(text)) return { kind: 'number', text }
  return { kind: 'text', text }
}

/** `row` with another operator: its values are kept as far as the new one takes them. */
export function withOp(row: Row, op: Op): Row {
  if (op === 'exists') return { ...row, op, values: [] }
  const values = (takesList(op) ? row.values : row.values.slice(0, 1)).map((v) => literal(v.text, row.path, op, v))
  return { ...row, op, values }
}

// ---- writing ------------------------------------------------------------------------------------

/** `text` in quotes. Only a quote and a backslash before one of the two need a backslash. */
function quote(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const next = text[i + 1]
    if (c === "'") out += "\\'"
    else if (c === '\\' && (next === undefined || next === '\\' || next === "'")) out += '\\\\'
    else out += c
  }
  return `'${out}'`
}

const lit = (l: Literal) => (l.kind === 'text' ? quote(l.text) : l.text)

function writeRow(r: Row): string {
  const v = r.values.map(lit)
  if (r.op === 'exists') return `exists(${r.path})`
  if (r.op === 'in') return `${r.path} in [${v.join(', ')}]`
  if (takesList(r.op)) return `${r.path} ${SYMBOL[r.op]} [${v.join(', ')}]`
  if (r.op === 'regex' || r.op === 'notRegex') return `${r.path} ${SYMBOL[r.op]} regex(${v[0]})`
  if (r.op === 'cidr' || r.op === 'notCidr') return `${r.path} ${SYMBOL[r.op]} cidr(${v[0]})`
  return `${r.path} ${SYMBOL[r.op]} ${v[0]}`
}

const blank = (r: Row) => !r.path && r.values.length === 0
export const rowDone = (r: Row) => !!r.path && (r.op === 'exists' || r.values.length > 0)
const numberDone = (t: Tally) => /^-?\d+(\.\d+)?[km]?$/.test(t.number)

/** Whether a tally says something: `seen` needs a condition, `count` alone counts every event. */
export function tallyDone(t: Tally): boolean {
  if (t.rows.some((r) => !blank(r) && !rowDone(r))) return false
  return t.fn === 'seen' ? t.rows.some(rowDone) : numberDone(t)
}

/** Whether no row of `c` is half filled in. Rows with nothing in them do not count. */
export function complete(c: Condition): boolean {
  if (c.kind === 'event') return c.rows.every((r) => blank(r) || rowDone(r))
  return c.tallies.every(tallyDone)
}

const writeRows = (rows: Row[], join: Join) => rows.filter(rowDone).map(writeRow).join(` ${join} `)

/** The text of `c`; rows that are not filled in are left out. */
export function write(c: Condition): string {
  if (c.kind === 'event') return writeRows(c.rows, c.join)
  return c.tallies
    .filter(tallyDone)
    .map((t) => `${t.fn}(${writeRows(t.rows, t.join)})${t.fn === 'count' ? ` ${t.op} ${t.number}` : ''}`)
    .join(` ${c.join} `)
}

// ---- reading ------------------------------------------------------------------------------------

type Token = { kind: 'word' | 'text' | 'number' | 'op' | '(' | ')' | '[' | ']' | ',' | 'end'; text: string }

class Other extends Error {}

function tokens(s: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (' \t\n\r'.includes(c)) {
      i++
      continue
    }
    if (c === "'" || c === '"') {
      let text = ''
      let closed = false
      i++
      while (i < s.length) {
        if (s[i] === '\\' && (s[i + 1] === c || s[i + 1] === '\\')) {
          text += s[i + 1]
          i += 2
          continue
        }
        if (s[i] === c) {
          closed = true
          i++
          break
        }
        text += s[i++]
      }
      if (!closed) throw new Other('A quote is not closed.')
      out.push({ kind: 'text', text })
      continue
    }
    const rest = s.slice(i)
    const number = /^-?\d[\d.]*[km]?/.exec(rest)
    const word = /^[a-z_@][\w@.:-]*/i.exec(rest)
    const op = /^(==|!=|<=|>=|&&|\|\||!~|[<>!=~])/.exec(rest)
    if (number) out.push({ kind: 'number', text: number[0] })
    else if (word) out.push({ kind: 'word', text: word[0] })
    else if ('()[],'.includes(c)) out.push({ kind: c as Token['kind'], text: c })
    else if (op) out.push({ kind: 'op', text: op[0] === '=' ? '==' : op[0] })
    else throw new Other(`'${c}' is not expected there.`)
    i += (number ?? word ?? op ?? [c])[0].length
  }
  out.push({ kind: 'end', text: '' })
  return out
}

const NOT = 'Rows cannot show "not" or parentheses.'
const MIXED = 'Rows join with all "and" or all "or", not both.'
const UNFINISHED = 'The condition is not complete.'

class Reader {
  private at = 0
  constructor(private ts: Token[]) {}

  peek(ahead = 0): Token {
    return this.ts[Math.min(this.at + ahead, this.ts.length - 1)]
  }
  next(): Token {
    const t = this.peek()
    this.at++
    return t
  }
  expect(kind: Token['kind']) {
    if (this.next().kind !== kind) throw new Other(UNFINISHED)
  }

  // `one` after `one`, all joined the same way
  list<T>(one: () => T): { join: Join; items: T[] } {
    const items = [one()]
    let join: Join | null = null
    for (;;) {
      const t = this.peek()
      const word = t.text.toLowerCase()
      const j: Join | null = (t.kind === 'word' && word === 'and') || (t.kind === 'op' && word === '&&') ? 'and' : (t.kind === 'word' && word === 'or') || (t.kind === 'op' && word === '||') ? 'or' : null
      if (!j) return { join: join ?? 'and', items }
      if (join && join !== j) throw new Other(MIXED)
      join = j
      this.next()
      items.push(one())
    }
  }

  isTally(): boolean {
    return this.peek().kind === 'word' && ['seen', 'count'].includes(this.peek().text.toLowerCase()) && this.peek(1).kind === '('
  }

  tally = (): Tally => {
    if (!this.isTally()) {
      this.row()
      throw new Other('Rows cannot mix counts with conditions on one event.')
    }
    const fn = this.next().text.toLowerCase() as Tally['fn']
    this.expect('(')
    let inner: { join: Join; items: Row[] } = { join: 'and', items: [] }
    if (this.peek().kind !== ')') inner = this.list(this.row)
    else if (fn === 'seen') throw new Other('seen() needs a condition to show as a row.')
    this.expect(')')
    const t: Tally = { ...emptyTally(), fn, join: inner.join, rows: inner.items }
    if (fn === 'seen') return t
    const op = this.next()
    const number = this.next()
    if (op.kind !== 'op' || !['>', '>=', '<', '<=', '==', '!='].includes(op.text) || number.kind !== 'number') throw new Other('count() must be compared with a number.')
    return { ...t, op: op.text as NumberOp, number: number.text }
  }

  row = (): Row => {
    const t = this.next()
    if (t.kind === '(' || (t.kind === 'op' && t.text === '!')) throw new Other(NOT)
    if (t.kind !== 'word') throw new Other(UNFINISHED)
    const word = t.text.toLowerCase()
    if (word === 'not') throw new Other(NOT)
    if (this.peek().kind === '(') {
      if (word !== 'exists') throw new Other(`Rows cannot show ${t.text}() there.`)
      this.next()
      const path = this.next()
      if (path.kind !== 'word') throw new Other(UNFINISHED)
      this.expect(')')
      return { path: path.text, op: 'exists', values: [] }
    }
    const op = this.next()
    if (op.kind === 'word' && op.text.toLowerCase() === 'in') {
      return { path: t.text, op: 'in', values: this.peek().kind === '[' ? this.values() : [this.value()] }
    }
    if (op.kind !== 'op' || ['!', '&&', '||'].includes(op.text)) throw new Other(word === 'true' || word === 'false' ? `Rows cannot show ${word}.` : UNFINISHED)
    const equal = op.text === '==' || op.text === '!='
    const yes = op.text === '==' || op.text === '~'
    if (this.peek().kind === '[') {
      if (!equal && !op.text.endsWith('~')) throw new Other(`${op.text} takes one value.`)
      return { path: t.text, op: equal ? (yes ? 'in' : 'notIn') : yes ? 'likeAny' : 'unlikeAny', values: this.values() }
    }
    if (this.peek().kind === 'word' && this.peek(1).kind === '(') {
      const fn = this.next().text.toLowerCase()
      this.next()
      const arg = this.next()
      if (!equal || (fn !== 'regex' && fn !== 'cidr') || arg.kind !== 'text') throw new Other(`Rows cannot show ${fn}() there.`)
      if (this.peek().kind === ',') throw new Other('Rows cannot show the flags of a regex.')
      this.expect(')')
      return { path: t.text, op: fn === 'regex' ? (yes ? 'regex' : 'notRegex') : yes ? 'cidr' : 'notCidr', values: [{ kind: 'text', text: arg.text }] }
    }
    const one = (Object.keys(SYMBOL) as Op[]).find((o) => ['is', 'not', 'like', 'unlike', ...ORDERED].includes(o) && SYMBOL[o] === op.text)!
    return { path: t.text, op: one, values: [this.value()] }
  }

  private value(): Literal {
    const v = this.next()
    if ((v.kind !== 'text' && v.kind !== 'word' && v.kind !== 'number') || this.peek().kind === '(') throw new Other(UNFINISHED)
    return { kind: v.kind, text: v.text }
  }

  private values(): Literal[] {
    this.expect('[')
    const out: Literal[] = []
    while (this.peek().kind !== ']') {
      if (this.peek().kind === 'word' && this.peek(1).kind === '(') throw new Other('Rows cannot show a list with a regex or a range in it.')
      out.push(this.value())
      if (this.peek().kind === ',') this.next()
      else if (this.peek().kind !== ']') throw new Other(UNFINISHED)
    }
    this.next()
    if (!out.length) throw new Other('Rows cannot show an empty list.')
    return out
  }
}

/** `text` as rows, or why it cannot be shown as rows. No text is one empty row. */
export function parse(text: string): Parsed {
  try {
    const r = new Reader(tokens(text))
    if (r.peek().kind === 'end') return { condition: emptyCondition() }
    let condition: Condition
    if (r.isTally()) {
      const { join, items } = r.list(r.tally)
      condition = { kind: 'window', join, tallies: items }
    } else {
      const { join, items } = r.list(() => {
        if (r.isTally()) throw new Other('Rows cannot mix counts with conditions on one event.')
        return r.row()
      })
      condition = { kind: 'event', join, rows: items }
    }
    if (r.peek().kind !== 'end') throw new Other(UNFINISHED)
    return { condition }
  } catch (e) {
    if (e instanceof Other) return { condition: null, why: e.message }
    throw e
  }
}

/** Whether `text` counts over a window. A guess when it does not parse, for showing the field. */
export function counts(text: string): boolean {
  // quoted text may say count( too
  return /\b(count|seen)\s*\(/i.test(text.replace(/'(\\.|[^'\\])*'|"(\\.|[^"\\])*"/g, "''"))
}
