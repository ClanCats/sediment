import { useState } from 'react'
import { useCreateKey, useServices } from '@/lib/queries'
import { Input } from '@/components/ui/input'
import { FormDialog, TokenMade } from '@/components/kit/FormDialog'
import { Field } from '@/components/kit/frame'
import { Suggest } from '@/components/kit/Suggest'

/** Makes an ingest token, for `service` when it is given, and shows it once. */
export function KeyDialog({ service: fixed, onClose }: { service?: string; onClose: () => void }) {
  const services = useServices()
  const create = useCreateKey()
  const [service, setService] = useState(fixed ?? '')
  const [name, setName] = useState('')
  const [made, setMade] = useState('')
  if (made) return <TokenMade title={<>Token for <span className="font-mono">{service}</span></>} token={made} onDone={onClose} />
  const known = (services.data ?? []).some((s) => s.name === service.trim())
  return (
    <FormDialog
      title={fixed ? <>New ingest token for <span className="font-mono">{fixed}</span></> : 'New ingest token'}
      dirty={service !== (fixed ?? '') || !!name}
      ready={!!service.trim()}
      submit="Make token"
      onClose={onClose}
      onSubmit={async () => setMade((await create.mutateAsync({ service: service.trim(), name: name.trim() })).token)}
    >
      {!fixed && (
        <Field label="Service" hint={service.trim() && services.data && !known ? 'A new service: it is made with the token.' : "Pick one, or name a new one: a-z, 0-9, '.', '-' and '_'"}>
          <Suggest value={service} onChange={setService} items={(services.data ?? []).map((s) => ({ value: s.name }))} required placeholder="billing" />
        </Field>
      )}
      <Field label="Name" hint="Where it is used, so you know what to revoke.">
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!!fixed} placeholder="billing on prod-1" />
      </Field>
    </FormDialog>
  )
}
