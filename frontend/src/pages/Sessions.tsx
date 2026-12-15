import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef } from '@/components/data-table'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { SessionView } from '@/lib/api/types'
import { cn, formatDateTime, formatRelative } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

/** PRD 默认并发上限；具备 system:config:read 时以服务端基线为准。 */
const PRD_DEFAULT_MAX_CONCURRENT = '3'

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
      toast.success('已强制下线')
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
  const currentSession = items.find((item) => item.current)

  const baseline = (key: string, fallback: string) =>
    configs.data?.find((item) => item.key === key)?.value ?? fallback

  const maxConcurrent = baseline('security.session.max_concurrent', PRD_DEFAULT_MAX_CONCURRENT)
  const idleMinutes = baseline('security.session.idle_minutes', '30')

  const columns: ColumnDef<SessionView>[] = [
    {
      id: 'username',
      header: '用户',
      sortValue: (row) => row.username ?? '',
      cell: (row) => {
        const revoked = Boolean(row.revokedAt)
        return (
          <>
            <div className="flex items-center gap-2">
              <span className={cn('font-medium', revoked && 'font-normal')}>{row.username || '—'}</span>
              {row.current && (
                <Badge variant="default" className="font-normal">
                  本机
                </Badge>
              )}
            </div>
            <div className="font-mono text-[10px] text-muted-foreground">#{row.id}</div>
          </>
        )
      },
    },
    { id: 'ip', header: 'IP', className: 'font-mono text-[11px]', cell: (row) => row.ip },
    {
      id: 'userAgent',
      header: 'User-Agent',
      className: 'max-w-[200px]',
      cell: (row) => (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="block max-w-[200px] cursor-help truncate text-[11px] text-muted-foreground">
              {row.userAgent || '—'}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-sm break-all">{row.userAgent || '—'}</TooltipContent>
        </Tooltip>
      ),
    },
    {
      id: 'createdAt',
      header: '创建时间',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap tabular',
      cell: (row) => formatDateTime(row.createdAt),
    },
    {
      id: 'lastSeenAt',
      header: '最后活动',
      sortValue: (row) => row.lastSeenAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.lastSeenAt)}</div>
          <div className="text-[10px] text-muted-foreground">{formatRelative(row.lastSeenAt)}</div>
        </>
      ),
    },
    {
      id: 'expiresAt',
      header: '到期时间',
      className: 'whitespace-nowrap tabular',
      cell: (row) => formatDateTime(row.expiresAt),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => (row.revokedAt ? 2 : row.current ? 1 : 0),
      cell: (row) => {
        const status = statusOf(row)
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge variant={status.variant} className="font-normal">
              {status.label}
            </Badge>
            {row.revokedAt && row.revokeReason && (
              <span className="font-mono text-[10px] text-muted-foreground">{row.revokeReason}</span>
            )}
          </div>
        )
      },
    },
  ]

  const sessionAction = (row: SessionView) => {
    if (row.revokedAt) return <span className="text-[11px] text-muted-foreground">已失效</span>
    const button = (
      <Button variant="outline" size="sm" disabled={row.current || !canRevoke} onClick={() => setRevokeTarget(row)}>
        <LogOut className="size-3.5" />
        强制下线
      </Button>
    )
    if (row.current) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>{button}</span>
          </TooltipTrigger>
          <TooltipContent>当前会话请使用退出登录</TooltipContent>
        </Tooltip>
      )
    }
    if (!canRevoke) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>{button}</span>
          </TooltipTrigger>
          <TooltipContent>需要 system:session:revoke 权限</TooltipContent>
        </Tooltip>
      )
    }
    return button
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-muted-foreground">
        <span>
          总会话 <span className="font-medium text-foreground tabular">{sessions.data ? total : '—'}</span>
        </span>
        <span>
          当前会话{' '}
          <span className="font-mono text-foreground">
            {currentSession ? `${currentSession.username} · #${currentSession.id}` : '不在当前页'}
          </span>
        </span>
        <span>
          并发上限 <span className="font-medium text-foreground tabular">{maxConcurrent}</span> 个/账号
        </span>
        <span>
          空闲超时 <span className="font-medium text-foreground tabular">{idleMinutes}</span> 分钟
        </span>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
        <span>会话记录用于安全追溯，不提供删除入口；强制下线仅标记会话失效并追加审计事件。</span>
      </div>

      <DataTable
        columns={columns}
        rows={sessions.data ? items : undefined}
        rowKey={(row) => row.id}
        loading={sessions.isPending}
        error={sessions.isError ? sessions.error : undefined}
        onRetry={() => void sessions.refetch()}
        empty={{ title: '暂无会话记录' }}
        rowClassName={(row) => (row.revokedAt ? 'text-muted-foreground' : undefined)}
        renderRowActions={sessionAction}
        actionsWidth="w-32"
        pagination={{
          page: filters.page,
          pageSize: filters.pageSize,
          total,
          onPageChange: (page) => setFilter({ page }),
          onPageSizeChange: (pageSize) => setFilter({ pageSize, page: 1 }),
        }}
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={sessions.isFetching} onClick={() => void sessions.refetch()}>
            <RefreshCw className={cn('size-3.5', sessions.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认强制下线该会话？</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget
                ? `${revokeTarget.username} · ${revokeTarget.ip} · 创建于 ${formatDateTime(revokeTarget.createdAt)}`
                : ''}
              。下线后该会话令牌立即失效，操作写入审计。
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
