import { useState, type ReactNode } from 'react'
import { errorText } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Confirm } from './Confirm'
import { Secret } from './Secret'

/**
 * A short form in a dialog. `onSubmit` does the work and closes it; what it throws is shown above
 * the buttons. While `dirty`, closing it any other way asks first.
 */
export function FormDialog({ title, description, size, dirty, ready = true, submit, danger, cancel = 'Cancel', onSubmit, onClose, children }: { title: ReactNode; description?: ReactNode; size?: 'sm' | 'md'; dirty: boolean; ready?: boolean; submit: string; danger?: boolean; cancel?: string; onSubmit: () => Promise<void>; onClose: () => void; children: ReactNode }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const leave = () => (dirty ? setAsking(true) : onClose())
  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    setError('')
    setBusy(true)
    try {
      await onSubmit()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && leave()}>
      <DialogContent size={size} {...(description ? {} : { 'aria-describedby': undefined })}>
        <form onSubmit={send} className="min-w-0 space-y-4">
          <DialogHeader className="pr-7">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
          {error && (
            <p role="alert" className="text-[12px] text-negative">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={leave}>
              {cancel}
            </Button>
            <Button type="submit" variant={danger ? 'destructive' : 'default'} disabled={busy || !ready}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
        <Discard open={asking} onKeep={() => setAsking(false)} onDiscard={onClose} />
      </DialogContent>
    </Dialog>
  )
}

/** Asks before what was typed is dropped. */
export function Discard({ open, onKeep, onDiscard }: { open: boolean; onKeep: () => void; onDiscard: () => void }) {
  return <Confirm open={open} onClose={onKeep} title="Discard your changes?" description="What you changed here has not been saved." action="Discard" keep="Keep editing" onConfirm={onDiscard} />
}

/** A token just made. It is shown once, so only Done closes this. */
export function TokenMade({ title, token, onDone, children }: { title: ReactNode; token: string; onDone: () => void; children?: ReactNode }) {
  return (
    <Dialog open>
      <DialogContent size="md" showCloseButton={false} aria-describedby={undefined} onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <div className="min-w-0 space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <Secret value={token} />
          {children}
          <DialogFooter>
            <Button onClick={onDone}>Done</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
