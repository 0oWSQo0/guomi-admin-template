import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Lock, RotateCcw, Search } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, PageHeader } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { AuditItem } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const PAGE_SIZES = [10, 20, 50]

const RISK_META: Record<
  string,
  { label: string; variant: 'secondary' | 'warning' | 'destructive'; className?: string }
> = {
  low: { label: '低', variant: 'secondary' },
  medium: { label: '中', variant: 'warning' },
  high: { label: '高', variant: 'destructive' },
  critical: { label: '严重', variant: 'destructive', className: 'font-semibold ring-1 ring-destructive/40' },
}

function resultBadge(result: string) {
  if (result === 'success')
    return (
      <Badge variant="success" className="font-normal">
        成功
      </Badge>
    )
  if (result === 'failure')
    return (
      <Badge variant="destructive" className="font-normal">
        失败
      </Badge>
    )
  return (
    <Badge variant="outline" className="font-normal">
      {result || '—'}
    </Badge>
  )
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('min-w-0 space-y-0.5', wide && 'sm:col-span-2')}>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-[12px] break-all">{children}</div>
    </div>
  )
}

function isDateTimeInput(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export function AuditPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/audit/events', {
    actor: '',
    action: '',
    result: '',
    riskLevel: '',
    traceId: '',
    from: '',
    to: '',
    page: 1,
    pageSize: 10,
  })
  const [detail, setDetail] = useState<AuditItem | null>(null)

  const allowed = can('audit:event:list')
  const canExport = can('audit:event:export')

  const fromIso =
    filters.from && isDateTimeInput(filters.from)
      ? new Date(`${filters.from}T00:00:00`).toISOString()
      : undefined
  const toIso =
    filters.to && isDateTimeInput(filters.to)
      ? new Date(`${filters.to}T23:59:59.999`).toISOString()
      : undefined

  const events = useQuery({
    queryKey: ['audit', 'events', filters],
    queryFn: () =>
      api.audit.list({
        actor: filters.actor || undefined,
        action: filters.action || undefined,
        result: filters.result || undefined,
        riskLevel: filters.riskLevel || undefined,
        traceId: filters.traceId || undefined,
        from: fromIso,
        to: toIso,
        page: filters.page,
        pageSize: filters.pageSize,
      }),
    enabled: allowed,
  })

  const exportSample = useMutation({
    mutationFn: () => api.audit.exportSample(fromIso, toIso),
    onSuccess: () => {
      toast.success('样本已导出', { description: '导出行为已写入审计，文件名由服务端返回' })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => {
      toast.error(error instanceof ApiError ? error.message : '导出失败，请稍后重试')
    },
  })

  if (!allowed) return <ForbiddenState permission="audit:event:list" />

  const items = events.data?.items ?? []
  const total = events.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize))

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="AUDIT · 只追加事件"
        title="审计检索"
        description="事件采用 11 字段模型，按 SM3 链式哈希追加存储；界面与接口均不提供删除入口。筛选条件按页签缓存，切换回来不丢失。"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                resetFilters()
                toast.success('筛选条件已重置')
              }}
            >
              <RotateCcw className="size-3.5" />
              重置
            </Button>
            {canExport ? (
              <Button size="sm" disabled={exportSample.isPending} onClick={() => exportSample.mutate()}>
                <Download className="size-3.5" />
                {exportSample.isPending ? '正在导出…' : '导出样本'}
              </Button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0}>
                    <Button size="sm" disabled>
                      <Download className="size-3.5" />
                      导出样本
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>需要 audit:event:export 权限</TooltipContent>
              </Tooltip>
            )}
          </div>
        }
      />

      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px] text-warning">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <span className="text-muted-foreground">
          审计记录只追加，界面与接口均无删除入口；导出与校验操作同样会写入审计。
        </span>
      </div>

      <Card className="animate-rise stagger" style={{ '--stagger-index': 0 } as CSSProperties}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Search className="size-4 text-primary" />
            筛选条件
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="audit-actor" className="text-[11px] text-muted-foreground">
              操作人
            </Label>
            <Input
              id="audit-actor"
              placeholder="账号关键字"
              value={filters.actor}
              onChange={(event) => setFilter({ actor: event.target.value, page: 1 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-action" className="text-[11px] text-muted-foreground">
              动作
            </Label>
            <Input
              id="audit-action"
              placeholder="如 AUTH_LOGIN"
              className="font-mono"
              value={filters.action}
              onChange={(event) => setFilter({ action: event.target.value, page: 1 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">结果</Label>
            <Select
              value={filters.result || 'all'}
              onValueChange={(value) => setFilter({ result: value === 'all' ? '' : value, page: 1 })}
            >
              <SelectTrigger className="w-full" aria-label="结果筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部结果</SelectItem>
                <SelectItem value="success">成功</SelectItem>
                <SelectItem value="failure">失败</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">风险等级</Label>
            <Select
              value={filters.riskLevel || 'all'}
              onValueChange={(value) => setFilter({ riskLevel: value === 'all' ? '' : value, page: 1 })}
            >
              <SelectTrigger className="w-full" aria-label="风险等级筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部等级</SelectItem>
                <SelectItem value="low">低</SelectItem>
                <SelectItem value="medium">中</SelectItem>
                <SelectItem value="high">高</SelectItem>
                <SelectItem value="critical">严重</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-trace" className="text-[11px] text-muted-foreground">
              traceId
            </Label>
            <Input
              id="audit-trace"
              placeholder="链路标识"
              className="font-mono"
              value={filters.traceId}
              onChange={(event) => setFilter({ traceId: event.target.value, page: 1 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-from" className="text-[11px] text-muted-foreground">
              起始日期
            </Label>
            <Input
              id="audit-from"
              type="date"
              value={filters.from}
              onChange={(event) => setFilter({ from: event.target.value, page: 1 })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-to" className="text-[11px] text-muted-foreground">
              结束日期
            </Label>
            <Input
              id="audit-to"
              type="date"
              value={filters.to}
              onChange={(event) => setFilter({ to: event.target.value, page: 1 })}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="animate-rise overflow-hidden">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm">事件列表</CardTitle>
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

        {events.isPending && (
          <div className="space-y-2 px-5 pb-2">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        )}

        {events.isError && (
          <div className="px-5 pb-2">
            <ErrorState error={events.error} onRetry={() => void events.refetch()} compact />
          </div>
        )}

        {events.data && items.length === 0 && (
          <EmptyState
            title="没有匹配的审计事件"
            description="请调整操作人、动作、结果、风险等级或时间范围后重试。"
          />
        )}

        {events.data && items.length > 0 && (
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">时间</TableHead>
                  <TableHead>操作人</TableHead>
                  <TableHead>动作</TableHead>
                  <TableHead>对象</TableHead>
                  <TableHead>结果</TableHead>
                  <TableHead>风险</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead className="pr-5">traceId</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((event) => {
                  const risk = RISK_META[event.riskLevel]
                  return (
                    <TableRow
                      key={event.eventId}
                      tabIndex={0}
                      className="cursor-pointer text-[12px]"
                      onClick={() => setDetail(event)}
                      onKeyDown={(keyEvent) => {
                        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                          keyEvent.preventDefault()
                          setDetail(event)
                        }
                      }}
                    >
                      <TableCell className="pl-5 whitespace-nowrap tabular">
                        {formatDateTime(event.occurredAt)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{event.actorName || '—'}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {event.actorRoles.length > 0 ? event.actorRoles.join(' / ') : '无角色'}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[180px]">
                        <span className="block truncate font-mono text-[11px]">{event.action}</span>
                      </TableCell>
                      <TableCell className="max-w-[160px]">
                        <div className="truncate text-[11px]">{event.targetType}</div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">
                          {event.targetId}
                        </div>
                      </TableCell>
                      <TableCell>{resultBadge(event.result)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={risk?.variant ?? 'outline'}
                          className={cn('font-normal', risk?.className)}
                        >
                          {risk?.label ?? event.riskLevel}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">{event.ip}</TableCell>
                      <TableCell className="max-w-[120px] pr-5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="block max-w-[120px] cursor-help truncate font-mono text-[10px] text-muted-foreground">
                              {event.traceId}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm break-all">{event.traceId}</TooltipContent>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground">
              <span>
                共 {total} 条 · 第 {filters.page} / {totalPages} 页 · 点击任意行查看完整字段
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page <= 1 || events.isFetching}
                  onClick={() => setFilter({ page: Math.max(1, filters.page - 1) })}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page >= totalPages || events.isFetching}
                  onClick={() => setFilter({ page: Math.min(totalPages, filters.page + 1) })}
                >
                  下一页
                </Button>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Search className="size-4 text-primary" />
              审计事件详情
            </DialogTitle>
            <DialogDescription>
              seq {detail?.seq ?? '—'} · {detail ? formatDateTime(detail.occurredAt) : '—'} · 链式哈希不可修改
            </DialogDescription>
          </DialogHeader>

          {detail && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="eventId">
                  <span className="font-mono">{detail.eventId}</span>
                </Field>
                <Field label="seq">
                  <span className="font-mono tabular">{detail.seq}</span>
                </Field>
                <Field label="occurredAt">{formatDateTime(detail.occurredAt)}</Field>
                <Field label="操作人">
                  {detail.actorName}
                  <span className="ml-1 text-muted-foreground">#{detail.actorId}</span>
                </Field>
                <Field label="角色">
                  {detail.actorRoles.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {detail.actorRoles.map((role) => (
                        <Badge key={role} variant="secondary" className="font-normal">
                          {role}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </Field>
                <Field label="动作">
                  <span className="font-mono">{detail.action}</span>
                </Field>
                <Field label="对象">
                  <span className="font-mono">
                    {detail.targetType} / {detail.targetId}
                  </span>
                </Field>
                <Field label="结果">{resultBadge(detail.result)}</Field>
                <Field label="风险等级">
                  <Badge
                    variant={RISK_META[detail.riskLevel]?.variant ?? 'outline'}
                    className={cn('font-normal', RISK_META[detail.riskLevel]?.className)}
                  >
                    {RISK_META[detail.riskLevel]?.label ?? detail.riskLevel}
                  </Badge>
                </Field>
                <Field label="IP">
                  <span className="font-mono">{detail.ip}</span>
                </Field>
                <Field label="traceId" wide>
                  <span className="font-mono">{detail.traceId}</span>
                </Field>
                <Field label="User-Agent" wide>
                  <span className="break-all text-muted-foreground">{detail.userAgent || '—'}</span>
                </Field>
                <Field label="prevHash" wide>
                  <pre className="scrollbar-thin overflow-x-auto rounded-md bg-muted px-2.5 py-1.5 font-mono text-[11px] whitespace-pre">
                    {detail.prevHash}
                  </pre>
                </Field>
                <Field label="hash" wide>
                  <pre className="scrollbar-thin overflow-x-auto rounded-md bg-muted px-2.5 py-1.5 font-mono text-[11px] whitespace-pre">
                    {detail.hash}
                  </pre>
                </Field>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-muted-foreground">detail（JSON）</div>
                <pre className="scrollbar-thin max-h-56 overflow-auto rounded-md bg-muted px-3 py-2 font-mono text-[11px] whitespace-pre">
                  {JSON.stringify(detail.detail ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
