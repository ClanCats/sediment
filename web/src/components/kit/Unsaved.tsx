import { useEffect, useRef, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { Discard } from './FormDialog'

/**
 * Asks before a page with unsaved changes is left. Draw `ask`; call `free` right before leaving on
 * purpose, after a save or a delete.
 */
export function useUnsaved(dirty: boolean): { ask: ReactNode; free: () => void } {
  const freed = useRef(false)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !freed.current && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  // the question closes on either answer, so its closing after Discard must not call the leaving off
  const leaving = useRef(false)
  const keep = () => {
    if (!leaving.current && blocker.state === 'blocked') blocker.reset()
    leaving.current = false
  }
  const discard = () => {
    leaving.current = true
    if (blocker.state === 'blocked') blocker.proceed()
  }
  return {
    ask: <Discard open={blocker.state === 'blocked'} onKeep={keep} onDiscard={discard} />,
    free: () => {
      freed.current = true
    },
  }
}
