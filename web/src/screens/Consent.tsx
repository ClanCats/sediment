import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { errorText, get, post } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Failure, Loading, Ticks } from '@/components/kit/frame'
import { Logo } from '@/components/kit/Mark'

// What an OAuth client (claude.ai, an MCP client) asks for, as GET /oauth/requests/{id} answers it.
type Asked = {
  id: string
  client: { id: string; name: string }
  redirect: string
  resource: { name: string; title: string; url: string }
  scopes: string[]
  granted_before: boolean
}

/**
 * The page OAuth sends the browser to (`/oauth/consent?request=…`): who wants in, Allow or Deny.
 * The answer says where the browser goes back to. Signing in comes first, through `App`.
 */
export function Consent() {
  const id = new URLSearchParams(location.search).get('request') ?? ''
  const asked = useQuery({ queryKey: ['oauth', id], queryFn: () => get<Asked>(`/oauth/requests/${encodeURIComponent(id)}`), retry: false, enabled: !!id })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function answer(allow: boolean) {
    setBusy(true)
    setError('')
    try {
      const r = await post<{ redirect: string }>(`/oauth/requests/${encodeURIComponent(id)}`, { allow })
      location.assign(r.redirect)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  // asked and allowed before, with the same scopes: no need to ask again
  const again = asked.data?.granted_before
  useEffect(() => {
    if (again) void answer(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again])

  return (
    <div className="hud-grid flex min-h-full items-center justify-center bg-ground p-4">
      <div className="hud-ticks w-full max-w-[380px] rounded-sm border border-border bg-background p-7" data-lit="">
        <Ticks />
        <Logo className="mb-6" />
        {!id && <p className="text-[13px] text-muted-foreground">This link has no request in it.</p>}
        {asked.isLoading && <Loading what="the request" />}
        {asked.isError && <Failure error={asked.error} />}
        {asked.data && (
          <div className="space-y-5">
            <p className="text-[13px] leading-relaxed">
              <span className="font-medium text-foreground">{asked.data.client.name}</span> wants to read the logs you may see through{' '}
              <span className="font-medium text-foreground">{asked.data.resource.title || asked.data.resource.name}</span>: search, traces, the live tail and service numbers, read-only.
            </p>
            <dl className="space-y-1 font-mono text-[11.5px] text-muted-foreground">
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 uppercase tracking-wider text-faint">Back to</dt>
                <dd className="truncate">{new URL(asked.data.redirect).host || asked.data.redirect}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 uppercase tracking-wider text-faint">Scopes</dt>
                <dd>{asked.data.scopes.join(' ') || 'all'}</dd>
              </div>
            </dl>
            {error && <p className="text-[12px] text-negative">{error}</p>}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={busy} onClick={() => answer(true)}>
                {busy ? 'Connecting…' : 'Allow'}
              </Button>
              <Button variant="outline" className="flex-1" disabled={busy} onClick={() => answer(false)}>
                Deny
              </Button>
            </div>
            <p className="text-[12px] text-muted-foreground">You can disconnect it again in Settings.</p>
          </div>
        )}
      </div>
    </div>
  )
}
