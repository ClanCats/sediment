import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { finishGoogle, googleOffered, local, startGoogle } from './google'
import { session, setSession } from './session'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

describe('google', () => {
  let sent: { url: string; init: RequestInit }[]
  let next: Response

  beforeEach(() => {
    sent = []
    sessionStorage.clear()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init })
      return next.clone()
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setSession(null)
    history.replaceState(null, '', '/')
  })

  async function start(from: string) {
    history.replaceState(null, '', from)
    next = json(201, { url: 'https://accounts.google.com/x', attempt: 'a1', binding: 'b1' })
    return startGoogle()
  }

  it('is offered only when the server says so', async () => {
    next = json(200, { data: { google: true } })
    expect(await googleOffered()).toBe(true)
    next = json(200, { data: { google: false } })
    expect(await googleOffered()).toBe(false)
    next = json(500, {})
    expect(await googleOffered()).toBe(false)
  })

  it('trades the return for a session, once, and goes back to where it started', async () => {
    expect(await start('/oauth/consent?request=r1#x')).toBe('https://accounts.google.com/x')
    history.replaceState(null, '', '/signed-in?attempt=a1&proof=p1')
    sent = []
    next = json(201, { data: { id: 'ab12', secret: 'cd34' } })
    const both = [finishGoogle(), finishGoogle()]
    // the proof is gone before anything is answered
    expect(location.search).toBe('')
    await Promise.all(both)
    expect(sent.map((s) => [s.url, s.init.body])).toEqual([['/v1/auth/google', '{"attempt":"a1","proof":"p1","binding":"b1"}']])
    expect(session()).toEqual({ id: 'ab12', secret: 'cd34' })
    expect(location.pathname + location.search + location.hash).toBe('/oauth/consent?request=r1#x')
  })

  it.each([
    ['access_denied', /cancelled/],
    ['expired', /expired/],
    ['failed', /did not work/],
  ])('says what %s means and claims nothing', async (error, text) => {
    await start('/oauth/consent?request=r1')
    sent = []
    history.replaceState(null, '', `/signed-in?attempt=a1&proof=p1&error=${error}`)
    await expect(finishGoogle()).rejects.toThrow(text)
    expect(sent).toEqual([])
    expect(session()).toBeNull()
    // the password can still finish what brought them here
    expect(location.pathname + location.search).toBe('/oauth/consent?request=r1')
  })

  it('claims nothing in a tab that started nothing', async () => {
    history.replaceState(null, '', '/signed-in?attempt=a1&proof=p1')
    await expect(finishGoogle()).rejects.toThrow(/expired/)
    expect(sent).toEqual([])
  })

  it('passes on why the server refused', async () => {
    await start('/')
    history.replaceState(null, '', '/signed-in?attempt=a1&proof=p1')
    next = json(403, { detail: 'there is no user x@example.com here' })
    await expect(finishGoogle()).rejects.toThrow('there is no user x@example.com here')
    expect(session()).toBeNull()
  })

  it('goes back to addresses of this site only', () => {
    expect(local('/#/explore?q=a')).toBe('/#/explore?q=a')
    for (const bad of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', '/signed-in?attempt=1', '/.//evil.example']) expect(local(bad)).toBe('/')
  })
})
