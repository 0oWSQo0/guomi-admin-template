import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserRoundCog,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, LoadingBlock, PageHeader } from '@/components/common/states'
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
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { Department, Position, RoleView, UserStatus, UserView } from '@/lib/api/types'
import { encryptTransport, passwordPayload } from '@/lib/sm2'
import { cn, formatDateTime, formatRelative, initials } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = ComponentProps<typeof Badge>['variant']

const STATUS_META: Record<UserStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: '正常', variant: 'success' },
  locked: { label: '锁定', variant: 'warning' },
  disabled: { label: '停用', variant: 'destructive' },
}

const DUTY_ROLE_CODES = ['sys_admin', 'sec_admin', 'aud_admin']

type FlatDept = { id: number; name: string; depth: number; label: string }

function flattenDepartments(list: Department[]): FlatDept[] {
  const ids = new Set(list.map((item) => item.id))
  const children = new Map<number, Department[]>()
  for (const item of list) {
    const key = ids.has(item.parentId) ? item.parentId : 0
    const bucket = children.get(key) ?? []
    bucket.push(item)
    children.set(key, bucket)
  }
  for (const bucket of children.values()) bucket.sort((a, b) => a.sort - b.sort || a.id - b.id)
  const out: FlatDept[] = []
  const walk = (parentId: number, depth: number) => {
    for (const item of children.get(parentId) ?? []) {
      out.push({ id: item.id, name: item.name, depth, label: `${'　'.repeat(depth)}${item.name}` })
      walk(item.id, depth + 1)
    }
  }
  walk(0, 0)
  for (const item of list) {
    if (!out.some((node) => node.id === item.id)) {
      out.push({ id: item.id, name: item.name, depth: 0, label: item.name })
    }
  }
  return out
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return undefined
  const details = error.details
  if (details && typeof details === 'object') {
    const reasons = (details as { reasons?: unknown }).reasons
    if (Array.isArray(reasons)) {
      const text = reasons.filter((item): item is string => typeof item === 'string').join('；')
      if (text) return text
    }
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

const PASSWORD_RULES = [
  { key: 'length', text: '长度不少于 8 位' },
  { key: 'classes', text: '大写字母、小写字母、数字、特殊字符至少 3 类' },
  { key: 'identity', text: '不得包含账号、姓名或手机号' },
  { key: 'whitespace', text: '不得包含任何空白字符' },
] as const

function passwordChecks(password: string, identity: string[]) {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((re) => re.test(password)).length
  const lower = password.toLowerCase()
  const hits = identity.map((value) => value.trim().toLowerCase()).filter((value) => value.length >= 4)
  return {
    length: [...password].length >= 8,
    classes: classes >= 3,
    identity: !hits.some((value) => lower.includes(value)),
    whitespace: password.length > 0 && !/\s/.test(password),
  }
}

function PasswordRules({ password, identity }: { password: string; identity: string[] }) {
  const checks = passwordChecks(password, identity)
  return (
    <ul className="space-y-1 rounded-lg border border-border bg-muted/35 px-3 py-2">
      {PASSWORD_RULES.map((rule) => {
        const passed = checks[rule.key]
        return (
          <li key={rule.key} className="flex items-center gap-1.5 text-[11px]">
            {passed ? (
              <Check className="size-3 shrink-0 text-success" />
            ) : (
              <X className="size-3 shrink-0 text-muted-foreground/70" />
            )}
            <span className={cn(passed ? 'text-muted-foreground' : 'text-foreground')}>{rule.text}</span>
          </li>
        )
      })}
    </ul>
  )
}

function StatusBadge({ status, lockedUntil }: { status: string; lockedUntil?: string }) {
  const meta = STATUS_META[status as UserStatus] ?? { label: status, variant: 'outline' as BadgeVariant }
  return (
    <div className="flex flex-col gap-0.5">
      <Badge variant={meta.variant}>{meta.label}</Badge>
      {status === 'locked' && lockedUntil && (
        <span className="text-[10px] text-muted-foreground">至 {formatDateTime(lockedUntil)}</span>
      )}
    </div>
  )
}

function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number
  pageSize: number
  total: number
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
      <div>
        共 <span className="tabular font-medium text-foreground">{total}</span> 条 · 第 {page} / {pages} 页
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden sm:inline">每页</span>
        <Select value={String(pageSize)} onValueChange={(value) => onPageSize(Number(value))}>
          <SelectTrigger size="sm" className="w-[84px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[10, 20, 50].map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size} 条
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="size-3.5" />
          上一页
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          下一页
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}

function GatedMenuItem({
  allowed,
  permission,
  onSelect,
  variant,
  children,
}: {
  allowed: boolean
  permission: string
  onSelect: () => void
  variant?: 'default' | 'destructive'
  children: ReactNode
}) {
  if (allowed) {
    return (
      <DropdownMenuItem variant={variant} onSelect={onSelect}>
        {children}
      </DropdownMenuItem>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="block">
          <DropdownMenuItem disabled variant={variant}>
            {children}
          </DropdownMenuItem>
        </span>
      </TooltipTrigger>
      <TooltipContent>需要权限 {permission}</TooltipContent>
    </Tooltip>
  )
}

type UserFormState = {
  username: string
  displayName: string
  email: string
  phone: string
  deptId: string
  positionId: string
  password: string
  confirm: string
  roleIds: number[]
}

const EMPTY_FORM: UserFormState = {
  username: '',
  displayName: '',
  email: '',
  phone: '',
  deptId: '',
  positionId: '',
  password: '',
  confirm: '',
  roleIds: [],
}

function UserFormDialog({
  open,
  editing,
  departments,
  positions,
  roles,
  busy,
  serverError,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  editing: UserView | null
  departments: FlatDept[]
  positions: Position[]
  roles: RoleView[]
  busy: boolean
  serverError: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (values: UserFormState) => void
}) {
  const [values, setValues] = useState<UserFormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof UserFormState, string>>>({})

  useEffect(() => {
    if (!open) return
    setErrors({})
    setValues(
      editing
        ? {
            username: editing.username,
            displayName: editing.displayName,
            email: editing.email ?? '',
            phone: editing.phone ?? '',
            deptId: editing.deptId ? String(editing.deptId) : '',
            positionId: editing.positionId ? String(editing.positionId) : '',
            password: '',
            confirm: '',
            roleIds: editing.roles.map((role) => role.id),
          }
        : EMPTY_FORM,
    )
  }, [open, editing])

  const patch = (next: Partial<UserFormState>) => setValues((prev) => ({ ...prev, ...next }))

  const submit = () => {
    const next: Partial<Record<keyof UserFormState, string>> = {}
    if (!editing && !/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(values.username.trim())) {
      next.username = '3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线'
    }
    if (!values.displayName.trim()) next.displayName = '请输入姓名'
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      next.email = '邮箱格式不正确'
    }
    if (values.phone.trim() && !/^[0-9+\-\s]{6,20}$/.test(values.phone.trim())) {
      next.phone = '手机号格式不正确'
    }
    if (!editing) {
      const checks = passwordChecks(values.password, [values.username, values.displayName, values.phone])
      if (!checks.length || !checks.classes || !checks.identity || !checks.whitespace) {
        next.password = '口令不满足下列规则'
      }
      if (values.confirm !== values.password) next.confirm = '两次输入的口令不一致'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onSubmit(values)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? '编辑用户' : '新建用户'}</DialogTitle>
          <DialogDescription>
            {editing
              ? '仅支持修改基础资料与所属组织、岗位；角色通过「分配角色」单独调整。'
              : '账号全局唯一；口令通过 SM2 公钥加密后传输，初始口令要求用户首次登录时修改。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[60vh] gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 scrollbar-thin">
          <Field label="账号" htmlFor="user-username" error={errors.username}>
            <Input
              id="user-username"
              value={values.username}
              readOnly={Boolean(editing)}
              disabled={Boolean(editing)}
              placeholder="如 zhangsan"
              aria-invalid={Boolean(errors.username)}
              onChange={(event) => patch({ username: event.target.value })}
            />
          </Field>
          <Field label="姓名" htmlFor="user-display-name" error={errors.displayName}>
            <Input
              id="user-display-name"
              value={values.displayName}
              placeholder="真实姓名"
              aria-invalid={Boolean(errors.displayName)}
              onChange={(event) => patch({ displayName: event.target.value })}
            />
          </Field>
          <Field label="邮箱" htmlFor="user-email" error={errors.email}>
            <Input
              id="user-email"
              value={values.email}
              placeholder="name@example.cn"
              aria-invalid={Boolean(errors.email)}
              onChange={(event) => patch({ email: event.target.value })}
            />
          </Field>
          <Field label="手机号" htmlFor="user-phone" error={errors.phone}>
            <Input
              id="user-phone"
              value={values.phone}
              placeholder="11 位手机号"
              aria-invalid={Boolean(errors.phone)}
              onChange={(event) => patch({ phone: event.target.value })}
            />
          </Field>
          <Field label="所属组织" hint="组织停用后该账号权限自动收敛">
            <Select value={values.deptId} onValueChange={(value) => patch({ deptId: value })}>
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
          <Field label="岗位">
            <Select value={values.positionId} onValueChange={(value) => patch({ positionId: value })}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择岗位" />
              </SelectTrigger>
              <SelectContent>
                {positions.map((position) => (
                  <SelectItem key={position.id} value={String(position.id)}>
                    {position.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {!editing && (
            <>
              <Field label="初始口令" htmlFor="user-password" error={errors.password}>
                <Input
                  id="user-password"
                  type="password"
                  autoComplete="new-password"
                  value={values.password}
                  aria-invalid={Boolean(errors.password)}
                  onChange={(event) => patch({ password: event.target.value })}
                />
              </Field>
              <Field label="确认口令" htmlFor="user-confirm" error={errors.confirm}>
                <Input
                  id="user-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={values.confirm}
                  aria-invalid={Boolean(errors.confirm)}
                  onChange={(event) => patch({ confirm: event.target.value })}
                />
              </Field>
              <div className="sm:col-span-2">
                <PasswordRules
                  password={values.password}
                  identity={[values.username, values.displayName, values.phone]}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>初始角色</Label>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {roles.map((role) => {
                    const checked = values.roleIds.includes(role.id)
                    return (
                      <label
                        key={role.id}
                        className="flex cursor-pointer items-start gap-2 rounded-md border border-border px-2.5 py-1.5 text-[12px] transition-colors hover:bg-accent/40"
                      >
                        <Checkbox
                          className="mt-0.5"
                          checked={checked}
                          onCheckedChange={() =>
                            patch({
                              roleIds: checked
                                ? values.roleIds.filter((id) => id !== role.id)
                                : [...values.roleIds, role.id],
                            })
                          }
                        />
                        <span className="min-w-0">
                          <span className="block font-medium">{role.name}</span>
                          <span className="block truncate font-mono text-[10px] text-muted-foreground">
                            {role.code}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  三员分立：系统管理员、安全管理员、审计员不可同时授予同一账号。
                </p>
              </div>
            </>
          )}

          {editing && (
            <div className="sm:col-span-2 rounded-lg border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
              当前角色：{editing.roles.map((role) => role.name).join('、') || '未分配'}。
              角色变更请使用操作菜单中的「分配角色」，需 system:user:assign-role 权限。
            </div>
          )}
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
            {busy ? '正在保存…' : editing ? '保存修改' : '创建用户'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({
  target,
  busy,
  serverError,
  onOpenChange,
  onSubmit,
}: {
  target: UserView | null
  busy: boolean
  serverError: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (target) {
      setPassword('')
      setConfirm('')
      setError(null)
    }
  }, [target])

  const identity = target ? [target.username, target.displayName, target.phone] : []

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>重置口令</DialogTitle>
          <DialogDescription>
            为 {target?.displayName}（@{target?.username}
            ）设置新的临时口令；重置后该账号下次登录必须修改口令， 现有会话不会自动下线。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Field label="新口令" error={error ?? undefined}>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Field label="确认新口令">
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </Field>
          <PasswordRules password={password} identity={identity} />
          <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] leading-relaxed text-warning">
            <KeyRound className="mt-0.5 size-3.5 shrink-0" />
            口令未经人工传递：请通过安全渠道告知本人，并提示其首次登录立即修改。
          </div>
          {serverError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] break-all text-destructive">
              {serverError}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            取消
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              const checks = passwordChecks(password, identity)
              if (!checks.length || !checks.classes || !checks.identity || !checks.whitespace) {
                setError('口令不满足下列规则')
                return
              }
              if (password !== confirm) {
                setError('两次输入的口令不一致')
                return
              }
              setError(null)
              onSubmit(password)
            }}
          >
            {busy ? '正在重置…' : '确认重置'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AssignRoleDialog({
  target,
  roles,
  loading,
  busy,
  serverError,
  onOpenChange,
  onSubmit,
}: {
  target: UserView | null
  roles: RoleView[]
  loading: boolean
  busy: boolean
  serverError: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (roleIds: number[]) => void
}) {
  const [selected, setSelected] = useState<number[]>([])

  useEffect(() => {
    if (target) setSelected(target.roles.map((role) => role.id))
  }, [target])

  const chosen = useMemo(() => roles.filter((role) => selected.includes(role.id)), [roles, selected])
  const dutyCount = chosen.filter((role) => DUTY_ROLE_CODES.includes(role.code)).length
  const sodConflict = dutyCount >= 2

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>分配角色</DialogTitle>
          <DialogDescription>
            为 {target?.displayName}（@{target?.username}）调整角色；服务端会再次校验三员分立职责互斥。
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
          {loading && <div className="py-6 text-center text-[12px] text-muted-foreground">正在加载角色…</div>}
          {!loading && roles.length === 0 && (
            <div className="py-6 text-center text-[12px] text-muted-foreground">
              无可分配角色（需 system:role:list 权限）
            </div>
          )}
          {roles.map((role) => {
            const checked = selected.includes(role.id)
            const isDuty = DUTY_ROLE_CODES.includes(role.code)
            return (
              <label
                key={role.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-accent/40"
              >
                <Checkbox
                  className="mt-0.5"
                  checked={checked}
                  onCheckedChange={() =>
                    setSelected((prev) =>
                      prev.includes(role.id) ? prev.filter((id) => id !== role.id) : [...prev, role.id],
                    )
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium">{role.name}</span>
                    {isDuty && (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        互斥
                      </Badge>
                    )}
                    {role.builtin && (
                      <Badge variant="secondary" className="text-[10px]">
                        内置
                      </Badge>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                    {role.description || role.code}
                  </span>
                </span>
              </label>
            )
          })}
        </div>

        {sodConflict && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] leading-relaxed text-destructive">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
            违反三员分立：系统管理员、安全管理员、审计员职责互斥，同一账号最多授予其中一个（服务端将返回 403
            SOD_VIOLATION）。
          </div>
        )}
        {serverError && !sodConflict && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] break-all text-destructive">
            {serverError}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            取消
          </Button>
          <Button disabled={busy || sodConflict} onClick={() => onSubmit(selected)}>
            {busy ? '正在保存…' : '保存角色'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function UsersPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const allowed = can('system:user:list')

  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/users', {
    keyword: '',
    status: '',
    deptId: '',
    page: 1,
    pageSize: 10,
  })

  const page = Math.max(1, Number(filters.page) || 1)
  const pageSize = Number(filters.pageSize) || 10
  const status = filters.status ?? ''
  const deptId = filters.deptId ?? ''
  const committedKeyword = filters.keyword ?? ''

  const [keywordInput, setKeywordInput] = useState(committedKeyword)
  const committedRef = useRef(committedKeyword)

  useEffect(() => {
    if (keywordInput === committedRef.current) return
    const timer = window.setTimeout(() => {
      committedRef.current = keywordInput
      setFilter({ keyword: keywordInput, page: 1 })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [keywordInput, setFilter])

  useEffect(() => {
    setKeywordInput(committedKeyword)
    committedRef.current = committedKeyword
  }, [committedKeyword])

  const usersQuery = useQuery({
    queryKey: ['users', { page, pageSize, keyword: committedKeyword, status, deptId }],
    queryFn: () =>
      api.users.list({
        page,
        pageSize,
        keyword: committedKeyword || undefined,
        status: status || undefined,
        deptId: deptId ? Number(deptId) : undefined,
      }),
    enabled: allowed,
    placeholderData: keepPreviousData,
  })

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: api.departments.list,
    enabled: can('system:dept:list'),
    retry: false,
    staleTime: 60_000,
  })

  const positionsQuery = useQuery({
    queryKey: ['positions'],
    queryFn: api.positions.list,
    enabled: can('system:position:list'),
    retry: false,
    staleTime: 60_000,
  })

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: api.roles.list,
    enabled: can('system:role:list'),
    retry: false,
  })

  const departments = useMemo(() => flattenDepartments(departmentsQuery.data ?? []), [departmentsQuery.data])
  const positions = positionsQuery.data ?? []
  const roles = rolesQuery.data ?? []

  const deptName = (id: number) => departments.find((item) => item.id === id)?.name ?? '—'
  const positionName = (id: number) => positions.find((item) => item.id === id)?.name ?? '—'

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<UserView | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [resetTarget, setResetTarget] = useState<UserView | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)
  const [roleTarget, setRoleTarget] = useState<UserView | null>(null)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [statusTarget, setStatusTarget] = useState<{ user: UserView; status: UserStatus } | null>(null)

  const invalidateUsers = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] })
  }

  const createMutation = useMutation({
    mutationFn: async (values: UserFormState) => {
      const payload = await passwordPayload(values.password, false)
      return api.users.create({
        username: values.username.trim(),
        displayName: values.displayName.trim(),
        email: values.email.trim() || undefined,
        phone: values.phone.trim() || undefined,
        deptId: values.deptId ? Number(values.deptId) : undefined,
        positionId: values.positionId ? Number(values.positionId) : undefined,
        roleIds: values.roleIds,
        ...payload,
      })
    },
    onSuccess: (user) => {
      toast.success('用户已创建', { description: `账号 ${user.username} 首次登录需修改口令` })
      setFormOpen(false)
      setFormError(null)
      invalidateUsers()
      void queryClient.invalidateQueries({ queryKey: ['departments'] })
    },
    onError: (error: Error) => {
      setFormError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const updateMutation = useMutation({
    mutationFn: async (values: UserFormState) => {
      if (!editing) throw new Error('缺少待编辑用户')
      return api.users.update(editing.id, {
        displayName: values.displayName.trim(),
        email: values.email.trim() || undefined,
        phone: values.phone.trim() || undefined,
        deptId: values.deptId ? Number(values.deptId) : undefined,
        positionId: values.positionId ? Number(values.positionId) : undefined,
      })
    },
    onSuccess: () => {
      toast.success('用户资料已保存')
      setFormOpen(false)
      setFormError(null)
      invalidateUsers()
    },
    onError: (error: Error) => {
      setFormError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const statusMutation = useMutation({
    mutationFn: (input: { id: number; status: UserStatus }) => api.users.setStatus(input.id, input.status),
    onSuccess: (_data, input) => {
      const label = STATUS_META[input.status].label
      toast.success(`账号已${label === '正常' ? '启用' : label}`, {
        description: input.status === 'disabled' ? '该账号的在线会话已失效' : undefined,
      })
      setStatusTarget(null)
      invalidateUsers()
    },
    onError: (error: Error) => toast.error(error.message, { description: describeError(error) }),
  })

  const resetMutation = useMutation({
    mutationFn: async (password: string) => {
      if (!resetTarget) throw new Error('缺少目标用户')
      const cipher = await encryptTransport(password)
      return api.users.resetPassword(resetTarget.id, cipher)
    },
    onSuccess: () => {
      toast.success('口令已重置', { description: '该账号下次登录必须修改口令' })
      setResetTarget(null)
      setResetError(null)
      invalidateUsers()
    },
    onError: (error: Error) => {
      setResetError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  const assignMutation = useMutation({
    mutationFn: async (roleIds: number[]) => {
      if (!roleTarget) throw new Error('缺少目标用户')
      return api.users.assignRoles(roleTarget.id, roleIds)
    },
    onSuccess: () => {
      toast.success('角色已更新')
      setRoleTarget(null)
      setRoleError(null)
      invalidateUsers()
    },
    onError: (error: Error) => {
      setRoleError(error.message)
      toast.error(error.message, { description: describeError(error) })
    },
  })

  if (!allowed) {
    return <ForbiddenState permission="system:user:list" />
  }

  const permissionDenied = usersQuery.error instanceof ApiError && usersQuery.error.isPermissionDenied
  if (permissionDenied) {
    return <ForbiddenState permission="system:user:list" />
  }

  const data = usersQuery.data
  const items = data?.items ?? []
  const total = data?.total ?? 0
  const filtering = Boolean(committedKeyword || status || deptId)

  const confirmTitle =
    statusTarget?.status === 'disabled'
      ? '确认停用账号？'
      : statusTarget?.status === 'locked'
        ? '确认锁定账号？'
        : '确认启用账号？'
  const confirmDescription =
    statusTarget?.status === 'disabled'
      ? `停用后 ${statusTarget.user.displayName}（@${statusTarget.user.username}）的在线会话立即失效，且无法再次登录，直到重新启用。该操作将写入审计并触发权限收敛。`
      : statusTarget?.status === 'locked'
        ? `锁定后 ${statusTarget?.user.displayName}（@${statusTarget?.user.username}）无法登录，需管理员重新启用或等待锁定到期。操作将写入审计。`
        : `启用后 ${statusTarget?.user.displayName}（@${statusTarget?.user.username}）恢复登录能力；所属组织停用时权限仍会自动收敛。`

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="系统管理 · 账号与授权"
        title="用户管理"
        description="账号全局唯一，停用后立即失效；系统管理员、安全管理员、审计员遵循三员分立，职责互斥。"
        actions={
          can('system:user:create') ? (
            <Button
              size="sm"
              onClick={() => {
                setEditing(null)
                setFormError(null)
                setFormOpen(true)
              }}
            >
              <Plus className="size-3.5" />
              新建用户
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button size="sm" disabled>
                    <Plus className="size-3.5" />
                    新建用户
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>需要权限 system:user:create</TooltipContent>
            </Tooltip>
          )
        }
      />

      <Card className="animate-rise gap-3 py-3">
        <div className="flex flex-wrap items-end gap-2.5 px-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keywordInput}
              className="h-9 pl-8"
              placeholder="搜索账号、姓名、邮箱或手机号"
              onChange={(event) => setKeywordInput(event.target.value)}
            />
          </div>
          <Select
            value={status || 'all'}
            onValueChange={(value) => setFilter({ status: value === 'all' ? '' : value, page: 1 })}
          >
            <SelectTrigger className="w-[132px]">
              <SelectValue placeholder="状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="active">正常</SelectItem>
              <SelectItem value="locked">锁定</SelectItem>
              <SelectItem value="disabled">停用</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={deptId || 'all'}
            onValueChange={(value) => setFilter({ deptId: value === 'all' ? '' : value, page: 1 })}
          >
            <SelectTrigger className="w-[190px]">
              <SelectValue placeholder="所属组织" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部组织</SelectItem>
              {departments.map((dept) => (
                <SelectItem key={dept.id} value={String(dept.id)}>
                  {dept.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={!filtering && !keywordInput}
            onClick={() => {
              setKeywordInput('')
              committedRef.current = ''
              resetFilters()
              setFilter({ keyword: '', status: '', deptId: '', page: 1 })
            }}
          >
            <RotateCcw className="size-3.5" />
            重置
          </Button>
          {usersQuery.isFetching && !usersQuery.isPending && (
            <span className="text-[11px] text-muted-foreground">正在刷新…</span>
          )}
        </div>
      </Card>

      <Card className="animate-rise gap-0 overflow-hidden py-0">
        {usersQuery.isPending ? (
          <LoadingBlock rows={7} />
        ) : usersQuery.isError ? (
          <ErrorState error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={filtering ? '没有匹配的用户' : '暂无用户'}
            description={
              filtering
                ? '当前筛选条件下没有账号，可调整关键词或重置筛选条件。'
                : '新建用户后即可分配角色与组织，账号首次登录需修改初始口令。'
            }
            action={
              filtering ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setKeywordInput('')
                    committedRef.current = ''
                    resetFilters()
                    setFilter({ keyword: '', status: '', deptId: '', page: 1 })
                  }}
                >
                  重置筛选
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[220px]">用户</TableHead>
                  <TableHead className="min-w-[140px]">组织</TableHead>
                  <TableHead className="min-w-[120px]">岗位</TableHead>
                  <TableHead className="min-w-[180px]">角色</TableHead>
                  <TableHead className="min-w-[110px]">状态</TableHead>
                  <TableHead className="min-w-[150px]">最近登录</TableHead>
                  <TableHead className="w-[60px] text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="size-8">
                          <AvatarFallback>{initials(user.displayName || user.username)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium">{user.displayName}</div>
                          <div className="truncate font-mono text-[11px] text-muted-foreground">
                            @{user.username}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-[12px] text-muted-foreground">
                      {deptName(user.deptId)}
                    </TableCell>
                    <TableCell className="text-[12px] text-muted-foreground">
                      {positionName(user.positionId)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {user.roles.length === 0 && (
                          <span className="text-[11px] text-muted-foreground">未分配</span>
                        )}
                        {user.roles.map((role) => (
                          <Badge key={role.id} variant="secondary">
                            {role.name}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={user.status} lockedUntil={user.lockedUntil} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="text-[12px]">{formatDateTime(user.lastLoginAt)}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {user.lastLoginAt ? formatRelative(user.lastLoginAt) : '从未登录'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`操作 ${user.username}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuLabel className="font-mono text-[10px]">
                            @{user.username}
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <GatedMenuItem
                            allowed={can('system:user:update')}
                            permission="system:user:update"
                            onSelect={() => {
                              setEditing(user)
                              setFormError(null)
                              setFormOpen(true)
                            }}
                          >
                            <Pencil className="size-3.5" />
                            编辑资料
                          </GatedMenuItem>
                          <GatedMenuItem
                            allowed={can('system:user:assign-role')}
                            permission="system:user:assign-role"
                            onSelect={() => {
                              setRoleError(null)
                              setRoleTarget(user)
                            }}
                          >
                            <UserRoundCog className="size-3.5" />
                            分配角色
                          </GatedMenuItem>
                          <GatedMenuItem
                            allowed={can('system:user:reset-password')}
                            permission="system:user:reset-password"
                            onSelect={() => {
                              setResetError(null)
                              setResetTarget(user)
                            }}
                          >
                            <KeyRound className="size-3.5" />
                            重置口令
                          </GatedMenuItem>
                          <DropdownMenuSeparator />
                          {user.status !== 'active' && (
                            <GatedMenuItem
                              allowed={can('system:user:status')}
                              permission="system:user:status"
                              onSelect={() => setStatusTarget({ user, status: 'active' })}
                            >
                              <ShieldCheck className="size-3.5" />
                              启用账号
                            </GatedMenuItem>
                          )}
                          {user.status !== 'locked' && (
                            <GatedMenuItem
                              allowed={can('system:user:status')}
                              permission="system:user:status"
                              onSelect={() => setStatusTarget({ user, status: 'locked' })}
                            >
                              <ShieldAlert className="size-3.5" />
                              锁定账号
                            </GatedMenuItem>
                          )}
                          {user.status !== 'disabled' && (
                            <GatedMenuItem
                              allowed={can('system:user:status')}
                              permission="system:user:status"
                              variant="destructive"
                              onSelect={() => setStatusTarget({ user, status: 'disabled' })}
                            >
                              <X className="size-3.5" />
                              停用账号
                            </GatedMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPage={(next) => setFilter({ page: Math.max(1, next) })}
              onPageSize={(size) => setFilter({ pageSize: size, page: 1 })}
            />
          </>
        )}
      </Card>

      <UserFormDialog
        open={formOpen}
        editing={editing}
        departments={departments}
        positions={positions}
        roles={roles}
        busy={createMutation.isPending || updateMutation.isPending}
        serverError={formError}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditing(null)
            setFormError(null)
          }
        }}
        onSubmit={(values) => {
          setFormError(null)
          if (editing) updateMutation.mutate(values)
          else createMutation.mutate(values)
        }}
      />

      <ResetPasswordDialog
        target={resetTarget}
        busy={resetMutation.isPending}
        serverError={resetError}
        onOpenChange={(open) => {
          if (!open) {
            setResetTarget(null)
            setResetError(null)
          }
        }}
        onSubmit={(password) => resetMutation.mutate(password)}
      />

      <AssignRoleDialog
        target={roleTarget}
        roles={roles}
        loading={rolesQuery.isPending}
        busy={assignMutation.isPending}
        serverError={roleError}
        onOpenChange={(open) => {
          if (!open) {
            setRoleTarget(null)
            setRoleError(null)
          }
        }}
        onSubmit={(roleIds) => assignMutation.mutate(roleIds)}
      />

      <AlertDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={statusMutation.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (statusTarget) {
                  statusMutation.mutate({ id: statusTarget.user.id, status: statusTarget.status })
                }
              }}
            >
              {statusMutation.isPending ? '正在提交…' : '确认'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
