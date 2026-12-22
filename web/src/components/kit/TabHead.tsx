import { useState, type ReactNode } from 'react'

/** The top of a tab: one line on what it is, the rest behind More, its action on the right. */
export function TabHead({ children, more, action }: { children: ReactNode; more?: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-4 flex items-start justify-between gap-6">
      <div className="max-w-[680px] pt-1 text-[12.5px] text-muted-foreground">
        <p>
          {children}{' '}
          {more && (
            <button type="button" className="text-foreground underline underline-offset-2" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Less' : 'More'}
            </button>
          )}
        </p>
        {open && <div className="enter mt-1.5">{more}</div>}
      </div>
      {action && <div className="flex-none">{action}</div>}
    </div>
  )
}
