import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Plus, X } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { errorText, fieldOf } from '@/lib/api'
import { count, eventTime, span, stamp } from '@/lib/format'
import { useFields, useRules, useSaveRule, useServices, useTrial, type RuleBody } from '@/lib/queries'
import type { GuardRule, GuardTrial } from '@/lib/types'
import { ConditionEditor } from '@/conditions/ConditionEditor'
import { counts } from '@/conditions/syntax'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EditorPage, Part } from '@/components/kit/EditorPage'
import { Empty, Failure, Field, Loading } from '@/components/kit/frame'
import { ServicePicker, namesOf, picked, servicesOf } from '@/components/kit/ServicePicker'
import { Suggest } from '@/components/kit/Suggest'
import { Examples, TryPanel, onRun } from '@/components/kit/TryPanel'
import { useUnsaved } from '@/components/kit/Unsaved'
import { Segments } from '@/components/kit/table'
import { Evidence } from './GuardActor'

/** Rules worth starting from: each fills the form, to try before it is kept. */
const EXAMPLES: { label: string; what: string; body: Partial<RuleBody> }[] = [
  {
    label: 'Direct IP',
    what: 'Asked for the server by address',
    body: { name: 'direct-ip', when: "http.host == regex('^[0-9]+(\\.[0-9]+){3}(:[0-9]+)?$')", within: '', unless: '', release_after: '30d', note: 'Asked for the server by its address, not its name: only scanners do.' },
  },
  {
    label: 'Secret probing',
    what: 'Tried .env and .git files',
    body: { name: 'secret-probing', when: "seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')", within: '1d', unless: '', release_after: '14d', note: 'Tried both .env and .git files within a day.' },
  },
  {
    label: 'Flood',
    what: 'More than 10k requests a day',
    body: { name: 'flood', when: 'count() > 10000', within: '1d', unless: '', release_after: '1d', note: 'More than 10k requests in a day. Put the office and crawlers on the allow list.' },
  },
]

const LIST = '/guard/rules'
const CRUMBS = [
  { label: 'Guard', to: '/guard/bans' },
  { label: 'Rules', to: LIST },
]

/** One rule (`/guard/rules/:id`) or a new one, on a page of its own. */
export function RuleEditor() {
  const { id } = useParams()
  const rules = useRules()
  if (!id) return <RuleForm key="new" rule={null} />
  if (rules.isLoading) return <Loading what="the rule" className="p-6" />
  if (rules.isError) return <Failure error={rules.error} retry={() => rules.refetch()} className="m-6" />
  const rule = rules.data?.find((r) => r.id === Number(id))
  if (!rule) return <Empty title="There is no such rule" className="m-6">It may have been deleted.</Empty>
  return <RuleForm key={rule.id} rule={rule} />
}

function bodyOf(r: GuardRule | null): RuleBody {
  if (!r) return { name: '', when: '', within: '', unless: '', kind: 'ip', services: [], mode: 'ban', release_after: '7d', enabled: true, note: '' }
  return { name: r.name, when: r.when, within: r.within ? span(r.within) : '', unless: r.unless, kind: r.kind, services: r.services, mode: r.mode, release_after: span(r.release_after), enabled: r.enabled, note: r.note }
}

const WINDOWS = [{ value: '10m' }, { value: '1h' }, { value: '1d' }, { value: '7d' }]
const RELEASES = [{ value: '1h' }, { value: '1d' }, { value: '7d' }, { value: '14d' }, { value: '30d' }, { value: 'never', note: 'until released by hand' }]
// the fields that show their own error
const SHOWN = ['name', 'when', 'within', 'unless', 'release_after']

function RuleForm({ rule }: { rule: GuardRule | null }) {
  const go = useNavigate()
  const services = useServices()
  const save = useSaveRule()
  const trial = useTrial()
  const [start] = useState(() => bodyOf(rule))
  const [form, setForm] = useState(start)
  const [scope, setScope] = useState(() => servicesOf(start.services))
  const [whenDone, setWhenDone] = useState(true)
  const [unlessDone, setUnlessDone] = useState(true)
  const [excepting, setExcepting] = useState(!!start.unless)
  const [from, setFrom] = useState('24h')
  const [tried, setTried] = useState('')
  const [error, setError] = useState<{ field: string; text: string } | null>(null)

  const set = (patch: Partial<RuleBody>) => setForm((f) => ({ ...f, ...patch }))
  const windowed = counts(form.when)
  const body: RuleBody = { ...form, within: windowed ? form.within : '', services: namesOf(scope) }
  const fields = useFields(body.services)
  const { ask, free } = useUnsaved(JSON.stringify({ ...form, services: scope }) !== JSON.stringify({ ...start, services: servicesOf(start.services) }))

  const kinds = [...new Set(['ip', form.kind, ...(services.data ?? []).filter((s) => s.actor_attr).map((s) => s.actor_kind)])]
  const watched = (services.data ?? []).some((s) => s.actor_attr && s.actor_kind === form.kind)
  const sound = !!form.when.trim() && whenDone && unlessDone && picked(scope)
  const question = JSON.stringify([body.when, body.within, body.unless, body.kind, body.services, from])
  const at = (field: string) => (error?.field === field ? error.text : undefined)
  const fail = (e: unknown) => setError({ field: fieldOf(e), text: errorText(e) })

  async function keep() {
    setError(null)
    try {
      await save.mutateAsync({ ...body, ...(rule ? { id: rule.id } : {}) })
      free()
      toast.success(`Rule ${body.name} saved`)
      go(LIST)
    } catch (e) {
      fail(e)
    }
  }

  async function test() {
    if (!sound || trial.isPending) return
    setError(null)
    setTried(question)
    try {
      await trial.mutateAsync({ when: body.when, within: body.within, unless: body.unless, kind: body.kind, services: body.services, from })
    } catch (e) {
      fail(e)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onRun(test)}>
      <EditorPage
        crumbs={CRUMBS}
        title={rule ? <span className="font-mono">{rule.name}</span> : 'New rule'}
        back={LIST}
        save={rule ? 'Save' : 'Create rule'}
        ready={sound && !!form.name.trim()}
        busy={save.isPending}
        error={error && !SHOWN.includes(error.field) ? error.text : undefined}
        failure={error}
        onSave={keep}
        side={
          <TryPanel from={from} onFrom={setFrom} onTry={test} pending={trial.isPending} ready={sound} stale={tried !== question} idle="See which actors this rule would have struck, and on which events. Nobody is banned by a try.">
            {trial.data && <TrialResult result={trial.data} />}
          </TryPanel>
        }
      >
        {!rule && (
          <Examples
            items={EXAMPLES}
            onPick={(x) => {
              set(x)
              setWhenDone(true)
              setUnlessDone(true)
              setExcepting(false)
            }}
          />
        )}
        <Part title="Condition" help="What an actor does to be struck. It is judged on events that arrive from now on.">
          <ConditionEditor
            label="When"
            windows
            fields={fields.data ?? []}
            value={form.when}
            error={at('when')}
            placeholder="seen(http.path ~ '*.env*') and seen(http.path ~ '*.git*')"
            onChange={(when, done) => {
              set({ when, ...(counts(when) && !form.within ? { within: '1d' } : {}) })
              setWhenDone(done)
            }}
          />
          {windowed && (
            <Field label="Within" error={at('within')} hint="How far back events count, like 10m, 1h or 1d." className="max-w-[240px]">
              <Suggest value={form.within} onChange={(within) => set({ within })} items={WINDOWS} />
            </Field>
          )}
          {excepting ? (
            <div className="relative border-l border-border pl-4">
              <ConditionEditor
                label="Unless"
                fields={fields.data ?? []}
                value={form.unless}
                error={at('unless')}
                placeholder="http.path == '/health'"
                onChange={(unless, done) => {
                  set({ unless })
                  setUnlessDone(done)
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="mt-1 text-muted-foreground"
                onClick={() => {
                  set({ unless: '' })
                  setUnlessDone(true)
                  setExcepting(false)
                }}
              >
                <X size={11} /> Remove exception
              </Button>
            </div>
          ) : (
            <Button type="button" variant="ghost" size="xs" className="text-muted-foreground" onClick={() => setExcepting(true)}>
              <Plus size={11} /> Add an exception
            </Button>
          )}
        </Part>
        <Part title="Action">
          <div className="flex flex-wrap items-center gap-2.5">
            <Segments
              value={form.mode}
              onChange={(mode) => set({ mode })}
              options={[
                { id: 'ban', label: 'Ban' },
                { id: 'watch', label: 'Watch only' },
              ]}
            />
            <span className="text-[12px] text-muted-foreground">{form.mode === 'ban' ? 'Puts the actor in the blocklist.' : 'Records its strikes and bans nobody. Good for a few days before you trust a rule.'}</span>
          </div>
          {form.mode === 'ban' && (
            <Field label="Ends after" error={at('release_after')} hint="Quiet time since the last strike, or never." className="max-w-[240px]">
              <Suggest value={form.release_after} onChange={(release_after) => set({ release_after })} items={RELEASES} />
            </Field>
          )}
        </Part>
        <Part title="Applies to">
          {kinds.length > 1 && (
            <Field label="Kind of actor" className="max-w-[240px]">
              <Select
                value={form.kind}
                onValueChange={(kind) => {
                  set({ kind })
                  setScope(null)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kinds.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <ServicePicker value={scope} onChange={setScope} only={(s) => !!s.actor_attr && s.actor_kind === form.kind} note={(s) => s.actor_attr} every={`Every service whose actors are of kind ${form.kind}, those that come later too.`} />
          {services.data && !watched && <p className="text-[12px] text-warning">No service has Guard on for this kind of actor yet, so this rule sees no events. Turn it on in the settings of a service, under Admin.</p>}
        </Part>
        <Part title="Details">
          <Field label="Name" error={at('name')} className="max-w-[360px]">
            <Input className="font-mono" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="secret-probing" />
          </Field>
          <Field label="Note" hint="What it catches, for whoever reads its strikes.">
            <Input value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
          <label className="flex w-fit items-center gap-2 text-[12.5px]">
            <Switch checked={form.enabled} onCheckedChange={(enabled) => set({ enabled })} /> {form.enabled ? 'On' : 'Off: it strikes nobody'}
          </label>
        </Part>
      </EditorPage>
      {ask}
    </div>
  )
}

/** What a try found: which actors it would have struck, when, and on which events. */
function TrialResult({ result }: { result: GuardTrial }) {
  const [open, setOpen] = useState<number | null>(null)
  const actors = new Set(result.strikes.map((s) => s.value)).size
  return (
    <div className="space-y-2">
      <p className="text-[14px] font-medium text-foreground">
        {actors === 0 ? 'It would have struck nobody' : `It would have struck ${count(actors)} actor${actors === 1 ? '' : 's'}, ${count(result.strikes.length)} time${result.strikes.length === 1 ? '' : 's'}`}
      </p>
      <p className="font-mono text-[11.5px] text-muted-foreground">
        {count(result.scanned)} events of {count(result.actors)} actors since {eventTime(result.from)}
        {result.allowed ? ` · ${count(result.allowed)} events of allowed actors left out` : ''}
      </p>
      {result.partial && <p className="text-[12px] text-warning">Stopped early: {result.stopped}</p>}
      {result.strikes.length > 0 && (
        <ul className="divide-y divide-rule rounded-xs border border-border bg-background">
          {result.strikes.map((s, i) => (
            <li key={i} className="px-2.5 py-1.5">
              <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                <span className="truncate font-mono text-[12.5px] text-foreground">{s.value}</span>
                <span className="flex-none font-mono text-[11.5px] text-faint">{stamp(s.at)}</span>
                <span className="ml-auto flex-none text-[11.5px] text-muted-foreground">{open === i ? 'hide events' : 'events'}</span>
              </button>
              {open === i && <Evidence evidence={s.evidence} className="mt-2" />}
            </li>
          ))}
        </ul>
      )}
      {result.problems.length > 0 && <p className="text-[12px] text-warning">Some blocks could not be read: {result.problems.join('; ')}</p>}
    </div>
  )
}
