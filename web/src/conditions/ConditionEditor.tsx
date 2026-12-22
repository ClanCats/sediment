import { useState } from 'react'
import { Plus, Question, X } from '@phosphor-icons/react'
import type { FieldSeen } from '@/lib/fields'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Segments } from '@/components/kit/table'
import { Suggest } from '@/components/kit/Suggest'
import { OPS, complete, emptyCondition, emptyRow, emptyTally, literal, parse, takesList, withOp, write, type Condition, type Join, type NumberOp, type Op, type Row, type Tally } from './syntax'

type State = { text: string; condition: Condition | null; why: string; mode: 'rows' | 'text' }

const read = (text: string): State => {
  const p = parse(text)
  return { text, condition: p.condition, why: p.why ?? '', mode: p.condition ? 'rows' : 'text' }
}

/**
 * A condition as rows to pick or as its text. The text stays as it is until a row is changed.
 * `onChange` gets the text and whether every row is filled in. `windows` offers seen() and
 * count(), as Guard's rules take them.
 */
export function ConditionEditor({ value, onChange, fields, windows, error, label, placeholder }: { value: string; onChange: (text: string, complete: boolean) => void; fields: FieldSeen[]; windows?: boolean; error?: string; label: string; placeholder?: string }) {
  const [s, setS] = useState(() => read(value))
  // another text from outside, such as an example
  if (value !== s.text) setS(read(value))

  const edit = (condition: Condition) => {
    const text = write(condition)
    setS({ ...s, text, condition })
    onChange(text, complete(condition))
  }
  const type = (text: string) => {
    setS({ ...s, text, why: '' })
    onChange(text, true)
  }
  const show = (mode: State['mode']) => {
    if (mode === 'text') {
      setS({ ...s, mode })
      onChange(s.text, true)
      return
    }
    const p = parse(s.text)
    setS({ ...s, mode: p.condition ? 'rows' : 'text', condition: p.condition, why: p.why ?? '' })
  }
  const c = s.condition

  return (
    <div role="group" aria-label={label}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-foreground">{label}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {s.mode === 'text' && <Syntax windows={windows} />}
          <Segments
            value={s.mode}
            onChange={show}
            options={[
              { id: 'rows', label: 'Rows' },
              { id: 'text', label: 'Text' },
            ]}
          />
        </div>
      </div>
      {s.mode === 'text' || !c ? (
        <>
          <Textarea className="min-h-[88px] font-mono text-[12.5px]" aria-label={`${label}, as text`} aria-invalid={!!error} value={s.text} onChange={(e) => type(e.target.value)} spellCheck={false} placeholder={placeholder} />
          {s.why && <p className="mt-1.5 text-[12px] text-muted-foreground">Edited as text: {s.why}</p>}
        </>
      ) : (
        <>
          {windows && (
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              <Segments value={c.kind} onChange={(kind) => kind !== c.kind && edit(turn(c, kind))} options={[{ id: 'event', label: 'One event' }, { id: 'window', label: 'Many events' }]} />
              <span className="text-[12px] text-muted-foreground">{c.kind === 'event' ? 'Strikes on the first event that fits.' : 'Counts the events of an actor over time.'}</span>
            </div>
          )}
          {c.kind === 'event' ? <Rows rows={c.rows} join={c.join} fields={fields} onChange={(rows, join) => edit({ ...c, rows, join })} /> : <Tallies tallies={c.tallies} join={c.join} fields={fields} onChange={(tallies, join) => edit({ ...c, tallies, join })} />}
          {s.text && (
            <code className="mt-3 block rounded-xs bg-code px-2.5 py-1.5 font-mono text-[11.5px] break-words text-muted-foreground" aria-label="As text">
              {s.text}
            </code>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-[12px] text-negative">
          {error}
        </p>
      )}
    </div>
  )
}

// the same conditions judged the other way: all rows inside one seen(), or taken out of it
function turn(c: Condition, kind: Condition['kind']): Condition {
  if (kind === 'window' && c.kind === 'event') return { kind, join: 'and', tallies: [{ ...emptyTally(), join: c.join, rows: c.rows }] }
  if (kind === 'event' && c.kind === 'window') {
    const rows = c.tallies.flatMap((t) => t.rows)
    return rows.length ? { kind, join: c.tallies.length === 1 ? c.tallies[0].join : c.join, rows } : emptyCondition()
  }
  return c
}

/** The word between two rows; a click changes it for all of them. */
function Joint({ join, first, onChange }: { join: Join; first: boolean; onChange: (j: Join) => void }) {
  if (first) return <span className="w-10 flex-none" />
  return (
    <button type="button" className="h-7 w-10 flex-none rounded-xs font-mono text-[11.5px] text-primary hover:bg-accent" aria-label={`Joined with ${join}, change to ${join === 'and' ? 'or' : 'and'}`} title={`Change to ${join === 'and' ? 'or' : 'and'}`} onClick={() => onChange(join === 'and' ? 'or' : 'and')}>
      {join}
    </button>
  )
}

function Rows({ rows, join, fields, onChange, spare }: { rows: Row[]; join: Join; fields: FieldSeen[]; onChange: (rows: Row[], join: Join) => void; spare?: boolean }) {
  const set = (i: number, r: Row) => onChange(rows.map((x, j) => (j === i ? r : x)), join)
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div key={i} className="flex items-start gap-1.5">
          {rows.length > 1 && <Joint join={join} first={i === 0} onChange={(j) => onChange(rows, j)} />}
          <RowFields row={r} fields={fields} onChange={(x) => set(i, x)} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove condition" disabled={rows.length === 1 && !spare && !r.path && !r.values.length} onClick={() => onChange(rows.length === 1 && !spare ? [emptyRow()] : rows.filter((_, j) => j !== i), join)}>
            <X size={12} />
          </Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="xs" className={cn('text-muted-foreground', rows.length > 1 && 'ml-[46px]')} onClick={() => onChange([...rows, emptyRow()], join)}>
        <Plus size={11} /> Add condition
      </Button>
    </div>
  )
}

function RowFields({ row, fields, onChange }: { row: Row; fields: FieldSeen[]; onChange: (r: Row) => void }) {
  const known = fields.find((f) => f.path === row.path)?.values ?? []
  const only = row.values[0]?.text ?? ''
  return (
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_136px_minmax(0,1.3fr)] gap-1.5 max-sm:grid-cols-1">
      <Suggest aria-label="Attribute" placeholder="attribute" value={row.path} onChange={(path) => onChange({ ...row, path: path.trim() })} items={fields.map((f) => ({ value: f.path, note: f.values.slice(0, 2).join(', ') }))} />
      <Select value={row.op} onValueChange={(op) => onChange(withOp(row, op as Op))}>
        <SelectTrigger className="w-full" aria-label="Comparison">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPS.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {row.op === 'exists' ? (
        <span className="max-sm:hidden" />
      ) : takesList(row.op) ? (
        <Values row={row} known={known} onChange={onChange} />
      ) : (
        <Suggest
          aria-label="Value"
          placeholder={HINT[row.op] ?? 'value'}
          value={only}
          onChange={(v) => onChange({ ...row, values: v ? [literal(v, row.path, row.op, row.values[0])] : [] })}
          items={['regex', 'notRegex', 'cidr', 'notCidr'].includes(row.op) ? [] : known.map((value) => ({ value }))}
        />
      )}
    </div>
  )
}

const HINT: Partial<Record<Op, string>> = { like: '*.env*', unlike: '/health*', regex: '^/api/v[0-9]+', notRegex: '^/api/v[0-9]+', cidr: '10.0.0.0/8', notCidr: '10.0.0.0/8' }

/** Several values as chips; Enter or leaving the field adds what was typed. */
function Values({ row, known, onChange }: { row: Row; known: string[]; onChange: (r: Row) => void }) {
  const [text, setText] = useState('')
  const add = (v: string) => {
    setText('')
    if (v && !row.values.some((x) => x.text === v)) onChange({ ...row, values: [...row.values, literal(v, row.path, row.op)] })
  }
  return (
    <div className="min-w-0 space-y-1">
      {row.values.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {row.values.map((v, i) => (
            <span key={i} className="inline-flex h-6 max-w-full items-center rounded-xs border border-border bg-muted pl-1.5 font-mono text-[11.5px] text-foreground">
              <span className="truncate">{v.text}</span>
              <button type="button" className="flex size-6 flex-none items-center justify-center text-faint hover:text-foreground" aria-label={`Remove ${v.text}`} onClick={() => onChange({ ...row, values: row.values.filter((_, j) => j !== i) })}>
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
      <Suggest aria-label="Add a value" placeholder="add a value, Enter" value={text} onChange={(v) => (known.includes(v) ? add(v) : setText(v))} onEnter={() => add(text)} onBlur={() => add(text)} items={known.filter((k) => !row.values.some((v) => v.text === k)).map((value) => ({ value }))} />
    </div>
  )
}

const NUMBER_OPS: { id: NumberOp; label: string }[] = [
  { id: '>', label: 'more than' },
  { id: '>=', label: 'at least' },
  { id: '<', label: 'fewer than' },
  { id: '<=', label: 'at most' },
  { id: '==', label: 'exactly' },
  { id: '!=', label: 'not' },
]

function Tallies({ tallies, join, fields, onChange }: { tallies: Tally[]; join: Join; fields: FieldSeen[]; onChange: (t: Tally[], join: Join) => void }) {
  const set = (i: number, p: Partial<Tally>) => onChange(tallies.map((t, j) => (j === i ? { ...t, ...p } : t)), join)
  return (
    <div className="space-y-2">
      {tallies.map((t, i) => (
        <div key={i}>
          {i > 0 && (
            <div className="mb-2 flex">
              <Joint join={join} first={false} onChange={(j) => onChange(tallies, j)} />
            </div>
          )}
          <div className="rounded-xs border border-border p-2.5">
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-[12.5px]">
              <Select value={t.fn} onValueChange={(fn) => set(i, { fn: fn as Tally['fn'], rows: fn === 'seen' && !t.rows.length ? [emptyRow()] : t.rows })}>
                <SelectTrigger className="w-[172px]" aria-label="How it counts">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="seen">Seen at least once</SelectItem>
                  <SelectItem value="count">Number of events</SelectItem>
                </SelectContent>
              </Select>
              {t.fn === 'count' && (
                <>
                  <span className="text-muted-foreground">is</span>
                  <Select value={t.op} onValueChange={(op) => set(i, { op: op as NumberOp })}>
                    <SelectTrigger className="w-[104px]" aria-label="Compared">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NUMBER_OPS.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input className="w-[88px] font-mono text-[12px]" aria-label="Number of events" value={t.number} onChange={(e) => set(i, { number: e.target.value.trim() })} placeholder="10k" />
                </>
              )}
              <span className="text-muted-foreground">{t.fn === 'count' && !t.rows.length ? 'of all events' : 'where'}</span>
              <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" aria-label="Remove this count" disabled={tallies.length === 1} onClick={() => onChange(tallies.filter((_, j) => j !== i), join)}>
                <X size={12} />
              </Button>
            </div>
            <Rows rows={t.rows} join={t.join} fields={fields} spare={t.fn === 'count'} onChange={(rows, j) => set(i, { rows, join: j })} />
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="xs" onClick={() => onChange([...tallies, emptyTally()], join)}>
        <Plus size={11} /> Add count
      </Button>
    </div>
  )
}

const SYNTAX: [string, string][] = [
  ['http.method == POST', 'is exactly, case ignored; != is not'],
  ["http.path ~ '*.env*'", '* is any run, ? one character; !~ does not match'],
  ["http.method in ['PUT', 'POST']", 'any of them'],
  ['http.status >= 500', '<, <=, > and >=; 10k and 2m work'],
  ['severity >= err', 'at least that serious'],
  ["http.host == regex('^[0-9.]+$')", "POSIX extended; regex('…', 'i') ignores case"],
  ["http.ip == cidr('10.0.0.0/8')", 'an address in that range'],
  ['exists(http.referer)', 'the event has it'],
  ['a == 1 and not (b == 2 or c == 3)', 'and, or, not, parentheses'],
]
const WINDOW_SYNTAX: [string, string][] = [
  ["seen(http.path ~ '*.env*')", 'at least one such event in the window'],
  ['count(http.status == 404) > 200', 'how many; count() is every event'],
]

function Syntax({ windows }: { windows?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <Question size={13} /> Syntax
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[420px] max-w-[calc(100vw-2rem)] gap-2">
        {[...SYNTAX, ...(windows ? WINDOW_SYNTAX : [])].map(([code, what]) => (
          <div key={code}>
            <code className="block font-mono text-[12px] text-foreground">{code}</code>
            <span className="text-[12px] text-muted-foreground">{what}</span>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  )
}
