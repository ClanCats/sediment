import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Prohibit } from '@phosphor-icons/react'
import { arrive, useNewIds } from '@/lib/motion'
import { count, stamp } from '@/lib/format'
import { useBanCounts, useBans, useRules } from '@/lib/queries'
import type { GuardBan } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Empty, Failure, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { Segments, head, rowClick, th } from '@/components/kit/table'
import { BanDialog, ReleaseDialog, until } from './BanDialogs'
import { Search, useSettled } from './Search'

/** Why a ban is there: by hand (with who wrote what), or by which rule. */
function why(b: GuardBan): string {
  if (b.source === 'manual') return b.note ? `by hand: ${b.note}` : 'by hand'
  return b.note || 'by a rule'
}

export function BansTab() {
  const go = useNavigate()
  const [state, setState] = useState<'active' | 'released' | 'all'>('active')
  const [q, setQ] = useState('')
  const bans = useBans(state, useSettled(q.trim()))
  const pages = bans.data?.pages ?? []
  const shown = pages.reduce((n, p) => n + p.data.length, 0)
  const total = pages[pages.length - 1]?.total ?? 0
  // of the first page only: rows further down are loaded, not new
  const fresh = useNewIds(pages[0]?.data)
  const [banning, setBanning] = useState(false)
  const [releasing, setReleasing] = useState<GuardBan | null>(null)
  return (
    <>
      <TabHead
        more={
          <p>
            A firewall or proxy fetches the list from <code className="font-mono text-[12px]">GET /v1/guard/blocklist</code>, one actor a line, with a list token. A released ban stays in its actor's history.
          </p>
        }
        action={
          <Button size="sm" onClick={() => setBanning(true)}>
            <Prohibit size={13} /> Ban
          </Button>
        }
      >
        Every actor in force here is in the blocklist.
      </TabHead>
      <Standing onBans={() => { setState('active'); setQ('') }} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segments value={state} onChange={setState} options={[{ id: 'active', label: 'In force' }, { id: 'released', label: 'Released' }, { id: 'all', label: 'All' }]} />
        <Search value={q} onChange={setQ} placeholder="203.0.113" />
        {bans.data && <span className="ml-auto font-mono text-[11.5px] text-faint">{shown < total ? `${count(shown)} of ${count(total)}` : `${count(shown)} shown`}</span>}
      </div>
      {bans.isLoading && <Loading what="bans" />}
      {bans.isError && !bans.isFetchNextPageError && <Failure error={bans.error} retry={() => bans.refetch()} />}
      {bans.data && shown === 0 && (
        <Empty title={state === 'active' && !q ? 'Nobody is banned' : 'No ban matches'}>
          {state === 'active' && !q ? 'Rules ban actors as they misbehave; you can ban one by hand too.' : 'Try another state or part of the value.'}
        </Empty>
      )}
      {shown > 0 && (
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
            {pages.flatMap((p) => p.data.map((b, i) => (
              <tr key={b.id} {...arrive(i, fresh.has(b.id), `group border-b border-rule${b.actor_id ? ' cursor-pointer hover:bg-accent/40' : ''}`)} onClick={b.actor_id ? rowClick(() => go(`/guard/actors/${b.actor_id}`)) : undefined}>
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
                    <Button variant="ghost" size="sm" onClick={() => setReleasing(b)}>
                      Release
                    </Button>
                  )}
                </td>
              </tr>
            )))}
          </tbody>
        </table>
      )}
      {bans.isFetchNextPageError ? (
        <Failure error={bans.error} retry={() => bans.fetchNextPage()} className="mt-3" />
      ) : (
        bans.hasNextPage && !bans.isFetching && !bans.isPlaceholderData && <End key={shown} onReach={() => void bans.fetchNextPage()} />
      )}
      {bans.isFetchingNextPage && <Loading what="more" />}
      {banning && <BanDialog onClose={() => setBanning(false)} />}
      {releasing && <ReleaseDialog ban={releasing} onClose={() => setReleasing(null)} />}
    </>
  )
}

/** The end of the rows so far: calls `onReach` once it is, or is about to be, in view. */
function End({ onReach }: { onReach: () => void }) {
  const el = useRef<HTMLDivElement>(null)
  const reach = useRef(onReach)
  useEffect(() => {
    reach.current = onReach
  })
  useEffect(() => {
    // the scrolling box is the root: a margin on the viewport would not reach past its clip
    const o = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && reach.current(), { root: el.current!.closest('.overflow-y-auto'), rootMargin: '600px 0px' })
    o.observe(el.current!)
    return () => o.disconnect()
  }, [])
  return <div ref={el} className="h-px" aria-hidden="true" />
}

/** What Guard is doing now, in three numbers that lead to what they count. */
function Standing({ onBans }: { onBans: () => void }) {
  const bans = useBanCounts()
  const rules = useRules()
  if (!bans.data || !rules.data) return null
  const on = rules.data.filter((r) => r.enabled)
  const banning = on.filter((r) => r.mode === 'ban').length
  const cell = 'flex min-w-0 flex-1 flex-col px-4 py-2.5 text-left transition-colors hover:bg-accent/50'
  const big = 'font-mono text-[18px] text-foreground tabular-nums'
  return (
    <div className="mb-5 flex divide-x divide-border rounded-xs border border-border text-[12px] text-muted-foreground max-sm:flex-col max-sm:divide-x-0 max-sm:divide-y">
      <button type="button" className={cell} onClick={onBans}>
        <span className={big}>{count(bans.data.active)}</span>
        in force
      </button>
      <button type="button" className={cell} onClick={onBans}>
        <span className={big}>{count(bans.data.recent)}</span>
        of them new in the last 24 hours
      </button>
      <Link to="/guard/rules" className={cell}>
        <span className={big}>{count(on.length)}</span>
        {on.length === 0 ? 'rules on: nobody is banned by itself' : `rule${on.length === 1 ? '' : 's'} on: ${banning} banning, ${on.length - banning} watching`}
      </Link>
    </div>
  )
}
