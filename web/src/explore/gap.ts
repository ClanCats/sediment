// Filling the hole a live tail's `gap` leaves: the server could no longer replay the events after
// `after` (its ring had moved past them, or it restarted), but they are in storage. They are
// fetched from a little before the newest event the screen still holds, page by page.

import type { EventPage, LogEvent } from '@/lib/types'

/** What the server's `gap` event says: the client resumed after `after`, the ring starts after `floor`. */
export type Gap = { after: number; floor: number }

/** Producer clocks lag: the search starts this long before the newest event held. */
export const SLACK_MS = 60_000
/** With nothing held to start from, how far back the search goes. */
export const FALLBACK_MS = 15 * 60_000
const PAGE = 500

/** The parsed `gap` event, or null when it is not one. */
export function readGap(data: string): Gap | null {
  try {
    const g = JSON.parse(data)
    if (typeof g?.after === 'number' && typeof g?.floor === 'number') return { after: g.after, floor: g.floor }
  } catch {
    // not JSON
  }
  return null
}

/** Where the search for the missed events starts: before the newest held event at or below `after`. */
export function gapStart(gap: Gap, held: readonly LogEvent[], now: number): number {
  let newest: LogEvent | undefined
  for (const e of held) if (e.seq <= gap.after && (!newest || e.seq > newest.seq)) newest = e
  if (!newest) return now - FALLBACK_MS
  return Math.floor(newest.t_ns / 1e6) - SLACK_MS
}

/**
 * The stored events after `gap.after` that match `liveQuery` (the tail's own filters), oldest
 * first, at most `max`: pages of the search from `gapStart`, followed until they run out.
 */
export async function fillGap(
  page: (params: URLSearchParams) => Promise<EventPage>,
  liveQuery: string,
  gap: Gap,
  held: readonly LogEvent[],
  max = 5000,
  now = Date.now(),
): Promise<LogEvent[]> {
  const out: LogEvent[] = []
  let cursor: string | null = null
  for (let pages = 0; out.length < max && pages < Math.ceil(max / PAGE) + 1; pages++) {
    const p = new URLSearchParams(liveQuery)
    p.set('from', new Date(gapStart(gap, held, now)).toISOString())
    p.set('order', 'asc')
    p.set('limit', String(PAGE))
    if (cursor) p.set('cursor', cursor)
    const r = await page(p)
    for (const e of r.events) if (e.seq > gap.after && out.length < max) out.push(e)
    if (!r.next || !r.events.length) break
    cursor = r.next
  }
  return out
}
