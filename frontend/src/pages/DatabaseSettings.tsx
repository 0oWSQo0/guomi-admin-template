import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, History, Pencil, PlugZap, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { DatabaseEngine, DatabaseInstance, DatabaseMigrations, DatabaseRole } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const ENGINE_META: Record<DatabaseEngine, { label: string; dialect: string; port: number }> = {
  mariadb: { label: 'MariaDB 11.4', dialect: 'mysql', port: 3306 },
  sqlite: { label: 'SQLite', dialect: 'sqlite', port: 0 },
  dameng: { label: '达梦 8', dialect: 'dm', port: 5236 },
  kingbase: { label: '金仓 V8', dialect: 'kingbase', port: 54321 },
  opengauss: { label: 'openGauss 5', dialect: 'opengauss', port: 5432 },
}

const ROLE_LABEL: Record<DatabaseRole, string> = {
  primary: '业务主库',
  audit: '独立审计库',
  standalone: '单机库',
}

const STATUS_META: Record<DatabaseInstance['status'], { label: string; variant: BadgeVariant }> = {
  connected: { label: '已连接', variant: 'success' },
  degraded: { label: '降级', variant: 'warning' },
  unavailable: { label: '不可用', variant: 'destructive' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '名称 / 地址 / 库名', width: '12rem' },
  {
    kind: 'select',
    id: 'engine',
    label: '数据库',
    allLabel: '全部类型',
    options: (Object.keys(ENGINE_META) as DatabaseEngine[]).map((engine) => ({
      value: engine,
      label: ENGINE_META[engine].label,
    })),
  },
  {
    kind: 'select',
    id: 'role',
    label: '角色',
    allLabel: '全部角色',
    options: (Object.keys(ROLE_LABEL) as DatabaseRole[]).map((role) => ({
      value: role,
      label: ROLE_LABEL[role],
    })),
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as DatabaseInstance['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
]

type DatabaseForm = {
  name: string
  engine: DatabaseEngine
  role: DatabaseRole
  host: string
  port: string
  database: string
  user: string
  password: string
  maxOpen: string
  maxIdle: string
  readonly: boolean
  encrypted: boolean
}

const EMPTY_FORM: DatabaseForm = {
  name: '',
  engine: 'mariadb',
  role: 'primary',
  host: '',
  port: '3306',
  database: '',
  user: '',
  password: '',
  maxOpen: '50',
  maxIdle: '10',
  readonly: false,
  encrypted: true,
}

function toForm(instance: DatabaseInstance): DatabaseForm {
  return {
    name: instance.name,
    engine: instance.engine,
    role: instance.role,
    host: instance.host,
    port: instance.port ? String(instance.port) : '',
    database: instance.database,
    user: instance.user,
    password: '',
    maxOpen: String(instance.pool.maxOpen),
    maxIdle: String(instance.pool.maxIdle),
    readonly: instance.readonly,
    encrypted: instance.encrypted,
  }
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

export function DatabaseSettingsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/database', {
    keyword: '',
    engine: '',
    role: '',
    status: '',
  })
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DatabaseInstance | null>(null)
  const [form, setForm] = useState<DatabaseForm>(EMPTY_FORM)
  const [deleting, setDeleting] = useState<DatabaseInstance | null>(null)
  const [migrationsId, setMigrationsId] = useState<number | null>(null)

  const allowed = can('system:database:view')
  const databases = useQuery({
    queryKey: ['system', 'databases'],
    queryFn: api.databases.list,
    enabled: allowed,
  })
  const migrations = useQuery<DatabaseMigrations>({
    queryKey: ['system', 'databases', migrationsId, 'migrations'],
    queryFn: () => api.databases.migrations(migrationsId!),
    enabled: Boolean(migrationsId),
    retry: false,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['system', 'databases'] })
  }

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        engine: form.engine,
        role: form.role,
        host: form.host.trim(),
        port: form.engine === 'sqlite' ? undefined : Number(form.port) || undefined,
        database: form.database.trim(),
        user: form.user.trim(),
        password: form.password || undefined,
        maxOpen: Number(form.maxOpen) || 20,
        maxIdle: Number(form.maxIdle) || 5,
        readonly: form.readonly,
        encrypted: form.encrypted,
      }
      return editing
        ? api.databases.update(editing.id, payload)
        : api.databases.create(payload)
    },
    onSuccess: (instance) => {
      toast.success(editing ? '数据库配置已更新' : '数据库已注册', {
        description: `${instance.name} · ${ENGINE_META[instance.engine].label}`,
      })
      setDialogOpen(false)
      setEditing(null)
      setForm(EMPTY_FORM)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const test = useMutation({
    mutationFn: (id: number) => api.databases.test(id),
    onSuccess: (result) => {
      if (result.reachable) toast.success('连接成功', { description: result.message || `${result.serverVersion} · ${result.charset}` })
      else toast.error('连接失败', { description: result.message })
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '测试失败'),
  })

  const remove = useMutation({
    mutationFn: (instance: DatabaseInstance) => api.databases.remove(instance.id),
    onSuccess: () => {
      toast.success('数据库实例已删除')
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '删除失败'),
  })

  if (!allowed) return <ForbiddenState permission="system:database:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (databases.data ?? []).filter((instance) => {
    if (filters.engine && instance.engine !== filters.engine) return false
    if (filters.role && instance.role !== filters.role) return false
    if (filters.status && instance.status !== filters.status) return false
    if (keyword) {
      const haystack =
        `${instance.name} ${instance.host} ${instance.database} ${instance.user}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const openCreate = () => {
    save.reset()
    setEditing(null)
    setForm(EMPTY_FORM)
    setDialogOpen(true)
  }

  const openEdit = (instance: DatabaseInstance) => {
    save.reset()
    setEditing(instance)
    setForm(toForm(instance))
    setDialogOpen(true)
  }

  const invalid =
    !form.name.trim() ||
    !form.host.trim() ||
    !form.database.trim() ||
    (form.engine !== 'sqlite' && (!form.port || !Number(form.port)))
  const serverError = save.error ? describeError(save.error) : null

  const columns: ColumnDef<DatabaseInstance>[] = [
    {
      id: 'name',
      header: '实例',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <Database className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{row.name}</span>
            {row.isDefault && (
              <Badge variant="secondary" className="font-normal">
                默认
              </Badge>
            )}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {ENGINE_META[row.engine].label} · {row.dialect}
          </div>
        </div>
      ),
    },
    {
      id: 'role',
      header: '角色',
      sortValue: (row) => row.role,
      cell: (row) => (
        <div>
          <div className="text-[12px]">{ROLE_LABEL[row.role]}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.readonly ? '只读' : '读写'}
            {row.encrypted ? ' · 加密连接' : ''}
          </div>
        </div>
      ),
    },
    {
      id: 'address',
      header: '连接',
      className: 'max-w-[200px]',
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-mono text-[11px]">
            {row.host}
            {row.port ? `:${row.port}` : ''}
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">
            {row.database} · {row.user}
          </div>
        </div>
      ),
    },
    {
      id: 'version',
      header: '版本 / 迁移',
      cell: (row) => (
        <div>
          <div className="text-[12px]">{row.version}</div>
          <div className="text-[10px] text-muted-foreground tabular">schema {row.schemaVersion}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => ['connected', 'degraded', 'unavailable'].indexOf(row.status),
      cell: (row) => (
        <div className="max-w-[220px] space-y-1">
          <Badge variant={STATUS_META[row.status].variant} className="font-normal">
            {STATUS_META[row.status].label}
          </Badge>
          {row.lastError && <div className="text-[10px] text-destructive">{row.lastError}</div>}
          <div className="text-[10px] text-muted-foreground tabular">
            {formatDateTime(row.lastCheckedAt)}
          </div>
        </div>
      ),
    },
    {
      id: 'pool',
      header: '连接池',
      cell: (row) => (
        <div className="font-mono text-[10px] leading-relaxed text-muted-foreground">
          <div>max {row.pool.maxOpen}</div>
          <div>idle {row.pool.maxIdle}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<DatabaseInstance>[] = [
    {
      id: 'test',
      label: '测试连接',
      icon: PlugZap,
      inline: true,
      permission: 'system:database:test',
      disabled: () => (test.isPending ? '正在测试' : false),
      onSelect: (row) => test.mutate(row.id),
    },
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      permission: 'system:database:update',
      onSelect: openEdit,
    },
    {
      id: 'migrations',
      label: '迁移版本',
      icon: History,
      permission: 'system:database:migration:read',
      onSelect: (row) => setMigrationsId(row.id),
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:database:delete',
      disabled: (row) => (row.isDefault ? '默认实例不可删除' : false),
      onSelect: (row) => setDeleting(row),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          SQLite 仅用于单机、边缘与演示场景；达梦、金仓与 openGauss 当前仅登记实例与方言，驱动未接入，连接测试仅做 TCP 探测。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={databases.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={databases.isPending}
        error={databases.isError ? databases.error : undefined}
        onRetry={() => void databases.refetch()}
        empty={{ title: '暂无数据库实例' }}
        filters={FILTERS}
        filterValues={{
          keyword: filters.keyword,
          engine: filters.engine,
          role: filters.role,
          status: filters.status,
        }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-28"
        toolbarLeading={
          <Button
            variant="outline"
            size="sm"
            disabled={databases.isFetching}
            onClick={() => void databases.refetch()}
          >
            <RefreshCw className={cn('size-3.5', databases.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-3.5" />
            注册数据库
          </Button>
        }
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) {
            setEditing(null)
            setForm(EMPTY_FORM)
          }
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑数据库配置' : '注册数据库'}</DialogTitle>
            <DialogDescription>连接参数与迁移版本用于多库兼容校验，敏感信息不写入日志。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="db-name" className="text-[11px] text-muted-foreground">
                名称
              </Label>
              <Input
                id="db-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="如 主业务库"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-engine" className="text-[11px] text-muted-foreground">
                数据库类型
              </Label>
              <Select
                value={form.engine}
                onValueChange={(value) =>
                  setForm({
                    ...form,
                    engine: value as DatabaseEngine,
                    port: value === 'sqlite' ? '' : String(ENGINE_META[value as DatabaseEngine].port),
                  })
                }
                disabled={Boolean(editing)}
              >
                <SelectTrigger id="db-engine" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ENGINE_META) as DatabaseEngine[]).map((engine) => (
                    <SelectItem key={engine} value={engine}>
                      {ENGINE_META[engine].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {['dameng', 'kingbase', 'opengauss'].includes(form.engine) && (
              <div className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] text-muted-foreground sm:col-span-2">
                该引擎当前仅登记实例与方言，驱动未接入；连接测试仅做 TCP 探测，迁移版本查询不可用。
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="db-role" className="text-[11px] text-muted-foreground">
                角色
              </Label>
              <Select
                value={form.role}
                onValueChange={(value) => setForm({ ...form, role: value as DatabaseRole })}
              >
                <SelectTrigger id="db-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ROLE_LABEL) as DatabaseRole[]).map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABEL[role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-host" className="text-[11px] text-muted-foreground">
                地址
              </Label>
              <Input
                id="db-host"
                className="font-mono"
                value={form.host}
                onChange={(event) => setForm({ ...form, host: event.target.value })}
                placeholder={form.engine === 'sqlite' ? 'file' : '10.20.30.31'}
              />
            </div>
            {form.engine !== 'sqlite' && (
              <div className="space-y-1.5">
                <Label htmlFor="db-port" className="text-[11px] text-muted-foreground">
                  端口
                </Label>
                <Input
                  id="db-port"
                  className="font-mono"
                  value={form.port}
                  onChange={(event) => setForm({ ...form, port: event.target.value })}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="db-database" className="text-[11px] text-muted-foreground">
                库名
              </Label>
              <Input
                id="db-database"
                className="font-mono"
                value={form.database}
                onChange={(event) => setForm({ ...form, database: event.target.value })}
                placeholder={form.engine === 'sqlite' ? 'data/gm.db' : 'guomi_admin'}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-user" className="text-[11px] text-muted-foreground">
                账号
              </Label>
              <Input
                id="db-user"
                className="font-mono"
                value={form.user}
                onChange={(event) => setForm({ ...form, user: event.target.value })}
                placeholder="gm_app"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-password" className="text-[11px] text-muted-foreground">
                密码（只写）
              </Label>
              <Input
                id="db-password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                placeholder={editing ? '留空不修改' : '数据库账号密码'}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-open" className="text-[11px] text-muted-foreground">
                最大连接
              </Label>
              <Input
                id="db-open"
                inputMode="numeric"
                value={form.maxOpen}
                onChange={(event) => setForm({ ...form, maxOpen: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-idle" className="text-[11px] text-muted-foreground">
                空闲连接
              </Label>
              <Input
                id="db-idle"
                inputMode="numeric"
                value={form.maxIdle}
                onChange={(event) => setForm({ ...form, maxIdle: event.target.value })}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
              <div className="text-[12px]">只读实例</div>
              <Switch
                checked={form.readonly}
                onCheckedChange={(checked) => setForm({ ...form, readonly: checked })}
                aria-label="只读实例"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
              <div className="text-[12px]">加密连接</div>
              <Switch
                checked={form.encrypted}
                onCheckedChange={(checked) => setForm({ ...form, encrypted: checked })}
                aria-label="加密连接"
              />
            </div>
          </div>

          {serverError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {serverError}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={invalid || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(migrationsId)} onOpenChange={(open) => !open && setMigrationsId(null)}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-lg scrollbar-thin">
          <DialogHeader>
            <DialogTitle>迁移版本</DialogTitle>
            <DialogDescription>
              schema {migrations.data?.schemaVersion || '—'} · current {migrations.data?.current || '—'}
            </DialogDescription>
          </DialogHeader>
          {migrations.isPending && <div className="py-6 text-center text-[12px] text-muted-foreground">正在读取迁移记录…</div>}
          {migrations.isError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {describeError(migrations.error) ?? '迁移版本读取失败'}
            </div>
          )}
          {migrations.data && (
            <div className="overflow-hidden rounded-lg border border-border">
              {migrations.data.applied.map((item) => (
                <div key={item.version} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] tabular">{item.version}</span>
                    <span className="text-[12px]">{item.name}</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground tabular">{formatDateTime(item.appliedAt)}</span>
                </div>
              ))}
              {migrations.data.applied.length === 0 && (
                <div className="px-3 py-6 text-center text-[12px] text-muted-foreground">暂无迁移记录</div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除数据库实例</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} 的登记信息将被删除，不会删除远端数据库；请先确认审计归档与业务已切换。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting)}
            >
              {remove.isPending ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
