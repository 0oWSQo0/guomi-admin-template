import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cpu, Pencil, PlugZap, Plus, RefreshCw, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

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
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoDevice, CryptoDeviceProtocol } from '@/lib/api/types'
import { cn, formatDateTime, percent } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<CryptoDevice['status'], { label: string; variant: BadgeVariant }> = {
  connected: { label: '已连接', variant: 'success' },
  degraded: { label: '降级', variant: 'warning' },
  disconnected: { label: '断开', variant: 'destructive' },
}

const PROTOCOL_LABEL: Record<CryptoDeviceProtocol, string> = {
  SDF: 'SDF · GM/T 0018',
  PKCS11: 'PKCS#11',
}

const CLUSTER_LABEL: Record<CryptoDevice['cluster']['mode'], string> = {
  standalone: '单机',
  active_standby: '主备',
  cluster: '集群',
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '名称 / 厂商 / 地址', width: '12rem' },
  {
    kind: 'select',
    id: 'protocol',
    label: '协议',
    allLabel: '全部协议',
    options: [
      { value: 'SDF', label: 'SDF' },
      { value: 'PKCS11', label: 'PKCS#11' },
    ],
  },
  {
    kind: 'select',
    id: 'status',
    label: '连接状态',
    allLabel: '全部状态',
    options: [
      { value: 'connected', label: '已连接' },
      { value: 'degraded', label: '降级' },
      { value: 'disconnected', label: '断开' },
    ],
  },
]

const deviceSchema = z.object({
  name: z.string().trim().min(1, '请输入设备名称').max(64),
  vendor: z.string().trim().min(1, '请输入厂商'),
  model: z.string().trim().min(1, '请输入型号'),
  protocol: z.enum(['SDF', 'PKCS11']),
  endpoint: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9.\-[\]:]+:\d{1,5}$/, '格式为 host:port'),
  slotId: z.string().trim().min(1, '请输入槽位'),
  poolSize: z.string().regex(/^\d+$/, '请输入整数').refine((value) => Number(value) >= 1 && Number(value) <= 64, '范围 1-64'),
  timeoutMs: z
    .string()
    .regex(/^\d+$/, '请输入整数')
    .refine((value) => Number(value) >= 500 && Number(value) <= 30000, '范围 500-30000'),
  retry: z.string().regex(/^\d+$/, '请输入整数').refine((value) => Number(value) <= 5, '范围 0-5'),
  sessionsMax: z
    .string()
    .regex(/^\d+$/, '请输入整数')
    .refine((value) => Number(value) >= 1 && Number(value) <= 4096, '范围 1-4096'),
  keysMax: z
    .string()
    .regex(/^\d+$/, '请输入整数')
    .refine((value) => Number(value) >= 1 && Number(value) <= 65536, '范围 1-65536'),
})

type DeviceFormValues = z.infer<typeof deviceSchema>

const EMPTY_FORM: DeviceFormValues = {
  name: '',
  vendor: '',
  model: '',
  protocol: 'SDF',
  endpoint: '',
  slotId: '1',
  poolSize: '8',
  timeoutMs: '3000',
  retry: '2',
  sessionsMax: '128',
  keysMax: '1024',
}

function toFormValues(device: CryptoDevice): DeviceFormValues {
  return {
    name: device.name,
    vendor: device.vendor,
    model: device.model,
    protocol: device.protocol,
    endpoint: device.endpoint,
    slotId: device.slotId,
    poolSize: String(device.pool.size),
    timeoutMs: String(device.pool.timeoutMs),
    retry: String(device.pool.retry),
    sessionsMax: String(device.quota.sessionsMax),
    keysMax: String(device.quota.keysMax),
  }
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

function StatusBadge({ status }: { status: CryptoDevice['status'] }) {
  const meta = STATUS_META[status]
  return (
    <Badge variant={meta.variant} className="font-normal">
      {meta.label}
    </Badge>
  )
}

function DeviceFormDialog({
  open,
  onOpenChange,
  editing,
  onSubmit,
  busy,
  serverError,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: CryptoDevice | null
  onSubmit: (values: DeviceFormValues) => void
  busy: boolean
  serverError: string | null
}) {
  const form = useForm<DeviceFormValues>({
    resolver: zodResolver(deviceSchema),
    defaultValues: editing ? toFormValues(editing) : EMPTY_FORM,
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl scrollbar-thin">
        <DialogHeader>
          <DialogTitle>{editing ? '编辑密码设备' : '注册密码设备'}</DialogTitle>
          <DialogDescription>
            密钥在设备内生成与使用，界面仅维护接入参数与配额。
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>设备名称</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="如 HSM-A 主设备" autoComplete="off" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="vendor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>厂商</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="厂商名称" autoComplete="off" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="model"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>型号</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="设备型号" autoComplete="off" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="protocol"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>接入协议</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="SDF">SDF（GM/T 0018）</SelectItem>
                        <SelectItem value="PKCS11">PKCS#11</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="endpoint"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>接入地址</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="10.20.30.11:9001" className="font-mono" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="slotId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>槽位</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="1" className="font-mono" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="poolSize"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>连接池大小</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="timeoutMs"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>超时（ms）</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="retry"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>重试次数</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sessionsMax"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>会话配额</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="keysMax"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>密钥配额</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="numeric" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {serverError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
                {serverError}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? '正在保存…' : editing ? '保存' : '注册'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

function DeviceDetail({ device }: { device: CryptoDevice }) {
  const sessionPercent = percent(device.quota.sessionsUsed, device.quota.sessionsMax)
  const keyPercent = percent(device.quota.keysUsed, device.quota.keysMax)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{device.name}</div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">
            {device.endpoint} · slot {device.slotId}
          </div>
        </div>
        <StatusBadge status={device.status} />
      </div>

      {device.health.message && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[12px]">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
          <span className="text-muted-foreground">{device.health.message}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border px-3 py-2">
          <div className="text-[11px] text-muted-foreground">心跳</div>
          <div className="text-[12px] tabular">{formatDateTime(device.health.lastHeartbeatAt)}</div>
        </div>
        <div className="rounded-lg border border-border px-3 py-2">
          <div className="text-[11px] text-muted-foreground">延迟</div>
          <div className="text-[12px] tabular">{device.health.latencyMs} ms</div>
        </div>
        <div className="rounded-lg border border-border px-3 py-2">
          <div className="text-[11px] text-muted-foreground">连续失败</div>
          <div className="text-[12px] tabular">{device.health.consecutiveFailures} 次</div>
        </div>
      </div>

      <Separator />

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>会话配额</span>
          <span className="tabular">
            {device.quota.sessionsUsed} / {device.quota.sessionsMax}
          </span>
        </div>
        <Progress value={sessionPercent} />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>密钥配额</span>
          <span className="tabular">
            {device.quota.keysUsed} / {device.quota.keysMax}
          </span>
        </div>
        <Progress value={keyPercent} />
      </div>

      <Separator />

      <div className="space-y-1.5">
        <div className="text-[11px] text-muted-foreground">集群节点 · {CLUSTER_LABEL[device.cluster.mode]}</div>
        {device.cluster.nodes.length === 0 ? (
          <div className="text-[12px] text-muted-foreground">单机接入，无集群节点。</div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            {device.cluster.nodes.map((node) => (
              <div
                key={node.id}
                className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="text-[12px]">{node.name}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground">{node.endpoint}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline" className="font-normal">
                    {node.role === 'active' ? '主' : '备'}
                  </Badge>
                  <StatusBadge status={node.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Separator />

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="text-[11px] text-muted-foreground">
          固件 <span className="font-mono text-foreground">{device.versions.firmware}</span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          驱动 <span className="font-mono text-foreground">{device.versions.driver}</span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          SDK <span className="font-mono text-foreground">{device.versions.sdk}</span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          连接池{' '}
          <span className="font-mono text-foreground">
            {device.pool.size} / {device.pool.timeoutMs}ms / 重试 {device.pool.retry}
          </span>
        </div>
      </div>
    </div>
  )
}

export function CryptoDevicesPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/crypto/devices', {
    keyword: '',
    protocol: '',
    status: '',
  })
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CryptoDevice | null>(null)
  const [detailId, setDetailId] = useState<number | null>(null)

  const allowed = can('crypto:device:view')
  const devices = useQuery({ queryKey: ['crypto', 'devices'], queryFn: api.crypto.devices.list, enabled: allowed })
  const detail = useQuery({
    queryKey: ['crypto', 'devices', detailId],
    queryFn: () => api.crypto.devices.get(detailId!),
    enabled: Boolean(detailId),
  })

  const save = useMutation({
    mutationFn: (values: DeviceFormValues) => {
      const payload = {
        name: values.name.trim(),
        vendor: values.vendor.trim(),
        model: values.model.trim(),
        protocol: values.protocol,
        endpoint: values.endpoint.trim(),
        slotId: values.slotId.trim(),
        poolSize: Number(values.poolSize),
        timeoutMs: Number(values.timeoutMs),
        retry: Number(values.retry),
        sessionsMax: Number(values.sessionsMax),
        keysMax: Number(values.keysMax),
      }
      return editing ? api.crypto.devices.update(editing.id, payload) : api.crypto.devices.create(payload)
    },
    onSuccess: (device) => {
      toast.success(editing ? '设备参数已更新' : '设备已注册', {
        description: editing ? device.name : '请执行连接测试确认可用性',
      })
      setFormOpen(false)
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'devices'] })
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const test = useMutation({
    mutationFn: (id: number) => api.crypto.devices.test(id),
    onSuccess: (result) => {
      if (result.reachable) toast.success('连接正常', { description: `${result.latencyMs} ms` })
      else toast.error('连接失败', { description: result.message })
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'devices'] })
      void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '测试失败'),
  })

  if (!allowed) return <ForbiddenState permission="crypto:device:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (devices.data ?? []).filter((device) => {
    if (filters.protocol && device.protocol !== filters.protocol) return false
    if (filters.status && device.status !== filters.status) return false
    if (keyword) {
      const haystack = `${device.name} ${device.vendor} ${device.model} ${device.endpoint}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const columns: ColumnDef<CryptoDevice>[] = [
    {
      id: 'name',
      header: '设备',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <Cpu className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{row.name}</span>
            {!row.enabled && (
              <Badge variant="outline" className="font-normal">
                已停用
              </Badge>
            )}
          </div>
          <div className="truncate text-[10px] text-muted-foreground">
            {row.vendor} · {row.model}
          </div>
        </div>
      ),
    },
    {
      id: 'protocol',
      header: '协议 / 地址',
      cell: (row) => (
        <div className="min-w-0">
          <div className="text-[12px]">{PROTOCOL_LABEL[row.protocol]}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">
            {row.endpoint} · slot {row.slotId}
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '连接状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} />
          <div className="text-[10px] text-muted-foreground tabular">
            {row.health.latencyMs} ms · 失败 {row.health.consecutiveFailures}
          </div>
        </div>
      ),
    },
    {
      id: 'cluster',
      header: '集群',
      className: 'w-[92px] whitespace-nowrap',
      cell: (row) => (
        <div className="text-[12px]">
          {CLUSTER_LABEL[row.cluster.mode]}
          <div className="text-[10px] text-muted-foreground tabular">
            {row.cluster.nodes.filter((node) => node.status === 'connected').length}/{row.cluster.nodes.length} 在线
          </div>
        </div>
      ),
    },
    {
      id: 'quota',
      header: '配额',
      className: 'w-[132px]',
      sortValue: (row) => percent(row.quota.sessionsUsed, row.quota.sessionsMax),
      cell: (row) => {
        const sessionPercent = percent(row.quota.sessionsUsed, row.quota.sessionsMax)
        const keyPercent = percent(row.quota.keysUsed, row.quota.keysMax)
        return (
          <div className="w-28 space-y-1">
            <div className="flex justify-between text-[10px] text-muted-foreground tabular">
              <span>会话</span>
              <span>
                {row.quota.sessionsUsed}/{row.quota.sessionsMax}
              </span>
            </div>
            <Progress value={sessionPercent} className={cn(sessionPercent >= 90 && '[&>div]:bg-warning')} />
            <div className="flex justify-between text-[10px] text-muted-foreground tabular">
              <span>密钥</span>
              <span>
                {row.quota.keysUsed}/{row.quota.keysMax}
              </span>
            </div>
            <Progress value={keyPercent} className={cn(keyPercent >= 90 && '[&>div]:bg-warning')} />
          </div>
        )
      },
    },
    {
      id: 'version',
      header: '版本 / 更新',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="font-mono text-[10px] leading-relaxed text-muted-foreground">
          <div>FW {row.versions.firmware}</div>
          <div>DRV {row.versions.driver}</div>
          <div className="font-sans">{formatDateTime(row.updatedAt)}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<CryptoDevice>[] = [
    {
      id: 'test',
      label: '测试连接',
      icon: PlugZap,
      inline: true,
      permission: 'crypto:device:test',
      disabled: () => (test.isPending ? '正在执行连接测试' : false),
      onSelect: (row) => test.mutate(row.id),
    },
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      permission: 'crypto:device:update',
      onSelect: (row) => {
        save.reset()
        setEditing(row)
        setFormOpen(true)
      },
    },
  ]

  const serverError = save.error ? describeError(save.error) : null

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          密码设备故障时读操作按策略降级、写操作快速失败；无厂商适配器时连接测试仅做 TCP 可达性探测。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={devices.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={devices.isPending}
        error={devices.isError ? devices.error : undefined}
        onRetry={() => void devices.refetch()}
        empty={{ title: '暂无密码设备', description: '注册 SDF 或 PKCS#11 设备后才能生成密钥。' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, protocol: filters.protocol, status: filters.status }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        onRowClick={(row) => setDetailId(row.id)}
        actions={actions}
        actionsWidth="w-28"
        footerNote={<span className="hidden sm:inline">· 点击行查看健康、集群与配额</span>}
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={devices.isFetching} onClick={() => void devices.refetch()}>
            <RefreshCw className={cn('size-3.5', devices.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button
            size="sm"
            onClick={() => {
              save.reset()
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <Plus className="size-3.5" />
            注册设备
          </Button>
        }
      />

      <DeviceFormDialog
        key={editing?.id ?? 'new'}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        editing={editing}
        onSubmit={(values) => save.mutate(values)}
        busy={save.isPending}
        serverError={serverError}
      />

      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>密码设备详情</DialogTitle>
          </DialogHeader>
          {detail.isPending && <div className="py-6 text-center text-[12px] text-muted-foreground">正在读取设备详情…</div>}
          {detail.isError && <div className="text-[12px] text-destructive">设备详情读取失败</div>}
          {detail.data && <DeviceDetail device={detail.data} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
