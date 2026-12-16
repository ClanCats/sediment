import { createContext, useContext } from 'react'
import type { Me } from './types'

export const MeContext = createContext<Me | null>(null)

/**
 * Who is signed in; only under the signed-in tree.
 */
export function useMe(): Me {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe outside the signed-in tree')
  return me
}
