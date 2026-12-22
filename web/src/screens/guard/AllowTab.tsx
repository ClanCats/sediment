import { useState } from 'react'
import { Plus, Trash } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { stamp } from '@/lib/format'
import { useAllowed, useDisallow } from '@/lib/queries'
import type { GuardAllowed } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/kit/Confirm'
import { Empty, Failure, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { head, th } from '@/components/kit/table'
import { AllowDialog } from './BanDialogs'

export function AllowTab() {
  const allowed = useAllowed()
  const fresh = useNewIds(allowed.data)
  const disallow = useDisallow()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<GuardAllowed | null>(null)
  const add = (
    <Button size="sm" onClick={() => setAdding(true)}>
      <Plus size={13} /> Allow
    </Button>
  )
  return (
    <>
      <TabHead more={<p>Good entries are the office, your monitoring, and the ranges a search engine publishes for its crawler. Allow by address, not by user agent: anyone can claim to be Googlebot.</p>} action={add}>
        Addresses and ranges no rule ever bans.
      </TabHead>
      {allowed.isLoading && <Loading what="the allow list" />}
      {allowed.isError && <Failure error={allowed.error} retry={() => allowed.refetch()} />}
      {allowed.data?.length === 0 && <Empty title="Nothing is allowed" action={add}>Every actor is judged by the rules.</Empty>}
      {!!allowed.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Address or range</th>
              <th className={th}>What it is</th>
              <th className={th}>Added</th>
              <th className="w-[40px]" />
            </tr>
          </thead>
          <tbody>
            {allowed.data.map((a, i) => (
              <tr key={a.id} {...arrive(i, fresh.has(a.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">{a.value}</td>
                <td className="py-2 pr-4 text-[12.5px] text-muted-foreground">{a.note || '–'}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(a.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label={`Take ${a.value} off the allow list`} onClick={() => setRemoving(a)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {adding && <AllowDialog onClose={() => setAdding(false)} />}
      <Confirm
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Take ${removing?.value} off the allow list?`}
        description="Rules judge it again from now on, and may ban it."
        action="Take off"
        onConfirm={() => removing && disallow.mutate(removing.id)}
      />
    </>
  )
}
