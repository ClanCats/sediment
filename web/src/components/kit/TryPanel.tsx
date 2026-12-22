import type { ReactNode } from 'react'
import { Flask } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Segments } from './table'

const RANGES = [
  { id: '1h', label: 'Last hour' },
  { id: '24h', label: 'Last day' },
  { id: '7d', label: 'Last week' },
]

/**
 * The side of an editor that tries its condition on the stored logs. It runs when asked, as a try
 * may read millions of events; a result of an earlier condition steps back and says so.
 */
export function TryPanel({ from, onFrom, onTry, pending, ready, stale, idle, children }: { from: string; onFrom: (v: string) => void; onTry: () => void; pending: boolean; ready: boolean; stale: boolean; idle: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label="Try it">
      <h2 className="text-[13px] font-semibold text-foreground">Try it on stored logs</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Segments value={from} onChange={onFrom} options={RANGES} />
        <Button type="button" variant="outline" size="sm" onClick={onTry} disabled={pending || !ready} title="Cmd or Ctrl + Enter">
          <Flask size={13} /> {pending ? 'Trying' : 'Try'}
        </Button>
      </div>
      <div className="mt-4" aria-live="polite">
        {pending ? (
          <p className="caret font-mono text-[12px] text-muted-foreground">reading the logs</p>
        ) : children ? (
          <>
            {stale && <p className="mb-2 text-[12px] text-warning">Changed since this try. Try again to see what it does now.</p>}
            <div className={cn(stale && 'opacity-50')}>{children}</div>
          </>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">{idle}</p>
        )}
      </div>
    </section>
  )
}

/** Runs `fn` on Cmd or Ctrl + Enter anywhere inside. */
export const onRun = (fn: () => void) => (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    fn()
  }
}

/** Starting points as cards, for something new. */
export function Examples<T>({ items, onPick }: { items: { label: string; what: string; body: T }[]; onPick: (body: T) => void }) {
  return (
    <div>
      <p className="mb-2 text-[12px] text-muted-foreground">Start from an example, or from nothing.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {items.map((x) => (
          <button key={x.label} type="button" className="rounded-xs border border-border px-3 py-2 text-left transition-colors outline-none hover:border-input hover:bg-accent/50 focus-visible:border-ring" onClick={() => onPick(x.body)}>
            <span className="block text-[12.5px] font-medium text-foreground">{x.label}</span>
            <span className="block text-[12px] text-muted-foreground">{x.what}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
