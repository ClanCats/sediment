// Every server read and write the screens use, as react-query hooks.

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { del, get, patch, post } from './api'
import type { EventPage, FilterLevel, Grant, Key, Me, RedactRule, ServerStats, Service, Token, User } from './types'

export const keys = {
  me: ['me'] as const,
  services: ['services'] as const,
  events: (q: string) => ['events', q] as const,
  users: ['admin', 'users'] as const,
  keys: ['admin', 'keys'] as const,
  stats: ['admin', 'stats'] as const,
  tokens: ['tokens'] as const,
  grants: ['grants'] as const,
}

export const useMeQuery = (enabled: boolean) => useQuery({ queryKey: keys.me, queryFn: () => get<Me>('/api/me'), enabled, retry: false })

export const useServices = () => useQuery({ queryKey: keys.services, queryFn: () => get<{ services: Service[] }>('/api/services').then((r) => r.services) })

/** Pages of events for the API query `q` (without cursor and limit), following `next`. */
export function useEvents(q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: keys.events(q),
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams(q)
      p.set('limit', '200')
      if (pageParam) p.set('cursor', pageParam)
      return get<EventPage>(`/api/events?${p}`)
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
    staleTime: 5000,
  })
}

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => get<{ users: User[] }>('/api/admin/users').then((r) => r.users) })
export const useKeys = () => useQuery({ queryKey: keys.keys, queryFn: () => get<{ keys: Key[] }>('/api/admin/keys').then((r) => r.keys) })
export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: () => get<ServerStats>('/api/admin/stats'), refetchInterval: 5000 })
export const useTokens = () => useQuery({ queryKey: keys.tokens, queryFn: () => get<{ tokens: Token[] }>('/api/tokens').then((r) => r.tokens) })
export const useGrants = () => useQuery({ queryKey: keys.grants, queryFn: () => get<{ items: Grant[] }>('/oauth/grants').then((r) => r.items) })

function useInvalidate(...ks: readonly (readonly string[])[]) {
  const qc = useQueryClient()
  return () => Promise.all(ks.map((k) => qc.invalidateQueries({ queryKey: k })))
}

export function useCreateService() {
  const done = useInvalidate(keys.services)
  return useMutation({ mutationFn: (name: string) => post<Service>('/api/admin/services', { name }), onSuccess: done })
}

export function useUpdateService() {
  const done = useInvalidate(keys.services)
  return useMutation({
    mutationFn: ({ name, ...body }: { name: string; retention_days?: number; quota_bytes_day?: number; redact?: RedactRule[]; filter?: FilterLevel }) => patch<Service>(`/api/admin/services/${encodeURIComponent(name)}`, body),
    onSuccess: done,
    // the dialog shows the error itself
    meta: { quiet: true },
  })
}

export function useCreateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (body: { email: string; password: string; role: string; services: string[] }) => post<User>('/api/admin/users', body), onSuccess: done, meta: { quiet: true } })
}

export function useUpdateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: ({ id, ...body }: { id: number; role?: string; services?: string[]; password?: string }) => patch<User>(`/api/admin/users/${id}`, body), onSuccess: done, meta: { quiet: true } })
}

export function useDeleteUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (id: number) => del(`/api/admin/users/${id}`), onSuccess: done })
}

export function useCreateKey() {
  const done = useInvalidate(keys.keys, keys.services)
  return useMutation({ mutationFn: (body: { service: string; name: string }) => post<{ token: string; service: string; name: string }>('/api/admin/keys', body), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeKey() {
  const done = useInvalidate(keys.keys)
  return useMutation({ mutationFn: (id: string) => del(`/api/admin/keys/${encodeURIComponent(id)}`), onSuccess: done })
}

export function useCreateToken() {
  const done = useInvalidate(keys.tokens)
  return useMutation({ mutationFn: (name: string) => post<{ token: string; name: string }>('/api/tokens', { name }), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeToken() {
  const done = useInvalidate(keys.tokens)
  return useMutation({ mutationFn: (id: string) => del(`/api/tokens/${encodeURIComponent(id)}`), onSuccess: done })
}

export function useDropGrant() {
  const done = useInvalidate(keys.grants)
  return useMutation({ mutationFn: (id: string) => del(`/oauth/grants/${encodeURIComponent(id)}`), onSuccess: done })
}
