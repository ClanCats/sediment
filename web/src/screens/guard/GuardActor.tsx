import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowSquareOut, Prohibit } from '@phosphor-icons/react'
import { count, eventTime, span, stamp } from '@/lib/format'
import { useActor } from '@/lib/queries'
import type { GuardActorDetail, GuardBan, GuardSample, GuardStrike } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Empty, Failure, Loading, Page, SettingRow, Toolbar } from '@/components/kit/frame'
import { BanDialog, ReleaseDialog, until } from './BanDialogs'
import { Tag } from '@/components/kit/table'

/**
 * One actor: what Guard counted of it, day by day, and every ban it had, each with the strikes
 * that made or kept it: when, which rule, how many events and the events themselves.
 */
export function GuardActor() {
  const id = Number(useParams().id)
  const actor = useActor(id)
  const [banning, setBanning] = useState(false)
  const [releasing, setReleasing] = useState<GuardBan | null>(null)
  const value = actor.data?.value ?? ''
  const active = actor.data?.bans.find((b) => b.state === 'active')
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar crumbs={[{ label: 'Guard', to: '/guard/bans' }, { label: 'Actors', to: '/guard/actors' }]} title={<span className="font-mono">{value || '…'}</span>}>
        {actor.data &&
          (active ? (
            <Button size="sm" variant="outline" onClick={() => setReleasing(active)}>
              Release
            </Button>
          ) : (
            <Button size="sm" variant="destructive" onClick={() => setBanning(true)}>
              <Prohibit size={13} /> Ban
            </Button>
          ))}
      </Toolbar>
      <Page>
        {actor.isLoading && <Loading what="the actor" />}
        {actor.isError && <Failure error={actor.error} retry={() => actor.refetch()} />}
        {actor.data && <Body detail={actor.data} />}
      </Page>
      {banning && actor.data && <BanDialog value={value} kind={actor.data.kind} onClose={() => setBanning(false)} />}
      {releasing && <ReleaseDialog ban={releasing} onClose={() => setReleasing(null)} />}
    </div>
  )
}

function Body({ detail }: { detail: GuardActorDetail }) {
  const a = detail
  const active = detail.bans.find((b) => b.state === 'active')
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {active ? <Tag tone="negative">banned {until(active)}</Tag> : <Tag tone="positive">not banned</Tag>}
        {a.allowed && <Tag tone="signal">on the allow list</Tag>}
        <span className="font-mono text-[12px] text-muted-foreground">
          {a.kind} · {count(a.events)} events · {count(a.strikes)} strike{a.strikes === 1 ? '' : 's'} · seen {stamp(a.first_seen)} to {stamp(a.last_seen)}
        </span>
      </div>
      <SettingRow title="Its logs" help="Search its events where Guard saw it, by the attribute each service names it with.">
        {detail.services.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">No events in the last 90 days.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {detail.services.map((s) => (
              <Link
                key={s.name}
                to={`/explore?${new URLSearchParams({ service: s.name, range: '30d', [`attr.${s.actor_attr}`]: a.value })}`}
                className="inline-flex h-7 items-center gap-1.5 rounded-xs border border-border px-2 font-mono text-[12px] text-foreground hover:border-input hover:bg-accent"
              >
                {s.name} <span className="text-faint">{s.actor_attr}</span>
                <ArrowSquareOut size={12} className="text-faint" />
              </Link>
            ))}
          </div>
        )}
      </SettingRow>
      <SettingRow title="Per day" help="Its events in each of the last 30 days, all services together; warnings and worse in the darker part.">
        <Days daily={detail.daily} />
      </SettingRow>
      <SettingRow title="Bans" help="Every ban it ever had, the newest first. A rule's ban runs until the actor has been quiet for the rule's release time; each strike starts that time again.">
        {detail.bans.length === 0 ? <p className="text-[12.5px] text-muted-foreground">Never banned.</p> : detail.bans.map((b) => <BanCard key={b.id} ban={b} />)}
      </SettingRow>
      {detail.watched.length > 0 && (
        <SettingRow title="Watched" help="Strikes of rules that only watch: no ban came of them.">
          <div className="space-y-2">
            {detail.watched.map((s) => (
              <StrikeCard key={s.id} strike={s} />
            ))}
          </div>
        </SettingRow>
      )}
    </>
  )
}

/** The last 30 days as bars, the tallest day full height. */
function Days({ daily }: { daily: GuardActorDetail['daily'] }) {
  const days: { day: string; events: number; warnings: number }[] = []
  const today = new Date()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
    const key = d.toISOString().slice(0, 10)
    const rows = daily.filter((r) => r.day === key)
    days.push({ day: key, events: rows.reduce((n, r) => n + r.events, 0), warnings: rows.reduce((n, r) => n + r.warnings, 0) })
  }
  const most = Math.max(1, ...days.map((d) => d.events))
  return (
    <div>
      <div className="flex h-[72px] items-end gap-[3px]" role="img" aria-label="events per day, the last 30 days">
        {days.map((d) => (
          <div key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${count(d.events)} events, ${count(d.warnings)} warnings or worse`}>
            <div className="flex flex-col justify-end overflow-hidden rounded-t-[1px]" style={{ height: `${(d.events / most) * 100}%`, minHeight: d.events ? 2 : 0, background: 'var(--primary)', opacity: 0.75 }}>
              <div style={{ height: d.events ? `${(d.warnings / d.events) * 100}%` : 0, background: 'var(--warning)' }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-faint">
        <span>{days[0].day}</span>
        <span>most {count(most)} a day</span>
        <span>today</span>
      </div>
    </div>
  )
}

function BanCard({ ban }: { ban: GuardBan & { strikes: GuardStrike[] } }) {
  return (
    <div className="mb-3 rounded-xs border border-border">
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2">
        {ban.state === 'active' ? <Tag tone="negative">in force</Tag> : <Tag tone="neutral">released</Tag>}
        <span className="text-[12.5px] text-foreground">{ban.source === 'manual' ? 'Banned by hand' : ban.note || 'Banned by a rule'}</span>
        <span className="ml-auto font-mono text-[11.5px] text-muted-foreground">
          {stamp(ban.banned_at)} · {until(ban)}
          {ban.release_after !== null && ban.state === 'active' ? ` · ends ${span(ban.release_after)} after the last strike` : ''}
        </span>
      </div>
      {(ban.source === 'manual' && ban.note) || ban.release_note ? (
        <div className="space-y-0.5 border-b border-rule px-3 py-2 text-[12.5px] text-muted-foreground">
          {ban.source === 'manual' && ban.note && <p>Why: {ban.note}</p>}
          {ban.release_note && <p>Released because: {ban.release_note}</p>}
        </div>
      ) : null}
      {ban.strikes.length > 0 && (
        <div className="space-y-2 p-3">
          {ban.strikes.map((s) => (
            <StrikeCard key={s.id} strike={s} />
          ))}
        </div>
      )}
    </div>
  )
}

function StrikeCard({ strike }: { strike: GuardStrike }) {
  const [open, setOpen] = useState(false)
  const signals = strike.evidence.signals ?? []
  const total = signals.reduce((n, s) => n + s.count, 0)
  return (
    <div className="rounded-xs bg-muted/40 px-3 py-2">
      <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="font-mono text-[12px] text-muted-foreground">{stamp(strike.at)}</span>
        <span className="font-mono text-[12.5px] text-foreground">{strike.rule}</span>
        <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-faint" title={strike.expr}>
          {strike.expr}
        </code>
        <span className="text-[11.5px] text-muted-foreground">
          {count(total)} matching event{total === 1 ? '' : 's'}
          {strike.evidence.within ? ` within ${span(strike.evidence.within)}` : ''} · {open ? 'hide' : 'show'}
        </span>
      </button>
      {open && <Evidence evidence={strike.evidence} className="mt-2" />}
    </div>
  )
}

/** What each part of a rule counted when it struck, with the events it kept. */
export function Evidence({ evidence, className }: { evidence: GuardStrike['evidence']; className?: string }) {
  const signals = evidence.signals ?? []
  if (signals.length === 0) return <Empty title="No events kept" className={className} />
  return (
    <div className={cn('space-y-2', className)}>
      {signals.map((s, i) => (
        <div key={i}>
          <p className="mb-1 font-mono text-[11.5px] text-muted-foreground">
            <code className="text-foreground">{s.expr}</code> · {count(s.count)} matching event{s.count === 1 ? '' : 's'}
            {s.estimate !== undefined && evidence.within && Math.round(s.estimate) !== s.count ? ` (about ${count(Math.round(s.estimate))} still inside the window)` : ''}
          </p>
          <Samples samples={s.first} />
          {s.newest.length > 0 && (
            <>
              {s.count > s.first.length + s.newest.length && <p className="py-0.5 pl-2 font-mono text-[11px] text-faint">… {count(s.count - s.first.length - s.newest.length)} more …</p>}
              <Samples samples={s.newest} />
            </>
          )}
        </div>
      ))}
    </div>
  )
}

function Samples({ samples }: { samples: GuardSample[] }) {
  return (
    <ul className="@container space-y-px">
      {samples.map((e, i) => (
        <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 @xl:grid-cols-[150px_90px_minmax(0,1fr)] rounded-[2px] bg-code px-2 py-1 font-mono text-[11.5px]">
          <span className="text-faint">{eventTime(e.time)}</span>
          <span className="truncate text-muted-foreground">{e.service}</span>
          <span className="min-w-0 max-@xl:col-span-2">
            <span className="block truncate text-foreground" title={e.message}>
              {e.message}
            </span>
            {Object.keys(e.attrs).length > 0 && (
              <span className="block truncate text-faint" title={Object.entries(e.attrs).map(([k, v]) => `${k}=${v}`).join(' ')}>
                {Object.entries(e.attrs).map(([k, v]) => `${k}=${v}`).join(' ')}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}
