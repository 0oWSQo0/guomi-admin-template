import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import {
  DataTable,
  type ColumnDef,
  type FilterDef,
  type RowAction,
  type SortState,
} from '@/components/data-table'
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { RoleInput, RoleView } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const CODE_PATTERN = /^[a-z][a-z0-9_]{2,31}$/

type StatusVariant = 'success' | 'warning' | 'outline'

const STATUS_META: Record<string, { label: string; variant: StatusVariant }> = {
  active: { label: '启用', variant: 'success' },
  locked: { label: '锁定', variant: 'warning' },
  disabled: { label: '停用', variant: 'outline' },
}

function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: status || '未知', variant: 'outline' as StatusVariant }
}

function reportError(error: unknown) {
  if (error instanceof ApiError) {
    toast.error(error.message)
    return
  }
  toast.error(error instanceof Error ? error.message : '操作失败，请稍后重试')
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '角色名称或编码', width: '11rem' },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: Object.entries(STATUS_META).map(([value, meta]) => ({ value, label: meta.label })),
  },
]

type RoleForm = {
  code: string
  name: string
  description: string
  parentId: number
}

const EMPTY_FORM: RoleForm = { code: '', name: '', description: '', parentId: 0 }

export function RolesPage() {
  const can = usePermission()
  const allowed = can('system:role:list')
  const canCreate = can('system:role:create')
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/roles', {
    keyword: '',
    status: '',
    page: 1,
    pageSize: 10,
  })

  const rolesQuery = useQuery({
    queryKey: ['roles', 'list'],
    queryFn: api.roles.list,
    enabled: allowed,
  })

  const [dialog, setDialog] = useState<{ mode: 'create' | 'edit'; role?: RoleView } | null>(null)
  const [form, setForm] = useState<RoleForm>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<RoleView | null>(null)
  const [sort, setSort] = useState<SortState | null>(null)

  const invalidateRoles = () => void queryClient.invalidateQueries({ queryKey: ['roles'] })

  const createRole = useMutation({
    mutationFn: (input: RoleInput) => api.roles.create(input),
    onSuccess: () => {
      invalidateRoles()
      setDialog(null)
      toast.success('角色已创建')
    },
    onError: reportError,
  })

  const updateRole = useMutation({
    mutationFn: (payload: { id: number; input: RoleInput }) => api.roles.update(payload.id, payload.input),
    onSuccess: () => {
      invalidateRoles()
      setDialog(null)
      toast.success('角色已更新')
    },
    onError: reportError,
  })

  const deleteRole = useMutation({
    mutationFn: (id: number) => api.roles.remove(id),
    onSuccess: () => {
      invalidateRoles()
      setDeleting(null)
      toast.success('角色已删除')
    },
    onError: reportError,
  })

  const roles = rolesQuery.data ?? []
  const builtinCount = roles.filter((role) => role.builtin).length
  const customCount = roles.length - builtinCount

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setFormError(null)
    setDialog({ mode: 'create' })
  }

  const openEdit = (role: RoleView) => {
    setForm({
      code: role.code,
      name: role.name,
      description: role.description ?? '',
      parentId: role.parentId ?? 0,
    })
    setFormError(null)
    setDialog({ mode: 'edit', role })
  }

  const parentOptions = roles.filter((role) => role.id !== dialog?.role?.id)

  const submitting = createRole.isPending || updateRole.isPending

  const submit = () => {
    const name = form.name.trim()
    const code = form.code.trim()
    if (!name) {
      setFormError('请填写角色名称')
      return
    }
    if (dialog?.mode === 'create' && !CODE_PATTERN.test(code)) {
      setFormError('角色编码需为 3-32 位：以小写字母开头，仅含小写字母、数字与下划线')
      return
    }
    setFormError(null)
    const input: RoleInput = {
      name,
      description: form.description.trim(),
      parentId: form.parentId,
    }
    if (dialog?.mode === 'edit' && dialog.role) {
      updateRole.mutate({ id: dialog.role.id, input })
      return
    }
    createRole.mutate({ ...input, code })
  }

  const keyword = filters.keyword.trim().toLowerCase()
  const filtering = Boolean(keyword || filters.status)
  const filtered = roles.filter((role) => {
    if (filters.status && role.status !== filters.status) return false
    if (!keyword) return true
    return role.name.toLowerCase().includes(keyword) || role.code.toLowerCase().includes(keyword)
  })

  const page = Math.max(1, Number(filters.page) || 1)
  const pageSize = Number(filters.pageSize) || 10

  const parentName = (id: number) => roles.find((role) => role.id === id)?.name ?? `#${id}`

  const columns: ColumnDef<RoleView>[] = [
    {
      id: 'name',
      header: '角色',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{row.name}</span>
            <Badge variant={row.builtin ? 'warning' : 'outline'} className="font-normal">
              {row.builtin ? '内置' : '自定义'}
            </Badge>
          </div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.code}</div>
        </div>
      ),
    },
    {
      id: 'description',
      header: '描述',
      className: 'max-w-[220px]',
      cell: (row) => (
        <span className="block max-w-[220px] truncate text-[11px] text-muted-foreground">
          {row.description || '—'}
        </span>
      ),
    },
    {
      id: 'userCount',
      header: '用户',
      align: 'right',
      sortValue: (row) => row.userCount,
      className: 'tabular',
      cell: (row) => row.userCount,
    },
    {
      id: 'permissionCount',
      header: '权限点',
      align: 'right',
      sortValue: (row) => row.permissions?.length ?? 0,
      className: 'tabular',
      cell: (row) => row.permissions?.length ?? 0,
    },
    {
      id: 'parentId',
      header: '上级角色',
      sortValue: (row) => row.parentId,
      cell: (row) => (row.parentId > 0 ? parentName(row.parentId) : '—'),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const status = statusMeta(row.status)
        return (
          <Badge variant={status.variant} className="font-normal">
            {status.label}
          </Badge>
        )
      },
    },
  ]

  const actions: RowAction<RoleView>[] = [
    {
      id: 'grant',
      label: '配置权限',
      icon: ShieldCheck,
      inline: true,
      permission: 'system:role:list',
      onSelect: (row) => navigate(`/system/roles/${row.id}`),
    },
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      permission: 'system:role:update',
      onSelect: openEdit,
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:role:delete',
      disabled: (row) => (row.builtin ? '内置角色不可删除' : false),
      onSelect: (row) => setDeleting(row),
    },
  ]

  const sorted = [...filtered]
  if (sort) {
    const column = columns.find((item) => item.id === sort.columnId)
    if (column?.sortValue) {
      const factor = sort.direction === 'asc' ? 1 : -1
      sorted.sort((a, b) => {
        const left = column.sortValue!(a)
        const right = column.sortValue!(b)
        if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor
        return String(left).localeCompare(String(right), 'zh-CN') * factor
      })
    }
  }
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize)

  const stats = [
    { label: '角色总数', value: rolesQuery.data ? String(roles.length) : '—' },
    { label: '内置', value: rolesQuery.data ? String(builtinCount) : '—' },
    { label: '自定义', value: rolesQuery.data ? String(customCount) : '—' },
  ]

  if (!allowed) return <ForbiddenState permission="system:role:list" />

  const createButton = (
    <Button size="sm" disabled={!canCreate} onClick={openCreate}>
      <Plus className="size-3.5" />
      新建角色
    </Button>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-muted-foreground">
        {stats.map((item) => (
          <span key={item.label}>
            {item.label} <span className="font-medium text-foreground tabular">{item.value}</span>
          </span>
        ))}
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-info" />
        <span className="text-muted-foreground">
          三员角色 <span className="font-mono">sys_admin</span> /{' '}
          <span className="font-mono">sec_admin</span> / <span className="font-mono">aud_admin</span>{' '}
          互斥，同一账号仅可授予其一，服务端强制校验（SOD_VIOLATION）。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={rolesQuery.data ? pageRows : undefined}
        rowKey={(row) => row.id}
        loading={rolesQuery.isPending}
        error={rolesQuery.isError ? rolesQuery.error : undefined}
        onRetry={() => void rolesQuery.refetch()}
        empty={{ title: filtering ? '没有匹配的角色' : '暂无角色' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, status: filters.status }}
        onFilterChange={(id, value) => setFilter({ [id]: value, page: 1 })}
        onFilterReset={resetFilters}
        onSortChange={setSort}
        actions={actions}
        actionsWidth="w-32"
        pagination={{
          page,
          pageSize,
          total: filtered.length,
          onPageChange: (next) => setFilter({ page: next }),
          onPageSizeChange: (size) => setFilter({ pageSize: size, page: 1 }),
        }}
        footerNote={
          <span className="hidden sm:inline">
            · 变更写入审计链（SYS_ROLE_CREATED / UPDATED / DELETED / GRANTED）
          </span>
        }
        toolbarLeading={
          <Button
            variant="outline"
            size="sm"
            disabled={rolesQuery.isFetching}
            onClick={() => void rolesQuery.refetch()}
          >
            <RefreshCw className={cn('size-3.5', rolesQuery.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          canCreate ? (
            createButton
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>{createButton}</span>
              </TooltipTrigger>
              <TooltipContent>需要 system:role:create 权限</TooltipContent>
            </Tooltip>
          )
        }
      />

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{dialog?.mode === 'edit' ? '编辑角色' : '新建角色'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="role-code">角色编码</Label>
              {dialog?.mode === 'edit' ? (
                <div className="flex h-9 items-center rounded-md border border-border bg-muted/50 px-3 font-mono text-[12px] text-muted-foreground">
                  {form.code}
                </div>
              ) : (
                <Input
                  id="role-code"
                  autoComplete="off"
                  placeholder="例如 ops_viewer"
                  value={form.code}
                  onChange={(event) => setForm({ ...form, code: event.target.value })}
                  aria-invalid={Boolean(formError)}
                />
              )}
              <div className="text-[10px] text-muted-foreground">
                3-32 位，以小写字母开头，仅含小写字母、数字与下划线
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role-name">角色名称</Label>
              <Input
                id="role-name"
                autoComplete="off"
                placeholder="例如 运维只读"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                aria-invalid={Boolean(formError)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role-description">描述</Label>
              <Textarea
                id="role-description"
                rows={3}
                placeholder="说明该角色的职责边界"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label>上级角色</Label>
              <Select
                value={String(form.parentId)}
                onValueChange={(value) => setForm({ ...form, parentId: Number(value) })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择上级角色" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">无（顶级角色）</SelectItem>
                  {parentOptions.map((role) => (
                    <SelectItem key={role.id} value={String(role.id)}>
                      {role.name} · {role.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {formError && <div className="text-[11px] text-destructive">{formError}</div>}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDialog(null)}>
              取消
            </Button>
            <Button size="sm" disabled={submitting} onClick={submit}>
              {submitting ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除角色「{deleting?.name ?? ''}」？</AlertDialogTitle>
            <AlertDialogDescription>
              该角色的权限与菜单授权将一并解除，已分配账号会立即失去对应权限；内置角色不允许删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteRole.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (deleting) deleteRole.mutate(deleting.id)
              }}
            >
              {deleteRole.isPending ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
