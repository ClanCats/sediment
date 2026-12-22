import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The classes of a table's head row and of its cells. */
export const th = 'py-2 pr-4 font-normal'
export const head = 'border-b border-border text-left font-mono text-[10.5px] tracking-wider text-faint uppercase'

/** A row of choices, one of them on: a compact segmented control. */
export function Segments<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex h-7 items-stretch rounded-xs border border-border p-px" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn('rounded-[2px] px-2.5 text-[12px] transition-colors', value === o.id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A small label: `ban` red, `watch` and `allowed` neutral. */
export function Tag({ tone, children }: { tone: 'negative' | 'warning' | 'positive' | 'neutral' | 'signal'; children: ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded-xs px-1.5 font-mono text-[11px]" style={{ background: `var(--tag-${tone}-bg)`, color: `var(--tag-${tone}-ink)` }}>
      {children}
    </span>
  )
}

/** A click anywhere on a row that is not on one of its own controls. The row still needs a link or button for the keyboard. */
export const rowClick = (go: () => void) => (e: React.MouseEvent) => {
  if (!(e.target as Element).closest('a, button, input, label')) go()
}
