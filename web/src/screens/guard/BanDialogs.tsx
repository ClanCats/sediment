import { useState } from 'react'
import { stamp } from '@/lib/format'
import { useAllow, useBan, useRelease } from '@/lib/queries'
import type { GuardBan } from '@/lib/types'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Field } from '@/components/kit/frame'
import { FormDialog } from '@/components/kit/FormDialog'

/** Until when a ban holds, or how it ended. */
export function until(b: GuardBan): string {
  if (b.state === 'released') return `released ${stamp(b.released_at)} (${b.release_reason === 'quiet' ? 'quiet' : 'by hand'})`
  if (b.releases_at === null) return 'until released'
  return `until ${stamp(b.releases_at)}`
}

const RELEASES = [
  { id: '1d', label: 'In 1 day' },
  { id: '7d', label: 'In 7 days' },
  { id: '30d', label: 'In 30 days' },
  { id: 'never', label: 'Never: until released' },
]

/** Bans an actor or a range by hand; `value` fills it in from an actor's page. */
export function BanDialog({ value = '', kind = 'ip', onClose }: { value?: string; kind?: string; onClose: () => void }) {
  const ban = useBan()
  const [entry, setEntry] = useState(value)
  const [note, setNote] = useState('')
  const [release, setRelease] = useState('never')
  return (
    <FormDialog
      title={value ? <>Ban <span className="font-mono">{value}</span></> : 'Ban by hand'}
      description="It is in the blocklist from the next fetch on. A ban by hand also holds for actors on the allow list."
      dirty={entry !== value || !!note || release !== 'never'}
      ready={!!entry.trim()}
      submit="Ban"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await ban.mutateAsync({ kind, value: entry.trim(), note: note.trim(), ...(release !== 'never' ? { release_after: release } : {}) })
        onClose()
      }}
    >
      {!value && (
        <Field label={kind === 'ip' ? 'Address or range' : 'Actor'} hint={kind === 'ip' ? 'Like 203.0.113.7, or 198.51.100.0/24 for a range.' : undefined}>
          <Input className="font-mono" value={entry} onChange={(e) => setEntry(e.target.value)} required autoFocus placeholder={kind === 'ip' ? '203.0.113.7' : ''} />
        </Field>
      )}
      <Field label="Why" hint="For whoever reads this ban later.">
        <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus={!!value} placeholder="scanning for .env files" />
      </Field>
      <Field label="Ends" hint={release === 'never' ? undefined : 'A strike of a rule moves the end further out.'}>
        <Select value={release} onValueChange={setRelease}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RELEASES.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </FormDialog>
  )
}

/** Releases a ban by hand, saying why. */
export function ReleaseDialog({ ban, onClose }: { ban: GuardBan; onClose: () => void }) {
  const release = useRelease()
  const [note, setNote] = useState('')
  return (
    <FormDialog
      title={<>Release <span className="font-mono">{ban.value}</span>?</>}
      description="It leaves the blocklist at the next fetch. A rule bans it again if it misbehaves again; put it on the allow list to stop that."
      dirty={!!note}
      submit="Release"
      cancel="Keep it"
      onClose={onClose}
      onSubmit={async () => {
        await release.mutateAsync({ id: ban.id, note: note.trim() })
        onClose()
      }}
    >
      <Field label="Why" hint="Kept with the ban, in its history.">
        <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="a partner's monitoring" />
      </Field>
    </FormDialog>
  )
}

/** Puts an address or a range on the allow list. */
export function AllowDialog({ onClose }: { onClose: () => void }) {
  const allow = useAllow()
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  return (
    <FormDialog
      title="Allow an address"
      description="No rule bans it from now on. A ban it has already stays until it is released."
      dirty={!!value || !!note}
      ready={!!value.trim()}
      submit="Allow"
      onClose={onClose}
      onSubmit={async () => {
        await allow.mutateAsync({ kind: 'ip', value: value.trim(), note: note.trim() })
        onClose()
      }}
    >
      <Field label="Address or range" hint="Like 203.0.113.7, or 203.0.113.0/24 for a range.">
        <Input className="font-mono" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus placeholder="203.0.113.0/24" />
      </Field>
      <Field label="What it is">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="the office" />
      </Field>
    </FormDialog>
  )
}
