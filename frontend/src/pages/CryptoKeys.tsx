import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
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
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoKey, CryptoKeyPurpose } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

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
  const [rotating, setRotating] = useState<CryptoKey | null>(null)
  const [archiving, setArchiving] = useState<CryptoKey | null>(null)
  const [destroying, setDestroying] = useState<CryptoKey | null>(null)

  const allowed = can('crypto:key:list')
  const keys = useQuery({ queryKey: ['crypto', 'keys'], queryFn: api.crypto.keys.list, enabled: allowed })
  const status = useQuery({
    queryKey: ['crypto', 'status'],
    queryFn: api.crypto.status,
    enabled: allowed && can('crypto:status:read'),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'keys'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'status'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
  }

  const rotate = useMutation({
    mutationFn: (key: CryptoKey) => api.crypto.keys.rotate(key.purpose),
    onSuccess: (key) => {
      toast.success('密钥已轮换', { description: `${PURPOSE_META[key.purpose].label} v${key.version}` })
      setRotating(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '轮换失败'),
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
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '归档失败'),
  })

  const destroy = useMutation({
    mutationFn: (key: CryptoKey) => api.crypto.keys.destroy(key.purpose, key.version),
    onSuccess: () => {
      toast.success('密钥版本已销毁', { description: '销毁记录已写入审计' })
      setDestroying(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '销毁失败'),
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
      label: '轮换',
      icon: RefreshCw,
      inline: true,
      permission: 'crypto:key:rotate',
      disabled: (row) => (row.status === 'active' ? false : '仅启用中的版本可轮换'),
      onSelect: (row) => {
        rotate.reset()
        setRotating(row)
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
      />

      <AlertDialog open={Boolean(rotating)} onOpenChange={(open) => !open && setRotating(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              轮换 {rotating ? PURPOSE_META[rotating.purpose].label : ''} 密钥
            </AlertDialogTitle>
            <AlertDialogDescription>
              当前 v{rotating?.version} 将标记为已轮换，仅用于解密历史数据；新版本立即生效。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={rotate.isPending} onClick={() => rotating && rotate.mutate(rotating)}>
              {rotate.isPending ? '正在轮换…' : '确认轮换'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
