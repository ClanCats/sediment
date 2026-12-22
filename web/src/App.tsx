import { useEffect, useState, type ReactNode } from 'react'
import { createHashRouter, Link, Navigate, Route, RouterProvider, Routes, useLocation } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { RETURN } from '@/lib/google'
import { session } from '@/lib/session'
import { MeContext, useMe } from '@/lib/me'
import { keys, useMeQuery } from '@/lib/queries'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Failure, Loading } from '@/components/kit/frame'
import { Boundary } from '@/components/kit/Boundary'
import { Shell } from '@/shell/Shell'
import { Login } from '@/screens/Login'
import { Consent } from '@/screens/Consent'
import { Explore } from '@/screens/Explore'
import { Services } from '@/screens/Services'
import { Metrics } from '@/screens/Metrics'
import { MetricEditor } from '@/screens/MetricEditor'
import { Admin } from '@/screens/admin/Admin'
import { ServiceSettings } from '@/screens/admin/ServiceSettings'
import { Guard } from '@/screens/guard/Guard'
import { GuardActor } from '@/screens/guard/GuardActor'
import { RuleEditor } from '@/screens/guard/RuleEditor'
import { Settings } from '@/screens/Settings'

export function App() {
  const qc = useQueryClient()
  const [signedIn, setSignedIn] = useState(!!session())
  const me = useMeQuery(signedIn)

  useEffect(() => {
    const out = () => {
      setSignedIn(false)
      qc.clear()
    }
    window.addEventListener('sediment:signed-out', out)
    return () => window.removeEventListener('sediment:signed-out', out)
  }, [qc])

  const expired = me.error instanceof ApiError && (me.error.status === 401 || me.error.status === 403)
  if (!signedIn || expired) {
    return (
      <Login
        onIn={() => {
          qc.removeQueries({ queryKey: keys.me })
          setSignedIn(true)
        }}
      />
    )
  }
  if (me.isError) return <Failure error={me.error} retry={() => me.refetch()} className="m-6" />
  // an OAuth client sent the browser here to ask (served at that path, outside the hash routes)
  if (location.pathname === '/oauth/consent') return <Consent />
  // back from Google in a browser that is signed in already: nothing to finish
  if (location.pathname === RETURN) history.replaceState(null, '', '/')
  if (!me.data) return <Loading what="sediment" className="p-6" />
  return (
    <MeContext.Provider value={me.data}>
      <TooltipProvider delayDuration={300}>
        <RouterProvider router={router()} />
      </TooltipProvider>
    </MeContext.Provider>
  )
}

// a data router, so an editor can ask before its page is left (useUnsaved); made once, when the
// first signed-in screen shows, and kept over signing out and in
let made: ReturnType<typeof createHashRouter> | undefined
const router = () => (made ??= createHashRouter([{ path: '*', element: <SignedIn /> }]))

function SignedIn() {
  const admin = useMe().role === 'admin'
  return (
    <Shell>
      <Screens>
        <Routes>
          <Route path="/" element={<Navigate to="/explore" replace />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/services" element={<Services />} />
          <Route path="/metrics/:id?" element={<Metrics />} />
          {admin && <Route path="/metrics/new" element={<MetricEditor />} />}
          {admin && <Route path="/metrics/:id/edit" element={<MetricEditor />} />}
          {admin && <Route path="/admin/:section?" element={<Admin />} />}
          {admin && <Route path="/admin/services/:name" element={<ServiceSettings />} />}
          {admin && <Route path="/guard/actors/:id" element={<GuardActor />} />}
          {admin && <Route path="/guard/rules/new" element={<RuleEditor />} />}
          {admin && <Route path="/guard/rules/:id" element={<RuleEditor />} />}
          {admin && <Route path="/guard/:section?" element={<Guard />} />}
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Screens>
    </Shell>
  )
}

// each route gets a fresh try after an error, and scans in when the screen changes
function Screens({ children }: { children: ReactNode }) {
  const at = useLocation()
  const screen = at.pathname.split('/')[1]
  return (
    <div key={screen} className="scan-in scan-edge relative flex min-h-0 flex-1 flex-col">
      <Boundary reset={at.pathname}>{children}</Boundary>
    </div>
  )
}

function NotFound() {
  return (
    <div className="p-6 text-[13px] text-muted-foreground">
      <p className="mb-2">Nothing here.</p>
      <Link to="/explore" className="text-foreground underline underline-offset-2">
        Go to Explore
      </Link>
    </div>
  )
}
