import { useCallback, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowUp, DownloadSimple, Pause, Play } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { download, errorText, get } from '@/lib/api'
import { apiParams, EMPTY, localInput, readFilters, writeFilters, type Filters } from '@/lib/filters'
import { count, bytes } from '@/lib/format'
import { useEvents } from '@/lib/queries'
import { useArrival } from '@/lib/motion'
import { usePresence } from '@/lib/presence'
import { cn } from '@/lib/utils'
import type { EventPage, LogEvent } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, Failure, Loading, Toolbar } from '@/components/kit/frame'
import { Led } from '@/components/kit/status'
import { Decode, ScanBar } from '@/components/kit/ScanBar'
import { FilterBar } from '@/explore/FilterBar'
import { EventList } from '@/explore/EventList'
import { EventDetail } from '@/explore/EventDetail'
import { useTail } from '@/explore/useTail'
import { fillGap, type Gap } from '@/explore/gap'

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
  const held = useRef<LogEvent[]>([])
  const tailGap = useCallback(
    (gap: Gap) => {
      fillGap((p) => get<EventPage>(`/v1/events?${p}`), liveQuery, gap, held.current).then(
        (missed) => {
          tail.merge(missed)
          toast(`Reconnected after a gap; ${count(missed.length)} missed events filled in from storage`)
        },
        (e) => toast.error(`Reconnected after a gap that could not be filled: ${errorText(e)}`),
      )
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveQuery],
  )
  const tail = useTail(liveQuery, live, tailGap)
  held.current = tail.events

  const events = live ? tail.events : stored
  const [picked, setPicked] = useState<LogEvent | null>(null)
  const selected = picked
  const detail = usePresence(selected, 120)
  const list = useRef<HTMLDivElement>(null)

  // the query whose rows are on screen: a new one cascades in once its own rows are there
  const shown = useRef(query)
  if (!pages.isPlaceholderData && pages.data) shown.current = query
  const arriving = useArrival(live ? `live:${liveQuery}:${tail.events.length > 0}` : `stored:${shown.current}`)
  const swapping = !live && pages.isFetching && !pages.isFetchingNextPage

  const more = useCallback(() => {
    if (!live && pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage()
  }, [live, pages])

  const around = (e: LogEvent, span: number, keep: Partial<Filters>) => {
    const t = Math.floor(e.t_ns / 1e6)
    setFilters({ ...EMPTY, range: 'custom', from: localInput(t - span), to: localInput(t + span + 1000), ...keep }, false)
  }

  async function exportAs(format: 'ndjson' | 'text') {
    try {
      const p = new URLSearchParams(query)
      p.set('format', format)
      const blob = await download(`/v1/export?${p}`)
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
            <Led
              kind={tail.ended ? 'failed' : !tail.connected ? 'waiting' : tail.paused ? 'held' : 'ready'}
              label={tail.ended ? tailEnd(tail.ended) : tail.connected ? <Decode text={`${tail.paused ? 'paused' : 'live'} · ${count(tail.events.length)}`} /> : 'connecting'}
            />
          ) : pages.data ? (
            <Decode
              className="font-mono text-[11.5px] text-faint"
              text={`${count(stored.length)}${pages.hasNextPage ? '+' : ''} events · ${count(lastPage?.stats.opened ?? 0)} blocks · ${bytes(lastPage?.stats.scanned_bytes ?? 0)} read`}
            />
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
        <div className={cn('relative flex min-w-0 flex-1 flex-col transition-opacity duration-(--dur)', pages.isPlaceholderData && !live && 'opacity-55')}>
          <ScanBar active={swapping} className="absolute inset-x-0 top-0 z-10" />
          {live && tail.paused && (
            <>
              <div className="held-band absolute inset-x-0 top-0 z-10" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center">
                <button
                  className="drop-in pointer-events-auto flex h-6 items-center gap-1.5 rounded-xs border border-primary/40 bg-popover px-2 font-mono text-[11.5px] text-foreground transition-colors duration-(--dur-snap) hover:border-primary"
                  onClick={() => {
                    list.current?.scrollTo({ top: 0 })
                    tail.setPaused(false)
                  }}
                >
                  <ArrowUp size={11} className="text-primary" />
                  {tail.held ? <Decode text={`${count(tail.held)} new`} /> : 'paused, back to live'}
                </button>
              </div>
            </>
          )}
          {!live && pages.isLoading && <Loading what="events" className="px-4" />}
          {!live && pages.isError && <Failure error={pages.error} retry={() => pages.refetch()} className="m-4" />}
          {events.length === 0 && (live ? tail.connected : pages.isSuccess) ? (
            <div className="p-4">
              <Empty title={live ? 'Waiting for events' : 'No events match'} sweep={live}>
                {live ? 'Events that match these filters show up here the moment a producer sends them.' : 'Widen the time range, pick other services or hosts, or remove a filter.'}
              </Empty>
            </div>
          ) : (
            <EventList
              events={events}
              selected={selected?.seq ?? null}
              onSelect={setPicked}
              onEnd={more}
              arriving={arriving}
              fresh={live ? tail.fresh : undefined}
              boxRef={list}
              onScrolledAway={live ? (away) => away !== tail.paused && tail.setPaused(away) : undefined}
              footer={!live && pages.isFetchingNextPage ? <Loading what="more" className="px-4" /> : null}
            />
          )}
        </div>
        {detail.shown && (
          <EventDetail
            event={detail.shown}
            leaving={detail.leaving}
            onClose={() => setPicked(null)}
            onTrace={(e) => setFilters({ ...EMPTY, trace: e.trace ?? '' }, false)}
            onContext={(e) => around(e, 60_000, { services: [e.service] })}
            onAttr={(key, value) => setFilters({ ...filters, attrs: [...filters.attrs.filter((a) => a.key !== key), { key, value }] })}
            onHost={(host) => !filters.instances.includes(host) && setFilters({ ...filters, instances: [...filters.instances, host] })}
          />
        )}
      </div>
    </div>
  )
}

/** Why a live tail ended for good, from the status the server refused it with. */
export function tailEnd(status: number): string {
  if (status === 403) return 'ended · not allowed to read these services'
  return 'ended · no longer available'
}
