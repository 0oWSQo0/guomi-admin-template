import { AlertTriangle, Inbox, Loader2, RefreshCw, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, errorHint } from '@/lib/api/client'
import { cn } from '@/lib/utils'

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="space-y-1.5">
        {eyebrow && (
          <div className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
            {eyebrow}
          </div>
        )}
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <div className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({
  title = '暂无数据',
  description,
  action,
  icon,
}: {
  title?: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon ?? <Inbox className="size-5" />}
      </div>
      <div className="space-y-1">
        <div className="text-sm font-medium">{title}</div>
        {description && (
          <div className="max-w-md text-xs leading-relaxed text-muted-foreground">{description}</div>
        )}
      </div>
      {action}
    </div>
  )
}

export function LoadingBlock({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-3 p-5', className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4" style={{ opacity: 1 - index * 0.1 }}>
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  )
}

export function InlineSpinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 animate-spin', className)} />
}

export function ErrorState({
  error,
  onRetry,
  compact,
}: {
  error: unknown
  onRetry?: () => void
  compact?: boolean
}) {
  const apiError = error instanceof ApiError ? error : null
  const message = apiError?.message ?? (error instanceof Error ? error.message : '请求失败')
  const hint = errorHint(error)
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/25 bg-destructive/[0.04] text-center',
        compact ? 'px-4 py-6' : 'px-6 py-12',
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-destructive/12 text-destructive">
        <AlertTriangle className="size-5" />
      </div>
      <div className="space-y-1">
        <div className="text-sm font-medium">{message}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
        {apiError?.traceId && (
          <div className="font-mono text-[11px] text-muted-foreground">traceId: {apiError.traceId}</div>
        )}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" />
          重试
        </Button>
      )}
    </div>
  )
}

export function ForbiddenState({ permission }: { permission?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-20 text-center">
      <div className="brand-gradient flex size-14 items-center justify-center rounded-2xl text-white shadow-lg shadow-primary/20">
        <ShieldAlert className="size-7" />
      </div>
      <div className="space-y-2">
        <div className="text-lg font-semibold">无访问权限</div>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          服务端已按三级 RBAC 强制校验，当前角色无法访问该资源。请联系安全管理员授予所需权限。
        </p>
        {permission && (
          <code className="inline-block rounded bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">
            {permission}
          </code>
        )}
      </div>
    </div>
  )
}

export function ErrorBoundaryFallback({ error }: { error: unknown }) {
  return (
    <div className="flex min-h-60 flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="text-base font-semibold">页面渲染失败</div>
      <div className="max-w-lg text-xs break-all text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </div>
      <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
        <RefreshCw className="size-3.5" />
        重新加载
      </Button>
    </div>
  )
}
