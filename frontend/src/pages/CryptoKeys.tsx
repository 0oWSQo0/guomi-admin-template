import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Check, KeyRound, Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2, X } from 'lucide-react'
import { useState } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoKey, CryptoKeyPurpose, KeyRotationRequest } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

/** R-05：直连生成/轮换被拒时给出双人审批指引 */
function reportCryptoError(error: Error, fallback: string) {
  if (error instanceof ApiError && error.code === 'APPROVAL_REQUIRED') {
    toast.error('已禁止直连执行', {
      description: '该操作必须走双人申请/审批：请提交申请，由另一名复核人批准后执行。',
    })
    return
  }
  toast.error(error instanceof ApiError ? error.message : fallback)
}

const STATUS_META: Record<CryptoKey['status'], { label: string; variant: BadgeVariant }> = {
  active: { label: '启用中', variant: 'success' },
  rotated: { label: '已轮换', variant: 'warning' },
  archived: { label: '已归档', variant: 'secondary' },
  destroyed: { label: '已销毁', variant: 'outline' },
}

const PURPOSE_META: Record<CryptoKeyPurpose, { label: string; usage: string }> = {
  field_encrypt: { label: '字段加密', usage: 'SM4 字段与文件加密' },
  config_secret: { label: '配置密文', usage: '系统配置敏感值' },
  audit_hmac: { label: '审计 HMAC', usage: '审计链完整性' },
  index_hmac: { label: '盲索引 HMAC', usage: '等值精确查询索引' },
  audit_sign: { label: '审计签名', usage: '锚点与批次签名' },
  login_transport: { label: '登录传输', usage: '登录口令 SM2 加密' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '用途 / Provider', width: '11rem' },
  {
    kind: 'select',
    id: 'purpose',
    label: '用途',
    allLabel: '全部用途',
    options: (Object.keys(PURPOSE_META) as CryptoKeyPurpose[]).map((purpose) => ({
      value: purpose,
      label: PURPOSE_META[purpose].label,
    })),
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as CryptoKey['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
]

export function CryptoKeysPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/crypto/keys', {
    keyword: '',
    purpose: '',
    status: '',
  })
  const [requesting, setRequesting] = useState<CryptoKey | null>(null)
  const [requestReason, setRequestReason] = useState('')
  const [generateOpen, setGenerateOpen] = useState(false)
  const [generatePurpose, setGeneratePurpose] = useState<CryptoKeyPurpose>('field_encrypt')
  const [generateReason, setGenerateReason] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewing, setReviewing] = useState<{ request: KeyRotationRequest; action: 'approve' | 'reject' } | null>(null)
  const [reviewComment, setReviewComment] = useState('')
  const [archiving, setArchiving] = useState<CryptoKey | null>(null)
  const [destroying, setDestroying] = useState<CryptoKey | null>(null)
  const username = useAuthStore((store) => store.profile?.username ?? '')

  const allowed = can('crypto:key:list')
  const keys = useQuery({ queryKey: ['crypto', 'keys'], queryFn: api.crypto.keys.list, enabled: allowed })
  const status = useQuery({
    queryKey: ['crypto', 'status'],
    queryFn: api.crypto.status,
    enabled: allowed && can('crypto:status:read'),
  })
  const rotations = useQuery({
    queryKey: ['crypto', 'key-rotations'],
    queryFn: () => api.crypto.keys.rotations.list(),
    enabled: allowed && can('crypto:approval:list'),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'keys'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'status'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
  }

  /** R-05：生成即一次轮换，只能发起双人审批申请，禁止直连生成 */
  const requestGenerate = useMutation({
    mutationFn: () => api.crypto.keys.rotations.request(generatePurpose, generateReason.trim()),
    onSuccess: (request) => {
      toast.success('密钥生成申请已提交', {
        description: `${PURPOSE_META[request.purpose].label} · 需由另一名复核人批准后才会生成新版本`,
      })
      setGenerateOpen(false)
      setGenerateReason('')
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'key-rotations'] })
    },
    onError: (error: Error) => reportCryptoError(error, '申请失败'),
  })

  const requestRotation = useMutation({
    mutationFn: () => api.crypto.keys.rotations.request(requesting!.purpose, requestReason.trim()),
    onSuccess: () => {
      toast.success('轮换申请已提交', { description: '需由另一名复核人批准' })
      setRequesting(null)
      setRequestReason('')
      refresh()
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'key-rotations'] })
    },
    onError: (error: Error) => reportCryptoError(error, '申请失败'),
  })

  const decide = useMutation({
    mutationFn: () =>
      reviewing!.action === 'approve'
        ? api.crypto.keys.rotations.approve(reviewing!.request.id, reviewComment.trim())
        : api.crypto.keys.rotations.reject(reviewing!.request.id, reviewComment.trim()),
    onSuccess: () => {
      toast.success(reviewing?.action === 'approve' ? '申请已批准并执行，密钥已更新' : '申请已驳回')
      setReviewing(null)
      setReviewComment('')
      refresh()
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'key-rotations'] })
    },
    onError: (error: Error) => reportCryptoError(error, '复核失败'),
  })

  const archive = useMutation({
    mutationFn: (key: CryptoKey) => api.crypto.keys.archive(key.purpose, key.version),
    onSuccess: (key) => {
      toast.success('密钥版本已归档', {
        description: `${PURPOSE_META[key.purpose].label} v${key.version}`,
      })
      setArchiving(null)
      refresh()
    },
    onError: (error: Error) => reportCryptoError(error, '归档失败'),
  })

  const destroy = useMutation({
    mutationFn: (key: CryptoKey) => api.crypto.keys.destroy(key.purpose, key.version),
    onSuccess: () => {
      toast.success('密钥版本已销毁', { description: '销毁记录已写入审计' })
      setDestroying(null)
      refresh()
    },
    onError: (error: Error) => reportCryptoError(error, '销毁失败'),
  })

  if (!allowed) return <ForbiddenState permission="crypto:key:list" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (keys.data?.items ?? []).filter((key) => {
    if (filters.purpose && key.purpose !== filters.purpose) return false
    if (filters.status && key.status !== filters.status) return false
    if (keyword) {
      const haystack = `${key.purpose} ${PURPOSE_META[key.purpose]?.label ?? ''} ${key.provider}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const degraded = status.data && (!status.data.healthy || status.data.degraded)

  const columns: ColumnDef<CryptoKey>[] = [
    {
      id: 'purpose',
      header: '用途',
      sortValue: (row) => row.purpose,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{PURPOSE_META[row.purpose]?.label ?? row.purpose}</span>
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.purpose}</div>
        </div>
      ),
    },
    {
      id: 'version',
      header: '版本',
      sortValue: (row) => row.version,
      className: 'w-[72px]',
      cell: (row) => <span className="font-mono text-[12px] tabular">v{row.version}</span>,
    },
    {
      id: 'algorithm',
      header: '算法 / Provider',
      sortValue: (row) => row.algorithm,
      cell: (row) => (
        <div>
          <div className="text-[12px]">{row.algorithm}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.provider}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={STATUS_META[row.status].variant} className="font-normal">
          {STATUS_META[row.status].label}
        </Badge>
      ),
    },
    {
      id: 'createdAt',
      header: '创建 / 轮换',
      sortValue: (row) => row.rotatedAt ?? row.createdAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.createdAt)}</div>
          {row.rotatedAt && (
            <div className="text-[10px] text-muted-foreground">轮换 {formatDateTime(row.rotatedAt)}</div>
          )}
        </div>
      ),
    },
    {
      id: 'end',
      header: '归档 / 销毁',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          {row.archivedAt && <div>归档 {formatDateTime(row.archivedAt)}</div>}
          {row.destroyedAt && <div className="text-destructive">销毁 {formatDateTime(row.destroyedAt)}</div>}
          {!row.archivedAt && !row.destroyedAt && <span className="text-muted-foreground">—</span>}
        </div>
      ),
    },
  ]

  const actions: RowAction<CryptoKey>[] = [
    {
      id: 'rotate',
      label: '申请轮换',
      icon: RefreshCw,
      inline: true,
      permission: 'crypto:key:rotate',
      disabled: (row) => (row.status === 'active' ? false : '仅启用中的版本可申请轮换'),
      onSelect: (row) => {
        requestRotation.reset()
        setRequestReason('')
        setRequesting(row)
      },
    },
    {
      id: 'archive',
      label: '归档',
      icon: Archive,
      permission: 'crypto:key:archive',
      hidden: (row) => row.status !== 'rotated',
      onSelect: (row) => setArchiving(row),
    },
    {
      id: 'destroy',
      label: '销毁',
      icon: Trash2,
      variant: 'destructive',
      permission: 'crypto:key:destroy',
      hidden: (row) => row.status !== 'archived',
      onSelect: (row) => setDestroying(row),
    },
  ]

  const rotationColumns: ColumnDef<KeyRotationRequest>[] = [
    {
      id: 'purpose',
      header: '用途',
      sortValue: (row) => row.purpose,
      cell: (row) => (
        <div>
          <div className="text-[12px]">{PURPOSE_META[row.purpose]?.label ?? row.purpose}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.purpose}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge
          variant={row.status === 'pending' ? 'warning' : row.status === 'approved' ? 'success' : 'secondary'}
          className="font-normal"
        >
          {row.status === 'pending' ? '待复核' : row.status === 'approved' ? '已批准' : '已驳回'}
        </Badge>
      ),
    },
    {
      id: 'requester',
      header: '申请',
      cell: (row) => (
        <div className="text-[11px]">
          <div>{row.requestedBy}</div>
          <div className="text-[10px] text-muted-foreground tabular">{formatDateTime(row.requestedAt)}</div>
          <div className="max-w-[180px] truncate text-[10px] text-muted-foreground">{row.reason}</div>
        </div>
      ),
    },
    {
      id: 'reviewer',
      header: '复核',
      cell: (row) =>
        row.reviewedBy ? (
          <div className="text-[11px]">
            <div>{row.reviewedBy}</div>
            <div className="text-[10px] text-muted-foreground tabular">
              {row.reviewedAt ? formatDateTime(row.reviewedAt) : ''}
            </div>
            {row.resultVersion && <div className="text-[10px] text-muted-foreground">结果 v{row.resultVersion}</div>}
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">—</span>
        ),
    },
  ]

  const openGenerate = () => {
    requestGenerate.reset()
    setGenerateReason('')
    setGenerateOpen(true)
  }

  const rotationActions: RowAction<KeyRotationRequest>[] = [
    {
      id: 'approve',
      label: '批准',
      icon: Check,
      inline: true,
      permission: 'crypto:key:approve',
      disabled: (row) =>
        row.status !== 'pending'
          ? '该申请已处理'
          : row.requestedBy === username
            ? '申请人不能复核自己的申请'
            : false,
      onSelect: (row) => {
        decide.reset()
        setReviewComment('')
        setReviewing({ request: row, action: 'approve' })
      },
    },
    {
      id: 'reject',
      label: '驳回',
      icon: X,
      variant: 'destructive',
      permission: 'crypto:key:approve',
      disabled: (row) =>
        row.status !== 'pending'
          ? '该申请已处理'
          : row.requestedBy === username
            ? '申请人不能复核自己的申请'
            : false,
      onSelect: (row) => {
        decide.reset()
        setReviewComment('')
        setReviewing({ request: row, action: 'reject' })
      },
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          密钥台账仅包含用途、版本与元数据，绝无密钥值；轮换、归档与销毁全部签名并写入审计。
        </span>
      </div>

      {degraded && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3.5 py-2.5 text-[12px]">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span className="text-muted-foreground">
            密码服务{status.data?.writable === false ? '不可写' : '降级'}：
            {status.data?.reason || '请检查密码服务 Provider 状态'}。
          </span>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={keys.data ? rows : undefined}
        rowKey={(row) => `${row.purpose}@${row.version}`}
        loading={keys.isPending}
        error={keys.isError ? keys.error : undefined}
        onRetry={() => void keys.refetch()}
        empty={{ title: '暂无密钥台账', description: '密码服务初始化后自动同步密钥元数据。' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, purpose: filters.purpose, status: filters.status }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-24"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={keys.isFetching} onClick={() => void keys.refetch()}>
            <RefreshCw className={cn('size-3.5', keys.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <div className="flex items-center gap-2">
            {can('crypto:approval:list') && (
              <Button variant="outline" size="sm" onClick={() => setReviewOpen(true)}>
                <ShieldCheck className="size-3.5" />
                密钥申请复核
                {(rotations.data ?? []).filter((item) => item.status === 'pending').length > 0 && (
                  <span className="ml-0.5 rounded-full bg-primary/12 px-1.5 text-[10px] text-primary tabular">
                    {(rotations.data ?? []).filter((item) => item.status === 'pending').length}
                  </span>
                )}
              </Button>
            )}
            {can('crypto:key:rotate') && (
              <Button size="sm" onClick={openGenerate}>
                <Plus className="size-3.5" />
                申请生成密钥
              </Button>
            )}
          </div>
        }
      />

      <Dialog open={Boolean(requesting)} onOpenChange={(open) => !open && setRequesting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              申请轮换 {requesting ? PURPOSE_META[requesting.purpose].label : ''} 密钥
            </DialogTitle>
            <DialogDescription>
              当前 v{requesting?.version} 将在批准后标记为已轮换；申请提交后需由另一名复核人批准。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="rotation-reason" className="text-[11px] text-muted-foreground">
              轮换原因
            </Label>
            <Textarea
              id="rotation-reason"
              rows={3}
              value={requestReason}
              onChange={(event) => setRequestReason(event.target.value)}
              placeholder="记录轮换依据，写入审计"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRequesting(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!requestReason.trim() || requestRotation.isPending}
              onClick={() => requestRotation.mutate()}
            >
              {requestRotation.isPending ? '正在提交…' : '提交申请'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={generateOpen}
        onOpenChange={(open) => {
          setGenerateOpen(open)
          if (!open) setGenerateReason('')
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>申请生成密钥</DialogTitle>
            <DialogDescription>
              服务端禁止直连生成；提交后需由另一名复核人批准，批准后生成新的启用版本，当前版本自动转为已轮换。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="generate-purpose" className="text-[11px] text-muted-foreground">
                用途
              </Label>
              <Select value={generatePurpose} onValueChange={(value) => setGeneratePurpose(value as CryptoKeyPurpose)}>
                <SelectTrigger id="generate-purpose" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PURPOSE_META) as CryptoKeyPurpose[]).map((purpose) => (
                    <SelectItem key={purpose} value={purpose}>
                      {PURPOSE_META[purpose].label} · {purpose}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="generate-reason" className="text-[11px] text-muted-foreground">
                申请原因
              </Label>
              <Textarea
                id="generate-reason"
                rows={3}
                value={generateReason}
                onChange={(event) => setGenerateReason(event.target.value)}
                placeholder="说明生成或轮换依据，写入审计"
              />
              <div className="text-[11px] text-muted-foreground">
                同一用途同时只允许一条待复核申请；申请人不得复核自己提交的申请。
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setGenerateOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!generateReason.trim() || requestGenerate.isPending}
              onClick={() => requestGenerate.mutate()}
            >
              {requestGenerate.isPending ? '正在提交…' : '提交生成申请'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>密钥申请复核</DialogTitle>
            <DialogDescription>生成与轮换共用双人审批；申请人不能复核自己的申请，批准后立即执行。</DialogDescription>
          </DialogHeader>
          <DataTable
            columns={rotationColumns}
            rows={rotations.data}
            rowKey={(row) => row.id}
            loading={rotations.isPending}
            error={rotations.isError ? rotations.error : undefined}
            onRetry={() => void rotations.refetch()}
            empty={{ title: '暂无轮换申请' }}
            actions={rotationActions}
            actionsWidth="w-24"
            skeletonRows={4}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewing)} onOpenChange={(open) => !open && setReviewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{reviewing?.action === 'approve' ? '批准申请' : '驳回申请'}</DialogTitle>
            <DialogDescription>
              {reviewing ? `${PURPOSE_META[reviewing.request.purpose].label} · 申请人 ${reviewing.request.requestedBy}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="review-comment" className="text-[11px] text-muted-foreground">
              复核意见
            </Label>
            <Textarea
              id="review-comment"
              rows={3}
              value={reviewComment}
              onChange={(event) => setReviewComment(event.target.value)}
              placeholder="记录复核依据，写入审计"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReviewing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              variant={reviewing?.action === 'reject' ? 'destructive' : 'default'}
              disabled={!reviewComment.trim() || decide.isPending}
              onClick={() => decide.mutate()}
            >
              {decide.isPending ? '正在处理…' : reviewing?.action === 'approve' ? '批准并执行' : '确认驳回'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(archiving)} onOpenChange={(open) => !open && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              归档 {archiving ? PURPOSE_META[archiving.purpose].label : ''} v{archiving?.version}
            </AlertDialogTitle>
            <AlertDialogDescription>
              归档后不再用于新数据，仅保留历史解密能力；操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={archive.isPending} onClick={() => archiving && archive.mutate(archiving)}>
              {archive.isPending ? '正在归档…' : '确认归档'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(destroying)} onOpenChange={(open) => !open && setDestroying(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              销毁 {destroying ? PURPOSE_META[destroying.purpose].label : ''} v{destroying?.version}
            </AlertDialogTitle>
            <AlertDialogDescription>
              销毁后无法恢复，历史密文将不可解密；仅在确认无存量依赖后执行。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={destroy.isPending}
              onClick={() => destroying && destroy.mutate(destroying)}
            >
              {destroy.isPending ? '正在销毁…' : '确认销毁'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
