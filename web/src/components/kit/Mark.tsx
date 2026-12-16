import { cn } from '@/lib/utils'

/**
 * The sediment mark: layers settling, the newest one lit, on a dark tile.
 */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="flex-none">
      <rect width="64" height="64" rx="10" fill="#111214" />
      <path d="M14 20h36" stroke="#5ec8d8" strokeWidth="5" strokeLinecap="round" />
      <path d="M14 31h28" stroke="#e6e8eb" strokeWidth="5" strokeLinecap="round" opacity=".85" />
      <path d="M14 42h36" stroke="#e6e8eb" strokeWidth="5" strokeLinecap="round" opacity=".6" />
      <path d="M14 52h20" stroke="#e6e8eb" strokeWidth="5" strokeLinecap="round" opacity=".35" />
    </svg>
  )
}

/**
 * The mark with the wordmark beside it.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <Mark size={28} />
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">sediment</span>
    </div>
  )
}
