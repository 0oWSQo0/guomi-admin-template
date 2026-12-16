import type { ReactNode } from 'react'

import { useBranding } from '@/stores/branding'
import { cn } from '@/lib/utils'

/**
 * 品牌标记：优先渲染 brand.json 的 logoUrl，否则使用 logoText 占位。
 * 不内置任何产品名称或图标含义，换品牌只改 brand.json。
 */
export function BrandMark({
  className,
  size = 'md',
}: {
  className?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const branding = useBranding()
  const dimension = size === 'lg' ? 'size-11' : size === 'sm' ? 'size-7' : 'size-9'
  const textSize = size === 'lg' ? 'text-[15px]' : size === 'sm' ? 'text-[10px]' : 'text-[12px]'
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
        <span className={cn('font-semibold tracking-tight', textSize)}>{branding.logoText}</span>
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
            {subtitle ?? branding.productName}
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
