import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { count, stamp } from '@/lib/format'
import { useActors } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { Empty, Failure, Loading } from '@/components/kit/frame'
import { TabHead } from '@/components/kit/TabHead'
import { Segments, Tag, head, rowClick, th } from '@/components/kit/table'
import { Search, useSettled } from './Search'

type Sort = 'last_seen' | 'recent' | 'events' | 'strikes'

export function ActorsTab() {
  const [sort, setSort] = useState<Sort>('last_seen')
  const [q, setQ] = useState('')
  const actors = useActors(sort, useSettled(q.trim()))
  const go = useNavigate()
  return (
    <>
      <TabHead
        more={
          <p>
            Each service names the attribute that tells its clients apart, like <code className="font-mono text-[12px]">http.ip</code> of an access log, in its settings under Admin, Services.
          </p>
        }
      >
        The clients Guard counted. Open one to see its days and every ban it had, with the events behind it.
      </TabHead>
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
          {q ? 'Try another part of the value.' : 'Turn Guard on in the settings of a service (Admin, Services), and it counts its clients from the next event on.'}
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
              <tr key={a.id} className="group cursor-pointer border-b border-rule hover:bg-accent/40" onClick={rowClick(() => go(`/guard/actors/${a.id}`))}>
                <td className="py-2 pr-4">
                  <Link to={`/guard/actors/${a.id}`} className="font-mono text-[12.5px] text-foreground">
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
