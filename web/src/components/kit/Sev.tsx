import { cn } from '@/lib/utils'
import type { Severity } from '@/lib/types'

const TONE: Record<Severity, string> = {
  trace: 'text-faint',
  debug: 'text-muted-foreground',
  info: 'text-(--tag-signal-ink)',
  warn: 'text-warning',
  error: 'text-negative',
  fatal: 'text-negative font-semibold',
}

/**
 * A severity as a fixed-width mono label in its tone.
 */
export function Sev({ value, className }: { value: Severity; className?: string }) {
  return <span className={cn('inline-block w-[42px] flex-none font-mono text-[11px] uppercase tracking-wide', TONE[value], className)}>{value === 'error' ? 'err' : value === 'fatal' ? 'fatal' : value}</span>
}

/**
 * The 2px edge colour a row of this severity gets, if any.
 */
export function sevEdge(value: Severity): string | undefined {
  if (value === 'error' || value === 'fatal') return 'var(--negative)'
  if (value === 'warn') return 'var(--warning)'
  return undefined
}
