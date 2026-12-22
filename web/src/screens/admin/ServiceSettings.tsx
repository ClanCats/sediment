import { useState } from 'react'
import { useParams } from 'react-router'
import { Plus } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { errorText } from '@/lib/api'
import { ago, bytes, count, stamp } from '@/lib/format'
import { useFields, useKeys, useRevokeKey, useServices, useUpdateService, type ServiceChange } from '@/lib/queries'
import type { FilterLevel, Service } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Confirm } from '@/components/kit/Confirm'
import { Empty, Failure, Field, Loading, Page, SettingRow, Toolbar } from '@/components/kit/frame'
import { KeyValue, type Pair } from '@/components/kit/KeyValue'
import { Suggest } from '@/components/kit/Suggest'
import { useUnsaved } from '@/components/kit/Unsaved'
import { Segments } from '@/components/kit/table'
import { KeyDialog } from './KeyDialog'

const CRUMBS = [
  { label: 'Admin', to: '/admin' },
  { label: 'Services', to: '/admin/services' },
]

/** The settings of one service (`/admin/services/:name`). */
export function ServiceSettings() {
  const { name = '' } = useParams()
  const services = useServices()
  if (services.isLoading) return <Loading what="the service" className="p-6" />
  if (services.isError) return <Failure error={services.error} retry={() => services.refetch()} className="m-6" />
  const service = services.data?.find((s) => s.name === name)
  if (!service) return <Empty title={`There is no service ${name}`} className="m-6" />
  return <Settings key={service.id} service={service} />
}

const FILTERS: { id: FilterLevel; label: string; what: string }[] = [
  { id: 'off', label: 'Off', what: 'Only the rules below apply.' },
  { id: 'quick', label: 'Quick', what: 'Attributes named like password, token, secret, api key or cookie are masked, nested ones too. Cheap.' },
  { id: 'heavy', label: 'Heavy', what: 'Quick, plus the message and every text value are searched for tokens in URLs, Bearer headers, secret JSON pairs, print_r dumps, JWTs, private keys and known token shapes. Costs CPU on long messages.' },
]

const MB = 1048576

/** Bytes in MB, with as few decimals as give the same number of bytes again; empty for none. */
export function megabytes(n: number): string {
  if (!n) return ''
  for (let digits = 0; digits < 8; digits++) {
    const text = String(Number((n / MB).toFixed(digits)))
    if (Math.round(Number(text) * MB) === n) return text
  }
  return String(n / MB)
}

type Form = { days: string; quota: string; filter: FilterLevel; rules: Pair[]; guard: boolean; attr: string; kind: string }

function formOf(s: Service): Form {
  return {
    days: s.retention_days ? String(s.retention_days) : '',
    quota: megabytes(s.quota_bytes_day),
    filter: s.filter,
    rules: s.redact.map((r) => ({ name: r.pattern, value: r.replace ?? '[redacted]' })),
    guard: !!s.actor_attr,
    attr: s.actor_attr,
    kind: s.actor_kind || 'ip',
  }
}

/** What changed between two forms, as the API takes it; nothing else is sent. */
export function changesOf(was: Form, now: Form): ServiceChange {
  const out: ServiceChange = {}
  const rules = (f: Form) => f.rules.filter((r) => r.name.trim()).map((r) => ({ pattern: r.name, replace: r.value }))
  const attr = (f: Form) => (f.guard ? f.attr.trim() : '')
  if (now.days !== was.days) out.retention_days = Number(now.days) || 0
  if (now.quota !== was.quota) out.quota_bytes_day = Math.round((Number(now.quota) || 0) * MB)
  if (now.filter !== was.filter) out.filter = now.filter
  if (JSON.stringify(rules(now)) !== JSON.stringify(rules(was))) out.redact = rules(now)
  if (attr(now) !== attr(was)) out.actor_attr = attr(now)
  if (now.guard && now.kind.trim() !== was.kind) out.actor_kind = now.kind.trim() || 'ip'
  return out
}

function Settings({ service }: { service: Service }) {
  const update = useUpdateService()
  const fields = useFields([service.name])
  const [saved, setSaved] = useState(() => formOf(service))
  const [form, setForm] = useState(saved)
  const [error, setError] = useState('')
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }))
  const changes = changesOf(saved, form)
  // Guard switched on without saying by what is a change too, just not one to save yet
  const unnamed = form.guard && !form.attr.trim()
  const dirty = Object.keys(changes).length > 0 || (unnamed && !saved.guard)
  const { ask } = useUnsaved(dirty)

  async function save() {
    setError('')
    try {
      const now = formOf(await update.mutateAsync({ name: service.name, ...changes }))
      setSaved(now)
      setForm(now)
      toast.success('Saved')
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar crumbs={CRUMBS} title={<span className="font-mono">{service.name}</span>}>
        {dirty && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setForm(saved)
              setError('')
            }}
          >
            Undo changes
          </Button>
        )}
        <Button size="sm" disabled={!dirty || unnamed || update.isPending} onClick={save}>
          Save
        </Button>
      </Toolbar>
      {error && (
        <p role="alert" className="flex-none px-6 py-2 text-[12.5px] max-md:px-4" style={{ background: 'var(--tag-negative-bg)', color: 'var(--tag-negative-ink)' }}>
          {error}
        </p>
      )}
      <Page width="max-w-[960px]">
        <p className="mb-6 font-mono text-[12px] text-muted-foreground">
          {count(service.events)} events · {bytes(service.stored_bytes)} stored · last event {ago(service.last_event)}
        </p>
        <SettingRow title="Storage" help="How long its logs are kept, and how much it may send.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Keep for" hint="Empty: the server's default.">
              <Unit unit="days">
                <Input type="number" min={0} className="font-mono" value={form.days} onChange={(e) => set({ days: e.target.value })} placeholder="default" />
              </Unit>
            </Field>
            <Field label="Quota" hint="Empty: no quota.">
              <Unit unit="MB a day">
                <Input type="number" min={0} step="any" className="font-mono" value={form.quota} onChange={(e) => set({ quota: e.target.value })} placeholder="none" />
              </Unit>
            </Field>
          </div>
        </SettingRow>
        <SettingRow title="Secrets" help="Masked before anything is written, so only the masked form is ever stored. Applies to what arrives from now on.">
          <span className="mb-1.5 block text-[12px] font-medium text-foreground">Secret filter</span>
          <div className="flex">
            <Segments value={form.filter} onChange={(filter) => set({ filter })} options={FILTERS} />
          </div>
          <p className="mt-1.5 max-w-[560px] text-[12px] text-muted-foreground">{FILTERS.find((f) => f.id === form.filter)?.what}</p>
          <span className="mt-5 mb-1 block text-[12px] font-medium text-foreground">Redaction rules</span>
          <p className="mb-2 max-w-[560px] text-[12px] text-muted-foreground">Each match of the pattern, a POSIX extended regular expression, in a message or text attribute is replaced.</p>
          <KeyValue value={form.rules} onChange={(rules) => set({ rules })} namePlaceholder="card=[0-9]+" valuePlaceholder="card=***" />
        </SettingRow>
        <SettingRow title="Guard" help="Counts who sent each event, so rules can ban them.">
          <label className="flex w-fit items-center gap-2 text-[12.5px]">
            <Switch checked={form.guard} onCheckedChange={(guard) => set({ guard })} /> {form.guard ? 'On' : 'Off: its clients are not counted'}
          </label>
          {form.guard && (
            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field label="Attribute that names the client" hint={unnamed ? <span className="text-warning">Name it to save, like http.ip on an access log.</span> : 'Like http.ip on an access log.'}>
                <Suggest value={form.attr} onChange={(attr) => set({ attr })} items={(fields.data ?? []).map((f) => ({ value: f.path, note: f.values.slice(0, 2).join(', ') }))} placeholder="http.ip" />
              </Field>
              <Field label="Kind" hint="Services of one kind share their actors.">
                <Suggest value={form.kind} onChange={(kind) => set({ kind })} items={[{ value: 'ip' }, { value: 'user' }]} placeholder="ip" />
              </Field>
            </div>
          )}
        </SettingRow>
        <Tokens service={service.name} />
      </Page>
      {ask}
    </div>
  )
}

function Unit({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      {children}
      <span className="flex-none text-[12px] text-muted-foreground">{unit}</span>
    </span>
  )
}

/** The ingest tokens of one service. They change at once, apart from Save. */
function Tokens({ service }: { service: string }) {
  const keys = useKeys()
  const revoke = useRevokeKey()
  const [making, setMaking] = useState(false)
  const [revoking, setRevoking] = useState<string | null>(null)
  const own = (keys.data ?? []).filter((k) => k.service === service)
  return (
    <SettingRow title="Ingest tokens" help="What sends its logs. Made and revoked at once, without Save.">
      {keys.isLoading && <Loading what="tokens" />}
      {keys.isError && <Failure error={keys.error} retry={() => keys.refetch()} />}
      {keys.data && own.length === 0 && <p className="mb-3 text-[12.5px] text-muted-foreground">No token yet: nothing can send logs to it.</p>}
      {own.length > 0 && (
        <ul className="mb-3 divide-y divide-rule rounded-xs border border-border">
          {own.map((k) => (
            <li key={k.id} className="flex items-center gap-3 py-1 pr-1 pl-3">
              <span className="min-w-0 truncate text-[12.5px] text-foreground">{k.name || 'unnamed'}</span>
              <span className="truncate font-mono text-[11.5px] text-faint">{k.id}</span>
              <span className="ml-auto flex-none font-mono text-[11.5px] text-muted-foreground max-sm:hidden">{stamp(k.created_at)}</span>
              <Button variant="ghost" size="sm" aria-label={`Revoke ${k.name || k.id}`} onClick={() => setRevoking(k.id)}>
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" size="sm" onClick={() => setMaking(true)}>
        <Plus size={13} /> New token
      </Button>
      {making && <KeyDialog service={service} onClose={() => setMaking(false)} />}
      <Confirm
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title="Revoke this token?"
        description="The producer using it gets 401 from its next batch. What it sent before stays."
        action="Revoke"
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
    </SettingRow>
  )
}
