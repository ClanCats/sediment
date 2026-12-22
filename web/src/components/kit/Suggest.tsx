import { useId, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

export type Suggestion = { value: string; note?: string }

/**
 * A text field that offers what it knows while typing: arrows and Enter or a click pick, anything
 * else may be typed as well.
 */
export function Suggest({ value, onChange, items, className, onEnter, ...props }: { value: string; onChange: (v: string) => void; items: Suggestion[]; onEnter?: () => void } & Omit<React.ComponentProps<'input'>, 'value' | 'onChange'>) {
  const id = useId()
  const box = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  // everything until something is typed: an open field shows its choices, not only the one it has
  const [typed, setTyped] = useState(false)
  const find = typed ? value.trim().toLowerCase() : ''
  const shown = items.filter((i) => i.value.toLowerCase().includes(find)).slice(0, 50)
  const on = open && shown.length > 0 && !(typed && shown.length === 1 && shown[0].value === value)
  const show = () => {
    setTyped(false)
    setAt(-1)
    setOpen(true)
  }
  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }
  const move = (to: number) => {
    setAt(to)
    document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <Popover open={on} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          {...props}
          ref={box}
          role="combobox"
          aria-expanded={on}
          aria-controls={`${id}-list`}
          aria-activedescendant={on && at >= 0 ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          className={cn('font-mono text-[12px]', className)}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setTyped(true)
            setAt(-1)
            setOpen(true)
          }}
          onFocus={(e) => {
            show()
            props.onFocus?.(e)
          }}
          onClick={() => !on && show()}
          onBlur={(e) => {
            setOpen(false)
            props.onBlur?.(e)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!on) show()
              else move(e.key === 'ArrowDown' ? Math.min(at + 1, shown.length - 1) : Math.max(at - 1, 0))
            } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
              if (on && at >= 0) {
                e.preventDefault()
                pick(shown[at].value)
              } else if (onEnter) {
                e.preventDefault()
                onEnter()
              }
            } else if (e.key === 'Escape' && on) {
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        id={`${id}-list`}
        role="listbox"
        align="start"
        className="max-h-[240px] w-auto max-w-[420px] min-w-(--radix-popover-trigger-width) gap-0 overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => box.current?.contains(e.target as Node) && e.preventDefault()}
      >
        {shown.map((s, i) => (
          <div
            key={s.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            className={cn('flex min-h-7 cursor-pointer items-center gap-3 rounded-xs px-2 font-mono text-[12px] text-foreground', i === at ? 'bg-accent' : 'hover:bg-accent/60')}
            // before the field loses its focus
            onMouseDown={(e) => {
              e.preventDefault()
              pick(s.value)
            }}
          >
            <span className="truncate">{s.value}</span>
            {s.note && <span className="ml-auto max-w-[200px] truncate text-[11px] text-faint">{s.note}</span>}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  )
}
