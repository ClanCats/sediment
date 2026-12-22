import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Plus, Trash } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { span } from '@/lib/format'
import { useDeleteRule, useRules, useToggleRule } from '@/lib/queries'
import type { GuardRule } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Confirm } from '@/components/kit/Confirm'
import { Empty, Failure, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { Tag, head, rowClick, th } from '@/components/kit/table'

export function RulesTab() {
  const rules = useRules()
  const fresh = useNewIds(rules.data)
  const toggle = useToggleRule()
  const remove = useDeleteRule()
  const go = useNavigate()
  const [deleting, setDeleting] = useState<GuardRule | null>(null)
  return (
    <>
      <TabHead
        more={<p>A rule that bans puts the actor in the blocklist until it has been quiet for the rule's release time. One that watches only records its strikes.</p>}
        action={
          <Button size="sm" onClick={() => go('/guard/rules/new')}>
            <Plus size={13} /> New rule
          </Button>
        }
      >
        A rule looks at each actor's events as they arrive, and strikes when its condition holds.
      </TabHead>
      {rules.isLoading && <Loading what="rules" />}
      {rules.isError && <Failure error={rules.error} retry={() => rules.refetch()} />}
      {rules.data?.length === 0 && (
        <Empty title="No rules yet" action={<Button size="sm" onClick={() => go('/guard/rules/new')}><Plus size={13} /> New rule</Button>}>
          Start from an example: requests by direct IP, probing for secrets, or a flood of requests.
        </Empty>
      )}
      {!!rules.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Rule</th>
              <th className={th}>When</th>
              <th className={th}>Window</th>
              <th className={th}>Does</th>
              <th className={th}>Ends after</th>
              <th className={th}>On</th>
              <th className="w-[40px]" />
            </tr>
          </thead>
          <tbody>
            {rules.data.map((r, i) => (
              <tr key={r.id} {...arrive(i, fresh.has(r.id), 'group cursor-pointer border-b border-rule align-top hover:bg-accent/40')} onClick={rowClick(() => go(`/guard/rules/${r.id}`))}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">
                  <Link to={`/guard/rules/${r.id}`} className="underline-offset-2 hover:underline">
                    {r.name}
                  </Link>
                </td>
                <td className="max-w-[420px] py-2 pr-4">
                  <code className="block truncate font-mono text-[12px] text-muted-foreground" title={r.when}>
                    {r.when}
                  </code>
                  {r.unless && <code className="block truncate font-mono text-[11.5px] text-faint" title={r.unless}>unless {r.unless}</code>}
                </td>
                <td className="py-2 pr-4 font-mono text-[12px]">{r.within ? span(r.within) : '–'}</td>
                <td className="py-2 pr-4">{r.mode === 'ban' ? <Tag tone="negative">bans</Tag> : <Tag tone="neutral">watches</Tag>}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{r.mode === 'ban' ? span(r.release_after) : '–'}</td>
                <td className="py-2 pr-4">
                  <Switch checked={r.enabled} onCheckedChange={(on) => toggle.mutate({ id: r.id, enabled: on })} aria-label={`${r.name} on`} />
                </td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Confirm
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="It strikes no more. Its strikes and bans stay, and its bans still end on time. Turning it off keeps it for later instead."
        action="Delete"
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  )
}
