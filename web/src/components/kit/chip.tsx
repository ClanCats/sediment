import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * `solid` a value that is set, `dashed` one there is none of yet, `active` one that matters (who
 * it is delegated to), `warn` and `late` a day or deadline gone by.
 */
export type ChipVariant = 'solid' | 'dashed' | 'active' | 'warn' | 'late'

const VARIANTS: Record<ChipVariant, string> = {
  solid: 'border-border text-muted-foreground hover:text-foreground',
  dashed: 'border-dashed border-border text-faint hover:text-foreground',
  active: 'border-primary/40 text-foreground',
  warn: 'border-warning/50 text-warning',
  late: 'border-negative/50 text-negative',
}

/** The classes of a 24px chip, like the ones under an item's title. */
export function chipClass(variant: ChipVariant = 'solid', className?: string): string {
  return cn('flex h-6 items-center gap-1 rounded-xs border px-1.5 text-[12px] transition-colors', VARIANTS[variant], className)
}

/** A dashed chip that adds something (a tag, a deadline, a delegation); it takes a trigger's props. */
export function AddChip({ icon, label, className, ...props }: { icon: ReactNode; label: ReactNode } & ComponentProps<'button'>) {
  return (
    <button type="button" className={chipClass('dashed', className)} {...props}>
      {icon} {label}
    </button>
  )
}
