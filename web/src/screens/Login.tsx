import { useCallback, useEffect, useRef, useState } from 'react'
import { errorText, postData } from '@/lib/api'
import { finishGoogle, googleOffered, RETURN, startGoogle } from '@/lib/google'
import { setSession, type Session } from '@/lib/session'
import { reduced } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Ticks } from '@/components/kit/frame'
import { Logo } from '@/components/kit/Mark'
import { GoogleLogo } from '@phosphor-icons/react'

export function Login({ onIn }: { onIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [google, setGoogle] = useState(false)
  // back from Google: the sign in is finished before anything else is offered
  const [cameBack] = useState(() => location.pathname === RETURN)
  const [returning, setReturning] = useState(cameBack)
  // a refusal of Google's is not the password's
  const [googleError, setGoogleError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  // the card shuts before the app comes up
  const enter = useCallback(() => {
    setLeaving(true)
    setTimeout(onIn, reduced() ? 0 : 130)
  }, [onIn])

  // refused: two short, firm shakes
  const shake = useCallback(() => {
    if (!reduced()) form.current?.animate([{ transform: 'none' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 280, easing: 'ease-in-out' })
  }, [])

  useEffect(() => {
    let on = true
    googleOffered().then((yes) => on && setGoogle(yes))
    return () => {
      on = false
    }
  }, [])

  // once per visit: `enter` changes with `onIn`, which the app makes anew on every render
  const entering = useRef(enter)
  entering.current = enter
  useEffect(() => {
    if (!cameBack) return
    let on = true
    finishGoogle().then(
      () => on && entering.current(),
      (err) => {
        if (!on) return
        setReturning(false)
        setGoogleError(errorText(err))
        shake()
      },
    )
    return () => {
      on = false
    }
  }, [cameBack, shake])

  async function withGoogle() {
    setBusy(true)
    setError('')
    setGoogleError('')
    try {
      location.assign(await startGoogle())
    } catch (err) {
      setGoogleError(errorText(err))
      shake()
      setBusy(false)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setGoogleError('')
    try {
      const { id, secret } = await postData<Session>('/v1/auth/session', { email, password })
      setSession({ id, secret })
      enter()
    } catch (err) {
      setError(errorText(err))
      shake()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hud-grid fade flex min-h-full items-center justify-center bg-ground p-4">
      {/* boot: the card fades up, its ticks close in from outside, the mark assembles, then the fields */}
      <form
        ref={form}
        onSubmit={submit}
        className={cn('hud-ticks lock-on w-full max-w-[340px] rounded-sm border border-border bg-background p-7', leaving ? 'scan-out' : 'fade')}
        style={{ '--lock': '12px', '--lock-delay': '60ms', '--delay': '40ms' } as React.CSSProperties}
        data-lit=""
        data-error={error || googleError ? '' : undefined}
      >
        <Ticks />
        <Logo className="mb-6" boot />
        <div className="enter space-y-4" style={{ '--delay': '380ms' } as React.CSSProperties}>
          <Field label="Email">
            <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </Field>
          <Field label="Password" error={error || undefined}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Button type="submit" className="w-full" disabled={busy || returning}>
            {busy || returning ? 'Signing in…' : 'Sign in'}
          </Button>
          {google && (
            <Button type="button" variant="outline" className="w-full" disabled={busy || returning} onClick={withGoogle}>
              <GoogleLogo />
              Sign in with Google
            </Button>
          )}
          {googleError && (
            <p role="alert" className="text-[12px] text-negative">
              {googleError}
            </p>
          )}
        </div>
        <p className="fade mt-6 text-[12px] text-muted-foreground" style={{ '--delay': '480ms' } as React.CSSProperties}>
          No account yet? An admin adds you, or on the server: <code className="font-mono text-[11.5px] text-foreground">sediment user:create</code>.
        </p>
      </form>
    </div>
  )
}
