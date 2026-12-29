// What the sediment API answers, as the screens use it.

export type Severity = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
export const SEVERITIES: Severity[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

export type Me = {
  id: number
  email: string
  role: 'admin' | 'reader'
  services: number[]
  visible: number[]
  created_at: number
}

export type LogEvent = {
  seq: number
  t: string
  t_ns: number
  ingest: string
  service: string
  severity: Severity
  level?: string
  instance?: string
  stream?: string
  trace?: string
  message: string
  attrs: Record<string, unknown>
}

/** A host (an events' `instance`) a service sent from, and when it last did. */
export type Instance = { name: string; last_seen: string | null }

/** One page of `/v1/events`: the events under `data`, what the search says about itself next to it. */
export type EventPage = {
  data: LogEvent[]
  next: string | null
  partial: boolean
  reason?: string
  errors?: string[]
  stats: { candidates: number; opened: number; scanned_bytes: number }
}

export type RedactRule = { pattern: string; replace?: string }

/** How hard the server keeps secrets out of a service's events, before its own rules apply. */
export type FilterLevel = 'off' | 'quick' | 'heavy'

export type Service = {
  id: number
  name: string
  retention_days: number
  quota_bytes_day: number
  redact: RedactRule[]
  filter: FilterLevel
  created_at: number
  events: number
  raw_bytes: number
  stored_bytes: number
  blocks: number
  ratio: number | null
  last_event: string | null
  /** Bytes retention and the disk guard took from this service, ever. */
  expired_bytes: number
  /** The attribute Guard tells this service's actors apart by (`http.ip`); empty: not watched. */
  actor_attr: string
  actor_kind: string
}

export type User = {
  id: number
  email: string
  role: 'admin' | 'reader'
  services: number[]
  service_names: string[]
  created_at: number
}

export type Key = { id: string; name: string; service: string; created_at: number; expires_at: number | null }
export type Token = { id: string; name: string; created_at: number; expires_at: number | null }
export type Grant = { id: string; client: string; name: string; resource: string; scopes: string[]; created_at: number; used_at: number }

/** How one block codec stores: 0 raw frames, 1 frames + zstd, 2 columns + zstd. */
export type CodecStats = { codec: number; blocks: number; raw_bytes: number; stored_bytes: number; ratio: number | null }

/** What was let go of in the last 30 days for one reason: age, disk or compacted. */
export type Expired = { reason: string; segments: number; events: number; stored_bytes: number }

export type ServerStats = {
  running: boolean
  fault: boolean
  journal_queue: number
  journal_queue_limit: number
  blocks: number
  events: number
  raw_bytes: number
  stored_bytes: number
  ratio: number | null
  published_seq: number
  codecs: CodecStats[]
  expired_30d: Expired[]
  segments: number
  damaged_segments: number
  /** What the disk guard last saw: ok, expiring (over high water) or full (over critical, ingestion refused). */
  disk_state: 'ok' | 'expiring' | 'full'
  disk_used: number
  disk_limit: number
  disk_budget: number
  high_water: number
  critical: number
  disk_free?: number
  disk_total?: number
  disk_error?: string
  /** What the last compaction since the server started did. */
  compaction?: { at: number; service: number; segments: number; blocks_in: number; blocks_out: number; bytes_in: number; bytes_out: number }
  tails: number
  settings: Record<string, string | number>
}

// ---- guard --------------------------------------------------------------------------------------

/** A ban of an actor or a range; times are unix seconds. */
export type GuardBan = {
  id: number
  kind: string
  value: string
  source: 'manual' | 'rule'
  rule_id: number | null
  state: 'active' | 'released'
  banned_at: number
  last_strike_at: number
  release_after: number | null
  releases_at: number | null
  released_at: number | null
  release_reason: '' | 'quiet' | 'manual'
  by_user: number | null
  released_by: number | null
  note: string
  release_note: string
  /** In lists: the actor it bans, null for a range or one Guard never saw. */
  actor_id?: number | null
}

/** A page of bans, newest first: `next` is the `before` of the following one, `total` counts every page. */
export type BanPage = { data: GuardBan[]; next: number | null; total: number }

/** One event a strike kept as evidence. */
export type GuardSample = { service: string; time: string; seq: number; trace?: string; message: string; attrs: Record<string, string> }

/** What one part of a rule counted when it struck. */
export type GuardSignal = { expr: string; count: number; estimate?: number; first: GuardSample[]; newest: GuardSample[] }

export type GuardStrike = {
  id: number
  ban_id: number | null
  rule_id: number | null
  rule: string
  expr: string
  mode: 'ban' | 'watch'
  at: number
  evidence: { within?: number; signals?: GuardSignal[] }
}

export type GuardActor = {
  id: number
  kind: string
  value: string
  first_seen: number
  last_seen: number
  events: number
  strikes: number
  banned: boolean
  recent: number
  allowed?: boolean
}

/** One actor with its days, the services it was seen in, its bans with their strikes, and the strikes of rules that only watch. */
export type GuardActorDetail = GuardActor & {
  daily: { day: string; service: string; events: number; warnings: number }[]
  services: Service[]
  bans: (GuardBan & { strikes: GuardStrike[] })[]
  watched: GuardStrike[]
}

export type GuardRule = {
  id: number
  name: string
  when: string
  within: number
  unless: string
  kind: string
  services: string[]
  mode: 'ban' | 'watch'
  release_after: number | null
  enabled: boolean
  note: string
  created_at: number
  updated_at: number
}

export type GuardAllowed = { id: number; kind: string; value: string; note: string; created_at: number }

/** A rule replayed over stored events. */
export type GuardTrial = {
  strikes: { kind: string; value: string; at: number; evidence: GuardStrike['evidence'] }[]
  scanned: number
  actors: number
  allowed: number
  partial: boolean
  stopped: string
  from: string
  problems: string[]
}

/** How a metric's rate stands now, over its window. */
export type MetricNow = {
  actual: number
  expected: number
  ratio: number
  z: number
  window_mins: number
  at: number
}

export type MetricState = 'learning' | 'catching_up' | 'normal' | 'abnormal' | 'disabled'

export type Metric = {
  id: number
  name: string
  title: string
  when: string
  services: string[]
  enabled: boolean
  keep_hits: boolean
  window_mins: number
  sensitivity: number
  min_delta: number
  generation: number
  backfill_days: number
  note: string
  created_at: number
  updated_at: number
  state: MetricState
  now: MetricNow
  trained_at: number
}

/** One bucket of a series; `expected`, `low` and `high` once the metric learned its rate. */
export type SeriesBucket = {
  t: number
  n: number
  expected?: number
  low?: number
  high?: number
}

export type Resolution = 'minute' | 'hour' | 'day'

export type MetricSeries = {
  metric: number
  res: Resolution
  step: number
  from: number
  to: number
  service: string
  trained_at: number
  buckets: SeriesBucket[]
}

export type MetricEpisode = {
  id: number
  started_at: number
  ended_at: number | null
  direction: 'up' | 'down'
  peak_ratio: number
  peak_z: number
  actual: number
  expected: number
}

export type MetricTrial = {
  matched: number
  scanned: number
  partial: boolean
  stopped: string
  from: string
  problems: string[]
  samples: LogEvent[]
}

export type MetricTraining = {
  metric: number
  trained_at: number
  from: number
  to: number
  hours: number
  sigma: number
  mae: number
}
