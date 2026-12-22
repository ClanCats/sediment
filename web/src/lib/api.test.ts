import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, errorText, signOut } from './api'
import { session, setSession, sign, syncClock } from './session'

const ME = { id: 'ab12', secret: 'cd34' }

function reply(status: number, body: unknown = null, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers })
}

describe('api', () => {
  let sent: { url: string; init: RequestInit }[]
  let next: Response
  let queue: Response[]

  beforeEach(() => {
    sent = []
    queue = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      return queue.shift() ?? next
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    setSession(null)
    syncClock(new Date().toUTCString())
  })

  it('sends signed JSON and reads JSON back', async () => {
    vi.useFakeTimers({ now: 1730540000000 })
    syncClock(new Date().toUTCString())
    setSession(ME)
    next = reply(200, { ok: true })
    expect(await api('/v1/x', { method: 'POST', body: { a: 1 } })).toEqual({ ok: true })
    const h = sent[0].init.headers as Record<string, string>
    expect(h.Authorization).toBe(sign(ME, 'POST', '/v1/x', '{"a":1}'))
    expect(h['Content-Type']).toBe('application/json')
    expect(sent[0].init.body).toBe('{"a":1}')
  })

  it('answers nothing for 204', async () => {
    next = reply(204)
    expect(await api('/v1/x', { method: 'DELETE' })).toBeUndefined()
  })

  it('turns a problem into an ApiError with its field errors', async () => {
    next = reply(422, { title: 'Invalid', detail: 'the input is wrong', errors: [{ field: 'name', code: 'max', message: 'too long' }] })
    const e = (await api('/v1/x').catch((x) => x)) as ApiError
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(422)
    expect(e.message).toBe('the input is wrong')
    expect(e.fields).toEqual([{ field: 'name', code: 'max', message: 'too long' }])
    expect(errorText(e)).toBe('too long')
    // a body that is no JSON still makes an error
    next = reply(502, '<html>bad gateway</html>')
    expect(errorText(await api('/v1/x').catch((x) => x))).toMatch(/^502/)
  })

  it('signs out on 401 only when the request was signed', async () => {
    const out = vi.fn()
    window.addEventListener('sediment:signed-out', out)
    next = reply(401, { detail: 'sign in first' })
    await api('/v1/me').catch(() => {})
    expect(out).not.toHaveBeenCalled()
    setSession(ME)
    next = reply(401, { detail: 'sign in first' })
    await api('/v1/me').catch(() => {})
    expect(out).toHaveBeenCalledOnce()
    expect(session()).toBeNull()
    window.removeEventListener('sediment:signed-out', out)
  })

  it('leaves a newer session alone when an older one is refused late', async () => {
    setSession(ME)
    next = reply(401, { reason: 'session_ended' })
    const late = api('/v1/me').catch(() => {})
    setSession({ id: 'ef56', secret: 'cd34' })
    await late
    expect(session()?.id).toBe('ef56')
  })

  it('signs again on the server clock when its own is off', async () => {
    vi.useFakeTimers({ now: 1730540000000 })
    syncClock(new Date().toUTCString())
    setSession(ME)
    const ts = (i: number) => /ts=(\d+)/.exec((sent[i].init.headers as Record<string, string>).Authorization)?.[1]
    queue = [reply(401, { reason: 'signature_stale' }, { Date: new Date(1730540600000).toUTCString() })]
    next = reply(200, { ok: true })
    expect(await api('/v1/x')).toEqual({ ok: true })
    expect([ts(0), ts(1)]).toEqual(['1730540000', '1730540600'])
    // and keeps to it
    next = reply(200, { ok: true })
    await api('/v1/x')
    expect(sent).toHaveLength(3)
    expect(ts(2)).toBe('1730540600')
  })

  it('tries the server clock once, then signs out', async () => {
    setSession(ME)
    const stale = () => reply(401, { reason: 'signature_stale' }, { Date: new Date().toUTCString() })
    queue = [stale(), stale(), stale()]
    await api('/v1/x').catch(() => {})
    expect(sent).toHaveLength(2)
    expect(session()).toBeNull()
  })

  it('ends the session on the server when signing out, and forgets it even when that fails', async () => {
    const out = vi.fn()
    window.addEventListener('sediment:signed-out', out)
    setSession(ME)
    next = reply(503)
    signOut()
    expect(session()).toBeNull()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toBe('/v1/auth/session')
    expect(sent[0].init.method).toBe('DELETE')
    expect((sent[0].init.headers as Record<string, string>).Authorization).toMatch(/^Nexus-Sig id=ab12,/)
    expect(out).toHaveBeenCalledOnce()
    window.removeEventListener('sediment:signed-out', out)
  })
})
