import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, FileSearch, RefreshCw, Settings2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api/endpoints'
import type { ArchiveVerifyResult, AuditArchive, AuditItem } from '@/lib/api/types'
import { ApiError } from '@/lib/api/client'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const RESULT_META: Record<string, { label: string; variant: BadgeVariant }> = {
  success: { label: '成功', variant: 'success' },
  failure: { label: '失败', variant: 'destructive' },
  denied: { label: '拒绝', variant: 'warning' },
}

const RISK_META: Record<string, { label: string; variant: BadgeVariant }> = {
  low: { label: '低', variant: 'outline' },
  medium: { label: '中', variant: 'warning' },
  high: { label: '高', variant: 'destructive' },
  critical: { label: '严重', variant: 'destructive' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '段号 / 哈希 / 创建人', width: '14rem' },
]

const eventColumns: ColumnDef<AuditItem>[] = [
  {
    id: 'occurredAt',
    header: '时间',
    className: 'whitespace-nowrap',
    cell: (row) => formatDateTime(row.occurredAt),
  },
  {
    id: 'actor',
    header: '主体',
    cell: (row) => (
      <div>
        <div className="text-[12px]">{row.actorName}</div>
        <div className="font-mono text-[10px] text-muted-foreground">{row.actorRoles.join(', ')}</div>
      </div>
    ),
  },
  {
    id: 'action',
    header: '动作 / 目标',
    cell: (row) => (
      <div>
        <div className="font-mono text-[11px]">{row.action}</div>
        <div className="text-[10px] text-muted-foreground">
          {row.targetType} · {row.targetId}
        </div>
      </div>
    ),
  },
  {
    id: 'result',
    header: '结果',
    cell: (row) => {
      const meta = RESULT_META[row.result] ?? { label: row.result, variant: 'outline' as BadgeVariant }
      return (
        <Badge variant={meta.variant} className="font-normal">
          {meta.label}
        </Badge>
      )
    },
  },
  {
    id: 'risk',
    header: '风险',
    cell: (row) => {
      const meta = RISK_META[row.riskLevel] ?? { label: row.riskLevel, variant: 'outline' as BadgeVariant }
      return (
        <Badge variant={meta.variant} className="font-normal">
          {meta.label}
        </Badge>
      )
    },
  },
]

function ArchivedEvents({ archive }: { archive: AuditArchive }) {
  const events = useQuery({
    queryKey: ['audit', 'archives', archive.id, 'events'],
    queryFn: () => api.audit.archives.events(archive.id, { page: 1, pageSize: 50 }),
  })

  return (
    <DataTable
      columns={eventColumns}
      rows={events.data?.items}
      rowKey={(row) => row.eventId}
      loading={events.isPending}
      error={events.isError ? events.error : undefined}
      onRetry={() => void events.refetch()}
      empty={{ title: '本段暂无可检索事件' }}
      skeletonRows={5}
      footerNote={
        events.data ? (
          <span>
            共 {events.data.total} 条，显示前 {events.data.items.length} 条
          </span>
        ) : null
      }
    />
  )
}

export function AuditArchivePage() {
  const can = usePermission()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/audit/archives', {
    keyword: '',
  })
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<AuditArchive | null>(null)
  const [policyOpen, setPolicyOpen] = useState(false)
  const [policyForm, setPolicyForm] = useState({ retentionDays: '180', autoArchive: true, archiveHour: '2', maxBatch: '5000' })
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [verifyResult, setVerifyResult] = useState<ArchiveVerifyResult | null>(null)

  const allowed = can('audit:archive:list')
  const canRead = can('audit:archive:read')
  const archives = useQuery({
    queryKey: ['audit', 'archives'],
    queryFn: api.audit.archives.list,
    enabled: allowed,
  })
  const policy = useQuery({
    queryKey: ['audit', 'archive-policy'],
    queryFn: api.audit.archives.policy.get,
    enabled: allowed && can('audit:policy:read'),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['audit', 'archives'] })
    void queryClient.invalidateQueries({ queryKey: ['audit', 'archive-policy'] })
  }

  const openPolicy = () => {
    if (policy.data) {
      setPolicyForm({
        retentionDays: String(policy.data.retentionDays),
        autoArchive: policy.data.autoArchive,
        archiveHour: String(policy.data.archiveHour),
        maxBatch: String(policy.data.maxBatch),
      })
    }
    setPolicyOpen(true)
  }

  const savePolicy = useMutation({
    mutationFn: () =>
      api.audit.archives.policy.update({
        retentionDays: Number(policyForm.retentionDays),
        autoArchive: policyForm.autoArchive,
        archiveHour: Number(policyForm.archiveHour),
        maxBatch: Number(policyForm.maxBatch),
      }),
    onSuccess: () => {
      toast.success('归档策略已更新')
      setPolicyOpen(false)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const archiveNow = useMutation({
    mutationFn: () => api.audit.archives.create(),
    onSuccess: (result) => {
      if (result.archived) toast.success('已生成归档段', { description: `#${result.archive?.id ?? ''}` })
      else toast.info(result.message ?? '没有符合条件的归档事件')
      setArchiveOpen(false)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '归档失败'),
  })

  const verify = useMutation({
    mutationFn: (archive: AuditArchive) => api.audit.archives.verify(archive.id),
    onSuccess: setVerifyResult,
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '校验失败'),
  })

  if (!allowed) return <ForbiddenState permission="audit:archive:list" />

  const items = archives.data?.items ?? []
  const keyword = filters.keyword.trim().toLowerCase()
  const rows = items.filter((archive) => {
    if (!keyword) return true
    const haystack = `${archive.id} ${archive.fileHash} ${archive.chainHash} ${archive.createdBy} ${archive.filePath}`.toLowerCase()
    return haystack.includes(keyword)
  })
  const totalEvents = items.reduce((sum, item) => sum + item.eventCount, 0)

  const columns: ColumnDef<AuditArchive>[] = [
    {
      id: 'segment',
      header: '归档段',
      sortValue: (row) => row.id,
      className: 'w-[210px]',
      cell: (row) => (
        <div className="flex min-w-0 items-start gap-1.5">
          <Archive className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="font-mono text-[12px]">#{row.id}</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {row.filePath.split('/').pop()}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'seq',
      header: '序号范围',
      sortValue: (row) => row.startSeq,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <span className="font-mono text-[11px] tabular">
          {row.startSeq} - {row.endSeq}
        </span>
      ),
    },
    {
      id: 'events',
      header: '事件数',
      sortValue: (row) => row.eventCount,
      cell: (row) => <span className="tabular">{row.eventCount}</span>,
    },
    {
      id: 'period',
      header: '覆盖时间',
      sortValue: (row) => row.periodStart,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.periodStart)}</div>
          <div className="text-muted-foreground">至 {formatDateTime(row.periodEnd)}</div>
        </div>
      ),
    },
    {
      id: 'hash',
      header: '文件 / 链哈希',
      className: 'w-[170px]',
      cell: (row) => (
        <div className="min-w-0 font-mono text-[10px] leading-relaxed text-muted-foreground">
          <div className="truncate">
            {row.fileHash.slice(0, 12)}…{row.fileHash.slice(-8)}
          </div>
          <div className="truncate">
            链 {row.chainHash.slice(0, 12)}…{row.chainHash.slice(-8)}
          </div>
        </div>
      ),
    },
    {
      id: 'createdAt',
      header: '封存',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.createdAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.createdBy}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<AuditArchive>[] = [
    {
      id: 'events',
      label: '检索',
      icon: FileSearch,
      inline: true,
      disabled: () => (canRead ? false : '需要权限 audit:archive:read'),
      onSelect: (row) => setSelected(row),
    },
    {
      id: 'verify',
      label: '校验',
      icon: ShieldCheck,
      permission: 'audit:archive:verify',
      onSelect: (row) => verify.mutate(row),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          归档段一经封存不可修改；在线审计留存不得低于 180 天，归档检索同样写入审计。
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-[12px]">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">归档段</span>
          <span className="font-medium tabular">{items.length}</span>
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">已封存事件</span>
          <span className="font-medium tabular">{totalEvents}</span>
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-muted-foreground">最新封存</span>
          <span className="tabular">{items[0] ? formatDateTime(items[0].createdAt) : '—'}</span>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={archives.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={archives.isPending}
        error={archives.isError ? archives.error : undefined}
        onRetry={() => void archives.refetch()}
        empty={{ title: '暂无归档段' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-20"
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
          <div className="flex items-center gap-2">
            {can('audit:policy:read') && (
              <Button variant="outline" size="sm" onClick={openPolicy}>
                <Settings2 className="size-3.5" />
                归档策略
              </Button>
            )}
            {can('audit:archive:create') && (
              <Button size="sm" onClick={() => setArchiveOpen(true)}>
                <ArchiveRestore className="size-3.5" />
                立即归档
              </Button>
            )}
          </div>
        }
      />

      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>归档策略</DialogTitle>
            <DialogDescription>
              归档目录由部署配置决定：{policy.data?.archiveDir ?? '—'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="policy-retention" className="text-[11px] text-muted-foreground">
                在线留存（天）
              </Label>
              <Input
                id="policy-retention"
                inputMode="numeric"
                value={policyForm.retentionDays}
                onChange={(event) => setPolicyForm({ ...policyForm, retentionDays: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="policy-hour" className="text-[11px] text-muted-foreground">
                每日归档小时
              </Label>
              <Input
                id="policy-hour"
                inputMode="numeric"
                value={policyForm.archiveHour}
                onChange={(event) => setPolicyForm({ ...policyForm, archiveHour: event.target.value })}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="policy-batch" className="text-[11px] text-muted-foreground">
                单次最大事件数
              </Label>
              <Input
                id="policy-batch"
                inputMode="numeric"
                value={policyForm.maxBatch}
                onChange={(event) => setPolicyForm({ ...policyForm, maxBatch: event.target.value })}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 sm:col-span-2">
              <div className="text-[12px]">每日自动归档</div>
              <Switch
                checked={policyForm.autoArchive}
                onCheckedChange={(checked) => setPolicyForm({ ...policyForm, autoArchive: checked })}
                aria-label="每日自动归档"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPolicyOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={can('audit:policy:update') ? savePolicy.isPending : true}
              onClick={() => savePolicy.mutate()}
            >
              {savePolicy.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>立即归档</AlertDialogTitle>
            <AlertDialogDescription>
              按在线留存窗口封存更早的审计事件，生成不可修改的归档段并写入审计。此操作不会删除在线事件。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={archiveNow.isPending} onClick={() => archiveNow.mutate()}>
              {archiveNow.isPending ? '正在归档…' : '确认归档'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(verifyResult)} onOpenChange={(open) => !open && setVerifyResult(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>归档校验</DialogTitle>
            <DialogDescription>{verifyResult?.message}</DialogDescription>
          </DialogHeader>
          {verifyResult && (
            <div className="space-y-1.5 rounded-lg border border-border px-3 py-2 text-[11px]">
              <div className="flex justify-between"><span className="text-muted-foreground">结果</span><span className={verifyResult.valid ? 'text-success' : 'text-destructive'}>{verifyResult.valid ? '通过' : '异常'}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">事件数</span><span className="tabular">{verifyResult.eventCount}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">序号范围</span><span className="tabular">{verifyResult.firstSeq}-{verifyResult.lastSeq}</span></div>
              {verifyResult.brokenSeq && <div className="flex justify-between"><span className="text-muted-foreground">断链序号</span><span className="text-destructive tabular">{verifyResult.brokenSeq}</span></div>}
              <div className="truncate font-mono text-muted-foreground">文件 {verifyResult.fileHash}</div>
              <div className="truncate font-mono text-muted-foreground">链 {verifyResult.chainHash}</div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" onClick={() => setVerifyResult(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-4xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>归档事件检索</DialogTitle>
            <DialogDescription>
              #{selected?.id} · seq {selected?.startSeq}-{selected?.endSeq} · {selected?.eventCount} 条
            </DialogDescription>
          </DialogHeader>
          {selected && <ArchivedEvents archive={selected} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
