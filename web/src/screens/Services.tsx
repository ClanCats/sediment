import { useNavigate } from 'react-router'
import { ago, bytes, count, ratio } from '@/lib/format'
import { arrive, useNewIds } from '@/lib/motion'
import { useServices } from '@/lib/queries'
import { Empty, Failure, Loading, Page, Toolbar } from '@/components/kit/frame'

/**
 * The services you may read: how much each sent, what it takes on disk, how well it compresses,
 * how long it is kept and when it last spoke. A row opens its logs.
 */
export function Services() {
  const services = useServices()
  const fresh = useNewIds(services.data)
  const go = useNavigate()
  const total = (services.data ?? []).reduce((a, s) => ({ raw: a.raw + s.raw_bytes, stored: a.stored + s.stored_bytes, events: a.events + s.events }), { raw: 0, stored: 0, events: 0 })
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar
        title="Services"
        lead={
          services.data?.length ? (
            <span className="font-mono text-[11.5px] text-faint">
              {count(total.events)} events · {bytes(total.raw)} sent · {bytes(total.stored)} stored · {ratio(total.stored ? total.raw / total.stored : null)}
            </span>
          ) : null
        }
      />
      <Page>
        {services.isLoading && <Loading what="services" />}
        {services.isError && <Failure error={services.error} retry={() => services.refetch()} />}
        {services.data?.length === 0 && (
          <Empty title="No services yet">
            A service appears when an admin makes an ingest token for it (Admin → Ingest tokens, or <code className="font-mono text-[12px]">sediment token:create --service &lt;name&gt;</code>) and a producer sends its first batch.
          </Empty>
        )}
        {!!services.data?.length && (
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-border text-left font-mono text-[10.5px] tracking-wider text-faint uppercase">
                <th className="py-2 pr-4 font-normal">Service</th>
                <th className="py-2 pr-4 text-right font-normal">Events</th>
                <th className="py-2 pr-4 text-right font-normal">Sent</th>
                <th className="py-2 pr-4 text-right font-normal">Stored</th>
                <th className="py-2 pr-4 text-right font-normal">Ratio</th>
                <th className="py-2 pr-4 text-right font-normal">Blocks</th>
                <th className="py-2 pr-4 text-right font-normal">Expired</th>
                <th className="py-2 pr-4 text-right font-normal">Kept</th>
                <th className="py-2 text-right font-normal">Last event</th>
              </tr>
            </thead>
            <tbody>
              {services.data.map((s, i) => (
                <tr key={s.id} {...arrive(i, fresh.has(s.id), 'cursor-pointer border-b border-rule hover:bg-accent/50')} onClick={() => go(`/explore?service=${encodeURIComponent(s.name)}`)}>
                  <td className="py-2 pr-4 font-mono text-[12.5px] text-foreground">{s.name}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums">{count(s.events)}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums">{bytes(s.raw_bytes)}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums">{bytes(s.stored_bytes)}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums">{ratio(s.ratio)}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums text-muted-foreground">{count(s.blocks)}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] tabular-nums text-muted-foreground">{s.expired_bytes ? bytes(s.expired_bytes) : '–'}</td>
                  <td className="py-2 pr-4 text-right font-mono text-[12px] text-muted-foreground">{s.retention_days ? `${s.retention_days}d` : 'default'}</td>
                  <td className="py-2 text-right font-mono text-[12px] text-muted-foreground">{ago(s.last_event)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-4 text-[12px] text-muted-foreground">Stored counts every byte on disk, block headers included; the ratio is sent ÷ stored. Events show up here once their block is written, a few seconds after they arrive.</p>
      </Page>
    </div>
  )
}
