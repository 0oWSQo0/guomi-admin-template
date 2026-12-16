import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, FileSpreadsheet, Plus, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SavedViewBar } from '@/components/views/SavedViewBar'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ExportRequest, ExportStatus, ImportJob } from '@/lib/api/types'
import { cn, formatDateTime, percent } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const EXPORT_STATUS: Record<ExportStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: '待审批', variant: 'warning' },
  approved: { label: '已批准', variant: 'success' },
  rejected: { label: '已拒绝', variant: 'destructive' },
  downloaded: { label: '已下载', variant: 'secondary' },
  expired: { label: '已过期', variant: 'outline' },
}

const IMPORT_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  queued: { label: '排队中', variant: 'outline' },
  running: { label: '处理中', variant: 'warning' },
  validating: { label: '校验中', variant: 'warning' },
  completed: { label: '已完成', variant: 'success' },
  partial: { label: '部分失败', variant: 'warning' },
  failed: { label: '失败', variant: 'destructive' },
}

const IMPORT_TERMINAL = new Set(['completed', 'partial', 'failed'])

function isImportTerminal(status?: string) {
  return Boolean(status && IMPORT_TERMINAL.has(status))
}

/** D-02：POST /imports 返回 202+jobId，任务详情需轮询 */
const IMPORT_POLL_MS = 1000

const IMPORT_RESOURCES = [
  { value: 'users', label: '用户' },
  { value: 'dictionary_items', label: '字典项' },
]

function formatBytes(bytes: number) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export function ImportExportPage() {
  const can = usePermission()
  const profile = useAuthStore((state) => state.profile)
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'exports' | 'imports'>('exports')

  const exportAllowed = can('export:request:view')
  const importAllowed = can('system:import:view')
  const canApprove = can('export:request:approve')
  const canCreate = can('export:request:create')
  const canImport = can('system:import:create')

  const filters = usePersistentFilters('/system/import-export', {
    status: '',
    scope: 'mine',
    page: 1,
    pageSize: 20,
  })
  // 视图保存需要恢复分栏，scope 跟随页面筛选缓存；非审批人始终回到“我的申请”
  const scope: 'mine' | 'pending' =
    filters.filters.scope === 'pending' && canApprove ? 'pending' : 'mine'
  const setScope = (value: 'mine' | 'pending') => filters.setFilter({ scope: value, page: 1 })
  // 申请人过滤只对当前会话有效，避免跨账号泄漏上一位审批人的过滤条件
  const [ownerInput, setOwnerInput] = useState('')
  const importFilters = usePersistentFilters('/system/import-export/imports', {
    page: 1,
    pageSize: 20,
  })

  const [applyOpen, setApplyOpen] = useState(false)
  const [resource, setResource] = useState('users')
  const [format, setFormat] = useState<'csv' | 'json'>('csv')
  const [querySummary, setQuerySummary] = useState('')
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState<ExportRequest | null>(null)
  const [rejectComment, setRejectComment] = useState('')
  const [detail, setDetail] = useState<ExportRequest | null>(null)

  const [importOpen, setImportOpen] = useState(false)
  const [importResource, setImportResource] = useState('users')
  const [importDictId, setImportDictId] = useState('')
  const [importFile, setImportFile] = useState<File | null>(null)
  const [activeJobId, setActiveJobId] = useState<number | null>(null)
  const notifiedJobRef = useRef<number | null>(null)
  const [errorJob, setErrorJob] = useState<ImportJob | null>(null)

  const templates = useQuery({
    queryKey: ['export-templates'],
    queryFn: api.exports.templates,
    enabled: exportAllowed,
  })

  const scopeStatus = scope === 'pending' ? 'pending' : filters.filters.status
  const ownerFilter = scope === 'pending' && canApprove ? ownerInput.trim() : ''
  const exportsQuery = useQuery({
    queryKey: [
      'export-requests',
      scope,
      scopeStatus,
      ownerFilter,
      filters.filters.page,
      filters.filters.pageSize,
    ],
    queryFn: () =>
      api.exports.list({
        status: scopeStatus || undefined,
        mine: scope === 'mine' ? true : undefined,
        owner: ownerFilter || undefined,
        page: Number(filters.filters.page),
        pageSize: Number(filters.filters.pageSize),
      }),
    enabled: exportAllowed,
  })

  const importsQuery = useQuery({
    queryKey: ['imports', importFilters.filters.page, importFilters.filters.pageSize],
    queryFn: () =>
      api.imports.list({
        page: Number(importFilters.filters.page),
        pageSize: Number(importFilters.filters.pageSize),
      }),
    enabled: importAllowed,
  })

  const dictionaries = useQuery({
    queryKey: ['dictionaries', 'options'],
    queryFn: () => api.dictionaries.list({ status: 'active' }),
    enabled: importOpen && importResource === 'dictionary_items' && can('system:dict:view'),
  })

  const invalidateExports = () => {
    void queryClient.invalidateQueries({ queryKey: ['export-requests'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const create = useMutation({
    mutationFn: () =>
      api.exports.create({
        resource,
        format,
        query: querySummary.trim(),
        reason: reason.trim(),
      }),
    onSuccess: (request) => {
      toast.success('导出申请已提交，等待安全管理员审批', {
        description: `#${request.id} · ${request.resource} · ${request.rowCount} 行`,
      })
      setApplyOpen(false)
      setReason('')
      setQuerySummary('')
      invalidateExports()
      setScope('mine')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const approve = useMutation({
    mutationFn: (row: ExportRequest) => api.exports.approve(row.id),
    onSuccess: () => {
      toast.success('已批准，24 小时内可下载带水印文件')
      invalidateExports()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const reject = useMutation({
    mutationFn: () => api.exports.reject(rejecting!.id, rejectComment.trim()),
    onSuccess: () => {
      toast.success('已拒绝该导出申请')
      setRejecting(null)
      setRejectComment('')
      invalidateExports()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const download = useMutation({
    mutationFn: (row: ExportRequest) => api.exports.download(row.id),
    onSuccess: () => {
      toast.success('导出文件已开始下载（含水印）')
      invalidateExports()
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.code === 'EXPORT_EXPIRED') {
        toast.error('导出文件已过期，请重新提交申请')
      } else if (error instanceof ApiError && error.code === 'EXPORT_NOT_APPROVED') {
        toast.error('导出申请尚未审批通过，禁止下载')
      } else {
        toast.error(error.message)
      }
      invalidateExports()
    },
  })

  const runImport = useMutation({
    mutationFn: () =>
      api.imports.create(
        importFile!,
        importResource,
        importResource === 'dictionary_items' ? Number(importDictId) : undefined,
      ),
    onSuccess: (job) => {
      notifiedJobRef.current = null
      setActiveJobId(job.id)
      toast.info('导入任务已提交，正在后台处理', { description: `任务 #${job.id} · 每 ${IMPORT_POLL_MS / 1000} 秒轮询进度` })
      void queryClient.invalidateQueries({ queryKey: ['imports'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const activeJob = useQuery({
    queryKey: ['import-job', activeJobId],
    queryFn: () => api.imports.get(activeJobId!),
    enabled: Boolean(activeJobId),
    refetchInterval: (query) =>
      isImportTerminal(query.state.data?.status) ? false : IMPORT_POLL_MS,
  })

  const activeErrors = useQuery({
    queryKey: ['import-errors', activeJobId],
    queryFn: () => api.imports.errors(activeJobId!, { page: 1, pageSize: 200 }),
    enabled: Boolean(activeJobId) && isImportTerminal(activeJob.data?.status),
  })

  useEffect(() => {
    const job = activeJob.data
    if (!job || !isImportTerminal(job.status) || notifiedJobRef.current === job.id) return
    notifiedJobRef.current = job.id
    void queryClient.invalidateQueries({ queryKey: ['imports'] })
    void queryClient.invalidateQueries({ queryKey: ['dictionaries'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
    if (job.status === 'failed') {
      toast.error('导入任务失败', { description: job.summary || `任务 #${job.id}` })
    } else if (job.failedRows > 0) {
      toast.warning(`导入完成，${job.failedRows} 行失败`, { description: job.summary || `任务 #${job.id}` })
    } else {
      toast.success('导入完成', { description: `成功 ${job.successRows} 行` })
    }
  }, [activeJob.data, queryClient])

  const errorsQuery = useQuery({
    queryKey: ['import-errors', errorJob?.id],
    queryFn: () => api.imports.errors(errorJob!.id, { page: 1, pageSize: 100 }),
    enabled: Boolean(errorJob),
  })

  if (!exportAllowed && !importAllowed) {
    return <ForbiddenState permission="export:request:view" />
  }

  const rows = exportsQuery.data?.items ?? []

  const activeJobRow = activeJob.data
  const activeJobProgress =
    activeJobRow && activeJobRow.totalRows > 0
      ? percent(activeJobRow.successRows + activeJobRow.failedRows, activeJobRow.totalRows)
      : 0

  const statusFilters: FilterDef[] = [
    {
      kind: 'select',
      id: 'status',
      label: '状态',
      allLabel: '全部状态',
      options: (Object.keys(EXPORT_STATUS) as ExportStatus[]).map((status) => ({
        value: status,
        label: EXPORT_STATUS[status].label,
      })),
    },
  ]

  const exportColumns: ColumnDef<ExportRequest>[] = [
    {
      id: 'request',
      header: '申请',
      sortValue: (row) => row.id,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-mono text-[12px] font-medium">#{row.id}</div>
          <div className="truncate text-[10px] text-muted-foreground">{row.querySummary || '全部数据'}</div>
        </div>
      ),
    },
    {
      id: 'resource',
      header: '资源 / 格式',
      sortValue: (row) => row.resource,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.resource}</div>
          <div className="font-mono text-[10px] text-muted-foreground">
            {row.format} · {row.rowCount.toLocaleString()} 行
          </div>
        </div>
      ),
    },
    {
      id: 'reason',
      header: '申请人 / 用途',
      cell: (row) => (
        <div className="max-w-[22rem] min-w-0">
          <div>{row.requestedBy}</div>
          <div className="truncate text-[10px] text-muted-foreground" title={row.reason}>
            {row.reason}
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const meta = EXPORT_STATUS[row.status]
        return (
          <div className="space-y-1">
            <Badge variant={meta.variant} className="font-normal">
              {meta.label}
            </Badge>
            {row.reviewComment && (
              <div className="max-w-[14rem] truncate text-[10px] text-muted-foreground" title={row.reviewComment}>
                {row.reviewComment}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'timeline',
      header: '提交 / 审批',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.requestedAt)}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.reviewedBy ? `${row.reviewedBy} · ${formatDateTime(row.reviewedAt)}` : '待审批'}
          </div>
        </>
      ),
    },
    {
      id: 'expires',
      header: '下载',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="font-mono text-[11px]">
            {row.fileBytes ? formatBytes(row.fileBytes) : '—'}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {row.expiresAt ? `到期 ${formatDateTime(row.expiresAt)}` : `已下载 ${row.downloadCount} 次`}
          </div>
        </>
      ),
    },
  ]

  const exportActions: RowAction<ExportRequest>[] = [
    { id: 'detail', label: '详情', icon: ShieldCheck, inline: true, onSelect: setDetail },
    {
      id: 'download',
      label: '下载',
      icon: Download,
      permission: 'export:request:download',
      hidden: (row) => row.status !== 'approved' && row.status !== 'downloaded',
      onSelect: (row) => download.mutate(row),
    },
    {
      id: 'approve',
      label: '通过',
      icon: ShieldCheck,
      permission: 'export:request:approve',
      variant: 'default',
      hidden: (row) => row.status !== 'pending' || row.requestedBy === profile?.username,
      onSelect: (row) => approve.mutate(row),
    },
    {
      id: 'reject',
      label: '拒绝',
      icon: X,
      permission: 'export:request:reject',
      variant: 'destructive',
      hidden: (row) => row.status !== 'pending' || row.requestedBy === profile?.username,
      onSelect: (row) => {
        setRejecting(row)
        setRejectComment('')
      },
    },
  ]

  const pendingFilters: FilterDef[] = [
    {
      kind: 'text',
      id: 'owner',
      label: '申请人',
      placeholder: '按申请人账号过滤',
      mono: true,
    },
  ]

  const scopeFilters = scope === 'pending' ? (canApprove ? pendingFilters : undefined) : statusFilters
  const scopeFilterValues: Record<string, string> =
    scope === 'pending' ? { owner: ownerInput } : { status: filters.filters.status }

  const importColumns: ColumnDef<ImportJob>[] = [
    {
      id: 'file',
      header: '导入任务',
      sortValue: (row) => row.fileName,
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium" title={row.fileName}>
            {row.fileName || `#${row.id}`}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {row.resource} · {row.createdBy}
          </div>
        </div>
      ),
    },
    {
      id: 'rows',
      header: '成功 / 总数',
      align: 'right',
      sortValue: (row) => row.totalRows,
      cell: (row) => (
        <div className="font-mono text-[12px] tabular">
          <div>
            {row.successRows.toLocaleString()} / {row.totalRows.toLocaleString()}
          </div>
          <div className={cn('text-[10px]', row.failedRows > 0 ? 'text-destructive' : 'text-muted-foreground')}>
            {row.failedRows > 0 ? `${row.failedRows} 失败` : '无失败'}
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const meta = IMPORT_STATUS[row.status] ?? { label: row.status, variant: 'secondary' as BadgeVariant }
        return (
          <div className="space-y-1">
            <Badge variant={meta.variant} className="font-normal">
              {meta.label}
            </Badge>
            <div className="w-24">
              <div className="h-1 overflow-hidden rounded bg-muted">
                <div
                  className="h-full rounded bg-primary"
                  style={{ width: `${row.totalRows ? percent(row.successRows, row.totalRows) : 0}%` }}
                />
              </div>
            </div>
          </div>
        )
      },
    },
    {
      id: 'createdAt',
      header: '创建 / 完成',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.createdAt)}</div>
          <div className="text-[10px] text-muted-foreground">{formatDateTime(row.completedAt)}</div>
        </>
      ),
    },
  ]

  const importActions: RowAction<ImportJob>[] = [
    {
      id: 'errors',
      label: '失败明细',
      icon: AlertTriangle,
      disabled: (row) => (row.failedRows === 0 ? '无失败行' : false),
      onSelect: setErrorJob,
    },
  ]

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as 'exports' | 'imports')} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="exports">导出审批</TabsTrigger>
          <TabsTrigger value="imports">导入任务</TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void exportsQuery.refetch()
              void importsQuery.refetch()
            }}
          >
            <RefreshCw
              className={cn('size-3.5', (exportsQuery.isFetching || importsQuery.isFetching) && 'animate-spin')}
            />
            刷新
          </Button>
          {tab === 'exports' && canCreate && (
            <Button size="sm" onClick={() => setApplyOpen(true)}>
              <Plus className="size-3.5" />
              申请导出
            </Button>
          )}
          {tab === 'imports' && canImport && (
            <Button size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="size-3.5" />
              新建导入
            </Button>
          )}
        </div>
      </div>

      <TabsContent value="exports" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Tabs
            value={scope}
            onValueChange={(value) => {
              setScope(value as 'mine' | 'pending')
              setOwnerInput('')
            }}
          >
            <TabsList className="h-8">
              <TabsTrigger value="mine" className="text-[12px]">
                我的申请
              </TabsTrigger>
              {canApprove && (
                <TabsTrigger value="pending" className="text-[12px]">
                  待我审批
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
          <div className="text-[11px] text-muted-foreground">
            {scope === 'pending'
              ? '展示待审批的导出申请，可按申请人过滤；本人提交的申请不可自审。'
              : '仅展示本人提交的导出申请与下载状态。'}
          </div>
        </div>

        <DataTable
          columns={exportColumns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={exportsQuery.isPending}
          error={exportsQuery.isError ? exportsQuery.error : undefined}
          onRetry={() => void exportsQuery.refetch()}
          empty={{ title: scope === 'pending' ? '没有待我审批的导出申请' : '还没有导出申请' }}
          filters={scopeFilters}
          filterValues={scopeFilterValues}
          onFilterChange={(id, value) => {
            if (id === 'status') filters.setFilter({ status: value, page: 1 })
            if (id === 'owner') {
              setOwnerInput(value)
              filters.setFilter({ page: 1 })
            }
          }}
          onFilterReset={() => {
            setOwnerInput('')
            filters.resetFilters()
          }}
          pagination={{
            page: Number(filters.filters.page),
            pageSize: Number(filters.filters.pageSize),
            total: exportsQuery.data?.total ?? 0,
            onPageChange: (page) => filters.setFilter({ page }),
            onPageSizeChange: (pageSize) => filters.setFilter({ pageSize, page: 1 }),
          }}
          actions={exportActions.filter((action) => (scope === 'pending' ? action.id !== 'download' : action.id !== 'approve' && action.id !== 'reject'))}
          actionsWidth="w-28"
          toolbar={
            <SavedViewBar
              pageKey="/system/import-export#exports"
              pageTitle="导出审批"
              path="/system/import-export"
              state={{ ...filters.filters, owner: ownerInput }}
              onApply={(next) => {
                filters.setFilter({
                  scope: next.scope === 'pending' ? 'pending' : 'mine',
                  status: String(next.status ?? ''),
                  page: Number(next.page) || 1,
                  pageSize: Number(next.pageSize) || 20,
                })
                setOwnerInput(String(next.owner ?? ''))
              }}
            />
          }
          footerNote={`服务端分页总数 ${exportsQuery.data?.total ?? 0} 条 · 批准后 24 小时内可下载带水印文件`}
        />
      </TabsContent>

      <TabsContent value="imports">
        <DataTable
          columns={importColumns}
          rows={importsQuery.data ? importsQuery.data.items : undefined}
          rowKey={(row) => row.id}
          loading={importsQuery.isPending}
          error={importsQuery.isError ? importsQuery.error : undefined}
          onRetry={() => void importsQuery.refetch()}
          empty={{ title: '暂无导入任务' }}
          pagination={{
            page: Number(importFilters.filters.page),
            pageSize: Number(importFilters.filters.pageSize),
            total: importsQuery.data?.total ?? 0,
            onPageChange: (page) => importFilters.setFilter({ page }),
            onPageSizeChange: (pageSize) => importFilters.setFilter({ pageSize, page: 1 }),
          }}
          actions={importActions}
          actionsWidth="w-20"
          footerNote="CSV 导入逐行校验，失败行与原因可在失败明细中查看。"
        />
      </TabsContent>

      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>申请导出</DialogTitle>
            <DialogDescription>
              导出需他人审批；文件带姓名、账号、时间、IP 与 TraceId 水印，批准后 24 小时内可下载。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">导出资源</Label>
              <Select value={resource} onValueChange={setResource}>
                <SelectTrigger aria-label="导出资源">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(templates.data ?? []).map((item) => (
                    <SelectItem key={item.resource} value={item.resource}>
                      {item.name}（{item.resource}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templates.data?.find((item) => item.resource === resource)?.sensitive && (
                <div className="text-[11px] text-warning">该资源含敏感字段，必须审批后导出。</div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">文件格式</Label>
              <Select value={format} onValueChange={(value) => setFormat(value as 'csv' | 'json')}>
                <SelectTrigger aria-label="文件格式">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">csv</SelectItem>
                  <SelectItem value="json">json</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="export-query" className="text-[11px] text-muted-foreground">
                筛选条件
              </Label>
              <Input
                id="export-query"
                value={querySummary}
                placeholder="如 status=active；deptId=3"
                onChange={(event) => setQuerySummary(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="export-reason" className="text-[11px] text-muted-foreground">
                用途说明
              </Label>
              <Textarea
                id="export-reason"
                rows={3}
                value={reason}
                placeholder="说明导出用途与最小必要范围"
                onChange={(event) => setReason(event.target.value)}
              />
              <div className="text-[11px] text-muted-foreground">必填，最多 512 字符，写入审计。</div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApplyOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={create.isPending || !reason.trim() || !resource}
              onClick={() => create.mutate()}
            >
              {create.isPending ? '提交中…' : '提交申请'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>导出申请详情</DialogTitle>
            <DialogDescription>#{detail?.id} · {detail?.resource}</DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <div className="text-[11px] text-muted-foreground">申请人</div>
                <div>{detail.requestedBy}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">审批人</div>
                <div>{detail.reviewedBy || '待审批'}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">行数 / 格式</div>
                <div className="font-mono">
                  {detail.rowCount.toLocaleString()} · {detail.format}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">大小 / 哈希</div>
                <div className="font-mono break-all text-[11px]">
                  {formatBytes(detail.fileBytes ?? 0)} · {detail.fileHash || '—'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[11px] text-muted-foreground">筛选条件</div>
                <div>{detail.querySummary || '全部数据'}</div>
              </div>
              <div className="col-span-2">
                <div className="text-[11px] text-muted-foreground">用途说明</div>
                <div>{detail.reason}</div>
              </div>
              <div className="col-span-2">
                <div className="text-[11px] text-muted-foreground">水印</div>
                <div className="font-mono text-[11px]">
                  {detail.watermark.fields.join(',')} · {detail.watermark.name} · {detail.watermark.account}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDetail(null)}>
              关闭
            </Button>
            {detail?.status === 'approved' && detail.requestedBy === profile?.username && (
              <Button size="sm" onClick={() => download.mutate(detail)}>
                <Download className="size-3.5" />
                下载
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejecting)} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>拒绝导出申请</DialogTitle>
            <DialogDescription>#{rejecting?.id} · {rejecting?.resource}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-comment" className="text-[11px] text-muted-foreground">
              拒绝原因
            </Label>
            <Textarea
              id="reject-comment"
              rows={3}
              value={rejectComment}
              onChange={(event) => setRejectComment(event.target.value)}
              placeholder="说明超出最小必要范围或替代方案"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejecting(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={reject.isPending || !rejectComment.trim()}
              onClick={() => reject.mutate()}
            >
              确认拒绝
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open)
          if (!open) {
            setImportFile(null)
            setActiveJobId(null)
            setImportDictId('')
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>数据导入</DialogTitle>
            <DialogDescription>上传 CSV，服务端逐行校验并给出失败清单。</DialogDescription>
          </DialogHeader>

          {!activeJobId ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">导入资源</Label>
                <Select
                  value={importResource}
                  onValueChange={(value) => {
                    setImportResource(value)
                    setImportDictId('')
                  }}
                >
                  <SelectTrigger aria-label="导入资源">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {IMPORT_RESOURCES.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {importResource === 'dictionary_items' && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">目标字典</Label>
                  <Select value={importDictId} onValueChange={setImportDictId}>
                    <SelectTrigger aria-label="目标字典">
                      <SelectValue placeholder="选择字典" />
                    </SelectTrigger>
                    <SelectContent>
                      {(dictionaries.data ?? []).map((dict) => (
                        <SelectItem key={dict.id} value={String(dict.id)}>
                          {dict.name}（{dict.code}）
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="text-[11px] text-muted-foreground">
                    字典项直接写入；列表接口需 system:dict:view 权限。
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">CSV 文件</Label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="block w-full cursor-pointer rounded-md border border-border bg-background px-3 py-2 text-[12px] file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-[11px]"
                  onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
                />
                {importFile && (
                  <div className="text-[11px] text-muted-foreground">
                    {importFile.name} · {formatBytes(importFile.size)}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    isImportTerminal(activeJobRow?.status)
                      ? (IMPORT_STATUS[activeJobRow?.status ?? 'completed']?.variant ?? 'secondary')
                      : 'warning'
                  }
                  className="font-normal"
                >
                  {IMPORT_STATUS[activeJobRow?.status ?? 'queued']?.label ?? '排队中'}
                </Badge>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {activeJobRow?.fileName || `任务 #${activeJobId}`}
                </span>
                <span className="ml-auto text-[10px] text-muted-foreground">
                  {isImportTerminal(activeJobRow?.status)
                    ? '任务已结束'
                    : `每 ${IMPORT_POLL_MS / 1000}s 轮询 GET /imports/${activeJobId}`}
                </span>
              </div>

              {!activeJobRow ? (
                <div className="px-1 py-6 text-center text-[12px] text-muted-foreground">正在获取任务状态…</div>
              ) : (
                <>
                  <div className="space-y-1">
                    <div className="h-1.5 overflow-hidden rounded bg-muted">
                      <div
                        className="h-full rounded bg-primary transition-[width] duration-500"
                        style={{ width: `${activeJobProgress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>{isImportTerminal(activeJobRow.status) ? '已校验并回写' : '后台处理中'}</span>
                      <span className="tabular">{activeJobProgress}%</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      ['总行数', activeJobRow.totalRows],
                      ['成功', activeJobRow.successRows],
                      ['失败', activeJobRow.failedRows],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-lg border border-border py-2">
                        <div className="text-[10px] text-muted-foreground">{label}</div>
                        <div className="font-mono text-[15px] font-medium tabular">{value}</div>
                      </div>
                    ))}
                  </div>

                  {activeJobRow.summary && (
                    <div className="rounded-lg border border-border px-3 py-2 text-[11px] text-muted-foreground">
                      {activeJobRow.summary}
                    </div>
                  )}

                  {isImportTerminal(activeJobRow.status) && activeJobRow.failedRows > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-destructive">失败 {activeJobRow.failedRows} 行</span>
                        <Button variant="outline" size="sm" onClick={() => setErrorJob(activeJobRow)}>
                          查看失败清单
                        </Button>
                      </div>
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-border">
                        <table className="w-full text-[11px]">
                          <tbody>
                            {(activeErrors.data?.items ?? []).slice(0, 20).map((error) => (
                              <tr key={`${error.rowNo}-${error.column}`} className="border-t border-border first:border-t-0">
                                <td className="w-12 px-2 py-1 font-mono text-muted-foreground">{error.rowNo}</td>
                                <td className="w-20 px-2 py-1 text-muted-foreground">{error.column || '—'}</td>
                                <td className="px-2 py-1 text-destructive">{error.message}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {activeErrors.isPending && (
                          <div className="px-3 py-4 text-center text-[11px] text-muted-foreground">加载失败清单…</div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeJob.isError && (
                    <div className="text-[11px] text-destructive">
                      任务查询失败：{activeJob.error.message}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <DialogFooter>
            {!activeJobId ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(false)}>
                  取消
                </Button>
                <Button
                  size="sm"
                  disabled={
                    runImport.isPending ||
                    !importFile ||
                    (importResource === 'dictionary_items' && !importDictId)
                  }
                  onClick={() => runImport.mutate()}
                >
                  <FileSpreadsheet className="size-3.5" />
                  {runImport.isPending ? '导入中…' : '开始导入'}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!isImportTerminal(activeJob.data?.status)}
                  onClick={() => {
                    setActiveJobId(null)
                    setImportFile(null)
                    setImportDictId('')
                  }}
                >
                  再导入一批
                </Button>
                <Button size="sm" onClick={() => setImportOpen(false)}>
                  完成
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(errorJob)} onOpenChange={(open) => !open && setErrorJob(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>导入失败明细</DialogTitle>
            <DialogDescription>{errorJob?.fileName}</DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-[12px]">
              <thead className="bg-muted/60 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">行</th>
                  <th className="px-2 py-1.5 text-left font-medium">列</th>
                  <th className="px-2 py-1.5 text-left font-medium">原因</th>
                </tr>
              </thead>
              <tbody>
                {(errorsQuery.data?.items ?? errorJob?.errors ?? []).map((error) => (
                  <tr key={`${error.rowNo}-${error.column}`} className="border-t border-border">
                    <td className="px-2 py-1.5 font-mono">{error.rowNo}</td>
                    <td className="px-2 py-1.5">{error.column || '—'}</td>
                    <td className="px-2 py-1.5 text-destructive">{error.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {errorsQuery.isPending && (
              <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">加载失败明细…</div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Tabs>
  )
}
