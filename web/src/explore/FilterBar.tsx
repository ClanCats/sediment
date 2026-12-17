import { useEffect, useState } from 'react'
import { CaretDown, MagnifyingGlass, Plus, TextAa, X } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { AddChip, chipClass } from '@/components/kit/chip'
import { Ticks } from '@/components/kit/frame'
import { RANGES, type Filters } from '@/lib/filters'
import { useInstances, useServices } from '@/lib/queries'
import { SEVERITIES, type Severity } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * The Explore filters in one bar: services, hosts, time range (hidden while live), least severity,
 * the text to find, and trace and attribute chips.
 */
export function FilterBar({ value, onChange, live }: { value: Filters; onChange: (f: Filters) => void; live: boolean }) {
  const set = (p: Partial<Filters>) => onChange({ ...value, ...p })
  const [q, setQ] = useState(value.q)
  useEffect(() => setQ(value.q), [value.q])

  return (
    <div className="flex flex-none flex-col gap-2 border-b border-border px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <ServicePicker value={value.services} onChange={(services) => set({ services })} />
        <HostPicker services={value.services} value={value.instances} onChange={(instances) => set({ instances })} />
        {!live && (
          <Select value={value.range} onValueChange={(range) => set({ range })}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGES.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!live && value.range === 'custom' && (
          <div className="flex items-center gap-1.5">
            <Input type="datetime-local" step="1" className="h-7 w-[200px] font-mono text-[12px]" value={value.from} onChange={(e) => set({ from: e.target.value })} aria-label="From" />
            <span className="text-faint">–</span>
            <Input type="datetime-local" step="1" className="h-7 w-[200px] font-mono text-[12px]" value={value.to} onChange={(e) => set({ to: e.target.value })} aria-label="To" />
          </div>
        )}
        <Select value={value.sev || 'any'} onValueChange={(v) => set({ sev: v === 'any' ? '' : (v as Severity) })}>
          <SelectTrigger className="w-[156px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any severity</SelectItem>
            {SEVERITIES.slice(1).map((s) => (
              <SelectItem key={s} value={s}>
                {s} and worse
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <form
          className="flex min-w-[220px] flex-1 items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            set({ q })
          }}
        >
          <div className="hud-ticks relative min-w-0 flex-1">
            <Ticks />
            <MagnifyingGlass size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-faint" />
            <Input className="h-7 pl-7 font-mono text-[12px]" placeholder="Find text in messages and attributes, Enter to search" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== value.q && set({ q })} />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant={value.exact ? 'default' : 'ghost'} size="icon-sm" aria-pressed={value.exact} aria-label="Match case" onClick={() => set({ exact: !value.exact })}>
                <TextAa size={14} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Match case</TooltipContent>
          </Tooltip>
        </form>
      </div>
      <Chips value={value} onChange={onChange} />
    </div>
  )
}

function ServicePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const services = useServices()
  return <MultiPicker noun="service" items={services.data?.map((s) => s.name)} empty="No services yet." value={value} onChange={onChange} />
}

/** The hosts (the events' `instance`) the picked services sent from, or every service's. */
function HostPicker({ services, value, onChange }: { services: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const instances = useInstances(services)
  return <MultiPicker noun="host" items={instances.data?.map((i) => i.name)} empty="No hosts seen yet." value={value} onChange={onChange} />
}

/**
 * A button saying which of `items` are picked ("All hosts", "web-1, web-2", "3 hosts") that opens
 * a checklist of them. Picked values the list lacks (from a pasted link) stay listed, checked; a
 * long list gets a field to narrow it.
 */
function MultiPicker({ noun, items, empty, value, onChange }: { noun: string; items: string[] | undefined; empty: string; value: string[]; onChange: (v: string[]) => void }) {
  const [find, setFind] = useState('')
  const all = [...value.filter((v) => !items?.includes(v)), ...(items ?? [])]
  const shown = find ? all.filter((n) => n.toLowerCase().includes(find.toLowerCase())) : all
  const label = value.length === 0 ? `All ${noun}s` : value.length <= 2 ? value.join(', ') : `${value.length} ${noun}s`
  const toggle = (name: string) => onChange(value.includes(name) ? value.filter((v) => v !== name) : [...value, name])
  return (
    <Popover onOpenChange={(open) => !open && setFind('')}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-[220px] justify-between gap-2">
          <span className="truncate">{label}</span>
          <CaretDown size={11} className="flex-none text-faint" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[240px] p-1">
        {all.length > 15 && <Input autoFocus className="mb-1 h-7 font-mono text-[12px]" placeholder={`Find a ${noun}`} value={find} onChange={(e) => setFind(e.target.value)} />}
        <button className="flex h-7 w-full items-center rounded-xs px-2 text-left text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => onChange([])}>
          All {noun}s
        </button>
        <div className="my-1 h-px bg-border" />
        <div className="max-h-[300px] overflow-y-auto">
          {shown.map((name) => (
            <label key={name} className="flex h-7 cursor-pointer items-center gap-2 rounded-xs px-2 text-[12.5px] hover:bg-accent">
              <Checkbox checked={value.includes(name)} onCheckedChange={() => toggle(name)} />
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={name}>
                {name}
              </span>
            </label>
          ))}
          {items?.length === 0 && value.length === 0 && <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{empty}</p>}
          {find && shown.length === 0 && <p className="px-2 py-1.5 text-[12px] text-muted-foreground">No {noun} matches.</p>}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Trace and attribute filters as chips, plus a field that takes `key=value` or `trace:<id>`.
 */
function Chips({ value, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const add = () => {
    const t = text.trim()
    if (!t) {
      setAdding(false)
      return
    }
    if (t.startsWith('trace:') || t.startsWith('trace=')) {
      onChange({ ...value, trace: t.slice(6).trim() })
    } else {
      const eq = t.indexOf('=')
      if (eq < 1) {
        setBad(true)
        return
      }
      const key = t.slice(0, eq).trim().replace(/^attr\./, '')
      onChange({ ...value, attrs: [...value.attrs.filter((a) => a.key !== key), { key, value: t.slice(eq + 1).trim() }] })
    }
    setText('')
    setBad(false)
    setAdding(false)
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.trace && <Chip label="trace" value={value.trace} onRemove={() => onChange({ ...value, trace: '' })} />}
      {value.attrs.map((a) => (
        <Chip key={a.key} label={a.key} value={a.value} onRemove={() => onChange({ ...value, attrs: value.attrs.filter((x) => x.key !== a.key) })} />
      ))}
      {adding ? (
        <Input
          autoFocus
          className={cn('h-6 w-[220px] font-mono text-[12px]', bad && 'border-negative')}
          placeholder="user=42 or trace:abc"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add()
            if (e.key === 'Escape') {
              setAdding(false)
              setText('')
            }
          }}
          onBlur={add}
        />
      ) : (
        <AddChip icon={<Plus size={11} />} label="Attribute or trace" onClick={() => setAdding(true)} />
      )}
    </div>
  )
}

function Chip({ label, value, onRemove }: { label: string; value: string; onRemove: () => void }) {
  return (
    <span className={chipClass('active', 'chip-print pr-0.5 pl-1.5 font-mono text-[11.5px]')}>
      <span className="text-faint">{label}</span>
      <span className="text-faint">=</span>
      <span className="max-w-[260px] truncate text-foreground">{value}</span>
      <button className="flex size-5 items-center justify-center rounded-xs text-faint hover:bg-accent hover:text-foreground" aria-label={`Remove ${label}`} onClick={onRemove}>
        <X size={10} />
      </button>
    </span>
  )
}
