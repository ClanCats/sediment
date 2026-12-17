// Server-sent events over fetch, so the bearer token rides along (EventSource cannot send it).
// Reconnects with Last-Event-ID after a drop, backing off up to 10 seconds. A stream the server
// will never give (403, 404, 410: gone, or no longer yours) ends for good and says so in `onEnd`.

import { authHeaders, signOut } from './api'

export type SseMessage = { event: string; data: string; id?: string }

export function stream(url: string, on: (m: SseMessage) => void, onState?: (live: boolean) => void, onEnd?: (status: number) => void): () => void {
  let stopped = false
  let lastId: string | undefined
  let ctrl: AbortController | null = null
  let delay = 500

  async function run() {
    while (!stopped) {
      ctrl = new AbortController()
      try {
        const headers = authHeaders('text/event-stream')
        if (lastId) headers['Last-Event-ID'] = lastId
        const res = await fetch(url, { headers, signal: ctrl.signal })
        if (res.status === 401 && headers.Authorization) {
          onState?.(false)
          signOut()
          return
        }
        if (res.status === 403 || res.status === 404 || res.status === 410) {
          onState?.(false)
          onEnd?.(res.status)
          return
        }
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
        onState?.(true)
        delay = 500
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        const parser = new SseParser()
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          for (const m of parser.push(decoder.decode(value, { stream: true }))) {
            if (m.id) lastId = m.id
            on(m)
          }
        }
      } catch {
        // dropped or aborted
      }
      onState?.(false)
      if (stopped) return
      await new Promise((r) => setTimeout(r, delay))
      delay = Math.min(delay * 2, 10000)
    }
  }
  run()
  return () => {
    stopped = true
    ctrl?.abort()
  }
}

/**
 * The event stream format, fed in chunks as they arrive: the messages each chunk completes. A
 * message ends at a blank line and needs data; lines end in CRLF, LF or CR; `:` lines are comments.
 * The `id` of a message is the last one given in it.
 */
export class SseParser {
  private buf = ''
  private event = ''
  private data: string[] = []
  private id: string | undefined

  push(chunk: string): SseMessage[] {
    const out: SseMessage[] = []
    this.buf += chunk
    // walk the lines forward and cut the buffer once per chunk, not once per line
    const eol = /\r\n|\n|\r/g
    let start = 0
    let m: RegExpExecArray | null
    while ((m = eol.exec(this.buf))) {
      // a CR at the very end may be the first half of a CRLF still on its way
      if (m[0] === '\r' && eol.lastIndex === this.buf.length) break
      const line = this.buf.slice(start, m.index)
      start = eol.lastIndex
      this.line(line, out)
    }
    this.buf = this.buf.slice(start)
    return out
  }

  private line(line: string, out: SseMessage[]) {
    if (line === '') {
      if (this.data.length) out.push({ event: this.event || 'message', data: this.data.join('\n'), id: this.id })
      this.event = ''
      this.data = []
      this.id = undefined
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let val = colon < 0 ? '' : line.slice(colon + 1)
    if (val.startsWith(' ')) val = val.slice(1)
    if (field === 'data') this.data.push(val)
    else if (field === 'event') this.event = val
    else if (field === 'id') this.id = val
  }
}
