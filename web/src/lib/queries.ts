// Every server read and write the screens use, as react-query hooks.

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { del, get, getData, patchData, postData } from './api'
import { fieldsOf } from './fields'
import type { BanPage, EventPage, FilterLevel, Grant, GuardActor, GuardActorDetail, GuardAllowed, GuardBan, GuardRule, GuardTrial, Instance, Key, Me, Metric, MetricEpisode, MetricSeries, MetricTraining, MetricTrial, RedactRule, Resolution, ServerStats, Service, Token, User } from './types'

export const keys = {
  me: ['me'] as const,
  services: ['services'] as const,
  instances: (services: string[]) => ['instances', ...services] as const,
  events: (q: string) => ['events', q] as const,
  fields: (services: string[]) => ['fields', ...services] as const,
  users: ['admin', 'users'] as const,
  keys: ['admin', 'keys'] as const,
  stats: ['admin', 'stats'] as const,
  tokens: ['tokens'] as const,
  grants: ['grants'] as const,
  guard: ['guard'] as const,
  bans: (q: string) => ['guard', 'bans', q] as const,
  banCounts: ['guard', 'ban-counts'] as const,
  actors: (q: string) => ['guard', 'actors', q] as const,
  actor: (id: number) => ['guard', 'actor', id] as const,
  rules: ['guard', 'rules'] as const,
  allow: ['guard', 'allow'] as const,
  listTokens: ['guard', 'tokens'] as const,
  metrics: ['metrics'] as const,
  metric: (id: number) => ['metrics', id] as const,
  series: (id: number, q: string) => ['metrics', id, 'series', q] as const,
  recentSeries: ['metrics', 'series'] as const,
  metricEvents: (id: number, q: string) => ['metrics', id, 'events', q] as const,
  episodes: (id: number) => ['metrics', id, 'episodes'] as const,
}

export const useMeQuery = (enabled: boolean) => useQuery({ queryKey: keys.me, queryFn: () => getData<Me>('/v1/me'), enabled, retry: false })

export const useServices = () => useQuery({ queryKey: keys.services, queryFn: () => getData<Service[]>('/v1/services') })

/** The hosts `services` sent from (every service when empty), the most recently seen first. */
export function useInstances(services: string[]) {
  return useQuery({
    queryKey: keys.instances(services),
    queryFn: () => {
      const p = new URLSearchParams()
      if (services.length) p.set('service', services.join(','))
      return getData<Instance[]>(`/v1/instances?${p}`)
    },
    staleTime: 60_000,
  })
}

// pages of the events at `path` for the query `q`, 200 at a time, following `next`
const eventPages = (path: string, q: string) => ({
  queryFn: ({ pageParam }: { pageParam: string }) => {
    const p = new URLSearchParams(q)
    p.set('limit', '200')
    if (pageParam) p.set('cursor', pageParam)
    return get<EventPage>(`${path}?${p}`)
  },
  initialPageParam: '',
  getNextPageParam: (last: EventPage) => last.next ?? undefined,
})

/** Pages of events for the API query `q` (without cursor and limit), following `next`. */
export function useEvents(q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: keys.events(q),
    ...eventPages('/v1/events', q),
    enabled,
    staleTime: 5000,
    // a new filter keeps the rows it replaces on screen (stepped back) until its own are in
    placeholderData: keepPreviousData,
  })
}

/**
 * The fields a condition can read on the events of `services` (every service when empty), with a
 * few values each, from the newest events: something to pick from, not all there is.
 */
export function useFields(services: string[]) {
  return useQuery({
    queryKey: keys.fields(services),
    queryFn: () => {
      const p = new URLSearchParams({ limit: '200', from: '24h' })
      if (services.length) p.set('service', services.join(','))
      return get<EventPage>(`/v1/events?${p}`).then((r) => fieldsOf(r.data))
    },
    staleTime: 300_000,
    retry: false,
  })
}

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => getData<User[]>('/v1/admin/users') })
export const useKeys = () => useQuery({ queryKey: keys.keys, queryFn: () => getData<Key[]>('/v1/admin/keys') })
export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: () => getData<ServerStats>('/v1/admin/stats'), refetchInterval: 5000 })
export const useTokens = () => useQuery({ queryKey: keys.tokens, queryFn: () => getData<Token[]>('/v1/tokens') })
export const useGrants = () => useQuery({ queryKey: keys.grants, queryFn: () => get<{ items: Grant[] }>('/oauth/grants').then((r) => r.items) })

function useInvalidate(...ks: readonly (readonly string[])[]) {
  const qc = useQueryClient()
  return () => Promise.all(ks.map((k) => qc.invalidateQueries({ queryKey: k })))
}

export function useCreateService() {
  const done = useInvalidate(keys.services)
  return useMutation({ mutationFn: (name: string) => postData<Service>('/v1/admin/services', { name }), onSuccess: done, meta: { quiet: true } })
}

/** Changes to a service: only what is given changes. */
export type ServiceChange = { retention_days?: number; quota_bytes_day?: number; redact?: RedactRule[]; filter?: FilterLevel; actor_attr?: string; actor_kind?: string }

export function useUpdateService() {
  const done = useInvalidate(keys.services)
  return useMutation({
    mutationFn: ({ name, ...body }: ServiceChange & { name: string }) => patchData<Service>(`/v1/admin/services/${encodeURIComponent(name)}`, body),
    onSuccess: done,
    // the page shows the error itself
    meta: { quiet: true },
  })
}

export function useCreateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (body: { email: string; password: string; role: string; services: string[] }) => postData<User>('/v1/admin/users', body), onSuccess: done, meta: { quiet: true } })
}

export function useUpdateUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: ({ id, ...body }: { id: number; role?: string; services?: string[]; password?: string }) => patchData<User>(`/v1/admin/users/${id}`, body), onSuccess: done, meta: { quiet: true } })
}

export function useDeleteUser() {
  const done = useInvalidate(keys.users)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/users/${id}`), onSuccess: done })
}

export function useCreateKey() {
  const done = useInvalidate(keys.keys, keys.services)
  return useMutation({ mutationFn: (body: { service: string; name: string }) => postData<{ token: string; service: string; name: string }>('/v1/admin/keys', body), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeKey() {
  const done = useInvalidate(keys.keys)
  return useMutation({ mutationFn: (id: string) => del(`/v1/admin/keys/${encodeURIComponent(id)}`), onSuccess: done })
}

export function useCreateToken() {
  const done = useInvalidate(keys.tokens)
  return useMutation({ mutationFn: (name: string) => postData<{ token: string; name: string }>('/v1/tokens', { name }), onSuccess: done, meta: { quiet: true } })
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

const banPage = (query: Record<string, string>) => get<BanPage>(`/v1/admin/guard/bans?${new URLSearchParams(query)}`)

/** Pages of bans by `state` (active, released, all) and a part of the value, newest first. */
export const useBans = (state: string, q: string) =>
  useInfiniteQuery({
    queryKey: keys.bans(`${state}:${q}`),
    queryFn: ({ pageParam }) => banPage({ state, limit: '200', ...(q && { q }), ...(pageParam && { before: String(pageParam) }) }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })

/** How many bans are in force, and how many of them are from the last 24 hours. */
export const useBanCounts = () =>
  useQuery({
    queryKey: keys.banCounts,
    queryFn: async () => {
      const since = String(Math.floor(Date.now() / 1000) - 86400)
      const [active, recent] = await Promise.all([banPage({ state: 'active', limit: '1' }), banPage({ state: 'active', limit: '1', since })])
      return { active: active.total, recent: recent.total }
    },
    refetchInterval: 15_000,
  })

/** Actors sorted by `sort` (last_seen, events, strikes, recent), whose value holds `q`. */
export const useActors = (sort: string, q: string) =>
  useQuery({
    queryKey: keys.actors(`${sort}:${q}`),
    queryFn: () => {
      const p = new URLSearchParams({ sort, limit: '200' })
      if (q) p.set('q', q)
      return getData<GuardActor[]>(`/v1/admin/guard/actors?${p}`)
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })

export const useActor = (id: number) => useQuery({ queryKey: keys.actor(id), queryFn: () => getData<GuardActorDetail>(`/v1/admin/guard/actors/${id}`) })
export const useRules = () => useQuery({ queryKey: keys.rules, queryFn: () => getData<GuardRule[]>('/v1/admin/guard/rules') })
export const useAllowed = () => useQuery({ queryKey: keys.allow, queryFn: () => getData<GuardAllowed[]>('/v1/admin/guard/allowed') })
export const useListTokens = () => useQuery({ queryKey: keys.listTokens, queryFn: () => getData<Token[]>('/v1/admin/guard/tokens') })

export function useBan() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (body: { kind: string; value: string; note: string; release_after?: string }) => postData<GuardBan>('/v1/admin/guard/bans', body), onSuccess: done, meta: { quiet: true } })
}

export function useRelease() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: ({ id, note }: { id: number; note: string }) => postData<GuardBan>(`/v1/admin/guard/bans/${id}/releases`, { note }), onSuccess: done, meta: { quiet: true } })
}

/** What a rule form sends: spans as text (`1d`, `never`). */
export type RuleBody = { name: string; when: string; within: string; unless: string; kind: string; services: string[]; mode: string; release_after: string; enabled: boolean; note: string }

export function useSaveRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({
    mutationFn: ({ id, ...body }: RuleBody & { id?: number }) => (id ? patchData<GuardRule>(`/v1/admin/guard/rules/${id}`, body) : postData<GuardRule>('/v1/admin/guard/rules', body)),
    onSuccess: done,
    meta: { quiet: true },
  })
}

export function useToggleRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({ mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => patchData<GuardRule>(`/v1/admin/guard/rules/${id}`, { enabled }), onSuccess: done })
}

export function useDeleteRule() {
  const done = useInvalidate(keys.rules)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/guard/rules/${id}`), onSuccess: done })
}

export function useTrial() {
  return useMutation({ mutationFn: (body: { when: string; within: string; unless: string; kind: string; services: string[]; from: string }) => postData<GuardTrial>('/v1/admin/guard/rules/trials', body), meta: { quiet: true } })
}

export function useAllow() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (body: { kind: string; value: string; note: string }) => postData<GuardAllowed>('/v1/admin/guard/allowed', body), onSuccess: done, meta: { quiet: true } })
}

export function useDisallow() {
  const done = useInvalidate(keys.guard)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/guard/allowed/${id}`), onSuccess: done })
}

export function useCreateListToken() {
  const done = useInvalidate(keys.listTokens)
  return useMutation({ mutationFn: (name: string) => postData<{ token: string; name: string }>('/v1/admin/guard/tokens', { name }), onSuccess: done, meta: { quiet: true } })
}

export function useRevokeListToken() {
  const done = useInvalidate(keys.listTokens)
  return useMutation({ mutationFn: (id: string) => del(`/v1/admin/guard/tokens/${encodeURIComponent(id)}`), onSuccess: done })
}

// metrics: their rates are judged once a minute, so lists refresh about as often

export const useMetrics = () => useQuery({ queryKey: keys.metrics, queryFn: () => getData<Metric[]>('/v1/metrics'), refetchInterval: 30_000 })

export const useMetric = (id: number) => useQuery({ queryKey: keys.metric(id), queryFn: () => getData<Metric>(`/v1/metrics/${id}`), refetchInterval: 30_000 })

/** A metric's buckets of `res` from `from` (an age like `24h`, or a time) to now or `to`. */
export function useSeries(id: number, res: Resolution, from: string, to = '', enabled = true) {
  const p = new URLSearchParams({ res, from })
  if (to) p.set('to', to)
  const q = p.toString()
  return useQuery({ queryKey: keys.series(id, q), queryFn: () => getData<MetricSeries>(`/v1/metrics/${id}/series?${q}`), placeholderData: keepPreviousData, refetchInterval: res === 'minute' ? 30_000 : 120_000, enabled })
}

/** Every metric's last 24 hours by the hour, in one request: the list's sparklines. */
export const useRecentSeries = () => useQuery({ queryKey: keys.recentSeries, queryFn: () => getData<MetricSeries[]>('/v1/metrics/series'), placeholderData: keepPreviousData, refetchInterval: 120_000 })

/** Pages of the events a metric matched from `from` to `to`, newest first. */
export function useMetricEvents(id: number, from: string, to: string, enabled = true) {
  const q = new URLSearchParams({ from, to }).toString()
  return useInfiniteQuery({
    queryKey: keys.metricEvents(id, q),
    ...eventPages(`/v1/metrics/${id}/events`, q),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export const useEpisodes = (id: number) => useQuery({ queryKey: keys.episodes(id), queryFn: () => getData<MetricEpisode[]>(`/v1/metrics/${id}/episodes`) })

/** What a metric form sends. */
export type MetricBody = Pick<Metric, 'name' | 'title' | 'when' | 'services' | 'enabled' | 'keep_hits' | 'window_mins' | 'sensitivity' | 'min_delta' | 'backfill_days' | 'note'>

export function useSaveMetric() {
  const done = useInvalidate(keys.metrics)
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<MetricBody> & { id?: number }) => (id ? patchData<Metric>(`/v1/admin/metrics/${id}`, body) : postData<Metric>('/v1/admin/metrics', body)),
    onSuccess: done,
    meta: { quiet: true },
  })
}

export function useDeleteMetric() {
  const done = useInvalidate(keys.metrics)
  return useMutation({ mutationFn: (id: number) => del(`/v1/admin/metrics/${id}`), onSuccess: done })
}

export function useMetricTrial() {
  return useMutation({ mutationFn: (body: { when: string; services: string[]; from: string }) => postData<MetricTrial>('/v1/admin/metrics/trials', body), meta: { quiet: true } })
}

export function useTrain() {
  const done = useInvalidate(keys.metrics)
  return useMutation({ mutationFn: (id: number) => postData<MetricTraining>(`/v1/admin/metrics/${id}/trainings`, {}), onSuccess: done, meta: { quiet: true } })
}
