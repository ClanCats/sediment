import { cn } from '@/lib/utils'

/**
 * The sediment mark: a cut through strata, the newest one on top and lit, each older one thinner
 * as it compresses under the rest. With `boot` they settle in: the oldest first, the lit one last.
 */
export function Mark({ size = 20, boot = false }: { size?: number; boot?: boolean }) {
  const at = (i: number) => (boot ? ({ '--i': i } as React.CSSProperties) : undefined)
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={cn('flex-none', boot && 'mark-boot')}>
      <rect width="64" height="64" rx="8" fill="#111214" />
      <path d="M12 12H52V22Q32 27 12 26Z" fill="#5ec8d8" style={at(2)} />
      <path d="M12 31Q32 32 52 27V34Q32 41 12 41Z" fill="#e6e8eb" opacity=".8" style={at(1)} />
      <path d="M12 46Q32 46 52 39V43Q32 51 12 52Z" fill="#e6e8eb" opacity=".48" style={at(0)} />
    </svg>
  )
}

/**
 * The mark with the wordmark beside it.
 */
export function Logo({ className, boot }: { className?: string; boot?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <Mark size={28} boot={boot} />
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">sediment</span>
    </div>
  )
}
