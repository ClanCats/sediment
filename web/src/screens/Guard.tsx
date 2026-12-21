import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { MagnifyingGlass, Plus, Prohibit, Trash } from '@phosphor-icons/react'
import { errorText } from '@/lib/api'
import { arrive, useNewIds } from '@/lib/motion'
import { count, stamp } from '@/lib/format'
import { useActors, useAllow, useAllowed, useBan, useBans, useCreateListToken, useDisallow, useListTokens, useRelease, useRevokeListToken } from '@/lib/queries'
import type { GuardBan } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Empty, Failure, Field, LineTabs, Loading, Page, Toolbar } from '@/components/kit/frame'
import { Secret } from '@/components/kit/Secret'
import { RulesTab } from './GuardRules'

type Section = 'bans' | 'actors' | 'rules' | 'allow' | 'tokens'

/**
 * Guard: the actors (clients) of the services that name an actor attribute, the bans rules and
 * admins put on them, the rules, the allow list, and the tokens firewalls fetch the blocklist with.
 */
export function Guard() {
  const { section = 'bans' } = useParams()
  const go = useNavigate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Guard" />
      <div className="flex-none px-6 max-md:px-4">
        <LineTabs<Section>
          value={section as Section}
          onChange={(s) => go(`/guard/${s}`)}
          tabs={[
            { id: 'bans', label: 'Bans' },
            { id: 'actors', label: 'Actors' },
            { id: 'rules', label: 'Rules' },
            { id: 'allow', label: 'Allow list' },
            { id: 'tokens', label: 'List tokens' },
          ]}
        />
      </div>
      <Page>
        {section === 'bans' && <BansTab />}
        {section === 'actors' && <ActorsTab />}
        {section === 'rules' && <RulesTab />}
        {section === 'allow' && <AllowTab />}
        {section === 'tokens' && <TokensTab />}
      </Page>
    </div>
  )
}

export const th = 'py-2 pr-4 font-normal'
export const head = 'border-b border-border text-left font-mono text-[10.5px] tracking-wider text-faint uppercase'

/** A row of choices, one of them on: a compact segmented control. */
export function Segments<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex h-7 items-stretch rounded-xs border border-border p-px" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn('rounded-[2px] px-2.5 text-[12px] transition-colors', value === o.id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A search box for part of a value. */
function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <MagnifyingGlass size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-faint" />
      <Input className="h-7 w-[220px] pl-7 font-mono text-[12px]" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

/** A small label: `ban` red, `watch` and `allowed` neutral. */
export function Tag({ tone, children }: { tone: 'negative' | 'warning' | 'positive' | 'neutral' | 'signal'; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded-xs px-1.5 font-mono text-[11px]" style={{ background: `var(--tag-${tone}-bg)`, color: `var(--tag-${tone}-ink)` }}>
      {children}
    </span>
  )
}

/** Why a ban is there: by hand (with who wrote what), or by which rule. */
function why(b: GuardBan): string {
  if (b.source === 'manual') return b.note ? `by hand: ${b.note}` : 'by hand'
  return b.note || 'by a rule'
}

/** Until when a ban holds, or how it ended. */
export function until(b: GuardBan): string {
  if (b.state === 'released') return `released ${stamp(b.released_at)} (${b.release_reason === 'quiet' ? 'quiet' : 'by hand'})`
  if (b.releases_at === null) return 'until released'
  return `until ${stamp(b.releases_at)}`
}

// ---- bans ---------------------------------------------------------------------------------------

function BansTab() {
  const [state, setState] = useState<'active' | 'released' | 'all'>('active')
  const [q, setQ] = useState('')
  const bans = useBans(state, q.trim())
  const fresh = useNewIds(bans.data)
  const [banning, setBanning] = useState(false)
  const [releasing, setReleasing] = useState<GuardBan | null>(null)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[640px] text-[12.5px] text-muted-foreground">
          Every actor in force here is in the blocklist at <code className="font-mono text-[12px]">GET /v1/guard/blocklist</code>, one a line, for a firewall or proxy to fetch with a list token. A released ban stays in its actor's history.
        </p>
        <Button size="sm" className="flex-none" onClick={() => setBanning(true)}>
          <Prohibit size={13} /> Ban
        </Button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segments value={state} onChange={setState} options={[{ id: 'active', label: 'In force' }, { id: 'released', label: 'Released' }, { id: 'all', label: 'All' }]} />
        <Search value={q} onChange={setQ} placeholder="203.0.113" />
        {bans.data && <span className="ml-auto font-mono text-[11.5px] text-faint">{count(bans.data.length)} shown</span>}
      </div>
      {bans.isLoading && <Loading what="bans" />}
      {bans.isError && <Failure error={bans.error} retry={() => bans.refetch()} />}
      {bans.data?.length === 0 && (
        <Empty title={state === 'active' && !q ? 'Nobody is banned' : 'No ban matches'}>
          {state === 'active' && !q ? 'Rules ban actors as they misbehave; you can ban one by hand too.' : 'Try another state or part of the value.'}
        </Empty>
      )}
      {!!bans.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Actor</th>
              <th className={th}>Why</th>
              <th className={th}>Since</th>
              <th className={th}>Last strike</th>
              <th className={th}>Ends</th>
              <th className="w-[80px]" />
            </tr>
          </thead>
          <tbody>
            {bans.data.map((b, i) => (
              <tr key={b.id} {...arrive(i, fresh.has(b.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4">
                  <div className="flex items-center gap-2">
                    {b.actor_id ? (
                      <Link to={`/guard/actors/${b.actor_id}`} className="font-mono text-[12.5px] text-foreground underline-offset-2 hover:underline">
                        {b.value}
                      </Link>
                    ) : (
                      <span className="font-mono text-[12.5px] text-foreground">{b.value}</span>
                    )}
                    {b.kind !== 'ip' && <span className="font-mono text-[11px] text-faint">{b.kind}</span>}
                  </div>
                </td>
                <td className="max-w-[320px] truncate py-2 pr-4 text-[12.5px] text-muted-foreground" title={why(b)}>
                  {why(b)}
                </td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(b.banned_at)}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{b.source === 'rule' ? stamp(b.last_strike_at) : '–'}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{until(b)}</td>
                <td className="py-1 text-right">
                  {b.state === 'active' && (
                    <Button variant="ghost" size="sm" className="reveal-soft" onClick={() => setReleasing(b)}>
                      Release
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {banning && <BanDialog onClose={() => setBanning(false)} />}
      {releasing && <ReleaseDialog ban={releasing} onClose={() => setReleasing(null)} />}
    </>
  )
}

const RELEASES = [
  { id: '1d', label: 'after a quiet day' },
  { id: '7d', label: 'after 7 quiet days' },
  { id: '30d', label: 'after 30 quiet days' },
  { id: 'never', label: 'never: until released' },
]

/** Bans an actor or a range by hand; `value` fills it in from an actor's page. */
export function BanDialog({ value = '', kind = 'ip', onClose }: { value?: string; kind?: string; onClose: () => void }) {
  const ban = useBan()
  const [entry, setEntry] = useState(value)
  const [note, setNote] = useState('')
  const [release, setRelease] = useState('never')
  const [error, setError] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await ban.mutateAsync({ kind, value: entry.trim(), note: note.trim(), ...(release !== 'never' ? { release_after: release } : {}) })
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[460px]">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Ban by hand</DialogTitle>
            <DialogDescription>It is in the blocklist from the next fetch on. Rules never ban allowed actors; a ban by hand does.</DialogDescription>
          </DialogHeader>
          <Field label={kind === 'ip' ? 'Address or range' : 'Actor'} hint={kind === 'ip' ? 'Like 203.0.113.7, or 198.51.100.0/24 for a range.' : undefined}>
            <Input className="font-mono" value={entry} onChange={(e) => setEntry(e.target.value)} required autoFocus={!value} placeholder={kind === 'ip' ? '203.0.113.7' : ''} />
          </Field>
          <Field label="Why" hint="For whoever reads this ban later.">
            <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus={!!value} placeholder="scanning for .env files" />
          </Field>
          <Field label="Ends">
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
          {error && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={ban.isPending || !entry.trim()}>
              Ban
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Releases a ban by hand, saying why. */
export function ReleaseDialog({ ban, onClose }: { ban: GuardBan; onClose: () => void }) {
  const release = useRelease()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await release.mutateAsync({ id: ban.id, note: note.trim() })
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[440px]">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              Release <span className="font-mono">{ban.value}</span>?
            </DialogTitle>
            <DialogDescription>It leaves the blocklist at the next fetch. A rule bans it again if it misbehaves again; put it on the allow list to stop that.</DialogDescription>
          </DialogHeader>
          <Field label="Why" hint="Kept with the ban, in its history.">
            <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="a partner's monitoring" />
          </Field>
          {error && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Keep it
            </Button>
            <Button type="submit" disabled={release.isPending}>
              Release
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ---- actors -------------------------------------------------------------------------------------

type Sort = 'last_seen' | 'recent' | 'events' | 'strikes'

function ActorsTab() {
  const [sort, setSort] = useState<Sort>('last_seen')
  const [q, setQ] = useState('')
  const actors = useActors(sort, q.trim())
  const go = useNavigate()
  return (
    <>
      <p className="mb-4 max-w-[680px] text-[12.5px] text-muted-foreground">
        The clients Guard counted, by the attribute each service names (an access log's <code className="font-mono text-[12px]">http.ip</code>): set it on a service under Admin, Services. Open one to see its days and every ban it had, with the events that made it.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segments
          value={sort}
          onChange={setSort}
          options={[
            { id: 'last_seen', label: 'Latest' },
            { id: 'recent', label: 'Busiest today' },
            { id: 'events', label: 'Most events' },
            { id: 'strikes', label: 'Most strikes' },
          ]}
        />
        <Search value={q} onChange={setQ} placeholder="203.0.113" />
      </div>
      {actors.isLoading && <Loading what="actors" />}
      {actors.isError && <Failure error={actors.error} retry={() => actors.refetch()} />}
      {actors.data?.length === 0 && (
        <Empty title={q ? 'No actor matches' : 'No actors yet'}>
          {q ? 'Try another part of the value.' : 'Give a service an actor attribute (Admin, Services), and Guard counts its clients from the next event on.'}
        </Empty>
      )}
      {!!actors.data?.length && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Actor</th>
              <th className={cn(th, 'text-right')}>Today</th>
              <th className={cn(th, 'text-right')}>Events</th>
              <th className={cn(th, 'text-right')}>Strikes</th>
              <th className={th}>State</th>
              <th className={th}>Last seen</th>
            </tr>
          </thead>
          <tbody>
            {actors.data.map((a) => (
              <tr key={a.id} className="group cursor-pointer border-b border-rule hover:bg-accent/40" onClick={() => go(`/guard/actors/${a.id}`)}>
                <td className="py-2 pr-4">
                  <Link to={`/guard/actors/${a.id}`} className="font-mono text-[12.5px] text-foreground" onClick={(e) => e.stopPropagation()}>
                    {a.value}
                  </Link>
                  {a.kind !== 'ip' && <span className="ml-2 font-mono text-[11px] text-faint">{a.kind}</span>}
                </td>
                <td className="py-2 pr-4 text-right font-mono text-[12px]">{count(a.recent)}</td>
                <td className="py-2 pr-4 text-right font-mono text-[12px] text-muted-foreground">{count(a.events)}</td>
                <td className={cn('py-2 pr-4 text-right font-mono text-[12px]', a.strikes ? 'text-warning' : 'text-faint')}>{count(a.strikes)}</td>
                <td className="py-2 pr-4">{a.banned ? <Tag tone="negative">banned</Tag> : a.allowed ? <Tag tone="signal">allowed</Tag> : <span className="text-faint">–</span>}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(a.last_seen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

// ---- allow list ---------------------------------------------------------------------------------

function AllowTab() {
  const allowed = useAllowed()
  const fresh = useNewIds(allowed.data)
  const allow = useAllow()
  const disallow = useDisallow()
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  async function add(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await allow.mutateAsync({ kind: 'ip', value: value.trim(), note: note.trim() })
      setValue('')
      setNote('')
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <>
      <p className="mb-4 max-w-[680px] text-[12.5px] text-muted-foreground">
        Addresses and ranges no rule ever bans: the office, monitoring, a search engine's published crawler ranges. Allow by address, not by user agent: anyone can claim to be Googlebot.
      </p>
      <form onSubmit={add} className="mb-1 flex flex-wrap items-center gap-2">
        <Input className="h-7 w-[220px] font-mono text-[12px]" placeholder="203.0.113.0/24" value={value} onChange={(e) => setValue(e.target.value)} />
        <Input className="h-7 w-[280px] text-[12.5px]" placeholder="what it is" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button size="sm" type="submit" disabled={!value.trim() || allow.isPending}>
          <Plus size={13} /> Allow
        </Button>
      </form>
      {error ? <p className="mb-3 text-[12px] text-negative">{error}</p> : <div className="mb-3" />}
      {allowed.isLoading && <Loading what="the allow list" />}
      {allowed.isError && <Failure error={allowed.error} retry={() => allowed.refetch()} />}
      {allowed.data?.length === 0 && <Empty title="Nothing is allowed">Every actor is judged by the rules.</Empty>}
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
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Take ${a.value} off the allow list`} onClick={() => disallow.mutate(a.id)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

// ---- list tokens --------------------------------------------------------------------------------

function TokensTab() {
  const tokens = useListTokens()
  const fresh = useNewIds(tokens.data)
  const create = useCreateListToken()
  const revoke = useRevokeListToken()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [revoking, setRevoking] = useState<string | null>(null)
  const origin = window.location.origin
  async function issue(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      const r = await create.mutateAsync(name.trim())
      setMade(r.token)
    } catch (err) {
      setError(errorText(err))
    }
  }
  const close = () => {
    setOpen(false)
    setMade(null)
    setName('')
    setError('')
  }
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="max-w-[680px] text-[12.5px] text-muted-foreground">
          A list token reads the blocklist and nothing else, so it can sit in a cron job or a firewall's config. The list answers with an ETag: send it back as <code className="font-mono text-[12px]">If-None-Match</code> and an unchanged list is an empty 304.
        </p>
        <Button size="sm" className="flex-none" onClick={() => setOpen(true)}>
          <Plus size={13} /> New token
        </Button>
      </div>
      {tokens.isLoading && <Loading what="tokens" />}
      {tokens.isError && <Failure error={tokens.error} retry={() => tokens.refetch()} />}
      {tokens.data?.length === 0 && <Empty title="No list tokens yet">Make one for each firewall or proxy that fetches the blocklist.</Empty>}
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
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Revoke ${t.name}`} onClick={() => setRevoking(t.id)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-[560px]">
          {made ? (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>List token {name}</DialogTitle>
              </DialogHeader>
              <Secret value={made} />
              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-foreground">Fetch the list</span>
                <pre className="overflow-x-auto rounded-xs border border-border bg-code px-2.5 py-2 font-mono text-[11.5px] text-muted-foreground">{`curl -sf --compressed -H 'Authorization: Bearer ${made}' \\\n  ${origin}/v1/guard/blocklist > blocked.txt`}</pre>
              </div>
              <DialogFooter>
                <Button onClick={close}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={issue} className="space-y-4">
              <DialogHeader>
                <DialogTitle>New list token</DialogTitle>
                <DialogDescription>It reads GET /v1/guard/blocklist, and gets 403 everywhere else.</DialogDescription>
              </DialogHeader>
              <Field label="Name" hint="Where it is used, so you know what to revoke.">
                <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="edge firewall" />
              </Field>
              {error && <p className="text-[12px] text-negative">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" disabled={create.isPending || !name.trim()}>
                  Make token
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!revoking} onOpenChange={(o) => !o && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this token?</AlertDialogTitle>
            <AlertDialogDescription>Whatever fetches the list with it gets 401 from its next fetch on, and keeps the list it fetched last.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => revoking && revoke.mutate(revoking)}>
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

