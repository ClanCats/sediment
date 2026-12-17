import { cn } from '@/lib/utils'
import { useDecode } from '@/lib/motion'

/**
 * A 1px line a light sweeps along while `active`: something is loading, and what is on screen
 * stays until it is there. Shows only after a beat, so a quick load never flashes it.
 */
export function ScanBar({ active, className }: { active: boolean; className?: string }) {
  return <div className={cn('scan-bar', className)} data-active={active || undefined} aria-hidden="true" />
}

/**
 * Text that decodes into place when it changes (and, with `onMount`, when it first shows).
 * For short readouts and titles, never body text.
 */
export function Decode({ text, onMount, className }: { text: string; onMount?: boolean; className?: string }) {
  const out = useDecode(text, { onMount })
  return (
    <span className={className} aria-label={out !== text ? text : undefined}>
      {out}
    </span>
  )
}
