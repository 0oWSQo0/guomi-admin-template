import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, BadgeCheck, History, RefreshCw, Settings2, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ArchiveDestination, ArchivePolicy, AuditArchiveBatch } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const DESTINATION_LABEL: Record<ArchiveDestination, string> = {
  local_worm: '本地 WORM',
  object_storage: '对象存储',
  nas: 'NAS 不可变卷',
}

const STATUS_META: Record<AuditArchiveBatch['status'], { label: string; variant: BadgeVariant }> = {
  archived: { label: '已归档', variant: 'success' },
  restoring: { label: '恢复中', variant: 'warning' },
  restored: { label: '已恢复', variant: 'secondary' },
  failed: { label: '失败', variant: 'destructive' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '批次号', placeholder: 'ARC-2026-0001', width: '10rem' },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as AuditArchiveBatch['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
  {
    kind: 'select',
    id: 'destination',
    label: '归档目标',
    allLabel: '全部目标',
    options: (Object.keys(DESTINATION_LABEL) as ArchiveDestination[]).map((destination) => ({
      value: destination,
      label: DESTINATION_LABEL[destination],
    })),
  },
]

function formatBytes(value: number) {
  if (!value) return '—'
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${value} B`
}

type PolicyForm = {
  retentionDays: string
  destination: ArchiveDestination
  schedule: string
  enabled: boolean
  encrypted: boolean
}

function toForm(policy: ArchivePolicy): PolicyForm {
  return {
    retentionDays: String(policy.retentionDays),
    destination: policy.destination,
    schedule: policy.schedule,
    enabled: policy.enabled,
    encrypted: policy.encrypted,
  }
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

export function AuditArchivePage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/audit/archive', {
    keyword: '',
    status: '',
    destination: '',
  })
  const [policyOpen, setPolicyOpen] = useState(false)
  const [form, setForm] = useState<PolicyForm | null>(null)

  const allowed = can('audit:archive:view')
  const canUpdate = can('audit:archive:update')
  const canExecute = can('audit:archive:execute')

  const policy = useQuery({
    queryKey: ['audit', 'archive', 'policy'],
    queryFn: api.audit.archivePolicy.get,
    enabled: allowed,
  })
  const archives = useQuery({
    queryKey: ['audit', 'archives'],
    queryFn: api.audit.archives.list,
    enabled: allowed,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['audit', 'archives'] })
    void queryClient.invalidateQueries({ queryKey: ['audit', 'archive', 'policy'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const savePolicy = useMutation({
    mutationFn: () =>
      api.audit.archivePolicy.update({
        retentionDays: Number(form?.retentionDays),
        destination: form!.destination,
        schedule: form!.schedule.trim(),
        enabled: form!.enabled,
        encrypted: form!.encrypted,
      }),
    onSuccess: () => {
      toast.success('归档策略已更新', { description: '在线留存与归档目标变更已写入审计' })
      setPolicyOpen(false)
      setForm(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const runArchive = useMutation({
    mutationFn: () => api.audit.archives.run(),
    onSuccess: (batch) => {
      toast.success('归档完成', { description: `${batch.batchNo} · ${batch.eventCount} 条` })
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '归档失败'),
  })

  const verify = useMutation({
    mutationFn: (id: number) => api.audit.archives.verify(id),
    onSuccess: (result) => {
      if (result.valid) toast.success('归档完整性校验通过', { description: `${result.checked} 条记录` })
      else toast.error('归档完整性校验失败')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '校验失败'),
  })

  const restore = useMutation({
    mutationFn: (id: number) => api.audit.archives.restore(id),
    onSuccess: (batch) => {
      toast.success('归档已恢复查询', { description: batch.batchNo })
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '恢复失败'),
  })

  if (!allowed) return <ForbiddenState permission="audit:archive:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (archives.data ?? []).filter((batch) => {
    if (filters.status && batch.status !== filters.status) return false
    if (filters.destination && batch.destination !== filters.destination) return false
    if (keyword && !batch.batchNo.toLowerCase().includes(keyword)) return false
    return true
  })

  const policyInvalid =
    !form ||
    !Number.isInteger(Number(form.retentionDays)) ||
    Number(form.retentionDays) < 180 ||
    !form.schedule.trim()
  const policyError = savePolicy.error ? describeError(savePolicy.error) : null

  const columns: ColumnDef<AuditArchiveBatch>[] = [
    {
      id: 'batch',
      header: '批次',
      sortValue: (row) => row.batchNo,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <Archive className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-mono text-[12px]">{row.batchNo}</span>
          </div>
          <div className="text-[10px] text-muted-foreground tabular">
            seq {row.fromSeq} - {row.toSeq}
          </div>
        </div>
      ),
    },
    {
      id: 'range',
      header: '覆盖时间',
      sortValue: (row) => row.fromAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.fromAt)}</div>
          <div className="text-muted-foreground">至 {formatDateTime(row.toAt)}</div>
        </div>
      ),
    },
    {
      id: 'volume',
      header: '条数 / 大小',
      sortValue: (row) => row.eventCount,
      cell: (row) => (
        <div className="text-[12px] tabular">
          <div>{row.eventCount} 条</div>
          <div className="text-[10px] text-muted-foreground">{formatBytes(row.sizeBytes)}</div>
        </div>
      ),
    },
    {
      id: 'destination',
      header: '目标',
      sortValue: (row) => row.destination,
      cell: (row) => (
        <div>
          <div className="text-[12px]">{DESTINATION_LABEL[row.destination]}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.signature ? 'SM2 已签名' : '未签名'}
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => ['archived', 'restoring', 'restored', 'failed'].indexOf(row.status),
      cell: (row) => (
        <div className="space-y-1">
          <Badge variant={STATUS_META[row.status].variant} className="font-normal">
            {STATUS_META[row.status].label}
          </Badge>
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <BadgeCheck className={cn('size-3', row.verified ? 'text-success' : 'text-muted-foreground/50')} />
            {row.verified ? '校验通过' : '未校验'}
          </div>
        </div>
      ),
    },
    {
      id: 'archivedAt',
      header: '归档时间',
      sortValue: (row) => row.archivedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.archivedAt)}</div>
          {row.restoredAt && (
            <div className="text-[10px] text-muted-foreground">恢复 {formatDateTime(row.restoredAt)}</div>
          )}
        </div>
      ),
    },
  ]

  const actions: RowAction<AuditArchiveBatch>[] = [
    {
      id: 'verify',
      label: '校验',
      icon: BadgeCheck,
      inline: true,
      permission: 'audit:archive:execute',
      disabled: (row) => (row.status === 'restoring' ? '恢复中不可校验' : false),
      onSelect: (row) => verify.mutate(row.id),
    },
    {
      id: 'restore',
      label: '恢复查询',
      icon: History,
      permission: 'audit:archive:execute',
      hidden: (row) => row.status === 'restored',
      onSelect: (row) => restore.mutate(row.id),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          在线留存不得低于 180 天；归档写入不可变存储，恢复查询与校验同样写入审计。
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-[12px]">
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">在线留存</span>
          <span className="font-medium tabular">{policy.data?.retentionDays ?? '—'} 天</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">归档目标</span>
          <span className="font-medium">
            {policy.data ? DESTINATION_LABEL[policy.data.destination] : '—'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">调度</span>
          <span className="font-mono">{policy.data?.schedule ?? '—'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">策略</span>
          <Badge variant={policy.data?.enabled ? 'success' : 'secondary'} className="font-normal">
            {policy.data?.enabled ? '启用' : '停用'}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">上次执行</span>
          <span className="tabular">{policy.data?.lastRunAt ? formatDateTime(policy.data.lastRunAt) : '—'}</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={!canUpdate}
          onClick={() => {
            if (!policy.data) return
            savePolicy.reset()
            setForm(toForm(policy.data))
            setPolicyOpen(true)
          }}
        >
          <Settings2 className="size-3.5" />
          归档策略
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={archives.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={archives.isPending}
        error={archives.isError ? archives.error : undefined}
        onRetry={() => void archives.refetch()}
        empty={{ title: '暂无归档批次' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, status: filters.status, destination: filters.destination }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-28"
        toolbarLeading={
          <Button
            variant="outline"
            size="sm"
            disabled={archives.isFetching}
            onClick={() => void archives.refetch()}
          >
            <RefreshCw className={cn('size-3.5', archives.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button
            size="sm"
            disabled={!canExecute || runArchive.isPending}
            onClick={() => runArchive.mutate()}
          >
            <Archive className="size-3.5" />
            {runArchive.isPending ? '正在归档…' : '立即归档'}
          </Button>
        }
      />

      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open)
          if (!open) {
            setForm(null)
            savePolicy.reset()
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>归档策略</DialogTitle>
            <DialogDescription>在线留存不得低于 180 天，到期日志自动归档至不可变存储。</DialogDescription>
          </DialogHeader>

          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="archive-retention" className="text-[11px] text-muted-foreground">
                  在线留存（天）
                </Label>
                <Input
                  id="archive-retention"
                  inputMode="numeric"
                  value={form.retentionDays}
                  onChange={(event) => setForm({ ...form, retentionDays: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="archive-destination" className="text-[11px] text-muted-foreground">
                  归档目标
                </Label>
                <Select
                  value={form.destination}
                  onValueChange={(value) =>
                    setForm({ ...form, destination: value as ArchiveDestination })
                  }
                >
                  <SelectTrigger id="archive-destination" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(DESTINATION_LABEL) as ArchiveDestination[]).map((destination) => (
                      <SelectItem key={destination} value={destination}>
                        {DESTINATION_LABEL[destination]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="archive-schedule" className="text-[11px] text-muted-foreground">
                  调度表达式
                </Label>
                <Input
                  id="archive-schedule"
                  className="font-mono"
                  value={form.schedule}
                  onChange={(event) => setForm({ ...form, schedule: event.target.value })}
                  placeholder="0 2 * * *"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div className="text-[12px]">启用归档</div>
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(checked) => setForm({ ...form, enabled: checked })}
                  aria-label="启用归档"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div className="text-[12px]">归档加密</div>
                <Switch
                  checked={form.encrypted}
                  onCheckedChange={(checked) => setForm({ ...form, encrypted: checked })}
                  aria-label="归档加密"
                />
              </div>
            </div>
          )}

          {policyError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {policyError}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPolicyOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={policyInvalid || savePolicy.isPending}
              onClick={() => savePolicy.mutate()}
            >
              {savePolicy.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
