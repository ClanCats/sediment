import { bytes, count, ratio, stamp } from '@/lib/format'
import { useStats } from '@/lib/queries'
import type { ServerStats } from '@/lib/types'
import { Failure, Loading, SettingRow } from '@/components/kit/frame'
import { Led } from '@/components/kit/status'

const CODECS: Record<number, string> = { 0: 'uncompressed', 1: 'frames', 2: 'columns' }

/** What is wrong with the server now, the worst first; empty when all is well. */
export function problemsOf(s: ServerStats): { bad: boolean; title: string; what: string }[] {
  const out: { bad: boolean; title: string; what: string }[] = []
  if (s.fault) out.push({ bad: true, title: 'The write path stopped at a fault', what: 'Ingestion answers 503 until sediment is restarted.' })
  else if (!s.running) out.push({ bad: true, title: 'The write path is not running', what: 'Nothing is stored.' })
  if (s.disk_state === 'full') out.push({ bad: true, title: 'The disk is over its critical mark', what: 'Ingestion answers 503 until there is room.' })
  if (s.damaged_segments > 0) out.push({ bad: true, title: `${count(s.damaged_segments)} damaged segment${s.damaged_segments === 1 ? '' : 's'}`, what: 'Run sediment check on the server.' })
  if (s.disk_error) out.push({ bad: true, title: 'The disk cannot be read', what: s.disk_error })
  if (s.disk_state === 'expiring') out.push({ bad: false, title: 'The disk is over its high-water mark', what: 'The oldest segments expire to make room.' })
  return out
}

export function ServerTab() {
  const stats = useStats()
  if (stats.isLoading) return <Loading what="the server's state" />
  if (stats.isError) return <Failure error={stats.error} retry={() => stats.refetch()} />
  const s = stats.data!
  const pct = s.disk_limit > 0 ? Math.min(100, Math.round((s.disk_used / s.disk_limit) * 100)) : 0
  const problems = problemsOf(s)
  return (
    <>
      {problems.length > 0 && (
        <ul className="mb-6 space-y-1.5" aria-label="Problems">
          {problems.map((p) => (
            <li key={p.title} className="rounded-sm px-3 py-2 text-[12.5px]" style={{ background: `var(--tag-${p.bad ? 'negative' : 'warning'}-bg)`, color: `var(--tag-${p.bad ? 'negative' : 'warning'}-ink)`, boxShadow: `inset 2px 0 0 var(--${p.bad ? 'negative' : 'warning'})` }}>
              <span className="font-medium">{p.title}.</span> {p.what}
            </li>
          ))}
        </ul>
      )}
      <SettingRow title="Write path" help="Accepting batches, cutting blocks, writing segments. A fault stops it so nothing is published out of order; ingestion answers 503 until a restart.">
        <div className="space-y-1 font-mono text-[12.5px]">
          <Led kind={s.fault ? 'failed' : s.running ? 'ready' : 'off'} label={s.fault ? 'stopped by a fault' : s.running ? 'running' : 'not running'} />
          <p className="text-muted-foreground">
            journal queue {count(s.journal_queue)} / {count(s.journal_queue_limit)} · published up to seq {count(s.published_seq)} · {count(s.tails)} live tail{s.tails === 1 ? '' : 's'}
          </p>
        </div>
      </SettingRow>
      <SettingRow title="Stored" help="Every block on disk, headers included.">
        <p className="font-mono text-[12.5px]">
          {count(s.events)} events · {bytes(s.raw_bytes)} sent · {bytes(s.stored_bytes)} stored · {ratio(s.ratio)} · {count(s.blocks)} blocks in {count(s.segments)} segments
        </p>
        {s.codecs.length > 0 && (
          <p className="mt-1 font-mono text-[12px] text-muted-foreground">
            {s.codecs.map((c) => `${CODECS[c.codec] ?? `codec ${c.codec}`} ${count(c.blocks)} blocks, ${ratio(c.ratio)}`).join(' · ')}
          </p>
        )}
      </SettingRow>
      <SettingRow title="Expired" help="Segments let go of in the last 30 days: past their service's retention (age), to keep the disk under its high-water mark (disk), or rewritten by compaction (compacted, nothing lost).">
        {(s.expired_30d ?? []).length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">Nothing in the last 30 days.</p>
        ) : (
          <p className="font-mono text-[12.5px]">
            {s.expired_30d.map((e) => `${e.reason}: ${count(e.segments)} segments, ${count(e.events)} events, ${bytes(e.stored_bytes)}`).join(' · ')}
          </p>
        )}
      </SettingRow>
      <SettingRow title="Compaction" help={`Sealed segments rewritten into ${bytes(Number(s.settings.compact_block_bytes ?? 0))} column blocks at level ${s.settings.compact_level}, in the hours ${s.settings.compact_at || '(never)'} UTC.`}>
        {s.compaction ? (
          <p className="font-mono text-[12.5px]">
            last {stamp(s.compaction.at)}: {count(s.compaction.segments)} segments, {count(s.compaction.blocks_in)} → {count(s.compaction.blocks_out)} blocks, {bytes(s.compaction.bytes_in)} → {bytes(s.compaction.bytes_out)}
          </p>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">Nothing compacted since the server started.</p>
        )}
      </SettingRow>
      <SettingRow title="Disk" help={s.disk_budget > 0 ? 'Sediment\'s own files (segments, journal, catalog) against SEDIMENT_DISK_BUDGET.' : 'The file system of the data folder.'}>
        {s.disk_error && s.disk_limit === 0 ? (
          <p className="text-[12.5px] text-negative">{s.disk_error}</p>
        ) : (
          <div className="max-w-[420px]">
            <div className="relative mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full" style={{ width: `${pct}%`, background: s.disk_state === 'full' ? 'var(--negative)' : s.disk_state === 'expiring' ? 'var(--warning)' : 'var(--primary)' }} />
              <div className="absolute inset-y-0 w-px bg-warning" style={{ left: `${s.high_water}%` }} title={`high water ${s.high_water}%`} />
              <div className="absolute inset-y-0 w-px bg-negative" style={{ left: `${s.critical}%` }} title={`critical ${s.critical}%`} />
            </div>
            <p className="font-mono text-[12.5px] text-muted-foreground">
              {bytes(s.disk_used)} of {bytes(s.disk_limit)} ({pct}%) · high water {s.high_water}% · critical {s.critical}%
            </p>
            {s.disk_free !== undefined && s.disk_budget > 0 && (
              <p className="mt-1 font-mono text-[12px] text-faint">file system: {bytes(s.disk_free)} free of {bytes(s.disk_total)}</p>
            )}
          </div>
        )}
      </SettingRow>
      <SettingRow title="Settings" help="From SEDIMENT_* in the environment or .env.">
        <dl className="font-mono text-[12px]">
          {Object.entries(s.settings).map(([k, v]) => (
            <div key={k} className="flex gap-3 border-b border-rule py-1">
              <dt className="w-[140px] flex-none text-faint">{k}</dt>
              <dd className="text-foreground">{String(v)}</dd>
            </div>
          ))}
        </dl>
      </SettingRow>
    </>
  )
}
