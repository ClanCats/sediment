import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { DownloadSimple, Pause, Play } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { authHeaders, errorText, get } from '@/lib/api'
import { apiParams, localInput, readFilters, writeFilters, type Filters } from '@/lib/filters'
import { count, bytes } from '@/lib/format'
import { useEvents } from '@/lib/queries'
import type { EventPage, LogEvent } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, Failure, Loading, Toolbar } from '@/components/kit/frame'
import { Led } from '@/components/kit/status'
import { FilterBar } from '@/explore/FilterBar'
import { EventList } from '@/explore/EventList'
import { EventDetail } from '@/explore/EventDetail'
import { useTail } from '@/explore/useTail'

/**
 * Explore: find stored events with filters (newest first, paged as you scroll), or switch to Live
 * to watch accepted events arrive with the same filters. An event opens on the right.
 */
export function Explore() {
  const [search, setSearch] = useSearchParams()
  const filters = useMemo(() => readFilters(search), [search])
  const live = search.get('live') === '1'
  const setFilters = (f: Filters, keepLive = live) => {
    const p = writeFilters(f)
    if (keepLive) p.set('live', '1')
    setSearch(p)
  }
  const setLive = (on: boolean) => {
    const p = writeFilters(filters)
    if (on) p.set('live', '1')
    setSearch(p)
  }

  const query = apiParams(filters).toString()
  const liveQuery = apiParams(filters, true).toString()
  const pages = useEvents(query, !live)
  const stored = useMemo(() => pages.data?.pages.flatMap((p) => p.events) ?? [], [pages.data])
  const lastPage = pages.data?.pages[pages.data.pages.length - 1]

  // a gap in the tail: what was missed is in blocks by now, or will be in seconds
  const tailGap = useCallback(() => {
    toast('Reconnected after a gap; filled in from storage')
    const p = apiParams(filters, true)
    p.set('from', '15m')
    p.set('limit', '500')
    get<EventPage>(`/api/events?${p}`).then((r) => tail.merge(r.events), () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveQuery])
  const tail = useTail(liveQuery, live, tailGap)

  const events = live ? tail.events : stored
  const [picked, setPicked] = useState<LogEvent | null>(null)
  const selected = picked

  const more = useCallback(() => {
    if (!live && pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage()
  }, [live, pages])

  const around = (e: LogEvent, span: number, keep: Partial<Filters>) => {
    const t = Math.floor(e.t_ns / 1e6)
    setFilters({ services: [], range: 'custom', from: localInput(t - span), to: localInput(t + span + 1000), sev: '', q: '', exact: false, trace: '', attrs: [], ...keep }, false)
  }

  async function exportAs(format: 'ndjson' | 'text') {
    try {
      const p = new URLSearchParams(query)
      p.set('format', format)
      const res = await fetch(`/api/export?${p}`, { headers: authHeaders('*/*') })
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `sediment-${new Date().toISOString().replace(/[:.]/g, '-')}.${format === 'ndjson' ? 'ndjson' : 'log'}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    } catch (e) {
      toast.error(`Export failed: ${errorText(e)}`)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar
        title="Explore"
        lead={
          live ? (
            <Led kind={tail.connected ? 'ready' : 'waiting'} label={tail.connected ? `live · ${count(tail.events.length)}` : 'connecting'} />
          ) : pages.data ? (
            <span className="font-mono text-[11.5px] text-faint">
              {count(stored.length)}
              {pages.hasNextPage ? '+' : ''} events · {count(lastPage?.stats.opened ?? 0)} blocks · {bytes(lastPage?.stats.scanned_bytes ?? 0)} read
            </span>
          ) : null
        }
      >
        {live && (
          <Button variant="ghost" size="sm" onClick={() => tail.setPaused(!tail.paused)}>
            {tail.paused ? <Play size={13} /> : <Pause size={13} />}
            {tail.paused ? `Resume${tail.held ? ` (${count(tail.held)} new)` : ''}` : 'Pause'}
          </Button>
        )}
        <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
          <Switch checked={live} onCheckedChange={setLive} aria-label="Live" />
          Live
        </label>
        {!live && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <DownloadSimple size={13} /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => exportAs('ndjson')}>As NDJSON</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportAs('text')}>As text lines</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </Toolbar>
      <FilterBar value={filters} onChange={(f) => setFilters(f)} live={live} />
      {!live && lastPage?.partial && (
        <div className="flex-none border-b border-border px-4 py-1.5 text-[12px]" style={{ background: 'var(--tag-warning-bg)', color: 'var(--tag-warning-ink)' }}>
          Partial results: {lastPage.reason}. Narrow the time range or the services to see everything.
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {!live && pages.isLoading && <Loading what="events" className="px-4" />}
          {!live && pages.isError && <Failure error={pages.error} retry={() => pages.refetch()} className="m-4" />}
          {events.length === 0 && (live ? tail.connected : pages.isSuccess) ? (
            <div className="p-4">
              <Empty title={live ? 'Waiting for events' : 'No events match'}>
                {live ? 'Events that match these filters show up here the moment a producer sends them.' : 'Widen the time range, pick other services, or remove a filter.'}
              </Empty>
            </div>
          ) : (
            <EventList
              events={events}
              selected={selected?.seq ?? null}
              onSelect={setPicked}
              onEnd={more}
              onScrolledAway={live ? (away) => away !== tail.paused && tail.setPaused(away) : undefined}
              footer={!live && pages.isFetchingNextPage ? <Loading what="more" className="px-4" /> : null}
            />
          )}
        </div>
        {selected && (
          <EventDetail
            event={selected}
            onClose={() => setPicked(null)}
            onTrace={(e) => setFilters({ services: [], range: 'all', from: '', to: '', sev: '', q: '', exact: false, trace: e.trace ?? '', attrs: [] }, false)}
            onContext={(e) => around(e, 60_000, { services: [e.service] })}
            onAttr={(key, value) => setFilters({ ...filters, attrs: [...filters.attrs.filter((a) => a.key !== key), { key, value }] })}
          />
        )}
      </div>
    </div>
  )
}
