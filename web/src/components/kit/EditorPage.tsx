import { useEffect, useRef, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Toolbar, type Crumb } from './frame'

/**
 * A page that edits one thing: Cancel and Save in the title bar, the form, and beside it (below
 * it on a narrow screen) `side`, which stays in sight while the form scrolls. A new `failure` is
 * scrolled to where the form shows it; `error` is one that belongs to no field.
 */
export function EditorPage({ crumbs, title, back, lead, actions, save, ready, busy, error, failure, onSave, side, children }: { crumbs: Crumb[]; title: ReactNode; back: string; lead?: ReactNode; actions?: ReactNode; save: string; ready: boolean; busy: boolean; error?: string; failure?: unknown; onSave: () => void; side?: ReactNode; children: ReactNode }) {
  const go = useNavigate()
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (failure) form.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center' })
  }, [failure])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar crumbs={crumbs} title={title} lead={lead}>
        {actions}
        <Button variant="ghost" size="sm" onClick={() => go(back)}>
          Cancel
        </Button>
        <Button size="sm" disabled={!ready || busy} onClick={onSave}>
          {save}
        </Button>
      </Toolbar>
      {error && (
        <p role="alert" className="flex-none px-6 py-2 text-[12.5px] max-md:px-4" style={{ background: 'var(--tag-negative-bg)', color: 'var(--tag-negative-ink)' }}>
          {error}
        </p>
      )}
      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
        <div className="min-w-0 flex-1 px-6 py-6 max-md:px-4 lg:overflow-y-auto">
          <div ref={form} className="max-w-[760px]">{children}</div>
        </div>
        {side && <aside className="flex-none border-border bg-ground px-5 py-6 max-lg:border-t max-md:px-4 lg:w-[42%] lg:max-w-[620px] lg:overflow-y-auto lg:border-l">{side}</aside>}
      </div>
    </div>
  )
}

/** One part of an editor's form: its title, what it is for, its fields. */
export function Part({ title, help, children }: { title: string; help?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-border py-6 first:pt-0 last:border-b-0">
      <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
      {help && <p className="mt-0.5 max-w-[560px] text-[12.5px] text-muted-foreground">{help}</p>}
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  )
}
