import { useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from '@/lib/utils'
import { attrText, eventTime } from '@/lib/format'
import type { LogEvent } from '@/lib/types'
import { Sev, sevEdge } from '@/components/kit/Sev'

const ROW = 26

/**
 * Events as one line each (time, severity, service, message, then attributes), virtualized so
 * thousands scroll smoothly. Reaching the end asks for more; scrolling away from the top tells
 * the live view to hold new arrivals back.
 *
 * Motion: while `arriving` (a new result set) the first rows cascade in; rows in `fresh` (just
 * arrived live) glow and dim; the selection is one cursor that glides from row to row.
 */
export function EventList({
  events,
  selected,
  onSelect,
  onEnd,
  onScrolledAway,
  footer,
  arriving = false,
  fresh,
  boxRef,
}: {
  events: LogEvent[]
  selected: number | null
  onSelect: (e: LogEvent) => void
  onEnd?: () => void
  onScrolledAway?: (away: boolean) => void
  footer?: React.ReactNode
  arriving?: boolean
  fresh?: ReadonlySet<number>
  boxRef?: React.RefObject<HTMLDivElement | null>
}) {
  const own = useRef<HTMLDivElement>(null)
  const box = boxRef ?? own
  const v = useVirtualizer({ count: events.length, getScrollElement: () => box.current, estimateSize: () => ROW, overscan: 20 })
  const items = v.getVirtualItems()
  const last = items[items.length - 1]

  useEffect(() => {
    if (last && last.index >= events.length - 30) onEnd?.()
  }, [last?.index, events.length, onEnd])

  // the cursor glides when the selection moves to another event, and jumps when the same event
  // moved (new events came in above it) or was just picked
  const at = selected === null ? -1 : events.findIndex((x) => x.seq === selected)
  const prev = useRef<{ seq: number | null; at: number }>({ seq: null, at: -1 })
  const jump = prev.current.seq === null || prev.current.seq !== selected ? prev.current.seq === null : prev.current.at !== at
  useEffect(() => {
    prev.current = { seq: selected, at }
  })

  function key(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'j' && e.key !== 'k') return
    e.preventDefault()
    const at = events.findIndex((x) => x.seq === selected)
    const next = e.key === 'ArrowDown' || e.key === 'j' ? Math.min(events.length - 1, at + 1) : Math.max(0, at - 1)
    if (events[next]) {
      onSelect(events[next])
      v.scrollToIndex(next, { align: 'auto' })
    }
  }

  return (
    <div
      ref={box}
      tabIndex={0}
      onKeyDown={key}
      onScroll={(e) => onScrolledAway?.((e.target as HTMLDivElement).scrollTop > ROW * 2)}
      className="min-h-0 flex-1 overflow-y-auto font-mono text-[12px] outline-none"
      role="listbox"
      aria-label="Events"
    >
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {items.map((it) => {
          const e = events[it.index]
          const edge = sevEdge(e.severity)
          const attrs = Object.entries(e.attrs)
          return (
            <div
              key={e.seq}
              role="option"
              aria-selected={selected === e.seq}
              onClick={() => onSelect(e)}
              className={cn(
                'absolute inset-x-0 flex cursor-default items-center gap-3 border-b border-rule pr-4 pl-4 whitespace-nowrap',
                selected === e.seq ? 'bg-accent text-foreground' : 'hover:bg-accent/50',
                fresh?.has(e.seq) && 'afterglow',
                arriving && it.index < 30 && 'cascade',
              )}
              style={{ top: it.start, height: ROW, boxShadow: edge && selected !== e.seq ? `inset 2px 0 0 ${edge}` : undefined, '--i': it.index } as React.CSSProperties}
            >
              <span className="w-[150px] flex-none text-muted-foreground tabular-nums">{eventTime(e.t)}</span>
              <Sev value={e.severity} />
              <span className="w-[110px] flex-none truncate text-faint">{e.service}</span>
              <span className="min-w-0 flex-1 truncate">
                <span className="text-foreground">{e.message.split('\n', 1)[0]}</span>
                {attrs.length > 0 && (
                  <span className="ml-3 text-faint">
                    {attrs.slice(0, 8).map(([k, val]) => (
                      <span key={k} className="mr-2.5">
                        {k}=<span className="text-muted-foreground">{attrText(val)}</span>
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </div>
          )
        })}
        {at >= 0 && (
          <div className="cursor" data-jump={jump || undefined} style={{ height: ROW, transform: `translateY(${at * ROW}px)` }} aria-hidden="true">
            <i key={`a${selected}`} />
            <i key={`b${selected}`} />
          </div>
        )}
      </div>
      {footer}
    </div>
  )
}
