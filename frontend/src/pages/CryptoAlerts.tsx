import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Check, RefreshCw, ShieldAlert, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoAlert, CryptoAlertSeverity, CryptoAlertType } from '@/lib/api/types'
import { cn, formatDateTime, formatRelative } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const SEVERITY_META: Record<CryptoAlertSeverity, { label: string; variant: BadgeVariant }> = {
  critical: { label: '严重', variant: 'destructive' },
  high: { label: '高', variant: 'destructive' },
  medium: { label: '中', variant: 'warning' },
  low: { label: '低', variant: 'secondary' },
}

const TYPE_LABEL: Record<CryptoAlertType, string> = {
  device_disconnect: '设备断连',
  device_degraded: '设备降级',
  cert_expiring: '证书到期',
  quota_exceeded: '配额超限',
  key_rotation_due: '密钥轮换',
}

const STATUS_META: Record<CryptoAlert['status'], { label: string; variant: BadgeVariant }> = {
  open: { label: '待处理', variant: 'warning' },
  acknowledged: { label: '已确认', variant: 'secondary' },
  closed: { label: '已关闭', variant: 'success' },
}

const FILTERS: FilterDef[] = [
  {
    kind: 'select',
    id: 'severity',
    label: '级别',
    allLabel: '全部级别',
    options: (Object.keys(SEVERITY_META) as CryptoAlertSeverity[]).map((severity) => ({
      value: severity,
      label: SEVERITY_META[severity].label,
    })),
  },
  {
    kind: 'select',
    id: 'type',
    label: '类型',
    allLabel: '全部类型',
    options: (Object.keys(TYPE_LABEL) as CryptoAlertType[]).map((type) => ({
      value: type,
      label: TYPE_LABEL[type],
    })),
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as CryptoAlert['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '标题 / 来源', width: '11rem' },
]

export function CryptoAlertsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/crypto/alerts', {
    severity: '',
    type: '',
    status: '',
    keyword: '',
  })
  const [detail, setDetail] = useState<CryptoAlert | null>(null)

  const allowed = can('crypto:alert:list')
  const canDetect = can('crypto:alert:detect')
  const alerts = useQuery({
    queryKey: [
      'crypto',
      'alerts',
      filters.severity || undefined,
      filters.type || undefined,
      filters.status || undefined,
    ],
    queryFn: () =>
      api.crypto.alerts.list({
        severity: filters.severity || undefined,
        type: filters.type || undefined,
        status: filters.status || undefined,
      }),
    enabled: allowed,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
  }

  const ack = useMutation({
    mutationFn: (id: number) => api.crypto.alerts.ack(id),
    onSuccess: () => {
      toast.success('告警已确认')
      refresh()
    },
    onError: (error: Error) =>
      toast.error(error instanceof ApiError ? (error.reason ?? error.message) : '操作失败'),
  })

  const close = useMutation({
    mutationFn: (id: number) => api.crypto.alerts.close(id),
    onSuccess: () => {
      toast.success('告警已关闭')
      refresh()
    },
    onError: (error: Error) =>
      toast.error(error instanceof ApiError ? (error.reason ?? error.message) : '操作失败'),
  })

  // D-16: manual detection entry (device health + certificate expiry).
  const detect = useMutation({
    mutationFn: () => api.crypto.alerts.detect(),
    onSuccess: (result) => {
      toast.success(result.created > 0 ? `已生成 ${result.created} 条新告警` : '检测完成，未发现新告警')
      refresh()
    },
    onError: (error: Error) =>
      toast.error(error instanceof ApiError ? (error.reason ?? error.message) : '检测失败'),
  })

  if (!allowed) return <ForbiddenState permission="crypto:alert:list" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (alerts.data ?? []).filter((alert) => {
    if (filters.severity && alert.severity !== filters.severity) return false
    if (filters.type && alert.type !== filters.type) return false
    if (filters.status && alert.status !== filters.status) return false
    if (keyword) {
      const haystack = `${alert.title} ${alert.sourceName} ${alert.message}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const openCritical = (alerts.data ?? []).filter(
    (alert) => alert.status === 'open' && alert.severity === 'critical',
  ).length

  const columns: ColumnDef<CryptoAlert>[] = [
    {
      id: 'alert',
      header: '告警',
      sortValue: (row) => row.severity,
      className: 'max-w-[320px]',
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Badge variant={SEVERITY_META[row.severity].variant} className="shrink-0 font-normal">
              {SEVERITY_META[row.severity].label}
            </Badge>
            <span className="truncate font-medium">{row.title}</span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{row.message}</div>
        </div>
      ),
    },
    {
      id: 'type',
      header: '类型',
      sortValue: (row) => row.type,
      className: 'w-[92px] whitespace-nowrap',
      cell: (row) => (
        <div>
          <div className="text-[12px]">{TYPE_LABEL[row.type]}</div>
          <div className="text-[10px] text-muted-foreground">{row.sourceType}</div>
        </div>
      ),
    },
    {
      id: 'source',
      header: '来源',
      className: 'max-w-[140px]',
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate text-[12px]">{row.sourceName}</div>
          <div className="font-mono text-[10px] text-muted-foreground">#{row.sourceId}</div>
        </div>
      ),
    },
    {
      id: 'occurredAt',
      header: '发生时间',
      sortValue: (row) => row.occurredAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div>
          <div className="text-[12px] tabular">{formatDateTime(row.occurredAt)}</div>
          <div className="text-[10px] text-muted-foreground">{formatRelative(row.occurredAt)}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => ['open', 'acknowledged', 'closed'].indexOf(row.status),
      className: 'w-[104px] whitespace-nowrap',
      cell: (row) => (
        <div className="space-y-1">
          <Badge variant={STATUS_META[row.status].variant} className="font-normal">
            {STATUS_META[row.status].label}
          </Badge>
          {row.acknowledgedBy && (
            <div className="text-[10px] text-muted-foreground">
              {row.acknowledgedBy} · {formatRelative(row.acknowledgedAt)}
            </div>
          )}
        </div>
      ),
    },
  ]

  const actions: RowAction<CryptoAlert>[] = [
    {
      id: 'ack',
      label: '确认',
      icon: Check,
      inline: true,
      permission: 'crypto:alert:ack',
      hidden: (row) => row.status !== 'open',
      onSelect: (row) => ack.mutate(row.id),
    },
    {
      id: 'close',
      label: '关闭',
      icon: X,
      permission: 'crypto:alert:close',
      hidden: (row) => row.status === 'closed',
      onSelect: (row) => close.mutate(row.id),
    },
  ]

  return (
    <div className="space-y-4">
      {openCritical > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3.5 py-2.5 text-[12px]">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span className="text-muted-foreground">
            {openCritical} 条严重告警待处理，密码设备不可用期间写操作将快速失败。
          </span>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={alerts.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={alerts.isPending}
        error={alerts.isError ? alerts.error : undefined}
        onRetry={() => void alerts.refetch()}
        empty={{ title: '暂无密码告警' }}
        filters={FILTERS}
        filterValues={{
          severity: filters.severity,
          type: filters.type,
          status: filters.status,
          keyword: filters.keyword,
        }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        onRowClick={setDetail}
        actions={actions}
        actionsWidth="w-24"
        toolbarLeading={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={alerts.isFetching} onClick={() => void alerts.refetch()}>
              <RefreshCw className={cn('size-3.5', alerts.isFetching && 'animate-spin')} />
              刷新
            </Button>
            {canDetect && (
              <Button size="sm" disabled={detect.isPending} onClick={() => detect.mutate()}>
                <ShieldAlert className={cn('size-3.5', detect.isPending && 'animate-pulse')} />
                立即检测
              </Button>
            )}
          </div>
        }
      />

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>告警详情</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <BellRing className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">{detail.title}</span>
                <Badge variant={SEVERITY_META[detail.severity].variant} className="ml-auto font-normal">
                  {SEVERITY_META[detail.severity].label}
                </Badge>
              </div>
              <div className="rounded-lg border border-border px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
                {detail.message}
              </div>
              <div className="grid gap-2 text-[12px] sm:grid-cols-2">
                <div>
                  <div className="text-[11px] text-muted-foreground">类型</div>
                  {TYPE_LABEL[detail.type]}
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">来源</div>
                  {detail.sourceName} #{detail.sourceId}
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">发生时间</div>
                  <span className="tabular">{formatDateTime(detail.occurredAt)}</span>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">状态</div>
                  <Badge variant={STATUS_META[detail.status].variant} className="font-normal">
                    {STATUS_META[detail.status].label}
                  </Badge>
                </div>
                {detail.acknowledgedBy && (
                  <div className="sm:col-span-2">
                    <div className="text-[11px] text-muted-foreground">处置人</div>
                    {detail.acknowledgedBy} · {formatDateTime(detail.acknowledgedAt)}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
