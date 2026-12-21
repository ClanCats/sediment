import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import { Barricade, ChartLine, Gear, ListMagnifyingGlass, ShieldCheck, Stack } from '@phosphor-icons/react'
import { useMe } from '@/lib/me'
import { cn } from '@/lib/utils'
import { Mark } from '@/components/kit/Mark'

const NAV = [
  { to: '/explore', label: 'Explore', icon: ListMagnifyingGlass },
  { to: '/services', label: 'Services', icon: Stack },
  { to: '/metrics', label: 'Metrics', icon: ChartLine },
  { to: '/guard', label: 'Guard', icon: Barricade, admin: true },
  { to: '/admin', label: 'Admin', icon: ShieldCheck, admin: true },
  { to: '/settings', label: 'Settings', icon: Gear },
]

/**
 * The frame every signed-in screen sits in: a narrow rail with the screens on the left, the
 * screen on the right. The highlight of the open screen is one element that glides between them.
 */
export function Shell({ children }: { children: ReactNode }) {
  const me = useMe()
  const at = useLocation()
  const nav = NAV.filter((n) => !n.admin || me.role === 'admin')
  const open = nav.findIndex((n) => at.pathname === n.to || at.pathname.startsWith(`${n.to}/`))
  return (
    <div className="flex h-full min-h-0 bg-ground">
      <nav className="flex w-[188px] flex-none flex-col border-r border-border bg-sidebar max-md:w-[52px]">
        <div className="flex h-11 items-center gap-2 border-b border-border px-3.5">
          <Mark size={20} />
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-foreground max-md:hidden">sediment</span>
        </div>
        <div className="relative flex flex-col gap-px p-2">
          {open >= 0 && <span className="nav-edge" style={{ transform: `translateY(${open * 29}px)` }} aria-hidden="true" />}
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                cn(
                  'group relative flex h-7 items-center gap-2.5 rounded-xs px-2 text-[13px] transition-colors duration-(--dur-snap)',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )
              }
            >
              <n.icon size={15} className="flex-none transition-transform duration-(--dur-snap) group-hover:translate-x-px" />
              <span className="max-md:hidden">{n.label}</span>
            </NavLink>
          ))}
        </div>
        <div className="mt-auto border-t border-border px-3.5 py-3 max-md:hidden">
          <p className="truncate text-[12px] text-foreground">{me.email}</p>
          <p className="font-mono text-[11px] text-faint">{me.role}</p>
        </div>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col bg-background">{children}</main>
    </div>
  )
}
