// Every server read and write the screens use, as react-query hooks.

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { del, get, patch, post } from './api'

/** What every answer but a page of events holds its model or list in. */
type Data<T> = { data: T }

const data = <T,>(p: Promise<Data<T>>) => p.then((r) => r.data)
import type { EventPage, FilterLevel, Grant, GuardActor, GuardActorDetail, GuardAllowed, GuardBan, GuardRule, GuardTrial, Instance, Key, Me, RedactRule, ServerStats, Service, Token, User } from './types'

export const keys = {
  me: ['me'] as const,
  services: ['services'] as const,
  instances: (services: string[]) => ['instances', ...services] as const,
  events: (q: string) => ['events', q] as const,
  users: ['admin', 'users'] as const,
  keys: ['admin', 'keys'] as const,
  stats: ['admin', 'stats'] as const,
  tokens: ['tokens'] as const,
  grants: ['grants'] as const,
  guard: ['guard'] as const,
  bans: (q: string) => ['guard', 'bans', q] as const,
  actors: (q: string) => ['guard', 'actors', q] as const,
  actor: (id: number) => ['guard', 'actor', id] as const,
  rules: ['guard', 'rules'] as const,
  allow: ['guard', 'allow'] as const,
  listTokens: ['guard', 'tokens'] as const,
}

export const useMeQuery = (enabled: boolean) => useQuery({ queryKey: keys.me, queryFn: () => data(get<Data<Me>>('/v1/me')), enabled, retry: false })

export const useServices = () => useQuery({ queryKey: keys.services, queryFn: () => data(get<Data<Service[]>>('/v1/services')) })

/** The hosts `services` sent from (every service when empty), the most recently seen first. */
export function useInstances(services: string[]) {
  return useQuery({
    queryKey: keys.instances(services),
    queryFn: () => {
      const p = new URLSearchParams()
      if (services.length) p.set('service', services.join(','))
      return data(get<Data<Instance[]>>(`/v1/instances?${p}`))
    },
    staleTime: 60_000,
  })
}

/** Pages of events for the API query `q` (without cursor and limit), following `next`. */
export function useEvents(q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: keys.events(q),
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams(q)
      p.set('limit', '200')
      if (pageParam) p.set('cursor', pageParam)
      return get<EventPage>(`/v1/events?${p}`)
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
    staleTime: 5000,
    // a new filter keeps the rows it replaces on screen (stepped back) until its own are in
    placeholderData: keepPreviousData,
  })
}

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => data(get<Data<User[]>>('/v1/admin/users')) })
export const useKeys = () => useQuery({ queryKey: keys.keys, queryFn: () => data(get<Data<Key[]>>('/v1/admin/keys')) })
export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: () => data(get<Data<ServerStats>>('/v1/admin/stats')), refetchInterval: 5000 })
export const useTokens = () => useQuery({ queryKey: keys.tokens, queryFn: () => data(get<Data<Token[]>>('/v1/tokens')) })
export const useGrants = () => useQuery({ queryKey: keys.grants, queryFn: () => get<{ items: Grant[] }>('/oauth/grants').then((r) => r.items) })

function useInvalidate(...ks: readonly (readonly string[])[]) {
  const qc = useQueryClient()
  return () => Promise.all(ks.map((k) => qc.invalidateQueries({ queryKey: k })))
}

export function useCreateService() {
  const done = useInvalidate(keys.services)
  return useMutation({ mutationFn: (name: string) => data(post<Data<Service>>('/v1/admin/services', { name })), onSuccess: done })
}

export function useUpdateService() {
  const done = useInvalidate(keys.services)
  return useMutation({
    mutationFn: ({ name, ...body }: { name: string; retention_days?: number; quota_bytes_day?: number; redact?: RedactRule[]; filter?: FilterLevel; actor_attr?: string; actor_kind?: string }) => data(patch<Data<Service>>(`/v1/admin/services/${encodeURIComponent(name)}`, body)),
    onSuccess: done,
    // the dialog shows the error itself
    meta: { quiet: true },
  })
}

export function useCreateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (body: { email: string; password: string; role: string; services: string[] }) => data(post<Data<User>>('/v1/admin/users', body)), onSuccess: done, meta: { quiet: true } })
}

export function useUpdateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: ({ id, ...body }: { id: number; role?: string; services?: string[]; password?: string }) => data(patch<Data<User>>(`/v1/admin/users/${id}`, body)), onSuccess: done, meta: { quiet: true } })
}

export function useDeleteUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/users/${id}`), onSuccess: done })
}

export function useCreateKey() {
  const done = useInvalidate(keys.keys, keys.services)
  return useMutation({ mutationFn: (body: { service: string; name: string }) => data(post<Data<{ token: string; service: string; name: string }>>('/v1/admin/keys', body)), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeKey() {
  const done = useInvalidate(keys.keys)
  return useMutation({ mutationFn: (id: string) => del(`/v1/admin/keys/${encodeURIComponent(id)}`), onSuccess: done })
}

export function useCreateToken() {
  const done = useInvalidate(keys.tokens)
  return useMutation({ mutationFn: (name: string) => data(post<Data<{ token: string; name: string }>>('/v1/tokens', { name })), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeToken() {
  const done = useInvalidate(keys.tokens)
  return useMutation({ mutationFn: (id: string) => del(`/v1/tokens/${encodeURIComponent(id)}`), onSuccess: done })
}

export function useDropGrant() {
  const done = useInvalidate(keys.grants)
  return useMutation({ mutationFn: (id: string) => del(`/oauth/grants/${encodeURIComponent(id)}`), onSuccess: done })
}

// ---- guard --------------------------------------------------------------------------------------

/** Bans by `state` (active, released, all) and a part of the value, newest first. */
export const useBans = (state: string, q: string) =>
  useQuery({
    queryKey: keys.bans(`${state}:${q}`),
    queryFn: () => {
      const p = new URLSearchParams({ state, limit: '500' })
      if (q) p.set('q', q)
      return data(get<Data<GuardBan[]>>(`/v1/admin/guard/bans?${p}`))
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })

/** Actors sorted by `sort` (last_seen, events, strikes, recent), whose value holds `q`. */
export const useActors = (sort: string, q: string) =>
  useQuery({
    queryKey: keys.actors(`${sort}:${q}`),
    queryFn: () => {
      const p = new URLSearchParams({ sort, limit: '200' })
      if (q) p.set('q', q)
      return data(get<Data<GuardActor[]>>(`/v1/admin/guard/actors?${p}`))
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })

export const useActor = (id: number) => useQuery({ queryKey: keys.actor(id), queryFn: () => data(get<Data<GuardActorDetail>>(`/v1/admin/guard/actors/${id}`)) })
export const useRules = () => useQuery({ queryKey: keys.rules, queryFn: () => data(get<Data<GuardRule[]>>('/v1/admin/guard/rules')) })
export const useAllowed = () => useQuery({ queryKey: keys.allow, queryFn: () => data(get<Data<GuardAllowed[]>>('/v1/admin/guard/allowed')) })
export const useListTokens = () => useQuery({ queryKey: keys.listTokens, queryFn: () => data(get<Data<Token[]>>('/v1/admin/guard/tokens')) })

export function useBan() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (body: { kind: string; value: string; note: string; release_after?: string }) => data(post<Data<GuardBan>>('/v1/admin/guard/bans', body)), onSuccess: done, meta: { quiet: true } })
}

export function useRelease() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: ({ id, note }: { id: number; note: string }) => data(post<Data<GuardBan>>(`/v1/admin/guard/bans/${id}/releases`, { note })), onSuccess: done, meta: { quiet: true } })
}

/** What a rule form sends: spans as text (`1d`, `never`). */
export type RuleBody = { name: string; when: string; within: string; unless: string; kind: string; services: string[]; mode: string; release_after: string; enabled: boolean; note: string }

export function useSaveRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({
    mutationFn: ({ id, ...body }: RuleBody & { id?: number }) => (id ? data(patch<Data<GuardRule>>(`/v1/admin/guard/rules/${id}`, body)) : data(post<Data<GuardRule>>('/v1/admin/guard/rules', body))),
    onSuccess: done,
    meta: { quiet: true },
  })
}

export function useToggleRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({ mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => data(patch<Data<GuardRule>>(`/v1/admin/guard/rules/${id}`, { enabled })), onSuccess: done })
}

export function useDeleteRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/guard/rules/${id}`), onSuccess: done })
}

export function useTrial() {
  return useMutation({ mutationFn: (body: { when: string; within: string; unless: string; kind: string; services: string[]; from: string }) => data(post<Data<GuardTrial>>('/v1/admin/guard/rules/trials', body)), meta: { quiet: true } })
}

export function useAllow() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (body: { kind: string; value: string; note: string }) => data(post<Data<GuardAllowed>>('/v1/admin/guard/allowed', body)), onSuccess: done, meta: { quiet: true } })
}

export function useDisallow() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/guard/allowed/${id}`), onSuccess: done })
}

export function useCreateListToken() {
  const done = useInvalidate(keys.listTokens)
  return useMutation({ mutationFn: (name: string) => data(post<Data<{ token: string; name: string }>>('/v1/admin/guard/tokens', { name })), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeListToken() {
  const done = useInvalidate(keys.listTokens)
  return useMutation({ mutationFn: (id: string) => del(`/v1/admin/guard/tokens/${encodeURIComponent(id)}`), onSuccess: done })
}
