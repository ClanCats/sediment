import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Plus } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { bytes } from '@/lib/format'
import { useCreateService, useServices } from '@/lib/queries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormDialog } from '@/components/kit/FormDialog'
import { Empty, Failure, Field, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { head, rowClick, th } from '@/components/kit/table'

export function ServicesTab() {
  const services = useServices()
  const freshServices = useNewIds(services.data)
  const go = useNavigate()
  const [adding, setAdding] = useState(false)
  const add = (
    <Button size="sm" onClick={() => setAdding(true)}>
      <Plus size={13} /> Add service
    </Button>
  )
  const at = (name: string) => `/admin/services/${encodeURIComponent(name)}`
  return (
    <>
      <TabHead action={add}>How long each service's logs are kept, how much it may send a day, and what is masked before anything is stored.</TabHead>
      {services.isLoading && <Loading what="services" />}
      {services.isError && <Failure error={services.error} retry={() => services.refetch()} />}
      {services.data?.length === 0 && (
        <Empty title="No services yet" action={add}>
          A service is whatever sends logs: an app, a web server, a job.
        </Empty>
      )}
      {!!services.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Service</th>
              <th className={th}>Kept</th>
              <th className={th}>Quota a day</th>
              <th className={th}>Filter</th>
              <th className={th}>Redaction</th>
              <th className={th}>Guard</th>
            </tr>
          </thead>
          <tbody>
            {services.data.map((s, i) => (
              <tr key={s.id} {...arrive(i, freshServices.has(s.id), 'group cursor-pointer border-b border-rule hover:bg-accent/40')} onClick={rowClick(() => go(at(s.name)))}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">
                  <Link to={at(s.name)} className="underline-offset-2 hover:underline">
                    {s.name}
                  </Link>
                </td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.retention_days ? `${s.retention_days} days` : 'server default'}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.quota_bytes_day ? bytes(s.quota_bytes_day) : 'none'}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.filter}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{s.redact.length ? `${s.redact.length} rule${s.redact.length > 1 ? 's' : ''}` : 'none'}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{s.actor_attr ? `${s.actor_kind} by ${s.actor_attr}` : 'off'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {adding && <ServiceDialog onClose={() => setAdding(false)} onMade={(name) => go(at(name))} />}
    </>
  )
}

function ServiceDialog({ onClose, onMade }: { onClose: () => void; onMade: (name: string) => void }) {
  const create = useCreateService()
  const [name, setName] = useState('')
  return (
    <FormDialog title="Add a service" description="Its settings open next." dirty={!!name} ready={!!name.trim()} submit="Add service" onClose={onClose} onSubmit={async () => onMade((await create.mutateAsync(name.trim())).name)}>
      <Field label="Name" hint="a-z, 0-9, '.', '-' and '_'">
        <Input className="font-mono" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="billing" />
      </Field>
    </FormDialog>
  )
}
