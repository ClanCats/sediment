import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { errorText } from '@/lib/api'
import { arrive, useNewIds } from '@/lib/motion'
import { bytes, count, ratio, stamp } from '@/lib/format'
import { useMe } from '@/lib/me'
import { useCreateKey, useCreateService, useCreateUser, useDeleteUser, useKeys, useRevokeKey, useServices, useStats, useUpdateService, useUpdateUser, useUsers } from '@/lib/queries'
import type { FilterLevel, Service, User } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Empty, Failure, Field, LineTabs, Loading, Page, SettingRow, Toolbar } from '@/components/kit/frame'
import { KeyValue, type Pair } from '@/components/kit/KeyValue'
import { Led } from '@/components/kit/status'
import { Secret } from '@/components/kit/Secret'

type Section = 'users' | 'keys' | 'services' | 'server'

/**
 * What admins manage: who may read, which producers may send, how each service is kept and
 * redacted, and how the server is doing.
 */
export function Admin() {
  const { section = 'users' } = useParams()
  const go = useNavigate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Admin" />
      <div className="flex-none px-6 max-md:px-4">
        <LineTabs<Section>
          value={section as Section}
          onChange={(s) => go(`/admin/${s}`)}
          tabs={[
            { id: 'users', label: 'Users' },
            { id: 'keys', label: 'Ingest tokens' },
            { id: 'services', label: 'Services' },
            { id: 'server', label: 'Server' },
          ]}
        />
      </div>
      <Page>
        {section === 'users' && <UsersTab />}
        {section === 'keys' && <KeysTab />}
        {section === 'services' && <ServicesTab />}
        {section === 'server' && <ServerTab />}
      </Page>
    </div>
  )
}

const th = 'py-2 pr-4 font-normal'
const head = 'border-b border-border text-left font-mono text-[10.5px] tracking-wider text-faint uppercase'

// ---- users --------------------------------------------------------------------------------------

function UsersTab() {
  const users = useUsers()
  const freshUsers = useNewIds(users.data)
  const me = useMe()
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const remove = useDeleteUser()
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[12.5px] text-muted-foreground">Admins see every service and manage sediment. Readers read logs: of every service, or only of the services they are limited to.</p>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={13} /> Add user
        </Button>
      </div>
      {users.isLoading && <Loading what="users" />}
      {users.isError && <Failure error={users.error} retry={() => users.refetch()} />}
      {users.data && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={head}>
              <th className={th}>Email</th>
              <th className={th}>Role</th>
              <th className={th}>Reads</th>
              <th className={th}>Since</th>
              <th className="w-[72px]" />
            </tr>
          </thead>
          <tbody>
            {users.data.map((u, i) => (
              <tr key={u.id} {...arrive(i, freshUsers.has(u.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4 text-foreground">{u.email}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{u.role}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{u.role === 'admin' || u.service_names.length === 0 ? 'every service' : u.service_names.join(', ')}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(u.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Edit ${u.email}`} onClick={() => setEditing(u)}>
                    <PencilSimple size={13} />
                  </Button>
                  {u.id !== me.id && (
                    <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Delete ${u.email}`} onClick={() => setDeleting(u)}>
                      <Trash size={13} />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <Confirm
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.email}?`}
        description="They are signed out everywhere, and their personal tokens and connected apps stop working. Their logs stay."
        action="Delete"
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  )
}

// a destructive step asked once more; Keep backs out
function Confirm({ open, onClose, title, description, action, onConfirm }: { open: boolean; onClose: () => void; title: string; description: string; action: string; onConfirm: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function UserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const services = useServices()
  const create = useCreateUser()
  const update = useUpdateUser()
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<string>(user?.role ?? 'reader')
  const [scoped, setScoped] = useState<string[]>(user?.service_names ?? [])
  const [error, setError] = useState('')
  const busy = create.isPending || update.isPending

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      if (user) await update.mutateAsync({ id: user.id, role, services: role === 'admin' ? [] : scoped, ...(password ? { password } : {}) })
      else await create.mutateAsync({ email, password, role, services: role === 'admin' ? [] : scoped })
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
            <DialogTitle>{user ? `Edit ${user.email}` : 'Add a user'}</DialogTitle>
            <DialogDescription>{user ? 'A new password signs them out everywhere.' : 'They sign in with this email and password.'}</DialogDescription>
          </DialogHeader>
          {!user && (
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </Field>
          )}
          <Field label={user ? 'New password' : 'Password'} hint={user ? 'Leave empty to keep the current one.' : 'At least 12 characters.'}>
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required={!user} />
          </Field>
          <Field label="Role">
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="reader">Reader: reads logs</SelectItem>
                <SelectItem value="admin">Admin: everything</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {role === 'reader' && (
            <div>
              <span className="mb-1.5 block text-[12px] font-medium text-foreground">Limited to</span>
              <div className="max-h-[180px] overflow-y-auto rounded-xs border border-border p-1">
                {(services.data ?? []).map((s) => (
                  <label key={s.id} className="flex h-7 cursor-pointer items-center gap-2 rounded-xs px-2 text-[12.5px] hover:bg-accent">
                    <Checkbox checked={scoped.includes(s.name)} onCheckedChange={() => setScoped(scoped.includes(s.name) ? scoped.filter((x) => x !== s.name) : [...scoped, s.name])} />
                    <span className="font-mono text-[12px]">{s.name}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[12px] text-muted-foreground">None ticked: every service.</p>
            </div>
          )}
          {error && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {user ? 'Save' : 'Add user'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ---- ingest tokens ------------------------------------------------------------------------------

function KeysTab() {
  const keys = useKeys()
  const services = useServices()
  const freshKeys = useNewIds(keys.data)
  const create = useCreateKey()
  const revoke = useRevokeKey()
  const [open, setOpen] = useState(false)
  const [service, setService] = useState('')
  const [name, setName] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [revoking, setRevoking] = useState<string | null>(null)

  async function issue(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      const r = await create.mutateAsync({ service: service.trim(), name: name.trim() })
      setMade(r.token)
    } catch (err) {
      setError(errorText(err))
    }
  }
  const close = () => {
    setOpen(false)
    setMade(null)
    setService('')
    setName('')
    setError('')
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-[12.5px] text-muted-foreground">
          A producer sends logs with an ingest token: each names exactly one service and can do nothing else. Send with <code className="font-mono text-[12px]">Authorization: Bearer &lt;token&gt;</code> to <code className="font-mono text-[12px]">POST /v1/ingest</code>.
        </p>
        <Button size="sm" className="flex-none" onClick={() => setOpen(true)}>
          <Plus size={13} /> New token
        </Button>
      </div>
      {keys.isLoading && <Loading what="tokens" />}
      {keys.isError && <Failure error={keys.error} retry={() => keys.refetch()} />}
      {keys.data?.length === 0 && <Empty title="No ingest tokens yet">Make one for each app or machine that sends logs.</Empty>}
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
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">{k.service}</td>
                <td className="py-2 pr-4">{k.name}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{k.id}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{stamp(k.created_at)}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Revoke ${k.name}`} onClick={() => setRevoking(k.id)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-[460px]">
          {made ? (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Token for {service}</DialogTitle>
              </DialogHeader>
              <Secret value={made} />
              <DialogFooter>
                <Button onClick={close}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={issue} className="space-y-4">
              <DialogHeader>
                <DialogTitle>New ingest token</DialogTitle>
                <DialogDescription>A service that does not exist yet is made with it.</DialogDescription>
              </DialogHeader>
              <Field label="Service" hint="a-z, 0-9, '.', '-' and '_'">
                <Input list="sediment-services" className="font-mono" value={service} onChange={(e) => setService(e.target.value)} required autoFocus placeholder="billing" />
                <datalist id="sediment-services">
                  {(services.data ?? []).map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Name" hint="Where it is used, so you know what to revoke.">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="billing on prod-1" />
              </Field>
              {error && <p className="text-[12px] text-negative">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" disabled={create.isPending}>
                  Make token
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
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

// ---- services -----------------------------------------------------------------------------------

function ServicesTab() {
  const services = useServices()
  const freshServices = useNewIds(services.data)
  const create = useCreateService()
  const [editing, setEditing] = useState<Service | null>(null)
  const [name, setName] = useState('')
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-[12.5px] text-muted-foreground">How long each service's logs are kept, how much it may send a day, and what is masked before anything is stored.</p>
        <form
          className="flex flex-none items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) create.mutate(name.trim(), { onSuccess: () => setName('') })
          }}
        >
          <Input className="h-7 w-[180px] font-mono text-[12px]" placeholder="new-service" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="sm" type="submit" disabled={!name.trim() || create.isPending}>
            <Plus size={13} /> Add
          </Button>
        </form>
      </div>
      {services.isLoading && <Loading what="services" />}
      {services.isError && <Failure error={services.error} retry={() => services.refetch()} />}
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
              <th className="w-[40px]" />
            </tr>
          </thead>
          <tbody>
            {services.data.map((s, i) => (
              <tr key={s.id} {...arrive(i, freshServices.has(s.id), 'group border-b border-rule')}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">{s.name}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.retention_days ? `${s.retention_days} days` : 'server default'}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.quota_bytes_day ? bytes(s.quota_bytes_day) : 'none'}</td>
                <td className="py-2 pr-4 font-mono text-[12px]">{s.filter}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{s.redact.length ? `${s.redact.length} rule${s.redact.length > 1 ? 's' : ''}` : 'none'}</td>
                <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground">{s.actor_attr ? `${s.actor_kind} by ${s.actor_attr}` : 'off'}</td>
                <td className="py-1 text-right">
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                    <PencilSimple size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <ServiceDialog service={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

const filterHint: Record<FilterLevel, string> = {
  off: 'Only the rules below apply.',
  quick: 'Attributes named like password, token, secret, api key or cookie are masked, nested ones too. Cheap.',
  heavy: 'Quick, plus the message and every text value are searched for tokens in URLs, Bearer headers, secret JSON pairs, print_r dumps, JWTs, private keys and known token shapes. Costs CPU on long messages.',
}

function ServiceDialog({ service, onClose }: { service: Service; onClose: () => void }) {
  const update = useUpdateService()
  const [days, setDays] = useState(String(service.retention_days || ''))
  const [quotaMb, setQuotaMb] = useState(service.quota_bytes_day ? String(Math.round(service.quota_bytes_day / 1048576)) : '')
  const [rules, setRules] = useState<Pair[]>(service.redact.map((r) => ({ name: r.pattern, value: r.replace ?? '[redacted]' })))
  const [filter, setFilter] = useState<FilterLevel>(service.filter)
  const [actorAttr, setActorAttr] = useState(service.actor_attr ?? '')
  const [actorKind, setActorKind] = useState(service.actor_kind || 'ip')
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await update.mutateAsync({
        name: service.name,
        retention_days: Number(days) || 0,
        quota_bytes_day: Math.round((Number(quotaMb) || 0) * 1048576),
        redact: rules.filter((r) => r.name.trim()).map((r) => ({ pattern: r.name, replace: r.value })),
        filter,
        actor_attr: actorAttr.trim(),
        actor_kind: actorKind.trim() || 'ip',
      })
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[560px]">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="font-mono">{service.name}</DialogTitle>
            <DialogDescription>Changes apply to what arrives from now on.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Keep for (days)" hint="Empty: the server default.">
              <Input type="number" min={0} className="font-mono" value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Field label="Quota a day (MB)" hint="Empty: no quota.">
              <Input type="number" min={0} className="font-mono" value={quotaMb} onChange={(e) => setQuotaMb(e.target.value)} />
            </Field>
          </div>
          <Field label="Secret filter" hint={filterHint[filter]}>
            <Select value={filter} onValueChange={(v) => setFilter(v as FilterLevel)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Off: nothing is masked</SelectItem>
                <SelectItem value="quick">Quick: values of secret keys</SelectItem>
                <SelectItem value="heavy">Heavy: secret keys and secrets in the text</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Field label="Actor attribute" hint="The attribute that names who sent each event, like http.ip on an access log. Guard counts and bans by it; empty leaves the service out of Guard.">
              <Input className="font-mono" value={actorAttr} onChange={(e) => setActorAttr(e.target.value)} placeholder="http.ip" />
            </Field>
            <Field label="Kind" hint="ip, or user, ...">
              <Input className="font-mono" value={actorKind} onChange={(e) => setActorKind(e.target.value)} placeholder="ip" />
            </Field>
          </div>
          <div>
            <span className="mb-1 block text-[12px] font-medium text-foreground">Redaction rules</span>
            <p className="mb-2 text-[12px] text-muted-foreground">Each match in a message or text attribute is replaced before the batch is written, so only the masked form is ever stored. POSIX extended regular expressions.</p>
            <KeyValue value={rules} onChange={setRules} namePlaceholder="card=[0-9]+" valuePlaceholder="card=***" />
          </div>
          {error && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={update.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const CODECS: Record<number, string> = { 0: 'uncompressed', 1: 'frames', 2: 'columns' }

// ---- server -------------------------------------------------------------------------------------

function ServerTab() {
  const stats = useStats()
  if (stats.isLoading) return <Loading what="the server's state" />
  if (stats.isError) return <Failure error={stats.error} retry={() => stats.refetch()} />
  const s = stats.data!
  const pct = s.disk_limit > 0 ? Math.min(100, Math.round((s.disk_used / s.disk_limit) * 100)) : 0
  return (
    <>
      <SettingRow title="Write path" help="Accepting batches, cutting blocks, writing segments. A fault stops it so nothing is published out of order; ingestion answers 503 until a restart.">
        <div className="space-y-1 font-mono text-[12.5px]">
          <Led kind={s.fault ? 'failed' : s.running ? 'ready' : 'off'} label={s.fault ? 'stopped by a fault' : s.running ? 'running' : 'not running'} />
          <p className="text-muted-foreground">
            journal queue {count(s.journal_queue)} / {count(s.journal_queue_limit)} · published up to seq {count(s.published_seq)} · {count(s.tails)} live tail{s.tails === 1 ? '' : 's'}
          </p>
        </div>
      </SettingRow>
      <SettingRow title="Stored" help="Every block on disk, headers included.">
        <p className="font-mono text-[12.5px]">
          {count(s.events)} events · {bytes(s.raw_bytes)} sent · {bytes(s.stored_bytes)} stored · {ratio(s.ratio)} · {count(s.blocks)} blocks in {count(s.segments)} segments
        </p>
        {s.codecs.length > 0 && (
          <p className="mt-1 font-mono text-[12px] text-muted-foreground">
            {s.codecs.map((c) => `${CODECS[c.codec] ?? `codec ${c.codec}`} ${count(c.blocks)} blocks, ${ratio(c.ratio)}`).join(' · ')}
          </p>
        )}
        {s.damaged_segments > 0 && <p className="mt-1 text-[12.5px] text-negative">{s.damaged_segments} damaged segment(s): run sediment check.</p>}
      </SettingRow>
      <SettingRow title="Expired" help="Segments let go of in the last 30 days: past their service's retention (age), to keep the disk under its high-water mark (disk), or rewritten by compaction (compacted, nothing lost).">
        {(s.expired_30d ?? []).length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">Nothing in the last 30 days.</p>
        ) : (
          <p className="font-mono text-[12.5px]">
            {s.expired_30d.map((e) => `${e.reason}: ${count(e.segments)} segments, ${count(e.events)} events, ${bytes(e.stored_bytes)}`).join(' · ')}
          </p>
        )}
      </SettingRow>
      <SettingRow title="Compaction" help={`Sealed segments rewritten into ${bytes(Number(s.settings.compact_block_bytes ?? 0))} column blocks at level ${s.settings.compact_level}, in the hours ${s.settings.compact_at || '(never)'} UTC.`}>
        {s.compaction ? (
          <p className="font-mono text-[12.5px]">
            last {stamp(s.compaction.at)}: {count(s.compaction.segments)} segments, {count(s.compaction.blocks_in)} → {count(s.compaction.blocks_out)} blocks, {bytes(s.compaction.bytes_in)} → {bytes(s.compaction.bytes_out)}
          </p>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">Nothing compacted since the server started.</p>
        )}
      </SettingRow>
      <SettingRow title="Disk" help={s.disk_budget > 0 ? 'Sediment\'s own files (segments, journal, catalog) against SEDIMENT_DISK_BUDGET.' : 'The file system of the data folder.'}>
        {s.disk_error && s.disk_limit === 0 ? (
          <p className="text-[12.5px] text-negative">{s.disk_error}</p>
        ) : (
          <div className="max-w-[420px]">
            <div className="relative mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full" style={{ width: `${pct}%`, background: s.disk_state === 'full' ? 'var(--negative)' : s.disk_state === 'expiring' ? 'var(--warning)' : 'var(--primary)' }} />
              <div className="absolute inset-y-0 w-px bg-warning" style={{ left: `${s.high_water}%` }} title={`high water ${s.high_water}%`} />
              <div className="absolute inset-y-0 w-px bg-negative" style={{ left: `${s.critical}%` }} title={`critical ${s.critical}%`} />
            </div>
            <p className="font-mono text-[12.5px] text-muted-foreground">
              {bytes(s.disk_used)} of {bytes(s.disk_limit)} ({pct}%) · high water {s.high_water}% · critical {s.critical}%
            </p>
            {s.disk_state === 'expiring' && <p className="mt-1 text-[12.5px] text-warning">Over the high-water mark: the oldest segments expire to make room.</p>}
            {s.disk_state === 'full' && <p className="mt-1 text-[12.5px] text-negative">Over the critical mark: ingestion answers 503 until there is room.</p>}
            {s.disk_free !== undefined && s.disk_budget > 0 && (
              <p className="mt-1 font-mono text-[12px] text-faint">file system: {bytes(s.disk_free)} free of {bytes(s.disk_total)}</p>
            )}
          </div>
        )}
      </SettingRow>
      <SettingRow title="Settings" help="From SEDIMENT_* in the environment or .env.">
        <dl className="font-mono text-[12px]">
          {Object.entries(s.settings).map(([k, v]) => (
            <div key={k} className="flex gap-3 border-b border-rule py-1">
              <dt className="w-[140px] flex-none text-faint">{k}</dt>
              <dd className="text-foreground">{String(v)}</dd>
            </div>
          ))}
        </dl>
      </SettingRow>
    </>
  )
}
