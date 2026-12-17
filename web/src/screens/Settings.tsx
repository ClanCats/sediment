import { useState } from 'react'
import { Copy, Plus, SignOut, Trash } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { errorText, signOut } from '@/lib/api'
import { arrive, useNewIds } from '@/lib/motion'
import { stamp } from '@/lib/format'
import { useMe } from '@/lib/me'
import { setTheme, theme, type Theme } from '@/lib/prefs'
import { useCreateToken, useDropGrant, useGrants, useRevokeToken, useTokens } from '@/lib/queries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Failure, Loading, Page, SettingRow, Toolbar } from '@/components/kit/frame'
import { Secret } from '@/components/kit/Secret'

/**
 * Your own things: how assistants connect (MCP), personal tokens for scripts, connected apps,
 * the theme, signing out.
 */
export function Settings() {
  const me = useMe()
  const mcp = `${location.origin}/mcp`
  const [look, setLook] = useState<Theme>(theme())
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Settings" />
      <Page width="max-w-[980px]">
        <SettingRow title="Assistants (MCP)" help="Add sediment as a connector in Claude or another MCP client with this address. You sign in here and allow it; it reads what you may read.">
          <div className="flex max-w-[520px] items-center gap-2 rounded-xs border border-border bg-code px-2.5 py-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-foreground">{mcp}</code>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy the MCP address"
              onClick={() => {
                void navigator.clipboard.writeText(mcp)
                toast.success('Copied')
              }}
            >
              <Copy size={14} />
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">Tools: search_logs, get_trace, tail_recent, list_services, service_stats. All read-only.</p>
        </SettingRow>
        <SettingRow title="Connected apps" help="Apps you allowed through the MCP sign-in. Disconnecting one stops it at once.">
          <Grants />
        </SettingRow>
        <SettingRow title="Personal tokens" help="For scripts and MCP clients that take a token: send it as Authorization: Bearer. It reads what you may read and never expires; revoke it when it is no longer used.">
          <Tokens />
        </SettingRow>
        <SettingRow title="Theme">
          <Select
            value={look}
            onValueChange={(v) => {
              setLook(v as Theme)
              setTheme(v as Theme)
            }}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dark">Dark</SelectItem>
              <SelectItem value="light">Light</SelectItem>
              <SelectItem value="system">Follow the system</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow title="Account" help={`Signed in as ${me.email} (${me.role}).`}>
          <Button variant="outline" size="sm" onClick={signOut}>
            <SignOut size={13} /> Sign out
          </Button>
        </SettingRow>
        <p className="mt-6 font-mono text-[11px] text-faint">sediment web {__APP_VERSION__}</p>
      </Page>
    </div>
  )
}

function Grants() {
  const grants = useGrants()
  const drop = useDropGrant()
  const fresh = useNewIds(grants.data)
  if (grants.isLoading) return <Loading what="connected apps" />
  if (grants.isError) return <Failure error={grants.error} retry={() => grants.refetch()} />
  if (!grants.data?.length) return <p className="text-[12.5px] text-muted-foreground">None connected.</p>
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {grants.data.map((g, i) => (
        <li key={g.id} {...arrive(i, fresh.has(g.id), 'group flex items-center gap-3 py-2 text-[13px]')}>
          <span className="min-w-0 flex-1 truncate text-foreground">{g.name || g.client}</span>
          <span className="font-mono text-[11.5px] text-faint">used {stamp(g.used_at)}</span>
          <Button variant="ghost" size="sm" onClick={() => drop.mutate(g.id)}>
            Disconnect
          </Button>
        </li>
      ))}
    </ul>
  )
}

function Tokens() {
  const tokens = useTokens()
  const create = useCreateToken()
  const revoke = useRevokeToken()
  const fresh = useNewIds(tokens.data)
  const [name, setName] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState('')
  return (
    <div className="space-y-3">
      <form
        className="flex max-w-[520px] items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          try {
            const r = await create.mutateAsync(name.trim())
            setMade(r.token)
            setName('')
          } catch (err) {
            setError(errorText(err))
          }
        }}
      >
        <Input className="h-7" placeholder="What it is for, like 'deploy script'" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" size="sm" disabled={!name.trim() || create.isPending}>
          <Plus size={13} /> Make token
        </Button>
      </form>
      {error && <p className="text-[12px] text-negative">{error}</p>}
      {made && <div className="max-w-[520px]"><Secret value={made} /></div>}
      {tokens.isLoading && <Loading what="tokens" />}
      {tokens.isError && <Failure error={tokens.error} retry={() => tokens.refetch()} />}
      {!!tokens.data?.length && (
        <ul className="max-w-[520px] divide-y divide-rule border-y border-rule">
          {tokens.data.map((t, i) => (
            <li key={t.id} {...arrive(i, fresh.has(t.id), 'group flex items-center gap-3 py-2 text-[13px]')}>
              <span className="min-w-0 flex-1 truncate text-foreground">{t.name}</span>
              <span className="font-mono text-[11.5px] text-faint">{stamp(t.created_at)}</span>
              <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Revoke ${t.name}`} onClick={() => revoke.mutate(t.id)}>
                <Trash size={13} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
