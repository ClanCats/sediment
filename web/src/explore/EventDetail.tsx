import { useEffect, useState } from 'react'
import { Check, Copy, Crosshair, FunnelSimple, Path, X } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { attrText } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { LogEvent } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Sev } from '@/components/kit/Sev'

/**
 * One event in full: the whole message as it was sent, its fields and attributes, and the ways
 * on from it: its trace, the events around it, filtering by its host or one of its attributes. It scans in
 * when opened, shuts while `leaving`, and its body crossfades when another event is picked.
 */
export function EventDetail({
  event,
  leaving = false,
  onClose,
  onTrace,
  onContext,
  onAttr,
  onHost,
}: {
  event: LogEvent
  leaving?: boolean
  onClose: () => void
  onTrace: (e: LogEvent) => void
  onContext: (e: LogEvent) => void
  onAttr: (key: string, value: string) => void
  onHost: (host: string) => void
}) {
  const fields: [string, string | undefined][] = [
    ['time', event.t],
    ['ingest', event.ingest],
    ['service', event.service],
    ['seq', String(event.seq)],
    ['level', event.level],
    ['host', event.instance],
    ['stream', event.stream],
    ['trace', event.trace],
  ]
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])
  const copy = () => {
    void navigator.clipboard.writeText(JSON.stringify(event, null, 2))
    setCopied(true)
    toast.success('Copied the event as JSON')
  }
  return (
    <aside className={cn('relative flex w-[460px] flex-none flex-col border-l border-border bg-background max-lg:w-[380px]', leaving ? 'scan-out' : 'scan-in scan-edge')} aria-label="Event">
      <div className="flex h-10 flex-none items-center gap-2 border-b border-border pr-2 pl-4">
        <Sev value={event.severity} />
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted-foreground">{event.service}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Copy as JSON" onClick={copy}>
          {copied ? <Check size={14} className="fade text-positive" /> : <Copy size={14} />}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X size={14} />
        </Button>
      </div>
      <div key={event.seq} className="fade min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <pre className="scan-in mb-4 max-h-[340px] overflow-auto rounded-xs border border-border bg-code p-3 font-mono text-[12px] leading-[1.55] break-words whitespace-pre-wrap text-foreground">{event.message || ' '}</pre>
        <div className="mb-5 flex flex-wrap gap-1.5">
          {event.trace && (
            <Button variant="outline" size="sm" onClick={() => onTrace(event)}>
              <Path size={13} /> Show trace
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => onContext(event)}>
            <Crosshair size={13} /> Events around it
          </Button>
        </div>
        <h3 className="mb-1.5 font-mono text-[10.5px] tracking-wider text-faint uppercase">Fields</h3>
        <dl className="mb-5 font-mono text-[12px]">
          {fields
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="group flex items-start gap-3 border-b border-rule py-1">
                <dt className="w-[72px] flex-none text-faint">{k}</dt>
                <dd className="min-w-0 flex-1 break-all text-foreground">{v}</dd>
                {k === 'host' && v && (
                  <button className="reveal flex size-5 flex-none items-center justify-center rounded-xs text-faint hover:bg-accent hover:text-foreground" aria-label="Filter by this host" title="Filter by this host" onClick={() => onHost(v)}>
                    <FunnelSimple size={12} />
                  </button>
                )}
              </div>
            ))}
        </dl>
        <h3 className="mb-1.5 font-mono text-[10.5px] tracking-wider text-faint uppercase">Attributes</h3>
        {Object.keys(event.attrs).length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">None.</p>
        ) : (
          <dl className="font-mono text-[12px]">
            {Object.entries(event.attrs).map(([k, v]) => (
              <div key={k} className="group flex items-start gap-3 border-b border-rule py-1">
                <dt className="w-[120px] flex-none truncate text-faint" title={k}>
                  {k}
                </dt>
                <dd className="min-w-0 flex-1 break-all whitespace-pre-wrap text-foreground">{typeof v === 'object' && v !== null ? JSON.stringify(v, null, 2) : attrText(v)}</dd>
                <button className="reveal flex size-5 flex-none items-center justify-center rounded-xs text-faint hover:bg-accent hover:text-foreground" aria-label={`Filter by ${k}`} title="Filter by this value" onClick={() => onAttr(k, attrText(v))}>
                  <FunnelSimple size={12} />
                </button>
              </div>
            ))}
          </dl>
        )}
      </div>
    </aside>
  )
}
