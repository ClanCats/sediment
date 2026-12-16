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
 */
export function EventList({
  events,
  selected,
  onSelect,
  onEnd,
  onScrolledAway,
  footer,
}: {
  events: LogEvent[]
  selected: number | null
  onSelect: (e: LogEvent) => void
  onEnd?: () => void
  onScrolledAway?: (away: boolean) => void
  footer?: React.ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const v = useVirtualizer({ count: events.length, getScrollElement: () => box.current, estimateSize: () => ROW, overscan: 20 })
  const items = v.getVirtualItems()
  const last = items[items.length - 1]

  useEffect(() => {
    if (last && last.index >= events.length - 30) onEnd?.()
  }, [last?.index, events.length, onEnd])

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
              className={cn('absolute inset-x-0 flex cursor-default items-center gap-3 border-b border-rule pr-4 pl-4 whitespace-nowrap', selected === e.seq ? 'hud-selected' : 'hover:bg-accent/50')}
              style={{ top: it.start, height: ROW, boxShadow: edge && selected !== e.seq ? `inset 2px 0 0 ${edge}` : undefined }}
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
      </div>
      {footer}
    </div>
  )
}
