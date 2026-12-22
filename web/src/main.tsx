import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'
import { errorText } from '@/lib/api'
import { parseSession, setSession } from '@/lib/session'
import { applyTheme } from '@/lib/prefs'
import { Toaster } from '@/components/ui/sonner'
import { App } from './App'
import './index.css'

// dev only: `?session=<id>:<secret>` signs this browser in, for screenshot tools that start with empty storage
if (import.meta.env.DEV) {
  const q = new URLSearchParams(location.search)
  const s = parseSession(q.get('session'))
  if (s) {
    setSession(s)
    q.delete('session')
    const rest = q.toString()
    history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`)
  }
}

applyTheme()
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme)

const client = new QueryClient({
  // a change that failed says why, unless its screen shows that itself (`meta: { quiet: true }`)
  mutationCache: new MutationCache({ onError: (e, _v, _r, m) => void (m.meta?.quiet || toast.error(errorText(e))) }),
  defaultOptions: { queries: { staleTime: 15000, refetchOnWindowFocus: false } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
      <Toaster />
    </QueryClientProvider>
  </StrictMode>,
)
