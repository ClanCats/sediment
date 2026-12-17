import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type LedKind = 'waiting' | 'held' | 'ready' | 'off' | 'failed'

/**
 * A status light: a 6px dot, and a mono label when there is one.
 */
export function Led({ kind, label, className }: { kind: LedKind; label?: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="led" data-kind={kind} aria-hidden="true" />
      {label !== undefined ? <span className="font-mono text-[11px] lowercase text-muted-foreground">{label}</span> : null}
    </span>
  )
}
