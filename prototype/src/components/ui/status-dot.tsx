import { cn } from '../../lib/utils'

export type DotTone = 'ok' | 'warn' | 'danger' | 'neutral' | 'brand'

/** 状态点：纯视觉原子，配合 shadcn Badge 使用，不承担控件职责 */
export function StatusDot({ tone = 'neutral', className }: { tone?: DotTone; className?: string }) {
  const color =
    tone === 'ok'
      ? 'var(--ok)'
      : tone === 'warn'
        ? 'var(--warn)'
        : tone === 'danger'
          ? 'var(--danger)'
          : tone === 'brand'
            ? 'var(--brand)'
            : 'var(--muted-2)'
  return <span className={cn('inline-block size-1.5 shrink-0 rounded-full', className)} style={{ background: color }} />
}
