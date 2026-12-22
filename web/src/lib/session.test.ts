import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseSession, session, setSession, sign, syncClock } from './session'

const S = { id: 'ab12', secret: 'k'.repeat(64) }

describe('session', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1730540000000 })
    syncClock(new Date().toUTCString())
  })

  afterEach(() => {
    vi.useRealTimers()
    setSession(null)
  })

  // both computed with `openssl dgst -sha256 -hmac`, as nexus-auth's guide shows
  it('signs as nexus-auth checks', () => {
    expect(sign(S, 'GET', '/v1/me')).toBe('Nexus-Sig id=ab12,ts=1730540000,sig=ae4ed87076a94d2d3c1553b11ce01d7e3631755794f05af6823422990436cd18')
    expect(sign(S, 'POST', '/v1/tokens?a=b%20c', '{"name":"Zürich"}')).toBe('Nexus-Sig id=ab12,ts=1730540000,sig=ddd689cc4b0c2f10ea6fd962fb15a658abb976acebda7ae3e0207a9ff81fa89d')
  })

  it('signs the address the browser sends, not the one it was given', () => {
    expect(sign(S, 'POST', '/v1/tokens?a=b c#top', '{"name":"Zürich"}')).toBe(sign(S, 'POST', '/v1/tokens?a=b%20c', '{"name":"Zürich"}'))
  })

  it('keeps a bare ? at the end, as the browser does', () => {
    // openssl again, over `/v1/me?`
    expect(sign(S, 'GET', '/v1/me?')).toBe('Nexus-Sig id=ab12,ts=1730540000,sig=04e3cd4c61346a663a5b333266feafde7e175229fc726fc8f8d398ae300424b6')
  })

  it('is kept as text, and only a whole one is read', () => {
    setSession({ id: 'ab12', secret: 'cd34' })
    expect(localStorage.getItem('sediment.session')).toBe('ab12:cd34')
    expect(session()).toEqual({ id: 'ab12', secret: 'cd34' })
    expect(parseSession('ab12')).toBeNull()
    expect(parseSession(null)).toBeNull()
  })
})
