import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, errorText, setToken } from './api'

function reply(status: number, body: unknown = null): Response {
  return new Response(body === null ? null : typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('api', () => {
  let sent: { url: string; init: RequestInit }[]
  let next: Response

  beforeEach(() => {
    sent = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      return next
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setToken(null)
  })

  it('sends JSON with the bearer token and reads JSON back', async () => {
    setToken('sed_me')
    next = reply(200, { ok: true })
    expect(await api('/api/x', { method: 'POST', body: { a: 1 } })).toEqual({ ok: true })
    const h = sent[0].init.headers as Record<string, string>
    expect(h.Authorization).toBe('Bearer sed_me')
    expect(h['Content-Type']).toBe('application/json')
    expect(sent[0].init.body).toBe('{"a":1}')
  })

  it('answers nothing for 204', async () => {
    next = reply(204)
    expect(await api('/api/x', { method: 'DELETE' })).toBeUndefined()
  })

  it('turns a problem into an ApiError with its field errors', async () => {
    next = reply(422, { title: 'Invalid', detail: 'the input is wrong', errors: [{ field: 'name', code: 'max', message: 'too long' }] })
    const e = (await api('/api/x').catch((x) => x)) as ApiError
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(422)
    expect(e.message).toBe('the input is wrong')
    expect(e.fields).toEqual([{ field: 'name', code: 'max', message: 'too long' }])
    expect(errorText(e)).toBe('too long')
    // a body that is no JSON still makes an error
    next = reply(502, '<html>bad gateway</html>')
    expect(errorText(await api('/api/x').catch((x) => x))).toMatch(/^502/)
  })

  it('signs out on 401 only when the request carried a token', async () => {
    const out = vi.fn()
    window.addEventListener('sediment:signed-out', out)
    next = reply(401, { detail: 'sign in first' })
    await api('/api/me').catch(() => {})
    expect(out).not.toHaveBeenCalled()
    setToken('sed_old')
    next = reply(401, { detail: 'sign in first' })
    await api('/api/me').catch(() => {})
    expect(out).toHaveBeenCalledOnce()
    window.removeEventListener('sediment:signed-out', out)
  })
})
