import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CaretRight } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/api'
import { Decode } from './ScanBar'

export type Crumb = { label: ReactNode; to?: string }

/**
 * The unified title bar of a screen: crumbs, the screen's name as its h1, then whatever the
 * screen puts on the right (readouts, actions).
 */
export function Toolbar({ crumbs = [], title, lead, children, className }: { crumbs?: Crumb[]; title: ReactNode; lead?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={cn('sticky top-0 z-20 flex h-11 flex-none items-center gap-3 border-b border-border bg-background px-4', className)}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {crumbs.map((c, i) => (
          <span key={i} className="flex min-w-0 flex-none items-center gap-1.5 text-[12.5px] text-muted-foreground max-md:hidden">
            {c.to ? (
              <Link to={c.to} className="max-w-[180px] truncate hover:text-foreground">
                {c.label}
              </Link>
            ) : (
              <span className="max-w-[180px] truncate">{c.label}</span>
            )}
            <CaretRight size={10} className="text-faint" />
          </span>
        ))}
        <h1 className="min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em] text-foreground">{typeof title === 'string' ? <Decode text={title} onMount /> : title}</h1>
        {lead ? <div className="ml-2 flex flex-none items-center gap-3">{lead}</div> : null}
      </div>
      {children ? <div className="flex flex-none items-center gap-2">{children}</div> : null}
    </header>
  )
}

/**
 * Corner ticks for a framed region; lit while something inside has focus, or always with `lit`.
 */
export function Ticks() {
  return (
    <span className="ticks" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}

/**
 * A labelled field: the label above, then the control, then a hint or the error.
 */
export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-foreground">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1 block text-[12px] text-negative">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

/**
 * An empty region that keeps its frame: the dot grid, one line saying what belongs here, and the
 * action that puts it there. `sweep` when it is waiting for something to come: a slow radar line
 * crosses the grid.
 */
export function Empty({ title, children, action, sweep, className }: { title: string; children?: ReactNode; action?: ReactNode; sweep?: boolean; className?: string }) {
  return (
    <div className={cn('enter hud-grid relative overflow-hidden rounded-sm border border-dashed border-input px-5 py-6', className)}>
      {sweep ? <div className="sweep" aria-hidden="true" /> : null}
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      {children ? <div className="mt-1 max-w-[560px] text-[13px] text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  )
}

/**
 * What failed, inside the block that failed, with a retry when there is one.
 */
export function Failure({ error, retry, className }: { error: unknown; retry?: () => void; className?: string }) {
  return (
    <div className={cn('enter flex items-center gap-3 rounded-sm px-3 py-2 text-[13px]', className)} style={{ background: 'var(--tag-negative-bg)', color: 'var(--tag-negative-ink)', boxShadow: 'inset 2px 0 0 var(--negative)' }}>
      <span className="min-w-0 flex-1">{errorText(error)}</span>
      {retry ? (
        <Button variant="ghost" size="sm" onClick={retry}>
          Retry
        </Button>
      ) : null}
    </div>
  )
}

export function Loading({ what, className }: { what: string; className?: string }) {
  // shows after a beat, so a quick load never flashes it
  return (
    <p className={cn('fade caret py-3 font-mono text-[12px] text-muted-foreground', className)} style={{ '--delay': '150ms' } as React.CSSProperties}>
      loading {what}
    </p>
  )
}

/**
 * The body of a screen under its toolbar: padded, scrolling, and as wide as `width` allows.
 */
export function Page({ children, className, width = 'max-w-[1240px]' }: { children: ReactNode; className?: string; width?: string }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={cn('mx-auto w-full px-6 py-6 max-md:px-4', width, className)}>{children}</div>
    </div>
  )
}

/**
 * One settings area as a row: its title and what it is for on the left, its controls on the right.
 */
export function SettingRow({ title, help, children, className }: { title: ReactNode; help?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('grid gap-x-10 gap-y-3 border-b border-border py-6 first:pt-0 last:border-b-0 lg:grid-cols-[240px_minmax(0,1fr)]', className)}>
      <div>
        <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
        {help ? <div className="mt-1 text-[12.5px] leading-[1.55] text-muted-foreground">{help}</div> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/**
 * Underline tabs on a 1px rule; the chosen one carries the 2px signal line.
 */
export function LineTabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: ReactNode; count?: ReactNode }[]; value: T; onChange: (t: T) => void; className?: string }) {
  return (
    <div className={cn('flex h-9 items-stretch gap-1 border-b border-border', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            'relative flex items-center gap-1.5 px-2.5 text-[12.5px] whitespace-nowrap transition-colors first:pl-0',
            value === t.id ? 'text-foreground after:absolute after:inset-x-2.5 after:bottom-[-1px] after:h-[2px] after:bg-primary tab-line first:after:left-0' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t.label}
          {t.count !== undefined ? <span className="font-mono text-[11.5px] text-faint">{t.count}</span> : null}
        </button>
      ))}
    </div>
  )
}
