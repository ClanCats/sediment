import { useState } from 'react'
import { Plus, Trash } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { stamp } from '@/lib/format'
import { useCreateListToken, useListTokens, useRevokeListToken } from '@/lib/queries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Confirm } from '@/components/kit/Confirm'
import { FormDialog, TokenMade } from '@/components/kit/FormDialog'
import { Empty, Failure, Field, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { head, th } from '@/components/kit/table'

export function TokensTab() {
  const tokens = useListTokens()
  const fresh = useNewIds(tokens.data)
  const revoke = useRevokeListToken()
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
            The list answers with an ETag: send it back as <code className="font-mono text-[12px]">If-None-Match</code>, and an unchanged list is an empty 304.
          </p>
        }
        action={add}
      >
        A list token reads the blocklist and nothing else, so it can sit in a cron job or a firewall's config.
      </TabHead>
      {tokens.isLoading && <Loading what="tokens" />}
      {tokens.isError && <Failure error={tokens.error} retry={() => tokens.refetch()} />}
      {tokens.data?.length === 0 && <Empty title="No list tokens yet" action={add}>Make one for each firewall or proxy that fetches the blocklist.</Empty>}
      {!!tokens.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Name</th>
              <th className={th}>Id</th>
              <th className={th}>Made</th>
              <th className="w-[40px]" />
            </tr>
          </thead>
          <tbody>
            {tokens.data.map((t, i) => (
              <tr key={t.id} {...arrive(i, fresh.has(t.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4">{t.name}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{t.id}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(t.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label={`Revoke ${t.name}`} onClick={() => setRevoking(t.id)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {making && <ListTokenDialog onClose={() => setMaking(false)} />}
      <Confirm
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title="Revoke this token?"
        description="Whatever fetches the list with it gets 401 from its next fetch on, and keeps the list it fetched last."
        action="Revoke"
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </>
  )
}

/** Makes a list token, then shows it once with the command that fetches the list. */
function ListTokenDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateListToken()
  const [name, setName] = useState('')
  const [made, setMade] = useState('')
  if (made) {
    return (
      <TokenMade title={`List token ${name}`} token={made} onDone={onClose}>
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-foreground">Fetch the list</span>
          <pre className="overflow-x-auto rounded-xs border border-border bg-code px-2.5 py-2 font-mono text-[11.5px] text-muted-foreground">{`curl -sf --compressed -H 'Authorization: Bearer ${made}' \\\n  ${window.location.origin}/v1/guard/blocklist > blocked.txt`}</pre>
        </div>
      </TokenMade>
    )
  }
  return (
    <FormDialog
      title="New list token"
      description="It reads GET /v1/guard/blocklist, and gets 403 everywhere else."
      dirty={!!name}
      ready={!!name.trim()}
      submit="Make token"
      onClose={onClose}
      onSubmit={async () => setMade((await create.mutateAsync(name.trim())).token)}
    >
      <Field label="Name" hint="Where it is used, so you know what to revoke.">
        <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="edge firewall" />
      </Field>
    </FormDialog>
  )
}
