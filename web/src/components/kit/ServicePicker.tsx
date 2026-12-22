import { useState } from 'react'
import { useServices } from '@/lib/queries'
import type { Service } from '@/lib/types'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Segments } from './table'

/** The services something applies to: null is every one, those that come later too. */
export type Services = string[] | null

/** `null` and the list the API takes, where an empty list means every service. */
export const servicesOf = (names: string[]): Services => (names.length ? names : null)
export const namesOf = (s: Services): string[] => s ?? []
/** Not "only these" with none of them. */
export const picked = (s: Services) => s === null || s.length > 0

/**
 * Every service, or only those ticked. `only` narrows what is offered, `note` says something
 * beside a service.
 */
export function ServicePicker({ value, onChange, only, note, every }: { value: Services; onChange: (v: Services) => void; only?: (s: Service) => boolean; note?: (s: Service) => string; every: string }) {
  const services = useServices()
  const [find, setFind] = useState('')
  // what was ticked, for when "only these" is chosen again
  const [last, setLast] = useState<string[]>(value ?? [])
  const offered = (services.data ?? []).filter((s) => !only || only(s))
  // a picked service that is not offered any more can still be unticked
  const gone = (value ?? []).filter((v) => !offered.some((s) => s.name === v)).map((name) => ({ name, note: '' }))
  const all = [...gone, ...offered.map((s) => ({ name: s.name, note: note?.(s) ?? '' }))]
  const shown = all.filter((s) => s.name.toLowerCase().includes(find.trim().toLowerCase()))
  const toggle = (name: string) => {
    const now = value?.includes(name) ? value.filter((v) => v !== name) : [...(value ?? []), name]
    setLast(now)
    onChange(now)
  }
  return (
    <div>
      <div className="flex">
        <Segments
          value={value === null ? 'every' : 'some'}
          onChange={(v) => onChange(v === 'every' ? null : last)}
          options={[
            { id: 'every', label: 'Every service' },
            { id: 'some', label: 'Only these' },
          ]}
        />
      </div>
      {value === null ? (
        <p className="mt-1.5 text-[12px] text-muted-foreground">{every}</p>
      ) : (
        <div className="mt-2 rounded-xs border border-border p-1">
          {all.length > 10 && <Input className="mb-1 font-mono text-[12px]" placeholder="Find a service" aria-label="Find a service" value={find} onChange={(e) => setFind(e.target.value)} />}
          <div className="max-h-[180px] overflow-y-auto">
            {shown.map((s) => (
              <label key={s.name} className="flex h-7 cursor-pointer items-center gap-2 rounded-xs px-2 hover:bg-accent">
                <Checkbox checked={value.includes(s.name)} onCheckedChange={() => toggle(s.name)} />
                <span className="truncate font-mono text-[12px] text-foreground">{s.name}</span>
                {s.note && <span className="ml-auto truncate font-mono text-[11px] text-faint">{s.note}</span>}
              </label>
            ))}
            {shown.length === 0 && <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{find ? 'No service matches.' : 'No service to choose yet.'}</p>}
          </div>
        </div>
      )}
      {value?.length === 0 && all.length > 0 && <p className="mt-1.5 text-[12px] text-warning">Tick at least one service.</p>}
    </div>
  )
}
