import { Copy } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Decode } from './ScanBar'

/**
 * A token shown once: the text to copy and a line saying it will not be shown again.
 */
export function Secret({ value }: { value: string }) {
  return (
    <div className="space-y-2">
      <div className="afterglow relative flex items-center gap-2 rounded-xs border border-primary/40 bg-code px-2.5 py-2">
        <code className="min-w-0 flex-1 font-mono text-[12px] break-all text-foreground">
          <Decode text={value} onMount />
        </code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy"
          onClick={() => {
            void navigator.clipboard.writeText(value)
            toast.success('Copied')
          }}
        >
          <Copy size={14} />
        </Button>
      </div>
      <p className="text-[12px] text-muted-foreground">Copy it now: sediment keeps only a hash and cannot show it again.</p>
    </div>
  )
}
