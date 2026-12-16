import { useState } from 'react'
import { errorText, post, setToken } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, Ticks } from '@/components/kit/frame'
import { Logo } from '@/components/kit/Mark'

export function Login({ onIn }: { onIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await post<{ token: string }>('/api/auth/login', { email, password })
      setToken(r.token)
      onIn()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hud-grid flex min-h-full items-center justify-center bg-ground p-4">
      <form onSubmit={submit} className="hud-ticks w-full max-w-[340px] rounded-sm border border-border bg-background p-7" data-lit="">
        <Ticks />
        <Logo className="mb-6" />
        <div className="space-y-4">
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
        <p className="mt-6 text-[12px] text-muted-foreground">
          No account yet? An admin adds you, or on the server: <code className="font-mono text-[11.5px] text-foreground">sediment user:create</code>.
        </p>
      </form>
    </div>
  )
}
