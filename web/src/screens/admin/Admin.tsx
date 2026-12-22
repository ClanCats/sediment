import { useNavigate, useParams } from 'react-router'
import { useStats } from '@/lib/queries'
import { LineTabs, Page, Toolbar } from '@/components/kit/frame'
import { KeysTab } from './KeysTab'
import { ServerTab, problemsOf } from './ServerTab'
import { ServicesTab } from './ServicesTab'
import { UsersTab } from './UsersTab'

type Section = 'users' | 'keys' | 'services' | 'server'

/**
 * What admins manage: who may read, which producers may send, how each service is kept and
 * redacted, and how the server is doing.
 */
export function Admin() {
  const { section = 'users' } = useParams()
  const go = useNavigate()
  const stats = useStats()
  const problems = stats.data ? problemsOf(stats.data) : []
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Admin" />
      <div className="flex-none px-6 max-md:px-4">
        <LineTabs<Section>
          value={section as Section}
          onChange={(s) => go(`/admin/${s}`)}
          tabs={[
            { id: 'users', label: 'Users' },
            { id: 'keys', label: 'Ingest tokens' },
            { id: 'services', label: 'Services' },
            { id: 'server', label: 'Server', count: problems.length ? <span className={problems.some((p) => p.bad) ? 'text-negative' : 'text-warning'} aria-label={`${problems.length} to look at`}>{problems.length}</span> : undefined },
          ]}
        />
      </div>
      <Page>
        {section === 'users' && <UsersTab />}
        {section === 'keys' && <KeysTab />}
        {section === 'services' && <ServicesTab />}
        {section === 'server' && <ServerTab />}
      </Page>
    </div>
  )
}
