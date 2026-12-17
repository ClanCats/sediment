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

export type EventPage = {
  events: LogEvent[]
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
