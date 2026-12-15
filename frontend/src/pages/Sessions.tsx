import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, Clock3, LogOut, MonitorSmartphone, RefreshCw, ShieldAlert, UserRound } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, PageHeader } from '@/components/common/states'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { SessionView } from '@/lib/api/types'
import { cn, formatDateTime, formatRelative } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

/** PRD 默认并发上限；具备 system:config:read 时以服务端基线为准。 */
const PRD_DEFAULT_MAX_CONCURRENT = '3'

const PAGE_SIZES = [10, 20, 50]

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  index,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  icon: React.ComponentType<{ className?: string }>
  index: number
}) {
  return (
    <Card className="animate-rise gap-3 py-4 stagger" style={{ '--stagger-index': index } as CSSProperties}>
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] tracking-wide text-muted-foreground">{label}</span>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="text-2xl font-semibold tracking-tight tabular">{value}</div>
        {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  )
}

function statusOf(session: SessionView) {
  if (session.revokedAt) return { label: '已下线', variant: 'outline' as const }
  if (session.current) return { label: '当前会话', variant: 'default' as const }
  return { label: '在线', variant: 'success' as const }
}

export function SessionsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter } = usePersistentFilters('/system/sessions', { page: 1, pageSize: 10 })
  const [revokeTarget, setRevokeTarget] = useState<SessionView | null>(null)

  const allowed = can('system:session:list')
  const canRevoke = can('system:session:revoke')
  const canReadConfig = can('system:config:read')

  const sessions = useQuery({
    queryKey: ['sessions', 'list', filters.page, filters.pageSize],
    queryFn: () => api.sessions.list({ page: filters.page, pageSize: filters.pageSize }),
    enabled: allowed,
  })

  const configs = useQuery({
    queryKey: ['config', 'list'],
    queryFn: api.config.list,
    enabled: allowed && canReadConfig,
  })

  const revoke = useMutation({
    mutationFn: (id: number) => api.sessions.revoke(id),
    onSuccess: () => {
      setRevokeTarget(null)
      toast.success('已强制下线', { description: '会话令牌立即失效，操作已写入审计（含操作人与目标会话）' })
      void queryClient.invalidateQueries({ queryKey: ['sessions'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => {
      toast.error(error instanceof ApiError ? error.message : '强制下线失败，请稍后重试')
    },
  })

  if (!allowed) return <ForbiddenState permission="system:session:list" />

  const items = sessions.data?.items ?? []
  const total = sessions.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize))
  const currentSession = items.find((item) => item.current)

  const baseline = (key: string, fallback: string) =>
    configs.data?.find((item) => item.key === key)?.value ?? fallback

  const failureLimit = baseline('security.login.failure_limit', '5')
  const lockMinutes = baseline('security.login.lock_minutes', '30')
  const idleMinutes = baseline('security.session.idle_minutes', '30')
  const maxConcurrent = baseline('security.session.max_concurrent', PRD_DEFAULT_MAX_CONCURRENT)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="AUTH · 会话治理"
        title="会话与在线用户"
        description={`连续失败 ${failureLimit} 次锁定账号 ${lockMinutes} 分钟；会话空闲 ${idleMinutes} 分钟需重新认证；单账号并发上限 ${maxConcurrent}；强制下线立即生效并写入审计。`}
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={sessions.isFetching}
            onClick={() => void sessions.refetch()}
          >
            <RefreshCw className={cn('size-3.5', sessions.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          index={0}
          label="总会话数"
          icon={MonitorSmartphone}
          value={sessions.data ? total : '—'}
          hint="含在线与已下线会话（后端返回总数）"
        />
        <KpiCard
          index={1}
          label="当前会话标识"
          icon={UserRound}
          value={
            currentSession ? (
              <span className="font-mono text-lg">
                {currentSession.username} · #{currentSession.id}
              </span>
            ) : (
              '—'
            )
          }
          hint={currentSession ? `来源 IP ${currentSession.ip}` : '当前页未包含当前会话，可切换分页查看'}
        />
        <KpiCard
          index={2}
          label="默认并发上限"
          icon={Activity}
          value={`${maxConcurrent} 个/账号`}
          hint={
            canReadConfig && configs.data
              ? '读自安全基线 security.session.max_concurrent'
              : '未取得 system:config:read，展示 PRD 默认值 3'
          }
        />
      </div>

      <Card className="animate-rise overflow-hidden">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock3 className="size-4 text-primary" />
            会话列表
          </CardTitle>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>每页</span>
            <Select
              value={String(filters.pageSize)}
              onValueChange={(value) => setFilter({ pageSize: Number(value), page: 1 })}
            >
              <SelectTrigger size="sm" className="h-7 w-[76px] text-[11px]" aria-label="每页条数">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size} 条
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        {sessions.isPending && (
          <div className="space-y-2 px-5 pb-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        )}

        {sessions.isError && (
          <div className="px-5 pb-2">
            <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} compact />
          </div>
        )}

        {sessions.data && items.length === 0 && (
          <EmptyState
            title="暂无会话记录"
            description="当前没有在线或已下线的会话。账号登录后，会话会在并发上限内出现在此处。"
          />
        )}

        {sessions.data && items.length > 0 && (
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">用户</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead>User-Agent</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead>最后活动</TableHead>
                  <TableHead>到期时间</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="pr-5 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((session) => {
                  const status = statusOf(session)
                  const revoked = Boolean(session.revokedAt)
                  return (
                    <TableRow
                      key={session.id}
                      className={cn('text-[12px]', revoked && 'text-muted-foreground')}
                    >
                      <TableCell className="pl-5">
                        <div className="flex items-center gap-2">
                          <span className={cn('font-medium', revoked && 'font-normal')}>
                            {session.username || '—'}
                          </span>
                          {session.current && (
                            <Badge variant="default" className="font-normal">
                              本机
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">#{session.id}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">{session.ip}</TableCell>
                      <TableCell className="max-w-[200px]">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="block max-w-[200px] cursor-help truncate text-[11px] text-muted-foreground">
                              {session.userAgent || '—'}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm break-all">
                            {session.userAgent || '—'}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular">
                        {formatDateTime(session.createdAt)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="tabular">{formatDateTime(session.lastSeenAt)}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {formatRelative(session.lastSeenAt)}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular">
                        {formatDateTime(session.expiresAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={status.variant} className="font-normal">
                            {status.label}
                          </Badge>
                          {revoked && session.revokeReason && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {session.revokeReason}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        {revoked ? (
                          <span className="text-[11px] text-muted-foreground">已失效</span>
                        ) : session.current ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={0}>
                                <Button variant="outline" size="sm" disabled>
                                  <LogOut className="size-3.5" />
                                  强制下线
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>当前会话不可在此下线，请使用退出登录</TooltipContent>
                          </Tooltip>
                        ) : canRevoke ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={revoke.isPending}
                            onClick={() => setRevokeTarget(session)}
                          >
                            <LogOut className="size-3.5" />
                            强制下线
                          </Button>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={0}>
                                <Button variant="outline" size="sm" disabled>
                                  <LogOut className="size-3.5" />
                                  强制下线
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>需要 system:session:revoke 权限</TooltipContent>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground">
              <span>
                共 {total} 条 · 第 {filters.page} / {totalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page <= 1 || sessions.isFetching}
                  onClick={() => setFilter({ page: Math.max(1, filters.page - 1) })}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page >= totalPages || sessions.isFetching}
                  onClick={() => setFilter({ page: Math.min(totalPages, filters.page + 1) })}
                >
                  下一页
                </Button>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
        <span>会话记录用于安全追溯，界面不提供删除入口；强制下线仅标记会话失效并追加一条审计事件。</span>
      </div>

      <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认强制下线该会话？</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget
                ? `${revokeTarget.username} · ${revokeTarget.ip} · 创建于 ${formatDateTime(revokeTarget.createdAt)}`
                : ''}
              。下线后该会话令牌立即失效，用户需重新登录；操作不可撤销，并写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={revoke.isPending}
              onClick={() => {
                if (revokeTarget) revoke.mutate(revokeTarget.id)
              }}
            >
              {revoke.isPending ? '正在下线…' : '确认下线'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
