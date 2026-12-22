import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SseParser, stream, type SseMessage } from './sse'
import { setSession } from './session'

describe('SseParser', () => {
  it('reads messages across any chunk boundaries', () => {
    const text = 'event: hello\ndata: {"seq":3}\n\nid: 4\nevent: log\ndata: {"a":1}\n\n'
    for (let cut = 0; cut <= text.length; cut++) {
      const p = new SseParser()
      const got = [...p.push(text.slice(0, cut)), ...p.push(text.slice(cut))]
      expect(got).toEqual([
        { event: 'hello', data: '{"seq":3}', id: undefined },
        { event: 'log', data: '{"a":1}', id: '4' },
      ])
    }
  })

  it('takes CRLF, CR and LF, joins data lines and skips comments', () => {
    const p = new SseParser()
    expect(p.push(': keep-alive\r\ndata: one\r\ndata: two\r\n\r\ndata:three\r\rdata: half')).toEqual([
      { event: 'message', data: 'one\ntwo', id: undefined },
      { event: 'message', data: 'three', id: undefined },
    ])
  })

  it('never splits a CRLF that arrives in two chunks into two lines', () => {
    const p = new SseParser()
    expect(p.push('data: x\r')).toEqual([])
    expect(p.push('\ndata: y\r\n\r\n')).toEqual([{ event: 'message', data: 'x\ny', id: undefined }])
  })

  it('sends nothing for a message without data or one left unfinished', () => {
    const p = new SseParser()
    expect(p.push('event: ping\n\nid: 9\n\ndata: half')).toEqual([])
  })
})

// a fetch answer whose body is `chunks`, then the end of the stream
function answer(status: number, chunks: string[] = []): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(new TextEncoder().encode(ch))
      c.close()
    },
  })
  return new Response(status === 200 ? body : null, { status })
}

describe('stream', () => {
  let calls: { url: string; headers: Record<string, string> }[]
  let answers: Response[]

  beforeEach(() => {
    vi.useFakeTimers()
    calls = []
    answers = []
    setSession({ id: 'ab12', secret: 'cd34' })
    vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: { ...init.headers } })
      return answers.shift() ?? new Promise(() => {})
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setSession(null)
  })

  it('reconnects with the last event id, backing off from 500 ms and resetting after an answer', async () => {
    const got: SseMessage[] = []
    answers = [answer(200, ['id: 7\nevent: log\ndata: {}\n\n']), answer(503), answer(503), answer(200, ['id: 8\nevent: log\ndata: {}\n\n'])]
    const stop = stream('/v1/tail', (m) => got.push(m))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toHaveLength(1)
    expect(calls[0].headers.Authorization).toMatch(/^Nexus-Sig id=ab12,/)
    expect(calls[0].headers['Last-Event-ID']).toBeUndefined()
    // the stream ended: 500 ms, then a 503 and 1 s, then a 503 and 2 s
    await vi.advanceTimersByTimeAsync(499)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(2)
    expect(calls[1].headers['Last-Event-ID']).toBe('7')
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1999)
    expect(calls).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(4)
    expect(got.map((m) => m.id)).toEqual(['7', '8'])
    // an answer came: back to 500 ms
    await vi.advanceTimersByTimeAsync(500)
    expect(calls).toHaveLength(5)
    expect(calls[4].headers['Last-Event-ID']).toBe('8')
    // each connection has a signature of its own time
    expect(calls[4].headers.Authorization).not.toBe(calls[0].headers.Authorization)
    stop()
  })

  it('waits at most 10 s between tries', async () => {
    answers = Array.from({ length: 8 }, () => answer(502))
    const stop = stream('/v1/tail', () => {})
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(500 + 1000 + 2000 + 4000 + 8000)
    expect(calls).toHaveLength(6)
    await vi.advanceTimersByTimeAsync(9999)
    expect(calls).toHaveLength(6)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(7)
    stop()
  })

  it.each([403, 404, 410])('ends for good on %i and says so', async (status) => {
    const ended: number[] = []
    const states: boolean[] = []
    answers = [answer(status)]
    stream('/v1/tail', () => {}, (s) => states.push(s), (s) => ended.push(s))
    await vi.advanceTimersByTimeAsync(30000)
    expect(ended).toEqual([status])
    expect(states).toEqual([false])
    expect(calls).toHaveLength(1)
  })

  it('signs out on 401 when it was signed', async () => {
    const out = vi.fn()
    window.addEventListener('sediment:signed-out', out)
    answers = [answer(401)]
    stream('/v1/tail', () => {})
    await vi.advanceTimersByTimeAsync(30000)
    expect(out).toHaveBeenCalledOnce()
    expect(calls).toHaveLength(1)
    window.removeEventListener('sediment:signed-out', out)
  })

  it('stops trying once stopped', async () => {
    answers = [answer(503), answer(503)]
    const stop = stream('/v1/tail', () => {})
    await vi.advanceTimersByTimeAsync(0)
    stop()
    await vi.advanceTimersByTimeAsync(30000)
    expect(calls).toHaveLength(1)
  })
})
