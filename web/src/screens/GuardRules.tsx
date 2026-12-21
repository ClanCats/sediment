import { useState } from 'react'
import { Flask, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { errorText } from '@/lib/api'
import { arrive, useNewIds } from '@/lib/motion'
import { count, eventTime, span, stamp } from '@/lib/format'
import { useDeleteRule, useRules, useSaveRule, useServices, useToggleRule, useTrial, type RuleBody } from '@/lib/queries'
import type { GuardRule, GuardTrial } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Empty, Failure, Field, Loading } from '@/components/kit/frame'
import { Segments, Tag, head, th } from './Guard'
import { Evidence } from './GuardActor'

/** Rules worth starting from: each fills the form, to try before it is kept. */
const EXAMPLES: { label: string; body: Partial<RuleBody> }[] = [
  {
    label: 'Direct IP',
    body: { name: 'direct-ip', when: "http.host == regex('^[0-9]+(\\.[0-9]+){3}(:[0-9]+)?$')", within: '', unless: '', release_after: '30d', note: 'Asked for the server by its address, not its name: only scanners do.' },
  },
  {
    label: 'Secret probing',
    body: { name: 'secret-probing', when: "seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')", within: '1d', unless: '', release_after: '14d', note: 'Tried both .env and .git files within a day.' },
  },
  {
    label: 'Flood',
    body: { name: 'flood', when: 'count() > 10000', within: '1d', unless: '', release_after: '1d', note: 'More than 10k requests in a day. Put the office and crawlers on the allow list.' },
  },
]

export function RulesTab() {
  const rules = useRules()
  const fresh = useNewIds(rules.data)
  const toggle = useToggleRule()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<GuardRule | 'new' | null>(null)
  const [deleting, setDeleting] = useState<GuardRule | null>(null)
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="max-w-[680px] text-[12.5px] text-muted-foreground">
          A rule looks at each actor's events as they arrive and strikes when its condition holds. A strike of a rule that bans puts the actor in the blocklist until it has been quiet for the rule's release time; one that watches only records it. Try a rule on the stored logs before you keep it.
        </p>
        <Button size="sm" className="flex-none" onClick={() => setEditing('new')}>
          <Plus size={13} /> New rule
        </Button>
      </div>
      {rules.isLoading && <Loading what="rules" />}
      {rules.isError && <Failure error={rules.error} retry={() => rules.refetch()} />}
      {rules.data?.length === 0 && (
        <Empty title="No rules yet" action={<Button size="sm" onClick={() => setEditing('new')}><Plus size={13} /> New rule</Button>}>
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
              <th className="w-[72px]" />
            </tr>
          </thead>
          <tbody>
            {rules.data.map((r, i) => (
              <tr key={r.id} {...arrive(i, fresh.has(r.id), 'group border-b border-rule align-top')}>
                <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">{r.name}</td>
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
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
                    <PencilSimple size={13} />
                  </Button>
                  <Button variant="ghost" size="icon-sm" className="reveal-soft" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>
                    <Trash size={13} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <RuleDialog rule={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>It strikes no more. Its strikes and bans stay, and its bans still end on time. Turning it off keeps it for later instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => deleting && remove.mutate(deleting.id)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function bodyOf(r: GuardRule | null): RuleBody {
  if (!r) return { name: '', when: '', within: '', unless: '', kind: 'ip', services: [], mode: 'ban', release_after: '7d', enabled: true, note: '' }
  return { name: r.name, when: r.when, within: r.within ? span(r.within) : '', unless: r.unless, kind: r.kind, services: r.services, mode: r.mode, release_after: span(r.release_after), enabled: r.enabled, note: r.note }
}

const RELEASES = ['1h', '1d', '7d', '14d', '30d', 'never']

function RuleDialog({ rule, onClose }: { rule: GuardRule | null; onClose: () => void }) {
  const services = useServices()
  const save = useSaveRule()
  const trial = useTrial()
  const [form, setForm] = useState<RuleBody>(bodyOf(rule))
  const [from, setFrom] = useState('24h')
  const [error, setError] = useState('')
  const [field, setField] = useState('')
  const set = (patch: Partial<RuleBody>) => setForm({ ...form, ...patch })
  const watched = (services.data ?? []).filter((s) => s.actor_attr && s.actor_kind === form.kind)

  async function keep(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setField('')
    try {
      await save.mutateAsync({ ...form, ...(rule ? { id: rule.id } : {}) })
      onClose()
    } catch (err) {
      setError(errorText(err))
      setField((err as { fields?: { field: string }[] }).fields?.[0]?.field ?? '')
    }
  }

  async function test() {
    setError('')
    setField('')
    try {
      await trial.mutateAsync({ when: form.when, within: form.within, unless: form.unless, kind: form.kind, services: form.services, from })
    } catch (err) {
      setError(errorText(err))
      setField((err as { fields?: { field: string }[] }).fields?.[0]?.field ?? '')
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[760px]">
        <form onSubmit={keep} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{rule ? <span className="font-mono">{rule.name}</span> : 'New rule'}</DialogTitle>
            <DialogDescription>It judges events accepted from now on. Try it on the stored logs first: nobody is banned by a try.</DialogDescription>
          </DialogHeader>
          {!rule && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-muted-foreground">Start from</span>
              {EXAMPLES.map((x) => (
                <Button key={x.label} type="button" variant="outline" size="xs" onClick={() => set(x.body)}>
                  {x.label}
                </Button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-[1fr_180px] gap-3">
            <Field label="Name" error={field === 'name' ? error : undefined}>
              <Input className="font-mono" value={form.name} onChange={(e) => set({ name: e.target.value })} required placeholder="secret-probing" />
            </Field>
            <Field label="Does">
              <Select value={form.mode} onValueChange={(v) => set({ mode: v })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ban">Bans</SelectItem>
                  <SelectItem value="watch">Watches only</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field
            label="When"
            error={field === 'when' ? error : undefined}
            hint={
              <>
                <code className="font-mono">http.method == POST</code> (case ignored), <code className="font-mono">http.path ~ '*.env*'</code> (<code className="font-mono">*</code> and <code className="font-mono">?</code> are globs), <code className="font-mono">severity &gt;= err</code>, <code className="font-mono">== regex('…')</code>, <code className="font-mono">== cidr('10.0.0.0/8')</code>, <code className="font-mono">in ['a', 'b']</code>, <code className="font-mono">&gt;= 500</code>, <code className="font-mono">exists(x)</code>, and, or, not. Over a window: <code className="font-mono">seen(…)</code>, <code className="font-mono">count(…) &gt; 100</code>, <code className="font-mono">count() &gt; 10k</code>.
              </>
            }
          >
            <Textarea className="min-h-[72px] font-mono text-[12.5px]" value={form.when} onChange={(e) => set({ when: e.target.value })} required spellCheck={false} placeholder="seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')" />
          </Field>
          <div className="grid grid-cols-[180px_1fr] gap-3">
            <Field label="Within" error={field === 'within' ? error : undefined} hint="For seen() and count(): 10m, 1h, 1d.">
              <Input className="font-mono" value={form.within} onChange={(e) => set({ within: e.target.value })} placeholder="1d" />
            </Field>
            <Field label="Unless" error={field === 'unless' ? error : undefined} hint="Events this matches are never counted.">
              <Input className="font-mono text-[12.5px]" value={form.unless} onChange={(e) => set({ unless: e.target.value })} spellCheck={false} placeholder="http.path == '/health'" />
            </Field>
          </div>
          <div className="grid grid-cols-[180px_1fr] gap-3">
            <Field label="Ban ends after" error={field === 'release_after' ? error : undefined} hint="Quiet time after the last strike.">
              <Select value={RELEASES.includes(form.release_after) ? form.release_after : 'custom'} onValueChange={(v) => v !== 'custom' && set({ release_after: v })} disabled={form.mode !== 'ban'}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RELEASES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r === 'never' ? 'never: until released' : r}
                    </SelectItem>
                  ))}
                  {!RELEASES.includes(form.release_after) && <SelectItem value="custom">{form.release_after}</SelectItem>}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Note" hint="What it catches, for whoever reads its strikes.">
              <Input value={form.note} onChange={(e) => set({ note: e.target.value })} />
            </Field>
          </div>
          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-foreground">Services</span>
            {watched.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">No service names an actor attribute yet: set one under Admin, Services.</p>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {watched.map((s) => (
                  <label key={s.id} className="flex h-7 cursor-pointer items-center gap-2 text-[12.5px]">
                    <Checkbox checked={form.services.includes(s.name)} onCheckedChange={() => set({ services: form.services.includes(s.name) ? form.services.filter((x) => x !== s.name) : [...form.services, s.name] })} />
                    <span className="font-mono text-[12px]">{s.name}</span>
                    <span className="font-mono text-[11px] text-faint">{s.actor_attr}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="mt-1 text-[12px] text-muted-foreground">None ticked: every service whose actors are of kind {form.kind}.</p>
          </div>
          <div className="rounded-xs border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-medium text-foreground">Try it on</span>
              <Segments value={from} onChange={setFrom} options={[{ id: '1h', label: 'last hour' }, { id: '24h', label: 'last day' }, { id: '7d', label: 'last week' }]} />
              <Button type="button" variant="outline" size="sm" onClick={test} disabled={trial.isPending || !form.when.trim()}>
                <Flask size={13} /> {trial.isPending ? 'Trying' : 'Try'}
              </Button>
            </div>
            {trial.data && <TrialResult result={trial.data} />}
          </div>
          {error && !field && <p className="text-[12px] text-negative">{error}</p>}
          {error && field && !['name', 'when', 'within', 'unless', 'release_after'].includes(field) && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter className="items-center">
            <label className="mr-auto flex items-center gap-2 text-[12.5px]">
              <Switch checked={form.enabled} onCheckedChange={(on) => set({ enabled: on })} /> On
            </label>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {rule ? 'Save' : 'Keep rule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** What a try found: which actors it would have struck, when, and on which events. */
function TrialResult({ result }: { result: GuardTrial }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="mt-3 space-y-2">
      <p className="font-mono text-[12px] text-muted-foreground">
        {count(result.scanned)} events of {count(result.actors)} actors since {eventTime(result.from)}
        {result.allowed ? ` · ${count(result.allowed)} events of allowed actors left out` : ''}
        {result.partial ? ` · stopped early: ${result.stopped}` : ''}
      </p>
      {result.strikes.length === 0 ? (
        <p className="text-[12.5px] text-foreground">It would have struck nobody.</p>
      ) : (
        <>
          <p className="text-[12.5px] text-foreground">
            It would have struck {count(new Set(result.strikes.map((s) => s.value)).size)} actor{new Set(result.strikes.map((s) => s.value)).size === 1 ? '' : 's'}, {count(result.strikes.length)} time{result.strikes.length === 1 ? '' : 's'}:
          </p>
          <ul className="max-h-[260px] divide-y divide-rule overflow-y-auto rounded-xs border border-border">
            {result.strikes.map((s, i) => (
              <li key={i} className="px-2.5 py-1.5">
                <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(open === i ? null : i)}>
                  <span className="font-mono text-[12.5px] text-foreground">{s.value}</span>
                  <span className="font-mono text-[11.5px] text-faint">{stamp(s.at)}</span>
                  <span className="ml-auto text-[11.5px] text-muted-foreground">{open === i ? 'hide events' : 'events'}</span>
                </button>
                {open === i && <Evidence evidence={s.evidence} className="mt-2" />}
              </li>
            ))}
          </ul>
        </>
      )}
      {result.problems.length > 0 && <p className="text-[12px] text-warning">Some blocks could not be read: {result.problems.join('; ')}</p>}
    </div>
  )
}
