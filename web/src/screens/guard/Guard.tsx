import { useNavigate, useParams } from 'react-router'
import { LineTabs, Page, Toolbar } from '@/components/kit/frame'
import { ActorsTab } from './ActorsTab'
import { AllowTab } from './AllowTab'
import { BansTab } from './BansTab'
import { RulesTab } from './RulesTab'
import { TokensTab } from './TokensTab'

type Section = 'bans' | 'actors' | 'rules' | 'allow' | 'tokens'

/**
 * Guard: the actors (clients) of the services that name an actor attribute, the bans rules and
 * admins put on them, the rules, the allow list, and the tokens firewalls fetch the blocklist with.
 */
export function Guard() {
  const { section = 'bans' } = useParams()
  const go = useNavigate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Toolbar title="Guard" />
      <div className="flex-none px-6 max-md:px-4">
        <LineTabs<Section>
          value={section as Section}
          onChange={(s) => go(`/guard/${s}`)}
          tabs={[
            { id: 'bans', label: 'Bans' },
            { id: 'actors', label: 'Actors' },
            { id: 'rules', label: 'Rules' },
            { id: 'allow', label: 'Allow list' },
            { id: 'tokens', label: 'List tokens' },
          ]}
        />
      </div>
      <Page>
        {section === 'bans' && <BansTab />}
        {section === 'actors' && <ActorsTab />}
        {section === 'rules' && <RulesTab />}
        {section === 'allow' && <AllowTab />}
        {section === 'tokens' && <TokensTab />}
      </Page>
    </div>
  )
}
