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
        let buf = ''
        let event = ''
        let data: string[] = []
        let id: string | undefined
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          // walk the lines forward and cut the buffer once per chunk, not once per line
          const eol = /\r\n|\n|\r/g
          let start = 0
          let m: RegExpExecArray | null
          while ((m = eol.exec(buf))) {
            const line = buf.slice(start, m.index)
            start = eol.lastIndex
            if (line === '') {
              if (data.length) {
                if (id) lastId = id
                on({ event: event || 'message', data: data.join('\n'), id })
              }
              event = ''
              data = []
              id = undefined
              continue
            }
            if (line.startsWith(':')) continue
            const colon = line.indexOf(':')
            const field = colon < 0 ? line : line.slice(0, colon)
            let val = colon < 0 ? '' : line.slice(colon + 1)
            if (val.startsWith(' ')) val = val.slice(1)
            if (field === 'data') data.push(val)
            else if (field === 'event') event = val
            else if (field === 'id') id = val
          }
          buf = buf.slice(start)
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
