import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type RowAction } from '@/components/data-table'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { Department } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type DeptRow = { dept: Department; depth: number; hasChildren: boolean }

function groupByParent(list: Department[]) {
  const ids = new Set(list.map((item) => item.id))
  const children = new Map<number, Department[]>()
  for (const item of list) {
    const key = ids.has(item.parentId) ? item.parentId : 0
    const bucket = children.get(key) ?? []
    bucket.push(item)
    children.set(key, bucket)
  }
  for (const bucket of children.values()) bucket.sort((a, b) => a.sort - b.sort || a.id - b.id)
  return children
}

function buildRows(list: Department[], collapsed: Set<number>): DeptRow[] {
  const children = groupByParent(list)
  const out: DeptRow[] = []
  const walk = (parentId: number, depth: number) => {
    for (const dept of children.get(parentId) ?? []) {
      const kids = children.get(dept.id) ?? []
      out.push({ dept, depth, hasChildren: kids.length > 0 })
      if (kids.length > 0 && !collapsed.has(dept.id)) walk(dept.id, depth + 1)
    }
  }
  walk(0, 0)
  for (const dept of list) {
    if (!out.some((row) => row.dept.id === dept.id)) {
      out.push({ dept, depth: 0, hasChildren: false })
    }
  }
  return out
}

function collectDescendants(list: Department[], id: number) {
  const result = new Set<number>()
  const walk = (parentId: number) => {
    for (const item of list) {
      if (item.parentId === parentId && !result.has(item.id)) {
        result.add(item.id)
        walk(item.id)
      }
    }
  }
  walk(id)
  return result
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return undefined
  const details = error.details
  if (details && typeof details === 'object') {
    const fields = Object.entries(error.fieldErrors)
    if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
    if (error.reason) return error.reason
  }
  return undefined
}

type DeptFormState = {
  parentId: string
  name: string
  code: string
  leader: string
  sort: string
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string
  htmlFor?: string
  error?: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <div className="text-[11px] text-destructive">{error}</div>
      ) : (
        hint && <div className="text-[11px] leading-relaxed text-muted-foreground">{hint}</div>
      )}
    </div>
  )
}

function DepartmentDialog({
  target,
  parentId,
  departments,
  busy,
  serverError,
  onOpenChange,
  onSubmit,
}: {
  target: Department | null
  parentId: number | null
  departments: Department[]
  busy: boolean
  serverError: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { parentId: number; name: string; code: string; leader: string; sort: number }) => void
}) {
  const [values, setValues] = useState<DeptFormState>({
    parentId: '0',
    name: '',
    code: '',
    leader: '',
    sort: '10',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof DeptFormState, string>>>({})

  useEffect(() => {
    if (parentId === null && !target) return
    setErrors({})
    setValues(
      target
        ? {
            parentId: String(target.parentId || 0),
            name: target.name,
            code: target.code,
            leader: target.leader ?? '',
            sort: String(target.sort ?? 0),
          }
        : {
            parentId: String(parentId ?? 0),
            name: '',
            code: '',
            leader: '',
            sort: '10',
          },
    )
  }, [target, parentId])

  const allRows = useMemo(() => buildRows(departments, new Set<number>()), [departments])
  const blocked = useMemo(() => {
    if (!target) return new Set<number>()
    const set = collectDescendants(departments, target.id)
    set.add(target.id)
    return set
  }, [departments, target])

  const submit = () => {
    const next: Partial<Record<keyof DeptFormState, string>> = {}
    if (!values.name.trim()) next.name = '请输入组织名称'
    if (!target && !/^[A-Za-z0-9_-]{2,32}$/.test(values.code.trim())) {
      next.code = '2-32 位，仅允许字母、数字、下划线与短横线'
    }
    const sortValue = Number(values.sort)
    if (!Number.isInteger(sortValue) || sortValue < 0 || sortValue > 9999) {
      next.sort = '排序需为 0-9999 的整数'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onSubmit({
      parentId: Number(values.parentId),
      name: values.name.trim(),
      code: values.code.trim(),
      leader: values.leader.trim(),
      sort: sortValue,
    })
  }

  return (
    <Dialog open={parentId !== null || Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target ? '编辑组织' : '新建组织'}</DialogTitle>
          <DialogDescription>
            {target ? '保存仅提交名称、负责人与排序，组织编码不可变更。' : '组织编码创建后不可变更。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="上级组织" hint={target ? '编辑不会变更上级组织' : undefined}>
            <Select
              value={values.parentId}
              onValueChange={(value) => setValues((prev) => ({ ...prev, parentId: value }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择上级组织" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">（根组织）</SelectItem>
                {allRows
                  .filter((row) => !blocked.has(row.dept.id))
                  .map((row) => (
                    <SelectItem key={row.dept.id} value={String(row.dept.id)}>
                      {`${'　'.repeat(row.depth)}${row.dept.name}`}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="组织名称" htmlFor="dept-name" error={errors.name}>
            <Input
              id="dept-name"
              value={values.name}
              placeholder="如 平台研发中心"
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => setValues((prev) => ({ ...prev, name: event.target.value }))}
            />
          </Field>
          <Field
            label="组织编码"
            htmlFor="dept-code"
            error={errors.code}
            hint={target ? '编码由服务端保持' : '全局唯一'}
          >
            <Input
              id="dept-code"
              value={values.code}
              readOnly={Boolean(target)}
              disabled={Boolean(target)}
              className={cn(target && 'bg-muted/50')}
              placeholder="如 RD-FE"
              aria-invalid={Boolean(errors.code)}
              onChange={(event) => setValues((prev) => ({ ...prev, code: event.target.value }))}
            />
          </Field>
          <Field label="负责人" htmlFor="dept-leader">
            <Input
              id="dept-leader"
              value={values.leader}
              placeholder="负责人姓名"
              onChange={(event) => setValues((prev) => ({ ...prev, leader: event.target.value }))}
            />
          </Field>
          <Field label="排序" htmlFor="dept-sort" error={errors.sort} hint="数值越小越靠前">
            <Input
              id="dept-sort"
              inputMode="numeric"
              value={values.sort}
              aria-invalid={Boolean(errors.sort)}
              onChange={(event) => setValues((prev) => ({ ...prev, sort: event.target.value }))}
            />
          </Field>
        </div>

        {serverError && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[12px] text-destructive">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
            <span className="break-all">{serverError}</span>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            取消
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? '正在保存…' : target ? '保存修改' : '创建组织'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DepartmentsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const allowed = can('system:dept:list')

  const [collapsed, setCollapsed] = useState<number[]>([])
  const [dialogTarget, setDialogTarget] = useState<Department | null>(null)
  const [dialogParentId, setDialogParentId] = useState<number | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: api.departments.list,
    enabled: allowed,
  })

  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data])
  const rows = useMemo(() => buildRows(departments, new Set(collapsed)), [departments, collapsed])
  const childCount = (id: number) => departments.filter((item) => item.parentId === id).length

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['departments'] })
  }

  const createMutation = useMutation({
    mutationFn: (values: { parentId: number; name: string; code: string; leader: string; sort: number }) =>
      api.departments.create(values),
    onSuccess: (dept) => {
      toast.success('组织已创建', { description: `${dept.name}（${dept.code}）` })
      setCollapsed((prev) => prev.filter((id) => id !== dept.parentId))
      setDialogParentId(null)
      setDialogTarget(null)
      setDialogError(null)
      invalidate()
    },
    onError: (error: Error) => {
      setDialogError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const updateMutation = useMutation({
    mutationFn: (values: { parentId: number; name: string; code: string; leader: string; sort: number }) => {
      if (!dialogTarget) throw new Error('缺少待编辑组织')
      return api.departments.update(dialogTarget.id, {
        name: values.name,
        leader: values.leader,
        sort: values.sort,
      })
    },
    onSuccess: () => {
      toast.success('组织已更新', { description: '编码未变更（后端 PUT 仅接收名称、负责人与排序）' })
      setDialogTarget(null)
      setDialogParentId(null)
      setDialogError(null)
      invalidate()
    },
    onError: (error: Error) => {
      setDialogError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.departments.remove(id),
    onSuccess: () => {
      toast.success('组织已删除')
      setDeleteTarget(null)
      setDeleteError(null)
      invalidate()
    },
    onError: (error: Error) => {
      setDeleteError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  if (!allowed) {
    return <ForbiddenState permission="system:dept:list" />
  }

  if (departmentsQuery.error instanceof ApiError && departmentsQuery.error.isPermissionDenied) {
    return <ForbiddenState permission="system:dept:list" />
  }

  const canCreate = can('system:dept:create')

  const openCreateRoot = () => {
    setDialogTarget(null)
    setDialogError(null)
    setDialogParentId(0)
  }

  const createButton = (
    <Button size="sm" onClick={openCreateRoot}>
      <Plus className="size-3.5" />
      新建组织
    </Button>
  )

  const columns: ColumnDef<DeptRow>[] = [
    {
      id: 'name',
      header: '组织名称',
      className: 'min-w-[260px]',
      cell: ({ dept, depth, hasChildren }) => {
        const isCollapsed = collapsed.includes(dept.id)
        return (
          <div className="flex items-center gap-1" style={{ paddingLeft: depth * 18 }}>
            {hasChildren ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-5 shrink-0"
                aria-label={isCollapsed ? '展开下级' : '收起下级'}
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsed((prev) =>
                    prev.includes(dept.id) ? prev.filter((id) => id !== dept.id) : [...prev, dept.id],
                  )
                }
              >
                <ChevronRight
                  className={cn('size-3.5 transition-transform duration-200', !isCollapsed && 'rotate-90')}
                />
              </Button>
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <span className="truncate text-[13px] font-medium">{dept.name}</span>
            {hasChildren && (
              <span className="ml-1 shrink-0 text-[10px] text-muted-foreground">
                {childCount(dept.id)} 个子级
              </span>
            )}
          </div>
        )
      },
    },
    {
      id: 'code',
      header: '编码',
      className: 'font-mono text-[11px] text-muted-foreground',
      cell: (row) => row.dept.code,
    },
    {
      id: 'leader',
      header: '负责人',
      width: '120px',
      className: 'text-[12px] text-muted-foreground',
      cell: (row) => row.dept.leader || '—',
    },
    {
      id: 'sort',
      header: '排序',
      align: 'right',
      width: '80px',
      className: 'tabular text-[11px] text-muted-foreground',
      cell: (row) => row.dept.sort,
    },
    {
      id: 'status',
      header: '状态',
      width: '100px',
      cell: (row) => (
        <Badge variant={row.dept.status === 'active' ? 'success' : 'destructive'}>
          {row.dept.status === 'active' ? '启用' : '停用'}
        </Badge>
      ),
    },
  ]

  const actions: RowAction<DeptRow>[] = [
    {
      id: 'create-child',
      label: '新增子级',
      icon: Plus,
      permission: 'system:dept:create',
      onSelect: ({ dept }) => {
        setDialogTarget(null)
        setDialogError(null)
        setDialogParentId(dept.id)
      },
    },
    {
      id: 'edit',
      label: '编辑组织',
      icon: Pencil,
      permission: 'system:dept:update',
      onSelect: ({ dept }) => {
        setDialogParentId(null)
        setDialogError(null)
        setDialogTarget(dept)
      },
    },
    {
      id: 'delete',
      label: '删除组织',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:dept:delete',
      onSelect: ({ dept }) => {
        setDeleteError(null)
        setDeleteTarget(dept)
      },
    },
  ]

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        rows={departmentsQuery.data ? rows : undefined}
        rowKey={(row) => row.dept.id}
        loading={departmentsQuery.isPending}
        error={departmentsQuery.isError ? departmentsQuery.error : undefined}
        onRetry={() => void departmentsQuery.refetch()}
        empty={{
          title: '暂无组织',
          action: canCreate ? createButton : undefined,
        }}
        actions={actions}
        actionsWidth="w-12"
        toolbar={
          canCreate ? (
            createButton
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>
                  <Button size="sm" disabled>
                    <Plus className="size-3.5" />
                    新建组织
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>需要权限 system:dept:create</TooltipContent>
            </Tooltip>
          )
        }
      />

      <DepartmentDialog
        target={dialogTarget}
        parentId={dialogParentId}
        departments={departments}
        busy={createMutation.isPending || updateMutation.isPending}
        serverError={dialogError}
        onOpenChange={(open) => {
          if (!open) {
            setDialogTarget(null)
            setDialogParentId(null)
            setDialogError(null)
          }
        }}
        onSubmit={(values) => {
          setDialogError(null)
          if (dialogTarget) updateMutation.mutate(values)
          else createMutation.mutate(values)
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除组织？</AlertDialogTitle>
            <AlertDialogDescription>
              即将删除「{deleteTarget?.name}」（{deleteTarget?.code}）。删除后该组织下的账号将失去组织归属，
              相关权限同步收敛；存在下级组织时服务端会返回 409 并拒绝删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[12px] break-all text-destructive">
              {deleteError}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
              }}
            >
              {deleteMutation.isPending ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
