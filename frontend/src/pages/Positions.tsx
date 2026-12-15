import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import type { Department, Position } from '@/lib/api/types'
import { usePermission } from '@/stores/auth'

type DeptOption = { id: number; label: string }

function buildDeptOptions(list: Department[]): DeptOption[] {
  const ids = new Set(list.map((item) => item.id))
  const children = new Map<number, Department[]>()
  for (const item of list) {
    const key = ids.has(item.parentId) ? item.parentId : 0
    const bucket = children.get(key) ?? []
    bucket.push(item)
    children.set(key, bucket)
  }
  for (const bucket of children.values()) bucket.sort((a, b) => a.sort - b.sort || a.id - b.id)
  const out: DeptOption[] = []
  const walk = (parentId: number, depth: number) => {
    for (const item of children.get(parentId) ?? []) {
      out.push({ id: item.id, label: `${'　'.repeat(depth)}${item.name}` })
      walk(item.id, depth + 1)
    }
  }
  walk(0, 0)
  for (const item of list) {
    if (!out.some((option) => option.id === item.id)) out.push({ id: item.id, label: item.name })
  }
  return out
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

type PositionFormState = { deptId: string; name: string; code: string; sort: string }

function PositionDialog({
  target,
  departments,
  busy,
  serverError,
  onOpenChange,
  onSubmit,
}: {
  target: Position | null
  departments: DeptOption[]
  busy: boolean
  serverError: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { deptId: number; name: string; code: string; sort: number }) => void
}) {
  const [values, setValues] = useState<PositionFormState>(() =>
    target
      ? {
          deptId: String(target.deptId ?? ''),
          name: target.name,
          code: target.code,
          sort: String(target.sort ?? 0),
        }
      : { deptId: '', name: '', code: '', sort: '10' },
  )
  const [errors, setErrors] = useState<Partial<Record<keyof PositionFormState, string>>>({})

  const submit = () => {
    const next: Partial<Record<keyof PositionFormState, string>> = {}
    if (!values.deptId) next.deptId = '请选择所属组织'
    if (!values.name.trim()) next.name = '请输入岗位名称'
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
      deptId: Number(values.deptId),
      name: values.name.trim(),
      code: values.code.trim(),
      sort: sortValue,
    })
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target ? '编辑岗位' : '新建岗位'}</DialogTitle>
          <DialogDescription>
            {target ? '可调整名称、所属组织与排序，岗位编码不可变更。' : '岗位编码创建后不可变更。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="所属组织" error={errors.deptId}>
            <Select
              value={values.deptId}
              onValueChange={(value) => setValues((prev) => ({ ...prev, deptId: value }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择所属组织" />
              </SelectTrigger>
              <SelectContent>
                {departments.map((dept) => (
                  <SelectItem key={dept.id} value={String(dept.id)}>
                    {dept.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="岗位名称" htmlFor="position-name" error={errors.name}>
            <Input
              id="position-name"
              value={values.name}
              placeholder="如 前端工程师"
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => setValues((prev) => ({ ...prev, name: event.target.value }))}
            />
          </Field>
          <Field
            label="岗位编码"
            htmlFor="position-code"
            error={errors.code}
            hint={target ? '编码由服务端保持' : '全局唯一'}
          >
            <Input
              id="position-code"
              value={values.code}
              readOnly={Boolean(target)}
              disabled={Boolean(target)}
              placeholder="如 FE_ENG"
              aria-invalid={Boolean(errors.code)}
              onChange={(event) => setValues((prev) => ({ ...prev, code: event.target.value }))}
            />
          </Field>
          <Field label="排序" htmlFor="position-sort" error={errors.sort} hint="数值越小越靠前">
            <Input
              id="position-sort"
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
            {busy ? '正在保存…' : target ? '保存修改' : '创建岗位'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PositionsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const allowed = can('system:position:list')

  const [dialogTarget, setDialogTarget] = useState<Position | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Position | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const positionsQuery = useQuery({
    queryKey: ['positions'],
    queryFn: api.positions.list,
    enabled: allowed,
  })

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: api.departments.list,
    enabled: can('system:dept:list'),
    retry: false,
    staleTime: 60_000,
  })

  const deptOptions = useMemo(() => buildDeptOptions(departmentsQuery.data ?? []), [departmentsQuery.data])
  const positions = positionsQuery.data ?? []
  const deptName = (id: number) => deptOptions.find((item) => item.id === id)?.label.trim() ?? '—'

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['positions'] })
  }

  const createMutation = useMutation({
    mutationFn: (values: { deptId: number; name: string; code: string; sort: number }) =>
      api.positions.create(values),
    onSuccess: (position) => {
      toast.success('岗位已创建', { description: `${position.name}（${position.code}）` })
      setDialogOpen(false)
      setDialogError(null)
      invalidate()
    },
    onError: (error: Error) => {
      setDialogError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const updateMutation = useMutation({
    mutationFn: (values: { deptId: number; name: string; code: string; sort: number }) => {
      if (!dialogTarget) throw new Error('缺少待编辑岗位')
      return api.positions.update(dialogTarget.id, {
        deptId: values.deptId,
        name: values.name,
        sort: values.sort,
      })
    },
    onSuccess: () => {
      toast.success('岗位已更新')
      setDialogOpen(false)
      setDialogTarget(null)
      setDialogError(null)
      invalidate()
    },
    onError: (error: Error) => {
      setDialogError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.positions.remove(id),
    onSuccess: () => {
      toast.success('岗位已删除')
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
    return <ForbiddenState permission="system:position:list" />
  }

  if (positionsQuery.error instanceof ApiError && positionsQuery.error.isPermissionDenied) {
    return <ForbiddenState permission="system:position:list" />
  }

  const openCreate = () => {
    setDialogTarget(null)
    setDialogError(null)
    setDialogOpen(true)
  }

  const createButton = (
    <Button size="sm" onClick={openCreate}>
      <Plus className="size-3.5" />
      新建岗位
    </Button>
  )

  const columns: ColumnDef<Position>[] = [
    {
      id: 'name',
      header: '岗位名称',
      sortValue: (row) => row.name,
      className: 'min-w-[180px] text-[13px] font-medium',
      cell: (row) => row.name,
    },
    {
      id: 'code',
      header: '编码',
      sortValue: (row) => row.code,
      className: 'min-w-[120px] font-mono text-[11px] text-muted-foreground',
      cell: (row) => row.code,
    },
    {
      id: 'dept',
      header: '所属组织',
      className: 'min-w-[180px] text-[12px] text-muted-foreground',
      cell: (row) => deptName(row.deptId),
    },
    {
      id: 'sort',
      header: '排序',
      sortValue: (row) => row.sort,
      align: 'right',
      width: '80px',
      className: 'tabular text-[11px] text-muted-foreground',
      cell: (row) => row.sort,
    },
    {
      id: 'status',
      header: '状态',
      width: '100px',
      cell: (row) => (
        <Badge variant={row.status === 'active' ? 'success' : 'destructive'}>
          {row.status === 'active' ? '启用' : '停用'}
        </Badge>
      ),
    },
  ]

  const actions: RowAction<Position>[] = [
    {
      id: 'edit',
      label: '编辑岗位',
      icon: Pencil,
      permission: 'system:position:update',
      onSelect: (row) => {
        setDialogError(null)
        setDialogTarget(row)
        setDialogOpen(true)
      },
    },
    {
      id: 'delete',
      label: '删除岗位',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:position:delete',
      onSelect: (row) => {
        setDeleteError(null)
        setDeleteTarget(row)
      },
    },
  ]

  const canCreate = can('system:position:create')

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        rows={positionsQuery.data ? positions : undefined}
        rowKey={(row) => row.id}
        loading={positionsQuery.isPending}
        error={positionsQuery.isError ? positionsQuery.error : undefined}
        onRetry={() => void positionsQuery.refetch()}
        empty={{
          title: '暂无岗位',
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
                    新建岗位
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>需要权限 system:position:create</TooltipContent>
            </Tooltip>
          )
        }
      />

      {dialogOpen && (
        <PositionDialog
          target={dialogTarget}
          departments={deptOptions}
          busy={createMutation.isPending || updateMutation.isPending}
          serverError={dialogError}
          onOpenChange={(open) => {
            setDialogOpen(open)
            if (!open) {
              setDialogTarget(null)
              setDialogError(null)
            }
          }}
          onSubmit={(values) => {
            setDialogError(null)
            if (dialogTarget) updateMutation.mutate(values)
            else createMutation.mutate(values)
          }}
        />
      )}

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
            <AlertDialogTitle>确认删除岗位？</AlertDialogTitle>
            <AlertDialogDescription>
              即将删除「{deleteTarget?.name}」（{deleteTarget?.code}）。删除后已绑定该岗位的账号将失去岗位归属，
              相关数据范围随之收敛。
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
