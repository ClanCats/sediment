import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { CaretRight } from '@phosphor-icons/react'
import { errorText, fieldOf } from '@/lib/api'
import { count, eventTime } from '@/lib/format'
import { useFields, useMetric, useMetricTrial, useSaveMetric, type MetricBody } from '@/lib/queries'
import type { Metric, MetricTrial } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ConditionEditor } from '@/conditions/ConditionEditor'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { EditorPage, Part } from '@/components/kit/EditorPage'
import { Failure, Field, Loading } from '@/components/kit/frame'
import { ServicePicker, namesOf, picked, servicesOf } from '@/components/kit/ServicePicker'
import { Examples, TryPanel, onRun } from '@/components/kit/TryPanel'
import { useUnsaved } from '@/components/kit/Unsaved'

/** Conditions worth starting from: each fills the form, to try before it is kept. */
const EXAMPLES: { label: string; what: string; body: Partial<MetricBody> }[] = [
  { label: 'Errors', what: 'Everything at error or worse', body: { name: 'errors', title: 'Errors and worse', when: 'severity >= err' } },
  { label: 'Logins', what: 'Sessions created', body: { name: 'session_creation', title: 'Sessions created', when: "http.method == POST and http.path ~ '*/v1/auth/sessions'" } },
  { label: 'Server errors', what: 'Answers with a 5xx status', body: { name: 'http_5xx', title: 'Answers with a 5xx status', when: 'http.status >= 500' } },
]

/** One metric (`/metrics/:id/edit`) or a new one, on a page of its own. */
export function MetricEditor() {
  const { id } = useParams()
  return id ? <Existing key={id} id={Number(id)} /> : <MetricForm metric={null} />
}

function Existing({ id }: { id: number }) {
  const metric = useMetric(id)
  if (metric.data) return <MetricForm metric={metric.data} />
  if (metric.isError) return <Failure error={metric.error} retry={() => metric.refetch()} className="m-6" />
  return <Loading what="the metric" className="p-6" />
}

function bodyOf(m: Metric | null): MetricBody {
  if (!m) return { name: '', title: '', when: '', services: [], enabled: true, keep_hits: true, window_mins: 15, sensitivity: 4, min_delta: 5, backfill_days: 28, note: '' }
  return { name: m.name, title: m.title, when: m.when, services: m.services, enabled: m.enabled, keep_hits: m.keep_hits, window_mins: m.window_mins, sensitivity: m.sensitivity, min_delta: m.min_delta, backfill_days: m.backfill_days, note: m.note }
}

// the fields that show their own error
const SHOWN = ['name', 'when', 'window_mins', 'sensitivity', 'min_delta', 'backfill_days']

function MetricForm({ metric }: { metric: Metric | null }) {
  const go = useNavigate()
  const save = useSaveMetric()
  const trial = useMetricTrial()
  const [start] = useState(() => bodyOf(metric))
  const [form, setForm] = useState(start)
  const [scope, setScope] = useState(() => servicesOf(start.services))
  const [whenDone, setWhenDone] = useState(true)
  const [more, setMore] = useState(false)
  const [from, setFrom] = useState('1h')
  const [tried, setTried] = useState('')
  const [error, setError] = useState<{ field: string; text: string } | null>(null)

  const set = (patch: Partial<MetricBody>) => setForm((f) => ({ ...f, ...patch }))
  const body: MetricBody = { ...form, services: namesOf(scope) }
  const fields = useFields(body.services)
  const { ask, free } = useUnsaved(JSON.stringify({ ...form, services: scope }) !== JSON.stringify({ ...start, services: servicesOf(start.services) }))
  const back = metric ? `/metrics/${metric.id}` : '/metrics'

  const sound = !!form.when.trim() && whenDone && picked(scope)
  const recount = metric && (body.when !== start.when || [...body.services].sort().join() !== [...start.services].sort().join())
  const question = JSON.stringify([body.when, body.services, from])
  const at = (field: string) => (error?.field === field ? error.text : undefined)
  const fail = (e: unknown) => {
    setError({ field: fieldOf(e), text: errorText(e) })
    if (fieldOf(e) === 'backfill_days') setMore(true)
  }

  async function keep() {
    setError(null)
    try {
      const kept = await save.mutateAsync({ ...body, ...(metric ? { id: metric.id } : {}) })
      free()
      go(`/metrics/${kept.id}`)
    } catch (e) {
      fail(e)
    }
  }

  async function test() {
    if (!sound || trial.isPending) return
    setError(null)
    setTried(question)
    try {
      await trial.mutateAsync({ when: body.when, services: body.services, from })
    } catch (e) {
      fail(e)
    }
  }

  const number = (field: 'window_mins' | 'sensitivity' | 'min_delta' | 'backfill_days', label: string, limits: { min: number; max?: number; step?: number }) => (
    <Input className="inline-flex w-[72px] font-mono" type="number" aria-label={label} aria-invalid={!!at(field)} {...limits} value={form[field]} onChange={(e) => set({ [field]: Number(e.target.value) })} />
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onRun(test)}>
      <EditorPage
        crumbs={[{ label: 'Metrics', to: '/metrics' }, ...(metric ? [{ label: <span className="font-mono">{metric.name}</span>, to: back }] : [])]}
        title={metric ? 'Edit' : 'New metric'}
        back={back}
        save={metric ? 'Save' : 'Create metric'}
        ready={sound && !!form.name.trim()}
        busy={save.isPending}
        error={error && !SHOWN.includes(error.field) ? error.text : undefined}
        failure={error}
        onSave={keep}
        side={
          <TryPanel from={from} onFrom={setFrom} onTry={test} pending={trial.isPending} ready={sound} stale={tried !== question} idle="See how many stored events the condition matches, and the newest of them. Nothing is kept.">
            {trial.data && <Trial result={trial.data} />}
          </TryPanel>
        }
      >
        {!metric && (
          <Examples
            items={EXAMPLES}
            onPick={(x) => {
              set(x)
              setWhenDone(true)
            }}
          />
        )}
        <Part title="Condition" help="Each event that fits is counted once.">
          <ConditionEditor
            label="Counts events where"
            fields={fields.data ?? []}
            value={form.when}
            error={at('when')}
            placeholder="http.method == POST and http.path ~ '*/v1/auth/sessions'"
            onChange={(when, done) => {
              set({ when })
              setWhenDone(done)
            }}
          />
          {recount && <p className="text-[12px] text-warning">Saving starts its counts again: it counts the stored logs of the last {form.backfill_days} days anew, and learns its rate again.</p>}
        </Part>
        <Part title="Services">
          <ServicePicker value={scope} onChange={setScope} every="Every service, those that come later too." />
        </Part>
        <Part title="Details">
          <div className="grid gap-3 sm:grid-cols-[240px_1fr]">
            <Field label="Name" error={at('name')} hint="a-z, 0-9, '.', '_' and '-'">
              <Input className="font-mono" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="session_creation" />
            </Field>
            <Field label="Title" hint="How people read it.">
              <Input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Sessions created" />
            </Field>
          </div>
          <Field label="Note">
            <Input value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
          <label className="flex w-fit items-center gap-2 text-[12.5px]">
            <Switch checked={form.enabled} onCheckedChange={(enabled) => set({ enabled })} /> {form.enabled ? 'On' : 'Off: it counts nothing new'}
          </label>
        </Part>
        <Part title="When is it unusual" help="After a week it knows what to expect at each hour of the week.">
          <p className="max-w-[600px] text-[12.5px] leading-9 text-foreground">
            Judge the last {number('window_mins', 'Minutes judged', { min: 1, max: 1440 })} minutes. They are unusual when more than {number('sensitivity', 'Deviations', { min: 1, max: 50, step: 0.5 })} deviations and at least {number('min_delta', 'Events off', { min: 0 })} events away from what was expected.
          </p>
          {['window_mins', 'sensitivity', 'min_delta'].map((f) => at(f) && <p key={f} role="alert" className="text-[12px] text-negative">{at(f)}</p>)}
        </Part>
        <section className="py-6">
          <button type="button" className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground" aria-expanded={more} onClick={() => setMore(!more)}>
            <CaretRight size={11} className={cn('text-faint transition-transform', more && 'rotate-90')} /> Advanced
          </button>
          {more && (
            <div className="mt-3 space-y-4">
              <Field label="Counts back" error={at('backfill_days')} hint="Days of stored logs it counts when it starts.">
                {number('backfill_days', 'Days counted back', { min: 0, max: 400 })}
              </Field>
              <label className="flex w-fit items-center gap-2 text-[12.5px]">
                <Switch checked={form.keep_hits} onCheckedChange={(keep_hits) => set({ keep_hits })} /> Remember which events it counted, to list them
              </label>
            </div>
          )}
        </section>
      </EditorPage>
      {ask}
    </div>
  )
}

/** What a try found: how many it matched of how many it read, and the newest it matched. */
function Trial({ result }: { result: MetricTrial }) {
  return (
    <div className="space-y-2">
      <p className="text-[14px] font-medium text-foreground">{result.matched === 0 ? 'Nothing matched' : `${count(result.matched)} event${result.matched === 1 ? '' : 's'} matched`}</p>
      <p className="font-mono text-[11.5px] text-muted-foreground">
        of {count(result.scanned)} since {eventTime(result.from)}
      </p>
      {result.partial && <p className="text-[12px] text-warning">Stopped early: {result.stopped}</p>}
      {result.samples.length > 0 && (
        <ul className="divide-y divide-rule rounded-xs border border-border bg-background font-mono text-[12px]">
          {result.samples.map((e) => (
            <li key={`${e.service}:${e.seq}`} className="px-2.5 py-1.5">
              <span className="block truncate text-foreground" title={e.message}>
                {e.message}
              </span>
              <span className="block truncate text-[11px] text-faint">
                {eventTime(e.t)} · {e.service}
              </span>
            </li>
          ))}
        </ul>
      )}
      {result.problems.length > 0 && <p className="text-[12px] text-warning">Some blocks could not be read: {result.problems.join('; ')}</p>}
    </div>
  )
}
