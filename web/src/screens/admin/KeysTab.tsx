import { useState } from 'react'
import { Link } from 'react-router'
import { Plus, Trash } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { stamp } from '@/lib/format'
import { useKeys, useRevokeKey } from '@/lib/queries'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/kit/Confirm'
import { Empty, Failure, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { head, th } from '@/components/kit/table'
import { KeyDialog } from './KeyDialog'

export function KeysTab() {
  const keys = useKeys()
  const freshKeys = useNewIds(keys.data)
  const revoke = useRevokeKey()
  const [making, setMaking] = useState(false)
  const [revoking, setRevoking] = useState<string | null>(null)
  const add = (
    <Button size="sm" onClick={() => setMaking(true)}>
      <Plus size={13} /> New token
    </Button>
  )
  return (
    <>
      <TabHead
        more={
          <p>
            Send with <code className="font-mono text-[12px]">Authorization: Bearer &lt;token&gt;</code> to <code className="font-mono text-[12px]">POST /v1/ingest</code>.
          </p>
        }
        action={add}
      >
        A producer sends logs with an ingest token. Each belongs to one service and can do nothing else.
      </TabHead>
      {keys.isLoading && <Loading what="tokens" />}
      {keys.isError && <Failure error={keys.error} retry={() => keys.refetch()} />}
      {keys.data?.length === 0 && <Empty title="No ingest tokens yet" action={add}>Make one for each app or machine that sends logs.</Empty>}
      {!!keys.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Service</th>
              <th className={th}>Name</th>
              <th className={th}>Id</th>
              <th className={th}>Made</th>
              <th className="w-[40px]" />
            </tr>
          </thead>
          <tbody>
            {keys.data.map((k, i) => (
              <tr key={k.id} {...arrive(i, freshKeys.has(k.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">
                  <Link to={`/admin/services/${encodeURIComponent(k.service)}`} className="underline-offset-2 hover:underline">
                    {k.service}
                  </Link>
                </td>
                <td className="py-2 pr-4">{k.name}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{k.id}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(k.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label={`Revoke ${k.name}`} onClick={() => setRevoking(k.id)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {making && <KeyDialog onClose={() => setMaking(false)} />}
      <Confirm
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title="Revoke this token?"
        description="The producer using it gets 401 from its next batch. What it sent before stays."
        action="Revoke"
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </>
  )
}
