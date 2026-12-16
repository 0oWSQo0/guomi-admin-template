import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, Download, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react'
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
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { TransferJob, TransferValidation } from '@/lib/api/types'
import { cn, formatDateTime, percent } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<TransferJob['status'], { label: string; variant: BadgeVariant }> = {
  queued: { label: '排队中', variant: 'secondary' },
  running: { label: '执行中', variant: 'warning' },
  succeeded: { label: '成功', variant: 'success' },
  partial: { label: '部分失败', variant: 'warning' },
  failed: { label: '失败', variant: 'destructive' },
}

const IMPORT_RESOURCES = ['用户', '部门', '岗位', '合同']
const EXPORT_RESOURCES = ['用户', '部门', '岗位', '合同', '审计事件']

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '文件名 / 资源 / 创建人', width: '14rem' },
  {
    kind: 'select',
    id: 'type',
    label: '类型',
    allLabel: '全部类型',
    options: [
      { value: 'import', label: '导入' },
      { value: 'export', label: '导出' },
    ],
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as TransferJob['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
]

function newFileName(resource: string, ext = 'xlsx') {
  return `${resource}-${new Date().toISOString().slice(0, 10)}.${ext}`
}

export function TransferPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/data/transfer', {
    keyword: '',
    type: '',
    status: '',
    page: 1,
    pageSize: 20,
  })

  const [wizard, setWizard] = useState<'import' | 'export' | null>(null)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [resource, setResource] = useState('用户')
  const [fileName, setFileName] = useState('')
  const [total, setTotal] = useState('100')
  const [picked, setPicked] = useState<{ name: string; size: number } | null>(null)
  const [validation, setValidation] = useState<TransferValidation | null>(null)
  const [result, setResult] = useState<TransferJob | null>(null)
  const [detail, setDetail] = useState<TransferJob | null>(null)

  const allowed = can('system:transfer:view')
  const canImport = can('system:transfer:import')
  const canExport = can('system:transfer:export')

  const jobs = useQuery({
    queryKey: ['transfers', filters.keyword, filters.type, filters.status, filters.page, filters.pageSize],
    queryFn: () =>
      api.transfers.list({
        keyword: filters.keyword,
        type: filters.type,
        status: filters.status,
        page: Number(filters.page),
        pageSize: Number(filters.pageSize),
      }),
    enabled: allowed,
  })

  const validate = useMutation({
    mutationFn: () =>
      api.transfers.validate({ type: wizard!, resource, fileName, total: Number(total) || 1 }),
    onSuccess: (data) => {
      setValidation(data)
      setStep(2)
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '校验失败'),
  })

  const run = useMutation({
    mutationFn: () => api.transfers.create({ type: wizard!, resource, fileName, total: Number(total) || 1 }),
    onSuccess: (job) => {
      setResult(job)
      setStep(3)
      toast.success(job.failed > 0 ? `已执行，${job.failed} 行失败` : '任务已完成')
      void queryClient.invalidateQueries({ queryKey: ['transfers'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '执行失败'),
  })

  if (!allowed) return <ForbiddenState permission="system:transfer:view" />

  const openWizard = (type: 'import' | 'export') => {
    setWizard(type)
    setStep(1)
    setResource(type === 'import' ? IMPORT_RESOURCES[0] : EXPORT_RESOURCES[0])
    setFileName(type === 'import' ? '' : newFileName(EXPORT_RESOURCES[0]))
    setTotal('100')
    setPicked(null)
    setValidation(null)
    setResult(null)
    validate.reset()
    run.reset()
  }

  const columns: ColumnDef<TransferJob>[] = [
    {
      id: 'file',
      header: '任务',
      sortValue: (row) => row.fileName,
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium" title={row.fileName}>
            {row.fileName}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {row.type === 'import' ? '导入' : '导出'} · {row.resource}
          </div>
        </div>
      ),
    },
    {
      id: 'progress',
      header: '成功 / 总数',
      align: 'right',
      sortValue: (row) => row.total,
      cell: (row) => (
        <div className="font-mono text-[12px] tabular">
          <div>
            {row.success.toLocaleString()} / {row.total.toLocaleString()}
          </div>
          <div className={cn('text-[10px]', row.failed > 0 ? 'text-destructive' : 'text-muted-foreground')}>
            {row.failed > 0 ? `${row.failed} 失败` : '无失败'}
          </div>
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
            <div className="w-24">
              <div className="h-1 overflow-hidden rounded bg-muted">
                <div
                  className="h-full rounded bg-primary"
                  style={{ width: `${row.total ? percent(row.success, row.total) : 0}%` }}
                />
              </div>
            </div>
          </div>
        )
      },
    },
    { id: 'createdBy', header: '创建人', sortValue: (row) => row.createdBy, cell: (row) => row.createdBy },
    {
      id: 'createdAt',
      header: '创建 / 完成',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.createdAt)}</div>
          <div className="text-[10px] text-muted-foreground">{formatDateTime(row.finishedAt)}</div>
        </>
      ),
    },
  ]

  const actions: RowAction<TransferJob>[] = [
    {
      id: 'errors',
      label: '失败明细',
      icon: AlertTriangle,
      disabled: (row) => (row.failed === 0 ? '无失败行' : false),
      onSelect: setDetail,
    },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <FileSpreadsheet className="size-4" />
          模板下载、字段校验、失败明细与批量异步任务；导出需先通过导出审批。
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void jobs.refetch()}>
            <RefreshCw className={jobs.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
          {canImport && (
            <Button variant="outline" size="sm" onClick={() => openWizard('import')}>
              <Upload className="size-3.5" />
              新建导入
            </Button>
          )}
          {canExport && (
            <Button size="sm" onClick={() => openWizard('export')}>
              <Download className="size-3.5" />
              新建导出
            </Button>
          )}
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={jobs.data ? jobs.data.items : undefined}
        rowKey={(row) => row.id}
        loading={jobs.isPending}
        error={jobs.isError ? jobs.error : undefined}
        onRetry={() => void jobs.refetch()}
        empty={{ title: '暂无导入导出任务' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, type: filters.type, status: filters.status }}
        onFilterChange={(id, value) => {
          if (id === 'keyword') setFilter({ keyword: value, page: 1 })
          if (id === 'type') setFilter({ type: value, page: 1 })
          if (id === 'status') setFilter({ status: value, page: 1 })
        }}
        onFilterReset={resetFilters}
        pagination={{
          page: Number(filters.page),
          pageSize: Number(filters.pageSize),
          total: jobs.data?.total ?? 0,
          onPageChange: (page) => setFilter({ page }),
          onPageSizeChange: (pageSize) => setFilter({ pageSize, page: 1 }),
        }}
        actions={actions}
        actionsWidth="w-20"
      />

      <Dialog
        open={Boolean(wizard)}
        onOpenChange={(open) => {
          if (!open) setWizard(null)
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{wizard === 'import' ? '数据导入' : '数据导出'}</DialogTitle>
            <DialogDescription>
              {step === 1 ? '选择资源与文件' : step === 2 ? '字段校验结果' : '执行结果'}
            </DialogDescription>
          </DialogHeader>

          <div className="mb-3 flex items-center gap-1.5 text-[11px]">
            {[1, 2, 3].map((index) => (
              <div key={index} className="flex flex-1 items-center gap-1.5">
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full border text-[10px]',
                    step >= index ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground',
                  )}
                >
                  {index}
                </span>
                {index < 3 && <span className={cn('h-px flex-1', step > index ? 'bg-primary' : 'bg-border')} />}
              </div>
            ))}
          </div>

          {step === 1 && wizard && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">资源</Label>
                <Select
                  value={resource}
                  onValueChange={(value) => {
                    setResource(value)
                    if (wizard === 'export') setFileName(newFileName(value))
                  }}
                >
                  <SelectTrigger aria-label="导入导出资源">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(wizard === 'import' ? IMPORT_RESOURCES : EXPORT_RESOURCES).map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {wizard === 'import' ? (
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">数据文件</Label>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    className="block w-full cursor-pointer rounded-md border border-border bg-background px-3 py-2 text-[12px] file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-[11px]"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (!file) {
                        setPicked(null)
                        setFileName('')
                        return
                      }
                      setPicked({ name: file.name, size: file.size })
                      setFileName(file.name)
                      setTotal(String(Math.max(10, Math.round(file.size / 512))))
                    }}
                  />
                  {picked && (
                    <div className="text-[11px] text-muted-foreground">
                      {picked.name} · {(picked.size / 1024).toFixed(1)} KB
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="transfer-file" className="text-[11px] text-muted-foreground">
                    文件名
                  </Label>
                  <Input
                    id="transfer-file"
                    className="font-mono"
                    value={fileName}
                    onChange={(event) => setFileName(event.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="transfer-total" className="text-[11px] text-muted-foreground">
                  预计行数
                </Label>
                <Input
                  id="transfer-total"
                  type="number"
                  min={1}
                  max={100_000}
                  value={total}
                  onChange={(event) => setTotal(event.target.value)}
                />
              </div>

              {wizard === 'export' && (
                <div className="rounded-lg border border-warning/30 bg-warning/[0.08] px-3 py-2 text-[11px] text-muted-foreground">
                  导出需存在已审批的导出申请；否则服务端返回 403 并记录审计。
                </div>
              )}
            </div>
          )}

          {step === 2 && validation && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ['总行数', validation.total],
                  ['通过', validation.valid],
                  ['失败', validation.invalid],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-border py-2">
                    <div className="text-[10px] text-muted-foreground">{label}</div>
                    <div className="font-mono text-[15px] font-medium tabular">{value}</div>
                  </div>
                ))}
              </div>
              {validation.errors.length > 0 ? (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
                  <table className="w-full text-[11px]">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5 text-left font-medium">行</th>
                        <th className="px-2 py-1.5 text-left font-medium">字段</th>
                        <th className="px-2 py-1.5 text-left font-medium">原因</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validation.errors.map((error) => (
                        <tr key={`${error.row}-${error.field}`} className="border-t border-border">
                          <td className="px-2 py-1.5 font-mono">{error.row}</td>
                          <td className="px-2 py-1.5">{error.field}</td>
                          <td className="px-2 py-1.5 text-destructive">{error.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-lg border border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                  字段校验全部通过
                </div>
              )}
            </div>
          )}

          {step === 3 && result && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant={STATUS_META[result.status].variant}>{STATUS_META[result.status].label}</Badge>
                <span className="font-mono text-[11px] text-muted-foreground">{result.fileName}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-border py-2">
                  <div className="text-[10px] text-muted-foreground">总行数</div>
                  <div className="font-mono text-[15px] font-medium tabular">{result.total}</div>
                </div>
                <div className="rounded-lg border border-border py-2">
                  <div className="text-[10px] text-muted-foreground">成功</div>
                  <div className="font-mono text-[15px] font-medium tabular">{result.success}</div>
                </div>
                <div className="rounded-lg border border-border py-2">
                  <div className="text-[10px] text-muted-foreground">失败</div>
                  <div className="font-mono text-[15px] font-medium text-destructive tabular">{result.failed}</div>
                </div>
              </div>
              {result.errors.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-border">
                  <table className="w-full text-[11px]">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5 text-left font-medium">行</th>
                        <th className="px-2 py-1.5 text-left font-medium">字段</th>
                        <th className="px-2 py-1.5 text-left font-medium">原因</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.errors.map((error) => (
                        <tr key={`${error.row}-${error.field}`} className="border-t border-border">
                          <td className="px-2 py-1.5 font-mono">{error.row}</td>
                          <td className="px-2 py-1.5">{error.field}</td>
                          <td className="px-2 py-1.5 text-destructive">{error.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {step === 1 && (
              <>
                <Button variant="outline" size="sm" onClick={() => setWizard(null)}>
                  取消
                </Button>
                <Button
                  size="sm"
                  disabled={!fileName || validate.isPending || Number(total) < 1}
                  onClick={() => validate.mutate()}
                >
                  {validate.isPending ? '校验中…' : '字段校验'}
                  <ArrowRight className="size-3.5" />
                </Button>
              </>
            )}
            {step === 2 && (
              <>
                <Button variant="outline" size="sm" onClick={() => setStep(1)}>
                  返回
                </Button>
                <Button size="sm" disabled={run.isPending} onClick={() => run.mutate()}>
                  {run.isPending ? '执行中…' : '开始执行'}
                </Button>
              </>
            )}
            {step === 3 && (
              <Button size="sm" onClick={() => setWizard(null)}>
                完成
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>失败明细</DialogTitle>
            <DialogDescription>{detail?.fileName}</DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-[12px]">
              <thead className="bg-muted/60 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">行</th>
                  <th className="px-2 py-1.5 text-left font-medium">字段</th>
                  <th className="px-2 py-1.5 text-left font-medium">原因</th>
                </tr>
              </thead>
              <tbody>
                {(detail?.errors ?? []).map((error) => (
                  <tr key={`${error.row}-${error.field}`} className="border-t border-border">
                    <td className="px-2 py-1.5 font-mono">{error.row || '—'}</td>
                    <td className="px-2 py-1.5">{error.field}</td>
                    <td className="px-2 py-1.5 text-destructive">{error.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
