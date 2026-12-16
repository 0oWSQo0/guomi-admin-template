import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Eye, FileDown, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ExportRequest, ExportStatus, ExportTask } from '@/lib/api/types'
import { watermarkFields } from '@/lib/watermark'
import { cn, formatDateTime } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'
import { useLayoutStore } from '@/stores/layout'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<ExportStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: '待审批', variant: 'warning' },
  approved: { label: '已批准', variant: 'success' },
  processing: { label: '生成中', variant: 'secondary' },
  completed: { label: '已完成', variant: 'success' },
  rejected: { label: '已拒绝', variant: 'destructive' },
  failed: { label: '失败', variant: 'destructive' },
  expired: { label: '已过期', variant: 'outline' },
}

const RESOURCES = [
  { resource: '用户列表', path: '/system/users', sensitive: true, fields: ['账号', '姓名', '部门', '角色', '手机号', '最后登录'] },
  { resource: '审计日志', path: '/audit/events', sensitive: true, fields: ['时间', '操作人', '动作', '结果', 'IP', 'TraceId'] },
  { resource: '合同台账', path: '/dev/example', sensitive: true, fields: ['合同编号', '标题', '金额', '状态', '联系人'] },
  { resource: '密码设备清单', path: '/crypto/devices', sensitive: true, fields: ['设备名称', '厂商', '协议', '状态', '最近心跳'] },
  { resource: '组织架构', path: '/system/departments', sensitive: false, fields: ['部门名称', '负责人', '排序'] },
]

const REQUEST_FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '单号 / 资源 / 申请人', width: '14rem' },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as ExportStatus[]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
]

const TASK_FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '任务号 / 文件名', width: '14rem' },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as ExportStatus[])
      .filter((status) => status !== 'pending' && status !== 'rejected')
      .map((status) => ({ value: status, label: STATUS_META[status].label })),
  },
]

function formatBytes(bytes: number) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

type ApplyForm = {
  resource: string
  reason: string
  filters: string
  rowCount: string
  format: 'csv' | 'xlsx'
  fields: string[]
}

const EMPTY_FORM: ApplyForm = {
  resource: '用户列表',
  reason: '',
  filters: '全部',
  rowCount: '1000',
  format: 'xlsx',
  fields: RESOURCES[0].fields,
}

export function ExportApprovalsPage() {
  const can = usePermission()
  const profile = useAuthStore((state) => state.profile)
  const policy = useLayoutStore((state) => state.watermarkPolicy)
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'requests' | 'tasks'>('requests')

  const requestFilters = usePersistentFilters('/data/export-approvals', {
    keyword: '',
    status: '',
    page: 1,
    pageSize: 20,
  })
  const taskFilters = usePersistentFilters('/data/export-approvals/tasks', {
    keyword: '',
    status: '',
    page: 1,
    pageSize: 20,
  })

  const [applyOpen, setApplyOpen] = useState(false)
  const [form, setForm] = useState<ApplyForm>(EMPTY_FORM)
  const [preview, setPreview] = useState<ExportRequest | null>(null)
  const [rejecting, setRejecting] = useState<ExportRequest | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  const allowed = can('data:export:view')
  const canCreate = can('data:export:create')
  const canApprove = can('data:export:approve')

  const requests = useQuery({
    queryKey: [
      'export-requests',
      requestFilters.filters.status,
      requestFilters.filters.keyword,
      requestFilters.filters.page,
      requestFilters.filters.pageSize,
    ],
    queryFn: () =>
      api.exportApprovals.requests({
        status: requestFilters.filters.status,
        keyword: requestFilters.filters.keyword,
        page: Number(requestFilters.filters.page),
        pageSize: Number(requestFilters.filters.pageSize),
      }),
    enabled: allowed,
  })

  const tasks = useQuery({
    queryKey: [
      'export-tasks',
      taskFilters.filters.status,
      taskFilters.filters.keyword,
      taskFilters.filters.page,
      taskFilters.filters.pageSize,
    ],
    queryFn: () =>
      api.exportApprovals.tasks({
        status: taskFilters.filters.status,
        keyword: taskFilters.filters.keyword,
        page: Number(taskFilters.filters.page),
        pageSize: Number(taskFilters.filters.pageSize),
      }),
    enabled: allowed,
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status === 'processing') ? 3_000 : false,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['export-requests'] })
    void queryClient.invalidateQueries({ queryKey: ['export-tasks'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const create = useMutation({
    mutationFn: () =>
      api.exportApprovals.create({
        resource: form.resource,
        resourcePath: RESOURCES.find((item) => item.resource === form.resource)?.path ?? '',
        reason: form.reason.trim(),
        filters: form.filters.trim() || '全部',
        fields: form.fields,
        rowCount: Number(form.rowCount) || 1,
        format: form.format,
      }),
    onSuccess: (request) => {
      toast.success(
        request.status === 'pending' ? '导出申请已提交，等待安全管理员审批' : '导出任务已创建',
        { description: request.code },
      )
      setApplyOpen(false)
      setForm(EMPTY_FORM)
      invalidate()
      if (request.status !== 'pending') setTab('tasks')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const approve = useMutation({
    mutationFn: (request: ExportRequest) => api.exportApprovals.approve(request.id),
    onSuccess: () => {
      toast.success('已批准，导出任务开始生成')
      invalidate()
      setTab('tasks')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const reject = useMutation({
    mutationFn: () => api.exportApprovals.reject(rejecting!.id, rejectReason.trim()),
    onSuccess: () => {
      toast.success('已拒绝该导出申请')
      setRejecting(null)
      setRejectReason('')
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const download = useMutation({
    mutationFn: (task: ExportTask) => api.exportApprovals.downloadTask(task.id),
    onSuccess: () => toast.success('导出文件已开始下载'),
    onError: (error: Error) => {
      const message = error instanceof ApiError ? error.message : '下载失败'
      toast.error(message)
      invalidate()
    },
  })

  if (!allowed) return <ForbiddenState permission="data:export:view" />

  const selected = RESOURCES.find((item) => item.resource === form.resource) ?? RESOURCES[0]
  const previewText = watermarkFields(
    policy?.exportFields ?? ['name', 'account', 'time', 'ip', 'traceId'],
    profile,
    new Date(),
    { ip: '127.0.0.1', traceId: 'tr_export_preview' },
  )

  const requestColumns: ColumnDef<ExportRequest>[] = [
    {
      id: 'code',
      header: '申请单',
      sortValue: (row) => row.code,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-mono text-[12px] font-medium">{row.code}</div>
          <div className="text-[10px] text-muted-foreground">{row.filters}</div>
        </div>
      ),
    },
    {
      id: 'resource',
      header: '资源 / 字段',
      sortValue: (row) => row.resource,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.resource}</div>
          <div className="truncate text-[10px] text-muted-foreground" title={row.fields.join('、')}>
            {row.fields.join('、')}
          </div>
        </div>
      ),
    },
    {
      id: 'applicant',
      header: '申请人 / 事由',
      cell: (row) => (
        <div className="max-w-[22rem] min-w-0">
          <div>{row.applicantName}</div>
          <div className="truncate text-[10px] text-muted-foreground" title={row.reason}>
            {row.reason}
          </div>
        </div>
      ),
    },
    {
      id: 'rowCount',
      header: '条数',
      align: 'right',
      sortValue: (row) => row.rowCount,
      cell: (row) => <span className="font-mono text-[12px] tabular">{row.rowCount.toLocaleString()}</span>,
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const meta = STATUS_META[row.status]
        return (
          <div className="space-y-1">
            <Badge variant={meta.variant} className="font-normal">
              {meta.label}
            </Badge>
            {row.rejectReason && (
              <div className="max-w-[14rem] truncate text-[10px] text-destructive" title={row.rejectReason}>
                {row.rejectReason}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'timeline',
      header: '提交 / 审批',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.createdAt)}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.approverName ? `${row.approverName} · ${formatDateTime(row.approvedAt)}` : '—'}
          </div>
        </>
      ),
    },
  ]

  const taskColumns: ColumnDef<ExportTask>[] = [
    {
      id: 'code',
      header: '任务',
      sortValue: (row) => row.code,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-mono text-[12px] font-medium">{row.code}</div>
          <div className="truncate text-[10px] text-muted-foreground" title={row.fileName}>
            {row.fileName}
          </div>
        </div>
      ),
    },
    { id: 'resource', header: '资源', sortValue: (row) => row.resource, cell: (row) => row.resource },
    {
      id: 'rowCount',
      header: '条数 / 大小',
      align: 'right',
      sortValue: (row) => row.rowCount,
      cell: (row) => (
        <div className="font-mono text-[12px] tabular">
          <div>{row.rowCount.toLocaleString()}</div>
          <div className="text-[10px] text-muted-foreground">{formatBytes(row.sizeBytes)}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const meta = STATUS_META[row.status]
        return (
          <div className="space-y-1">
            <Badge variant={meta.variant} className="font-normal">
              {meta.label}
            </Badge>
            {row.failureReason && (
              <div className="max-w-[16rem] truncate text-[10px] text-destructive" title={row.failureReason}>
                {row.failureReason}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'people',
      header: '申请 / 审批',
      cell: (row) => (
        <div className="text-[12px]">
          <div>{row.requestedBy}</div>
          <div className="text-[10px] text-muted-foreground">{row.approvedBy}</div>
        </div>
      ),
    },
    {
      id: 'expires',
      header: '完成 / 到期',
      sortValue: (row) => row.finishedAt ?? row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{row.finishedAt ? formatDateTime(row.finishedAt) : '—'}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.expiresAt ? `到期 ${formatDateTime(row.expiresAt)}` : '—'}
          </div>
        </>
      ),
    },
  ]

  const requestActions: RowAction<ExportRequest>[] = [
    {
      id: 'preview',
      label: '预览',
      icon: Eye,
      inline: true,
      onSelect: setPreview,
    },
    {
      id: 'approve',
      label: '通过',
      icon: ShieldCheck,
      permission: 'data:export:approve',
      hidden: (row) => row.status !== 'pending',
      disabled: (row) => (row.applicantId === profile?.id ? '申请人不得审批本人申请' : false),
      onSelect: (row) => approve.mutate(row),
    },
    {
      id: 'reject',
      label: '拒绝',
      icon: X,
      variant: 'destructive',
      permission: 'data:export:approve',
      hidden: (row) => row.status !== 'pending',
      onSelect: (row) => {
        setRejecting(row)
        setRejectReason('')
      },
    },
  ]

  const taskActions: RowAction<ExportTask>[] = [
    {
      id: 'download',
      label: '下载',
      icon: Download,
      permission: 'data:export:download',
      disabled: (row) => {
        if (row.status === 'processing') return '文件仍在生成'
        if (row.status === 'expired') return '下载地址已过期'
        if (row.status === 'failed') return '任务失败，无可下载文件'
        if (row.status !== 'completed') return '不可下载'
        return false
      },
      onSelect: (row) => download.mutate(row),
    },
  ]

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as 'requests' | 'tasks')} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="requests">导出申请</TabsTrigger>
          <TabsTrigger value="tasks">下载任务</TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void requests.refetch()
              void tasks.refetch()
            }}
          >
            <RefreshCw className={cn('size-3.5', (requests.isFetching || tasks.isFetching) && 'animate-spin')} />
            刷新
          </Button>
          {canCreate && (
            <Button size="sm" onClick={() => setApplyOpen(true)}>
              <Plus className="size-3.5" />
              申请导出
            </Button>
          )}
        </div>
      </div>

      <TabsContent value="requests">
        <DataTable
          columns={requestColumns}
          rows={requests.data ? requests.data.items : undefined}
          rowKey={(row) => row.id}
          loading={requests.isPending}
          error={requests.isError ? requests.error : undefined}
          onRetry={() => void requests.refetch()}
          empty={{ title: '没有符合条件的导出申请' }}
          filters={REQUEST_FILTERS}
          filterValues={{ keyword: requestFilters.filters.keyword, status: requestFilters.filters.status }}
          onFilterChange={(id, value) => {
            if (id === 'keyword') requestFilters.setFilter({ keyword: value, page: 1 })
            if (id === 'status') requestFilters.setFilter({ status: value, page: 1 })
          }}
          onFilterReset={() => requestFilters.resetFilters()}
          pagination={{
            page: Number(requestFilters.filters.page),
            pageSize: Number(requestFilters.filters.pageSize),
            total: requests.data?.total ?? 0,
            onPageChange: (page) => requestFilters.setFilter({ page }),
            onPageSizeChange: (pageSize) => requestFilters.setFilter({ pageSize, page: 1 }),
          }}
          actions={requestActions}
          actionsWidth="w-24"
          footerNote={`待审批 ${requests.data?.items.filter((item) => item.status === 'pending').length ?? 0} 条 · 申请人与审批人不得为同一账号`}
        />
      </TabsContent>

      <TabsContent value="tasks">
        <DataTable
          columns={taskColumns}
          rows={tasks.data ? tasks.data.items : undefined}
          rowKey={(row) => row.id}
          loading={tasks.isPending}
          error={tasks.isError ? tasks.error : undefined}
          onRetry={() => void tasks.refetch()}
          empty={{ title: '没有导出下载任务' }}
          filters={TASK_FILTERS}
          filterValues={{ keyword: taskFilters.filters.keyword, status: taskFilters.filters.status }}
          onFilterChange={(id, value) => {
            if (id === 'keyword') taskFilters.setFilter({ keyword: value, page: 1 })
            if (id === 'status') taskFilters.setFilter({ status: value, page: 1 })
          }}
          onFilterReset={() => taskFilters.resetFilters()}
          pagination={{
            page: Number(taskFilters.filters.page),
            pageSize: Number(taskFilters.filters.pageSize),
            total: tasks.data?.total ?? 0,
            onPageChange: (page) => taskFilters.setFilter({ page }),
            onPageSizeChange: (pageSize) => taskFilters.setFilter({ pageSize, page: 1 }),
          }}
          actions={taskActions}
          actionsWidth="w-20"
        />
      </TabsContent>

      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>申请导出</DialogTitle>
            <DialogDescription>敏感资源需审批通过后生成文件；导出文件自动带账号、时间、IP 与 TraceId 水印。</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">导出资源</Label>
              <Select
                value={form.resource}
                onValueChange={(resource) => {
                  const definition = RESOURCES.find((item) => item.resource === resource)
                  setForm((prev) => ({
                    ...prev,
                    resource,
                    fields: definition?.fields ?? prev.fields,
                  }))
                }}
              >
                <SelectTrigger aria-label="导出资源">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESOURCES.map((item) => (
                    <SelectItem key={item.resource} value={item.resource}>
                      {item.resource}
                      {item.sensitive ? '（需审批）' : '（免审批）'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">导出字段</Label>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border p-2.5">
                {selected.fields.map((field) => {
                  const checked = form.fields.includes(field)
                  return (
                    <label key={field} className="flex cursor-pointer items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(next) =>
                          setForm((prev) => ({
                            ...prev,
                            fields:
                              next === true
                                ? [...prev.fields, field]
                                : prev.fields.filter((item) => item !== field),
                          }))
                        }
                      />
                      {field}
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="export-rows" className="text-[11px] text-muted-foreground">
                  预计行数
                </Label>
                <Input
                  id="export-rows"
                  type="number"
                  min={1}
                  max={100_000}
                  value={form.rowCount}
                  onChange={(event) => setForm((prev) => ({ ...prev, rowCount: event.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">文件格式</Label>
                <Select
                  value={form.format}
                  onValueChange={(format) => setForm((prev) => ({ ...prev, format: format as 'csv' | 'xlsx' }))}
                >
                  <SelectTrigger aria-label="文件格式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="xlsx">xlsx</SelectItem>
                    <SelectItem value="csv">csv</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="export-filters" className="text-[11px] text-muted-foreground">
                筛选条件
              </Label>
              <Input
                id="export-filters"
                value={form.filters}
                placeholder="如 状态=启用；部门=研发中心"
                onChange={(event) => setForm((prev) => ({ ...prev, filters: event.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="export-reason" className="text-[11px] text-muted-foreground">
                申请事由
              </Label>
              <Textarea
                id="export-reason"
                rows={3}
                value={form.reason}
                placeholder="说明导出用途与最小必要范围"
                onChange={(event) => setForm((prev) => ({ ...prev, reason: event.target.value }))}
              />
              <div className="text-[11px] text-muted-foreground">至少 8 个字，将写入审计。</div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApplyOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={
                create.isPending ||
                form.reason.trim().length < 8 ||
                form.fields.length === 0 ||
                Number(form.rowCount) < 1
              }
              onClick={() => create.mutate()}
            >
              {create.isPending ? '提交中…' : '提交申请'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>导出预览 · 水印</DialogTitle>
            <DialogDescription>{preview?.code}</DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-lg border border-border">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 text-[12px]">
                  {preview.fields.map((field, index) => (
                    <div key={field} className="flex items-center justify-between gap-3 border-b border-border/60 py-1">
                      <span className="text-muted-foreground">{field}</span>
                      <span className="font-mono">{`示例值 ${index + 1}`}</span>
                    </div>
                  ))}
                </div>
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-4 place-items-center opacity-[0.09]"
                >
                  {Array.from({ length: 8 }).map((_, index) => (
                    <span key={index} className="rotate-[-22deg] text-[10px] whitespace-nowrap">
                      {previewText}
                    </span>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <div>
                  <div className="text-[11px] text-muted-foreground">申请人 / 审批人</div>
                  <div>
                    {preview.applicantName} / {preview.approverName ?? '待审批'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">条数 / 格式</div>
                  <div className="font-mono">
                    {preview.rowCount.toLocaleString()} · {preview.format}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">筛选条件</div>
                  <div>{preview.filters}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">水印字段</div>
                  <div className="font-mono text-[11px]">{(policy?.exportFields ?? []).join(',')}</div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPreview(null)}>
              关闭
            </Button>
            {preview?.status === 'pending' && canApprove && preview.applicantId !== profile?.id && (
              <Button
                size="sm"
                onClick={() => {
                  approve.mutate(preview)
                  setPreview(null)
                }}
              >
                <ShieldCheck className="size-3.5" />
                通过审批
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejecting)} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>拒绝导出申请</DialogTitle>
            <DialogDescription>{rejecting?.code} · {rejecting?.resource}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason" className="text-[11px] text-muted-foreground">
              拒绝原因
            </Label>
            <Textarea
              id="reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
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
              disabled={reject.isPending || rejectReason.trim().length < 4}
              onClick={() => reject.mutate()}
            >
              <FileDown className="size-3.5" />
              确认拒绝
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  )
}
