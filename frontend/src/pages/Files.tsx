import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { FileObject } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const CATEGORIES = [
  { value: 'attachment', label: '附件' },
  { value: 'import', label: '导入文件' },
  { value: 'evidence', label: '合规证据' },
  { value: 'avatar', label: '头像' },
]

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '文件名 / 上传人', width: '14rem' },
  {
    kind: 'select',
    id: 'category',
    label: '分类',
    allLabel: '全部分类',
    options: CATEGORIES.map((category) => ({ value: category.value, label: category.label })),
  },
]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export function FilesPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/files', {
    keyword: '',
    category: '',
    page: 1,
    pageSize: 20,
  })
  const [uploadOpen, setUploadOpen] = useState(false)
  const [category, setCategory] = useState('attachment')
  const [picked, setPicked] = useState<{ name: string; size: number; type: string; file: File } | null>(null)
  const [deleting, setDeleting] = useState<FileObject | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const allowed = can('system:file:view')
  const canUpload = can('system:file:upload')

  const files = useQuery({
    queryKey: ['files', filters.keyword, filters.category, filters.page, filters.pageSize],
    queryFn: () =>
      api.files.list({
        keyword: filters.keyword,
        category: filters.category,
        page: Number(filters.page),
        pageSize: Number(filters.pageSize),
      }),
    enabled: allowed,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['files'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const upload = useMutation({
    mutationFn: () => api.files.upload(picked!.file, category),
    onSuccess: () => {
      toast.success('文件已上传')
      setUploadOpen(false)
      setPicked(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '上传失败'),
  })

  const remove = useMutation({
    mutationFn: (file: FileObject) => api.files.remove(file.id),
    onSuccess: () => {
      toast.success('文件已删除')
      setDeleting(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const download = useMutation({
    mutationFn: (file: FileObject) => api.files.download(file.id),
    onSuccess: () => toast.success('文件已开始下载'),
    onError: (error: Error) => toast.error(error.message),
  })

  if (!allowed) return <ForbiddenState permission="system:file:view" />

  const selectedFile = picked

  const columns: ColumnDef<FileObject>[] = [
    {
      id: 'name',
      header: '文件',
      sortValue: (row) => row.originalName,
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium" title={row.originalName}>
            {row.originalName}
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.sha256}</div>
        </div>
      ),
    },
    {
      id: 'category',
      header: '分类',
      sortValue: (row) => row.category,
      cell: (row) => (
        <Badge variant="secondary" className="font-normal">
          {CATEGORIES.find((item) => item.value === row.category)?.label ?? row.category}
        </Badge>
      ),
    },
    {
      id: 'size',
      header: '大小',
      align: 'right',
      sortValue: (row) => row.sizeBytes,
      cell: (row) => <span className="font-mono text-[12px] tabular">{formatBytes(row.sizeBytes)}</span>,
    },
    {
      id: 'scan',
      header: '扫描',
      sortValue: (row) => row.scanStatus,
      cell: (row) => (
        <div className="text-[12px]">
          <div>{row.scanStatus === 'skipped' ? '未扫描' : row.scanStatus}</div>
          <div className="text-[10px] text-muted-foreground">{row.visibility}</div>
        </div>
      ),
    },
    {
      id: 'uploader',
      header: '上传人',
      sortValue: (row) => row.uploadedBy,
      cell: (row) => row.uploadedBy,
    },
    {
      id: 'createdAt',
      header: '上传时间',
      sortValue: (row) => row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => <span className="tabular">{formatDateTime(row.createdAt)}</span>,
    },
  ]

  const actions: RowAction<FileObject>[] = [
    {
      id: 'download',
      label: '下载',
      icon: Download,
      permission: 'system:file:download',
      onSelect: (row) => download.mutate(row),
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:file:delete',
      onSelect: setDeleting,
    },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1">
            <ShieldCheck className="size-3.5" />
            类型白名单与大小限制由服务端校验，可执行文件直接拒绝
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void files.refetch()}>
            <RefreshCw className={files.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
          {canUpload && (
            <Button
              size="sm"
              onClick={() => {
                setPicked(null)
                setCategory('attachment')
                upload.reset()
                setUploadOpen(true)
              }}
            >
              <Upload className="size-3.5" />
              上传文件
            </Button>
          )}
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={files.data ? files.data.items : undefined}
        rowKey={(row) => row.id}
        loading={files.isPending}
        error={files.isError ? files.error : undefined}
        onRetry={() => void files.refetch()}
        empty={{ title: '没有符合条件的文件' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, category: filters.category }}
        onFilterChange={(id, value) => {
          if (id === 'keyword') setFilter({ keyword: value, page: 1 })
          if (id === 'category') setFilter({ category: value, page: 1 })
        }}
        onFilterReset={resetFilters}
        pagination={{
          page: Number(filters.page),
          pageSize: Number(filters.pageSize),
          total: files.data?.total ?? 0,
          onPageChange: (page) => setFilter({ page }),
          onPageSizeChange: (pageSize) => setFilter({ pageSize, page: 1 }),
        }}
        actions={actions}
        actionsWidth="w-20"
        footerNote="下载需鉴权；可执行文件在上传入口即被拒绝并写入审计。"
      />

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>上传文件</DialogTitle>
            <DialogDescription>类型白名单、大小上限与病毒扫描由服务端校验。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">选择文件</Label>
              <input
                ref={inputRef}
                type="file"
                className="block w-full cursor-pointer rounded-md border border-border bg-background px-3 py-2 text-[12px] file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-[11px]"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  setPicked(file ? { name: file.name, size: file.size, type: file.type, file } : null)
                }}
              />
              {selectedFile && (
                <div className="text-[11px] text-muted-foreground">
                  {selectedFile.name} · {formatBytes(selectedFile.size)}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">分类</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label="文件分类">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setUploadOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!picked || upload.isPending}
              onClick={() => upload.mutate()}
            >
              {upload.isPending ? '上传中…' : '上传'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除文件？</AlertDialogTitle>
            <AlertDialogDescription>
              「{deleting?.originalName}」将无法恢复，删除操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (deleting) remove.mutate(deleting)
              }}
            >
              {remove.isPending ? '删除中…' : '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
