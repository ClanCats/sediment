import { useRef, useState } from 'react'
import { errorText, post, setToken } from '@/lib/api'
import { reduced } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Ticks } from '@/components/kit/frame'
import { Logo } from '@/components/kit/Mark'

export function Login({ onIn }: { onIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await post<{ data: { token: string } }>('/v1/auth/login', { email, password }).then((r) => r.data)
      setToken(r.token)
      // the card shuts before the app comes up
      setLeaving(true)
      setTimeout(onIn, reduced() ? 0 : 130)
    } catch (err) {
      setError(errorText(err))
      // refused: two short, firm shakes
      if (!reduced()) form.current?.animate([{ transform: 'none' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 280, easing: 'ease-in-out' })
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
        data-error={error ? '' : undefined}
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
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </div>
        <p className="fade mt-6 text-[12px] text-muted-foreground" style={{ '--delay': '480ms' } as React.CSSProperties}>
          No account yet? An admin adds you, or on the server: <code className="font-mono text-[11.5px] text-foreground">sediment user:create</code>.
        </p>
      </form>
    </div>
  )
}
