import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Brain, Flask, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { errorText } from '@/lib/api'
import { EMPTY, localInput, writeFilters } from '@/lib/filters'
import { count, eventTime, stamp } from '@/lib/format'
import { useMe } from '@/lib/me'
import { arrive, useNewIds } from '@/lib/motion'
import { usePresence } from '@/lib/presence'
import { useDeleteMetric, useEpisodes, useMetric, useMetricEvents, useMetrics, useMetricTrial, useSaveMetric, useSeries, useServices, useTrain, type MetricBody } from '@/lib/queries'
import type { LogEvent, Metric, MetricState, MetricTrial, Resolution } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Empty, Failure, Field, LineTabs, Loading, Page, Toolbar } from '@/components/kit/frame'
import { EventList } from '@/explore/EventList'
import { EventDetail } from '@/explore/EventDetail'
import { MetricChart } from '@/metrics/MetricChart'
import { Sparkline } from '@/metrics/Sparkline'
import { SPANS, amount, bucketLabel, change, windowOf } from '@/metrics/chart'
import { Segments, Tag, head, th } from './Guard'

/** Metrics: the list, or one metric (`/metrics/:id`) over time with the events it matched. */
export function Metrics() {
  const { id } = useParams()
  if (id) return <MetricView id={Number(id)} />
  return <MetricList />
}

const STATE: Record<MetricState, { label: string; tone: 'negative' | 'warning' | 'positive' | 'neutral' | 'signal' }> = {
  normal: { label: 'normal', tone: 'positive' },
  abnormal: { label: 'unusual', tone: 'warning' },
  learning: { label: 'learning', tone: 'neutral' },
  catching_up: { label: 'catching up', tone: 'signal' },
  disabled: { label: 'off', tone: 'neutral' },
}

function StateTag({ state }: { state: MetricState }) {
  const s = STATE[state] ?? STATE.learning
  return <Tag tone={s.tone}>{s.label}</Tag>
}

/** How a metric stands now, in words: `64 in 15m · 16 expected · +300%`. */
function nowText(m: Metric): string {
  const n = m.now
  if (!n || (m.state !== 'normal' && m.state !== 'abnormal')) return n?.at ? `${count(n.actual)} in ${n.window_mins}m` : '–'
  return `${count(n.actual)} in ${n.window_mins}m · ${amount(n.expected)} expected · ${change(n.ratio)}`
}

function MetricList() {
  const metrics = useMetrics()
  const fresh = useNewIds(metrics.data)
  const me = useMe()
  const admin = me.role === 'admin'
  const [editing, setEditing] = useState(false)
  const go = useNavigate()
  const odd = (metrics.data ?? []).filter((m) => m.state === 'abnormal').length
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Metrics" lead={metrics.data?.length ? <span className="font-mono text-[11.5px] text-faint">{count(metrics.data.length)} metrics{odd ? ` · ${odd} unusual now` : ''}</span> : null}>
        {admin && (
          <Button size="sm" onClick={() => setEditing(true)}>
            <Plus size={13} /> New metric
          </Button>
        )}
      </Toolbar>
      <Page>
        {metrics.isLoading && <Loading what="metrics" />}
        {metrics.isError && <Failure error={metrics.error} retry={() => metrics.refetch()} />}
        {metrics.data?.length === 0 && (
          <Empty title="No metrics yet" action={admin ? <Button size="sm" onClick={() => setEditing(true)}><Plus size={13} /> New metric</Button> : undefined}>
            A metric counts the events a condition matches, like every error or every login, per minute, hour and day. After a week it knows what rate to expect at each hour of the week and says when the rate is off.
          </Empty>
        )}
        {!!metrics.data?.length && (
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className={head}>
                <th className={th}>Metric</th>
                <th className={th}>State</th>
                <th className={th}>Now</th>
                <th className={th}>Last 24 hours</th>
                <th className={th}>Counts</th>
              </tr>
            </thead>
            <tbody>
              {metrics.data.map((m, i) => (
                <tr key={m.id} {...arrive(i, fresh.has(m.id), 'cursor-pointer border-b border-rule align-middle hover:bg-accent/50')} onClick={() => go(`/metrics/${m.id}`)}>
                  <td className="py-2 pr-4">
                    <div className="font-mono text-[12.5px] text-foreground">{m.name}</div>
                    {m.title && <div className="text-[12px] text-muted-foreground">{m.title}</div>}
                  </td>
                  <td className="py-2 pr-4">
                    <StateTag state={m.state} />
                  </td>
                  <td className="py-2 pr-4 font-mono text-[12px] text-muted-foreground tabular-nums">{nowText(m)}</td>
                  <td className="py-2 pr-4">
                    <RowSpark id={m.id} minDelta={m.min_delta} />
                  </td>
                  <td className="max-w-[380px] py-2 pr-4">
                    <code className="block truncate font-mono text-[12px] text-muted-foreground" title={m.when}>
                      {m.when}
                    </code>
                    <span className="font-mono text-[11px] text-faint">{m.services.length ? m.services.join(', ') : 'every service'}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Page>
      {editing && <MetricDialog metric={null} onClose={() => setEditing(false)} />}
    </div>
  )
}

function RowSpark({ id, minDelta }: { id: number; minDelta: number }) {
  const s = useSeries(id, 'hour', '24h')
  return <Sparkline buckets={s.data?.buckets ?? []} minDelta={minDelta} />
}

const RES: { id: Resolution; label: string }[] = [
  { id: 'minute', label: 'Minutes' },
  { id: 'hour', label: 'Hours' },
  { id: 'day', label: 'Days' },
]

function MetricView({ id }: { id: number }) {
  const metric = useMetric(id)
  const me = useMe()
  const admin = me.role === 'admin'
  const go = useNavigate()
  const [res, setRes] = useState<Resolution>('hour')
  const [span, setSpan] = useState('7d')
  const [picked, setPicked] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const series = useSeries(id, res, span)
  const train = useTrain()
  const remove = useDeleteMetric()
  const episodes = useEpisodes(id)
  const m = metric.data

  const pickedBucket = picked !== null ? series.data?.buckets[picked] : undefined
  const win = useMemo(() => {
    if (pickedBucket && series.data) return windowOf(pickedBucket.t, series.data.step)
    if (series.data) return { from: new Date(series.data.from * 1000).toISOString(), to: new Date(series.data.to * 1000).toISOString() }
    return { from: span, to: '' }
  }, [pickedBucket, series.data, span])

  const changeRes = (r: Resolution) => {
    setRes(r)
    setSpan(SPANS[r][1].id)
    setPicked(null)
  }

  async function learn() {
    try {
      const t = await train.mutateAsync(id)
      toast(`Learned from ${count(t.hours)} hours · off by ${amount(t.mae)} an hour on hours it did not see`)
      void series.refetch()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  if (metric.isLoading) return <Loading what="metric" className="p-6" />
  if (metric.isError || !m) return <Failure error={metric.error} retry={() => metric.refetch()} className="m-6" />
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Toolbar crumbs={[{ label: 'Metrics', to: '/metrics' }]} title={<span className="font-mono">{m.name}</span>} lead={<StateTag state={m.state} />}>
        {admin && (
          <>
            <Button variant="ghost" size="sm" onClick={learn} disabled={train.isPending}>
              <Brain size={13} /> {train.isPending ? 'Learning' : 'Learn now'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilSimple size={13} /> Edit
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${m.name}`} onClick={() => setDeleting(true)}>
              <Trash size={13} />
            </Button>
          </>
        )}
      </Toolbar>
      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
        <Page className="min-w-0 space-y-5">
          <Summary metric={m} />
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <LineTabs tabs={RES} value={res} onChange={changeRes} className="border-b-0" />
              <Segments value={span} onChange={(v) => { setSpan(v); setPicked(null) }} options={SPANS[res]} />
            </div>
            {series.isError && <Failure error={series.error} retry={() => series.refetch()} />}
            {series.data ? <MetricChart series={series.data} minDelta={m.min_delta} picked={picked} onPick={setPicked} /> : series.isLoading ? <Loading what="counts" /> : null}
          </section>
          {!!episodes.data?.length && <Episodes metric={m} />}
          <section>
            <div className="mb-2 flex items-center gap-3">
              <h2 className="text-[13px] font-semibold text-foreground">Matched events</h2>
              <span className="font-mono text-[11.5px] text-faint">{pickedBucket && series.data ? bucketLabel(pickedBucket.t, series.data.res) : 'the whole chart, newest first'}</span>
              {picked !== null && (
                <Button variant="ghost" size="xs" onClick={() => setPicked(null)}>
                  show all
                </Button>
              )}
            </div>
            {m.keep_hits ? (
              <Matched id={id} from={win.from} to={win.to} onExplore={(e) => go(`/explore?${writeFilters({ ...EMPTY, services: [e.service], range: 'custom', from: localInput(Math.floor(e.t_ns / 1e6) - 60_000), to: localInput(Math.floor(e.t_ns / 1e6) + 61_000) })}`)} />
            ) : (
              <p className="text-[12.5px] text-muted-foreground">This metric keeps only its counts, not which events they were.</p>
            )}
          </section>
        </Page>
      </div>
      {editing && <MetricDialog metric={m} onClose={() => setEditing(false)} />}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {m.name}?</AlertDialogTitle>
            <AlertDialogDescription>Its counts, the events it pointed to, the rate it learned and its episodes go with it. The events themselves stay in the logs. Turning it off keeps it instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => remove.mutate(m.id, { onSuccess: () => go('/metrics') })}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** The headline: what it counted over its window against what it expected, then what it counts. */
function Summary({ metric: m }: { metric: Metric }) {
  const judged = m.state === 'normal' || m.state === 'abnormal'
  return (
    <section className="grid grid-cols-[auto_1fr] items-start gap-x-8 gap-y-1 max-md:grid-cols-1">
      <div>
        <div className="font-mono text-[10.5px] tracking-wider text-faint uppercase">Last {m.now?.window_mins || m.window_mins} minutes</div>
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[28px] font-semibold tabular-nums text-foreground">{m.now?.at ? count(m.now.actual) : '–'}</span>
          {judged && (
            <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
              {amount(m.now.expected)} expected · <span className="text-foreground">{change(m.now.ratio)}</span> · z {m.now.z.toFixed(1)}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          {m.state === 'learning' && 'It learns what to expect once it counted a week of hours.'}
          {m.state === 'catching_up' && 'It is still counting the events already stored.'}
          {m.state === 'disabled' && 'It is off: it counts nothing new.'}
          {m.state === 'normal' && 'Within what it expects at this hour of the week.'}
          {m.state === 'abnormal' && `More than ${m.sensitivity} deviations from what it expects at this hour of the week.`}
        </p>
      </div>
      <div className="min-w-0 space-y-1">
        {m.title && <div className="text-[13px] text-foreground">{m.title}</div>}
        <code className="block font-mono text-[12px] break-words text-muted-foreground">{m.when}</code>
        <div className="font-mono text-[11.5px] text-faint">
          {m.services.length ? m.services.join(', ') : 'every service'}
          {m.trained_at ? ` · rate learned ${stamp(Math.floor(m.trained_at / 1000))}` : ''}
        </div>
        {m.note && <p className="text-[12px] text-muted-foreground">{m.note}</p>}
      </div>
    </section>
  )
}

function Episodes({ metric: m }: { metric: Metric }) {
  const episodes = useEpisodes(m.id)
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-semibold text-foreground">Unusual stretches</h2>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className={head}>
            <th className={th}>From</th>
            <th className={th}>Until</th>
            <th className={th}>Way</th>
            <th className={th}>At its peak</th>
          </tr>
        </thead>
        <tbody>
          {(episodes.data ?? []).slice(0, 20).map((e) => (
            <tr key={e.id} className="border-b border-rule">
              <td className="py-1.5 pr-4 font-mono text-[12px]">{stamp(e.started_at)}</td>
              <td className="py-1.5 pr-4 font-mono text-[12px] text-muted-foreground">{e.ended_at ? stamp(e.ended_at) : <Tag tone="warning">still on</Tag>}</td>
              <td className="py-1.5 pr-4 font-mono text-[12px]">{e.direction === 'up' ? 'more' : 'fewer'}</td>
              <td className="py-1.5 pr-4 font-mono text-[12px] text-muted-foreground tabular-nums">
                {count(e.actual)} where {amount(e.expected)} expected · {change(e.peak_ratio)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** The events a metric matched in a window, as Explore lists them; an event opens beside them. */
function Matched({ id, from, to, onExplore }: { id: number; from: string; to: string; onExplore: (e: LogEvent) => void }) {
  const pages = useMetricEvents(id, from, to)
  const events = useMemo(() => pages.data?.pages.flatMap((p) => p.data) ?? [], [pages.data])
  const [picked, setPicked] = useState<LogEvent | null>(null)
  const detail = usePresence(picked, 120)
  const box = useRef<HTMLDivElement>(null)
  const more = () => {
    if (pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage()
  }
  if (pages.isLoading) return <Loading what="events" />
  if (pages.isError) return <Failure error={pages.error} retry={() => pages.refetch()} />
  if (events.length === 0) return <p className="text-[12.5px] text-muted-foreground">Nothing matched in this window.</p>
  return (
    <div className="flex h-[420px] min-h-0 min-w-0 overflow-hidden rounded-xs border border-border">
      <div className="relative flex min-w-0 flex-1 flex-col">
        <EventList events={events} selected={picked?.seq ?? null} onSelect={setPicked} onEnd={more} boxRef={box} footer={pages.isFetchingNextPage ? <Loading what="more" className="px-4" /> : null} />
      </div>
      {detail.shown && <EventDetail event={detail.shown} leaving={detail.leaving} onClose={() => setPicked(null)} onTrace={onExplore} onContext={onExplore} onAttr={() => {}} onHost={() => {}} />}
    </div>
  )
}

/** Conditions worth starting from: each fills the form, to try before it is kept. */
const EXAMPLES: { label: string; body: Partial<MetricBody> }[] = [
  { label: 'Errors', body: { name: 'errors', title: 'Errors and worse', when: 'severity >= err' } },
  { label: 'Logins', body: { name: 'session_creation', title: 'Sessions created', when: "http.method == POST and http.path ~ '*/v1/auth/sessions'" } },
  { label: 'Server errors', body: { name: 'http_5xx', title: 'Answers with a 5xx status', when: 'http.status >= 500' } },
]

function bodyOf(m: Metric | null): MetricBody {
  if (!m) return { name: '', title: '', when: '', services: [], enabled: true, keep_hits: true, window_mins: 15, sensitivity: 4, min_delta: 5, backfill_days: 28, note: '' }
  return { name: m.name, title: m.title, when: m.when, services: m.services, enabled: m.enabled, keep_hits: m.keep_hits, window_mins: m.window_mins, sensitivity: m.sensitivity, min_delta: m.min_delta, backfill_days: m.backfill_days, note: m.note }
}

function MetricDialog({ metric, onClose }: { metric: Metric | null; onClose: () => void }) {
  const services = useServices()
  const save = useSaveMetric()
  const trial = useMetricTrial()
  const go = useNavigate()
  const [form, setForm] = useState<MetricBody>(bodyOf(metric))
  const [from, setFrom] = useState('1h')
  const [error, setError] = useState('')
  const [field, setField] = useState('')
  const set = (patch: Partial<MetricBody>) => setForm({ ...form, ...patch })
  const recount = metric && (form.when !== metric.when || form.services.join() !== metric.services.join())

  const fail = (err: unknown) => {
    setError(errorText(err))
    setField((err as { fields?: { field: string }[] }).fields?.[0]?.field ?? '')
  }

  async function keep(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setField('')
    try {
      const kept = await save.mutateAsync({ ...form, ...(metric ? { id: metric.id } : {}) })
      onClose()
      if (!metric) go(`/metrics/${kept.id}`)
    } catch (err) {
      fail(err)
    }
  }

  async function test() {
    setError('')
    setField('')
    try {
      await trial.mutateAsync({ when: form.when, services: form.services, from })
    } catch (err) {
      fail(err)
    }
  }

  const num = (v: string) => (v === '' ? 0 : Number(v))
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[760px]">
        <form onSubmit={keep} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{metric ? <span className="font-mono">{metric.name}</span> : 'New metric'}</DialogTitle>
            <DialogDescription>It counts the stored events of its last {form.backfill_days} days first, then each event as it arrives. Try the condition on the stored logs before you keep it.</DialogDescription>
          </DialogHeader>
          {!metric && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-muted-foreground">Start from</span>
              {EXAMPLES.map((x) => (
                <Button key={x.label} type="button" variant="outline" size="xs" onClick={() => set(x.body)}>
                  {x.label}
                </Button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-[220px_1fr] gap-3">
            <Field label="Name" error={field === 'name' ? error : undefined}>
              <Input className="font-mono" value={form.name} onChange={(e) => set({ name: e.target.value })} required placeholder="session_creation" />
            </Field>
            <Field label="Title">
              <Input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Sessions created" />
            </Field>
          </div>
          <Field
            label="Counts events where"
            error={field === 'when' ? error : undefined}
            hint={
              <>
                <code className="font-mono">severity &gt;= err</code>, <code className="font-mono">http.method == POST</code> (exact, case ignored), <code className="font-mono">http.path ~ '*/sessions'</code> (<code className="font-mono">*</code> and <code className="font-mono">?</code> are globs), <code className="font-mono">http.status &gt;= 500</code>, <code className="font-mono">== regex('…')</code>, <code className="font-mono">in ['a', 'b']</code>, <code className="font-mono">exists(x)</code>, and, or, not. One event at a time.
              </>
            }
          >
            <Textarea className="min-h-[64px] font-mono text-[12.5px]" value={form.when} onChange={(e) => set({ when: e.target.value })} required spellCheck={false} placeholder="http.method == POST and http.path ~ '*/v1/auth/sessions'" />
          </Field>
          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-foreground">Services</span>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {(services.data ?? []).map((s) => (
                <label key={s.id} className="flex h-7 cursor-pointer items-center gap-2 text-[12.5px]">
                  <Checkbox checked={form.services.includes(s.name)} onCheckedChange={() => set({ services: form.services.includes(s.name) ? form.services.filter((x) => x !== s.name) : [...form.services, s.name] })} />
                  <span className="font-mono text-[12px]">{s.name}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">None ticked: every service, those that come later too.</p>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <Field label="Judged over" error={field === 'window_mins' ? error : undefined} hint="Minutes">
              <Input className="font-mono" type="number" min={1} max={1440} value={form.window_mins} onChange={(e) => set({ window_mins: num(e.target.value) })} />
            </Field>
            <Field label="Unusual past" error={field === 'sensitivity' ? error : undefined} hint="Deviations">
              <Input className="font-mono" type="number" min={1} max={50} step={0.5} value={form.sensitivity} onChange={(e) => set({ sensitivity: num(e.target.value) })} />
            </Field>
            <Field label="And at least" error={field === 'min_delta' ? error : undefined} hint="Events off">
              <Input className="font-mono" type="number" min={0} value={form.min_delta} onChange={(e) => set({ min_delta: num(e.target.value) })} />
            </Field>
            <Field label="Counts back" error={field === 'backfill_days' ? error : undefined} hint="Days of stored logs">
              <Input className="font-mono" type="number" min={0} max={400} value={form.backfill_days} onChange={(e) => set({ backfill_days: num(e.target.value) })} />
            </Field>
          </div>
          <Field label="Note">
            <Input value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
          <div className="rounded-xs border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-medium text-foreground">Try it on</span>
              <Segments value={from} onChange={setFrom} options={[{ id: '1h', label: 'last hour' }, { id: '24h', label: 'last day' }, { id: '7d', label: 'last week' }]} />
              <Button type="button" variant="outline" size="sm" onClick={test} disabled={trial.isPending || !form.when.trim()}>
                <Flask size={13} /> {trial.isPending ? 'Trying' : 'Try'}
              </Button>
            </div>
            {trial.data && <Trial result={trial.data} />}
          </div>
          {recount && <p className="text-[12px] text-warning">A new condition or new services start its counts again: it counts the stored logs anew and learns its rate again.</p>}
          {error && (!field || !['name', 'when', 'window_mins', 'sensitivity', 'min_delta', 'backfill_days'].includes(field)) && <p className="text-[12px] text-negative">{error}</p>}
          <DialogFooter className="items-center">
            <label className="mr-auto flex items-center gap-4 text-[12.5px]">
              <span className="flex items-center gap-2">
                <Switch checked={form.enabled} onCheckedChange={(on) => set({ enabled: on })} /> On
              </span>
              <span className="flex items-center gap-2">
                <Switch checked={form.keep_hits} onCheckedChange={(on) => set({ keep_hits: on })} /> Keeps which events
              </span>
            </label>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {metric ? 'Save' : 'Keep metric'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** What a try found: how many it matched of how many it read, and the newest it matched. */
function Trial({ result }: { result: MetricTrial }) {
  return (
    <div className="mt-3 space-y-2">
      <p className="font-mono text-[12px] text-muted-foreground">
        {count(result.matched)} of {count(result.scanned)} events since {eventTime(result.from)}
        {result.partial ? ` · stopped early: ${result.stopped}` : ''}
      </p>
      {result.samples.length > 0 && (
        <ul className="max-h-[200px] divide-y divide-rule overflow-y-auto rounded-xs border border-border font-mono text-[12px]">
          {result.samples.map((e) => (
            <li key={`${e.service}:${e.seq}`} className="flex gap-3 px-2.5 py-1">
              <span className="flex-none text-faint">{eventTime(e.t)}</span>
              <span className="flex-none text-muted-foreground">{e.service}</span>
              <span className="truncate text-foreground">{e.message}</span>
            </li>
          ))}
        </ul>
      )}
      {result.problems.length > 0 && <p className="text-[12px] text-warning">Some blocks could not be read: {result.problems.join('; ')}</p>}
    </div>
  )
}
