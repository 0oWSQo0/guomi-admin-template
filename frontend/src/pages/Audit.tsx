import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Lock, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { AuditItem } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const RISK_META: Record<
  string,
  { label: string; variant: 'secondary' | 'warning' | 'destructive'; className?: string }
> = {
  low: { label: '低', variant: 'secondary' },
  medium: { label: '中', variant: 'warning' },
  high: { label: '高', variant: 'destructive' },
  critical: { label: '严重', variant: 'destructive', className: 'font-semibold ring-1 ring-destructive/40' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'actor', label: '操作人', placeholder: '账号关键字', width: '9rem' },
  { kind: 'text', id: 'action', label: '动作', placeholder: '如 AUTH_LOGIN', mono: true, width: '9rem' },
  {
    kind: 'select',
    id: 'result',
    label: '结果',
    allLabel: '全部结果',
    options: [
      { value: 'success', label: '成功' },
      { value: 'failure', label: '失败' },
    ],
  },
  {
    kind: 'select',
    id: 'riskLevel',
    label: '风险等级',
    allLabel: '全部等级',
    options: [
      { value: 'low', label: '低' },
      { value: 'medium', label: '中' },
      { value: 'high', label: '高' },
      { value: 'critical', label: '严重' },
    ],
  },
  { kind: 'text', id: 'traceId', label: 'traceId', placeholder: '链路标识', mono: true, width: '9rem' },
  { kind: 'date', id: 'from', label: '起始日期' },
  { kind: 'date', id: 'to', label: '结束日期' },
]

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

function isDateTimeInput(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('min-w-0 space-y-0.5', wide && 'sm:col-span-2')}>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-[12px] break-all">{children}</div>
    </div>
  )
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
      toast.success('样本已导出')
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => {
      toast.error(error instanceof ApiError ? error.message : '导出失败，请稍后重试')
    },
  })

  if (!allowed) return <ForbiddenState permission="audit:event:list" />

  const items = events.data?.items ?? []
  const total = events.data?.total ?? 0

  const columns: ColumnDef<AuditItem>[] = [
    {
      id: 'occurredAt',
      header: '时间',
      sortValue: (row) => row.occurredAt,
      className: 'whitespace-nowrap tabular',
      cell: (row) => formatDateTime(row.occurredAt),
    },
    {
      id: 'actor',
      header: '操作人',
      cell: (row) => (
        <div>
          <div className="font-medium">{row.actorName || '—'}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.actorRoles.length > 0 ? row.actorRoles.join(' / ') : '无角色'}
          </div>
        </div>
      ),
    },
    {
      id: 'action',
      header: '动作',
      sortValue: (row) => row.action,
      className: 'max-w-[180px]',
      cell: (row) => <span className="block truncate font-mono text-[11px]">{row.action}</span>,
    },
    {
      id: 'target',
      header: '对象',
      className: 'max-w-[160px]',
      cell: (row) => (
        <>
          <div className="truncate text-[11px]">{row.targetType}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.targetId}</div>
        </>
      ),
    },
    { id: 'result', header: '结果', cell: (row) => resultBadge(row.result) },
    {
      id: 'risk',
      header: '风险',
      sortValue: (row) => ['low', 'medium', 'high', 'critical'].indexOf(row.riskLevel),
      cell: (row) => {
        const risk = RISK_META[row.riskLevel]
        return (
          <Badge variant={risk?.variant ?? 'outline'} className={cn('font-normal', risk?.className)}>
            {risk?.label ?? row.riskLevel}
          </Badge>
        )
      },
    },
    { id: 'ip', header: 'IP', className: 'font-mono text-[11px]', cell: (row) => row.ip },
    {
      id: 'traceId',
      header: 'traceId',
      className: 'max-w-[120px]',
      cell: (row) => (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="block max-w-[120px] cursor-help truncate font-mono text-[10px] text-muted-foreground">
              {row.traceId}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-sm break-all">{row.traceId}</TooltipContent>
        </Tooltip>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px] text-warning">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <span className="text-muted-foreground">审计记录只追加，界面与接口均无删除入口；导出与校验同样写入审计。</span>
      </div>

      <DataTable
        columns={columns}
        rows={events.data ? items : undefined}
        rowKey={(row) => row.eventId}
        loading={events.isPending}
        error={events.isError ? events.error : undefined}
        onRetry={() => void events.refetch()}
        empty={{ title: '没有匹配的审计事件' }}
        filters={FILTERS}
        filterValues={{
          actor: filters.actor,
          action: filters.action,
          result: filters.result,
          riskLevel: filters.riskLevel,
          traceId: filters.traceId,
          from: filters.from,
          to: filters.to,
        }}
        onFilterChange={(id, value) => setFilter({ [id]: value, page: 1 })}
        onFilterReset={resetFilters}
        onRowClick={setDetail}
        pagination={{
          page: filters.page,
          pageSize: filters.pageSize,
          total,
          onPageChange: (page) => setFilter({ page }),
          onPageSizeChange: (pageSize) => setFilter({ pageSize, page: 1 }),
        }}
        footerNote={<span className="hidden sm:inline">· 点击行查看完整字段</span>}
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={events.isFetching} onClick={() => void events.refetch()}>
            <RefreshCw className={cn('size-3.5', events.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          canExport ? (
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
          )
        }
      />

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>审计事件详情</DialogTitle>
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
