import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  KeyRound,
  ListTree,
  LockKeyhole,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, PageHeader } from '@/components/common/states'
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
import { Card, CardContent } from '@/components/ui/card'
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
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { RoleInput, RoleView } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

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

type RoleForm = {
  code: string
  name: string
  description: string
  parentId: number
}

const EMPTY_FORM: RoleForm = { code: '', name: '', description: '', parentId: 0 }

function SummaryCard({
  label,
  value,
  hint,
  icon: Icon,
  index,
}: {
  label: string
  value: ReactNode
  hint: string
  icon: React.ComponentType<{ className?: string }>
  index: number
}) {
  return (
    <Card
      className="animate-rise stagger gap-3 py-4 transition-shadow hover:shadow-md"
      style={{ '--stagger-index': index } as CSSProperties}
    >
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] tracking-wide text-muted-foreground">{label}</span>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="text-2xl font-semibold tracking-tight tabular">{value}</div>
        <div className="text-[11px] text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  )
}

/** 无权限时禁用按钮并给出原因提示（禁用按钮不派发事件，用 span 承载悬浮） */
function Guarded({ hint, children }: { hint?: string; children: ReactNode }) {
  if (!hint) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{children}</span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  )
}

export function RolesPage() {
  const can = usePermission()
  const allowed = can('system:role:list')
  const canCreate = can('system:role:create')
  const canUpdate = can('system:role:update')
  const canDelete = can('system:role:delete')
  const queryClient = useQueryClient()

  const rolesQuery = useQuery({
    queryKey: ['roles', 'list'],
    queryFn: api.roles.list,
    enabled: allowed,
  })

  const [dialog, setDialog] = useState<{ mode: 'create' | 'edit'; role?: RoleView } | null>(null)
  const [form, setForm] = useState<RoleForm>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<RoleView | null>(null)

  const invalidateRoles = () => void queryClient.invalidateQueries({ queryKey: ['roles'] })

  const createRole = useMutation({
    mutationFn: (input: RoleInput) => api.roles.create(input),
    onSuccess: () => {
      invalidateRoles()
      setDialog(null)
      toast.success('角色已创建', { description: '可在详情页继续配置权限点与菜单授权' })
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
      toast.success('角色已删除', { description: '相关授权关系已解除' })
    },
    onError: reportError,
  })

  const roles = rolesQuery.data ?? []
  const total = roles.length
  const builtinCount = roles.filter((role) => role.builtin).length
  const customCount = total - builtinCount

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

  if (!allowed) return <ForbiddenState permission="system:role:list" />

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="身份与权限 · AUTHZ-01"
        title="角色管理"
        description="三级 RBAC：角色同时承载菜单、按钮与接口权限；支持角色继承（子角色继承上级角色的授权，并追加自身权限）；内置角色不可删除。"
        actions={
          <Guarded hint={canCreate ? undefined : '缺少 system:role:create 权限，无法创建角色'}>
            <Button size="sm" disabled={!canCreate} onClick={openCreate}>
              <Plus className="size-3.5" />
              新建角色
            </Button>
          </Guarded>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          index={0}
          label="角色总数"
          icon={ShieldCheck}
          value={rolesQuery.isPending ? '—' : total}
          hint="含内置角色与自定义角色"
        />
        <SummaryCard
          index={1}
          label="内置角色"
          icon={LockKeyhole}
          value={rolesQuery.isPending ? '—' : builtinCount}
          hint="内置角色不可删除，仅可调整授权"
        />
        <SummaryCard
          index={2}
          label="自定义角色"
          icon={Sparkles}
          value={rolesQuery.isPending ? '—' : customCount}
          hint="按业务需要新增并可随时下线"
        />
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-[12px]">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-info" />
        <div>
          <div className="font-medium text-info">三员分立约束</div>
          <div className="text-muted-foreground">
            三员角色 <span className="font-mono">sys_admin</span> /{' '}
            <span className="font-mono">sec_admin</span> / <span className="font-mono">aud_admin</span>{' '}
            互斥，同一账号不得同时被授予；服务端在分配角色时强制校验（SOD_VIOLATION）。
          </div>
        </div>
      </div>

      {rolesQuery.isPending && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      )}

      {rolesQuery.isError && (
        <ErrorState error={rolesQuery.error} onRetry={() => void rolesQuery.refetch()} />
      )}

      {rolesQuery.isSuccess && roles.length === 0 && (
        <Card className="animate-rise">
          <EmptyState
            title="暂无角色"
            description="角色用于承载菜单、按钮与接口权限，请先创建第一个业务角色。"
            action={
              canCreate ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="size-3.5" />
                  新建角色
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {roles.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role, index) => {
            const status = statusMeta(role.status)
            const permissionCount = role.permissions?.length ?? 0
            const deleteHint = role.builtin
              ? '内置角色不可删除'
              : canDelete
                ? undefined
                : '缺少 system:role:delete 权限，无法删除角色'
            return (
              <Card
                key={role.id}
                className="animate-rise stagger gap-3 py-4 transition-shadow hover:shadow-md"
                style={{ '--stagger-index': index } as CSSProperties}
              >
                <CardContent className="flex h-full flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium">{role.name}</span>
                        {role.builtin ? (
                          <Badge variant="warning">内置</Badge>
                        ) : (
                          <Badge variant="outline">自定义</Badge>
                        )}
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">{role.code}</div>
                    </div>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </div>

                  <div className="line-clamp-2 min-h-[2rem] text-[11px] leading-relaxed text-muted-foreground">
                    {role.description || '未填写描述'}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Users className="size-3.5" />
                      <span className="tabular">{role.userCount}</span> 用户
                    </span>
                    <span className="flex items-center gap-1">
                      <KeyRound className="size-3.5" />
                      <span className="tabular">{permissionCount}</span> 权限点
                    </span>
                    {role.parentId > 0 && (
                      <span className="flex items-center gap-1">
                        <ListTree className="size-3.5" />
                        继承自 {roles.find((item) => item.id === role.parentId)?.name ?? role.parentId}
                      </span>
                    )}
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/system/roles/${role.id}`}>
                        <ShieldCheck className="size-3.5" />
                        配置权限
                      </Link>
                    </Button>
                    <Guarded hint={canUpdate ? undefined : '缺少 system:role:update 权限，无法编辑角色'}>
                      <Button variant="ghost" size="sm" disabled={!canUpdate} onClick={() => openEdit(role)}>
                        <Pencil className="size-3.5" />
                        编辑
                      </Button>
                    </Guarded>
                    <Guarded hint={deleteHint}>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={!canDelete || role.builtin}
                        onClick={() => setDeleting(role)}
                      >
                        <Trash2 className="size-3.5" />
                        删除
                      </Button>
                    </Guarded>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <div className="text-[10px] text-muted-foreground">
        角色变更均写入审计链（SYS_ROLE_CREATED / UPDATED / DELETED / GRANTED），审计日志只追加不可修改。
      </div>

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog?.mode === 'edit' ? '编辑角色' : '新建角色'}</DialogTitle>
            <DialogDescription>
              角色编码创建后不可修改；上级角色用于继承授权，可留空表示顶级角色。
            </DialogDescription>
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
                placeholder="说明该角色的职责边界，便于审计评审"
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
              删除后该角色的权限与菜单授权将一并解除，已分配该角色的账号会立即失去对应权限。此操作不可撤销，内置角色不允许删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className={cn('bg-destructive text-destructive-foreground hover:bg-destructive/90')}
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
