import { KeyRound, ShieldCheck, Stamp } from 'lucide-react'
import type { ReactNode } from 'react'

import { useBranding } from '@/stores/branding'
import { cn } from '@/lib/utils'

const MARKS = { shield: ShieldCheck, key: KeyRound, seal: Stamp }

export function BrandMark({
  className,
  size = 'md',
  mark,
}: {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  mark?: 'shield' | 'key' | 'seal'
}) {
  const branding = useBranding()
  const dimension = size === 'lg' ? 'size-11' : size === 'sm' ? 'size-7' : 'size-9'
  const Icon = MARKS[mark ?? branding.logoMark] ?? ShieldCheck
  return (
    <div
      className={cn(
        'brand-gradient relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-md shadow-primary/25',
        dimension,
        className,
      )}
      aria-hidden
    >
      {branding.logoUrl ? (
        <img src={branding.logoUrl} alt="" className="size-full object-cover" />
      ) : (
        <Icon className={size === 'lg' ? 'size-6' : size === 'sm' ? 'size-4' : 'size-5'} />
      )}
      <span className="absolute inset-0 rounded-xl ring-1 ring-white/25 ring-inset" />
    </div>
  )
}

export function BrandLockup({
  collapsed = false,
  subtitle,
  className,
}: {
  collapsed?: boolean
  subtitle?: string
  className?: string
}) {
  const branding = useBranding()
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <BrandMark />
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-semibold tracking-tight">{branding.shortName}</div>
          <div className="truncate text-[10px] text-muted-foreground">
            {subtitle ?? branding.productName} · V1.0
          </div>
        </div>
      )}
    </div>
  )
}

export function SectionTitle({
  title,
  description,
  extra,
}: {
  title: ReactNode
  description?: ReactNode
  extra?: ReactNode
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="space-y-0.5">
        <div className="text-sm font-semibold">{title}</div>
        {description && <div className="text-xs text-muted-foreground">{description}</div>}
      </div>
      {extra}
    </div>
  )
}

export function KeyValue({
  label,
  children,
  mono,
}: {
  label: ReactNode
  children: ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className={cn('min-w-0 text-right text-xs', mono && 'font-mono break-all')}>{children}</span>
    </div>
  )
}
