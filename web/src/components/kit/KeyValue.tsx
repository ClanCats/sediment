import { Plus, X } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type Pair = { name: string; value: string }

/**
 * Names to values as rows of two fields. There is always at least one row to type into; the
 * caller decides what a row without a name means.
 */
export function KeyValue({ value, onChange, namePlaceholder = 'Name', valuePlaceholder = 'Value' }: { value: Pair[]; onChange: (v: Pair[]) => void; namePlaceholder?: string; valuePlaceholder?: string }) {
  const rows = value.length ? value : [{ name: '', value: '' }]
  const set = (i: number, p: Partial<Pair>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)))
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input className="w-[38%] font-mono text-[12px]" value={r.name} placeholder={namePlaceholder} aria-label="Name" onChange={(e) => set(i, { name: e.target.value })} />
          <Input
            className="min-w-0 flex-1 font-mono text-[12px]"
            autoComplete="off"
            value={r.value}
            placeholder={valuePlaceholder}
            aria-label={`Value of ${r.name || 'the new row'}`}
            onChange={(e) => set(i, { value: e.target.value })}
          />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove row" disabled={rows.length === 1 && !r.name && !r.value} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <X size={12} />
          </Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...rows, { name: '', value: '' }])}>
        <Plus size={12} /> Add a row
      </Button>
    </div>
  )
}

