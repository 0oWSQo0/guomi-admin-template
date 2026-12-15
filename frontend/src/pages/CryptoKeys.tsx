import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, KeyRound, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoKey, CryptoKeyLayer, CryptoKeyPurpose } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<CryptoKey['status'], { label: string; variant: BadgeVariant }> = {
  active: { label: '启用中', variant: 'success' },
  rotating: { label: '轮换中', variant: 'warning' },
  archived: { label: '已归档', variant: 'secondary' },
  destroyed: { label: '已销毁', variant: 'outline' },
}

const LAYER_META: Record<CryptoKeyLayer, { label: string; hint: string }> = {
  RK: { label: '根密钥', hint: '保护主密钥，随设备生命周期' },
  KEK: { label: '主密钥', hint: '封装数据密钥' },
  DEK: { label: '工作密钥', hint: '字段与文件加密' },
  IK: { label: '索引密钥', hint: '盲索引计算' },
  SIGN: { label: '签名密钥', hint: '日志与操作签名' },
}

const PURPOSE_META: Record<CryptoKeyPurpose, { label: string; algorithm: CryptoKey['algorithm'] }> = {
  encrypt: { label: '加密', algorithm: 'SM4' },
  index: { label: '盲索引', algorithm: 'SM3-HMAC' },
  sign: { label: '签名', algorithm: 'SM2' },
  hmac: { label: '完整性', algorithm: 'SM3-HMAC' },
  transport: { label: '传输', algorithm: 'SM2' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '别名 / 设备', width: '11rem' },
  {
    kind: 'select',
    id: 'layer',
    label: '层级',
    allLabel: '全部层级',
    options: (Object.keys(LAYER_META) as CryptoKeyLayer[]).map((layer) => ({
      value: layer,
      label: `${layer} · ${LAYER_META[layer].label}`,
    })),
  },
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

type GenerateForm = {
  alias: string
  layer: CryptoKeyLayer
  purpose: CryptoKeyPurpose
  deviceId: string
}

const EMPTY_GENERATE: GenerateForm = { alias: '', layer: 'DEK', purpose: 'encrypt', deviceId: '' }

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

function rotationText(key: CryptoKey) {
  if (!key.nextRotateAt) return '不轮换'
  if (key.rotationDue) return `已进入轮换窗口 · ${formatDateTime(key.nextRotateAt)}`
  return formatDateTime(key.nextRotateAt)
}

export function CryptoKeysPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/crypto/keys', {
    keyword: '',
    layer: '',
    purpose: '',
    status: '',
  })
  const [generateOpen, setGenerateOpen] = useState(false)
  const [form, setForm] = useState<GenerateForm>(EMPTY_GENERATE)
  const [rotating, setRotating] = useState<CryptoKey | null>(null)
  const [reviewer, setReviewer] = useState('')
  const [archiving, setArchiving] = useState<CryptoKey | null>(null)
  const [destroying, setDestroying] = useState<CryptoKey | null>(null)

  const allowed = can('crypto:key:view')
  const keys = useQuery({ queryKey: ['crypto', 'keys'], queryFn: api.crypto.keys.list, enabled: allowed })
  const devices = useQuery({
    queryKey: ['crypto', 'devices'],
    queryFn: api.crypto.devices.list,
    enabled: allowed,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'keys'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
  }

  const generate = useMutation({
    mutationFn: () =>
      api.crypto.keys.generate({
        alias: form.alias.trim(),
        layer: form.layer,
        purpose: form.purpose,
        algorithm: PURPOSE_META[form.purpose].algorithm,
        deviceId: Number(form.deviceId),
      }),
    onSuccess: (key) => {
      toast.success('密钥已生成', { description: `${key.alias} v${key.version} · ${key.deviceName}` })
      setGenerateOpen(false)
      setForm(EMPTY_GENERATE)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '生成失败'),
  })

  const rotate = useMutation({
    mutationFn: () => api.crypto.keys.rotate(rotating!.id, reviewer.trim()),
    onSuccess: (key) => {
      toast.success('密钥已轮换', { description: `${key.alias} 当前版本 v${key.version}` })
      setRotating(null)
      setReviewer('')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '轮换失败'),
  })

  const archive = useMutation({
    mutationFn: (id: number) => api.crypto.keys.archive(id),
    onSuccess: () => {
      toast.success('密钥已归档', { description: '归档密钥仅可解密历史数据' })
      setArchiving(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '归档失败'),
  })

  const destroy = useMutation({
    mutationFn: (id: number) => api.crypto.keys.destroy(id),
    onSuccess: () => {
      toast.success('密钥已销毁', { description: '销毁记录已写入审计' })
      setDestroying(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '销毁失败'),
  })

  if (!allowed) return <ForbiddenState permission="crypto:key:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (keys.data ?? []).filter((key) => {
    if (filters.layer && key.layer !== filters.layer) return false
    if (filters.purpose && key.purpose !== filters.purpose) return false
    if (filters.status && key.status !== filters.status) return false
    if (keyword) {
      const haystack = `${key.alias} ${key.deviceName}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const availableDevices = (devices.data ?? []).filter(
    (device) => device.enabled && device.status !== 'disconnected',
  )
  const generateInvalid =
    !/^[A-Za-z][A-Za-z0-9_-]{2,47}$/.test(form.alias.trim()) || !form.deviceId
  const generateError = generate.error ? describeError(generate.error) : null

  const columns: ColumnDef<CryptoKey>[] = [
    {
      id: 'alias',
      header: '密钥别名',
      sortValue: (row) => row.alias,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-mono text-[12px]">{row.alias}</span>
          </div>
          <div className="text-[10px] text-muted-foreground">v{row.version} · {row.deviceName}</div>
        </div>
      ),
    },
    {
      id: 'layer',
      header: '层级',
      sortValue: (row) => row.layer,
      cell: (row) => (
        <div>
          <div className="text-[12px]">
            {row.layer} · {LAYER_META[row.layer].label}
          </div>
          <div className="text-[10px] text-muted-foreground">{LAYER_META[row.layer].hint}</div>
        </div>
      ),
    },
    {
      id: 'purpose',
      header: '用途 / 算法',
      sortValue: (row) => row.purpose,
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="font-normal">
            {PURPOSE_META[row.purpose].label}
          </Badge>
          <span className="font-mono text-[10px] text-muted-foreground">{row.algorithm}</span>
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
      id: 'rotation',
      header: '下次轮换',
      sortValue: (row) => row.nextRotateAt ?? '',
      className: 'max-w-[180px]',
      cell: (row) => (
        <div className="min-w-0">
          <div className={cn('truncate text-[11px] tabular', row.rotationDue && 'text-warning')}>
            {rotationText(row)}
          </div>
          <div className="truncate text-[10px] text-muted-foreground">
            创建 {formatDateTime(row.createdAt)}
          </div>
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
      permission: 'crypto:key:update',
      disabled: (row) => {
        if (row.layer === 'RK') return '根密钥随设备生命周期，不参与轮换'
        if (row.status !== 'active') return '仅启用中的密钥可轮换'
        return false
      },
      onSelect: (row) => {
        rotate.reset()
        setRotating(row)
        setReviewer('')
      },
    },
    {
      id: 'archive',
      label: '归档',
      icon: Archive,
      permission: 'crypto:key:update',
      hidden: (row) => row.status === 'archived' || row.status === 'destroyed',
      onSelect: (row) => setArchiving(row),
    },
    {
      id: 'destroy',
      label: '销毁',
      icon: Trash2,
      variant: 'destructive',
      permission: 'crypto:key:delete',
      hidden: (row) => row.status !== 'archived',
      onSelect: (row) => setDestroying(row),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          密钥值不可导出、不可在界面查看；生成、轮换、归档与销毁全部签名并写入审计。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={keys.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={keys.isPending}
        error={keys.isError ? keys.error : undefined}
        onRetry={() => void keys.refetch()}
        empty={{ title: '暂无密钥', description: '在密码设备可用后生成密钥。' }}
        filters={FILTERS}
        filterValues={{
          keyword: filters.keyword,
          layer: filters.layer,
          purpose: filters.purpose,
          status: filters.status,
        }}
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
          <Button size="sm" onClick={() => setGenerateOpen(true)}>
            <Plus className="size-3.5" />
            生成密钥
          </Button>
        }
      />

      <Dialog
        open={generateOpen}
        onOpenChange={(open) => {
          setGenerateOpen(open)
          if (open) generate.reset()
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>生成密钥</DialogTitle>
            <DialogDescription>密钥在设备内生成，接口只返回别名、句柄与版本。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="key-alias" className="text-[11px] text-muted-foreground">
                别名
              </Label>
              <Input
                id="key-alias"
                className="font-mono"
                value={form.alias}
                onChange={(event) => setForm({ ...form, alias: event.target.value })}
                placeholder="DEK-FIELD-2026"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-layer" className="text-[11px] text-muted-foreground">
                层级
              </Label>
              <Select
                value={form.layer}
                onValueChange={(value) => setForm({ ...form, layer: value as CryptoKeyLayer })}
              >
                <SelectTrigger id="key-layer" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(LAYER_META) as CryptoKeyLayer[]).map((layer) => (
                    <SelectItem key={layer} value={layer}>
                      {layer} · {LAYER_META[layer].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-purpose" className="text-[11px] text-muted-foreground">
                用途
              </Label>
              <Select
                value={form.purpose}
                onValueChange={(value) => setForm({ ...form, purpose: value as CryptoKeyPurpose })}
              >
                <SelectTrigger id="key-purpose" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PURPOSE_META) as CryptoKeyPurpose[]).map((purpose) => (
                    <SelectItem key={purpose} value={purpose}>
                      {PURPOSE_META[purpose].label} · {PURPOSE_META[purpose].algorithm}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="key-device" className="text-[11px] text-muted-foreground">
                密码设备
              </Label>
              <Select value={form.deviceId} onValueChange={(value) => setForm({ ...form, deviceId: value })}>
                <SelectTrigger id="key-device" className="w-full">
                  <SelectValue placeholder="选择可用设备" />
                </SelectTrigger>
                <SelectContent>
                  {availableDevices.map((device) => (
                    <SelectItem key={device.id} value={String(device.id)}>
                      {device.name} · {device.protocol}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {availableDevices.length === 0 && (
                <div className="text-[11px] text-destructive">没有已连接且启用的密码设备。</div>
              )}
            </div>
          </div>

          {generateError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {generateError}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setGenerateOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={generateInvalid || generate.isPending} onClick={() => generate.mutate()}>
              {generate.isPending ? '正在生成…' : '生成'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rotating)} onOpenChange={(open) => !open && setRotating(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>轮换密钥</DialogTitle>
            <DialogDescription>
              {rotating?.alias} v{rotating?.version} · 新版本经 KEK 保护，旧版本仅解密历史数据
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reviewer" className="text-[11px] text-muted-foreground">
              复核人账号
            </Label>
            <Input
              id="reviewer"
              value={reviewer}
              onChange={(event) => setReviewer(event.target.value)}
              placeholder="双人复核，不得为当前操作人"
              autoComplete="off"
            />
            <div className="text-[11px] text-muted-foreground">
              轮换触发渐进式重加密，新旧版本并存，可回滚到上一版本。
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRotating(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!reviewer.trim() || rotate.isPending}
              onClick={() => rotate.mutate()}
            >
              {rotate.isPending ? '正在轮换…' : '提交轮换'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(archiving)} onOpenChange={(open) => !open && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>归档密钥 {archiving?.alias}</AlertDialogTitle>
            <AlertDialogDescription>
              归档后仅用于解密历史数据，不再用于新数据加密；操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => archiving && archive.mutate(archiving.id)}>确认归档</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(destroying)} onOpenChange={(open) => !open && setDestroying(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>销毁密钥 {destroying?.alias}</AlertDialogTitle>
            <AlertDialogDescription>
              销毁后无法恢复，历史密文将无法解密；仅在确认无存量数据依赖后执行。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => destroying && destroy.mutate(destroying.id)}
            >
              确认销毁
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
