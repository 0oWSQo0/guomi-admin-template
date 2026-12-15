import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserRoundCog,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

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
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^[0-9+\-\s]{6,20}$/
const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{2,31}$/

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

function passwordPassed(password: string, identity: string[]) {
  const checks = passwordChecks(password, identity)
  return checks.length && checks.classes && checks.identity && checks.whitespace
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

function ServerError({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] leading-relaxed text-destructive">
      <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
      <span className="break-all">{message}</span>
    </div>
  )
}

const userSchema = (creating: boolean) =>
  z
    .object({
      username: z.string(),
      displayName: z.string().refine((value) => value.trim().length > 0, '请输入姓名'),
      email: z
        .string()
        .refine((value) => !value.trim() || EMAIL_PATTERN.test(value.trim()), '邮箱格式不正确'),
      phone: z
        .string()
        .refine((value) => !value.trim() || PHONE_PATTERN.test(value.trim()), '手机号格式不正确'),
      deptId: z.string(),
      positionId: z.string(),
      password: z.string(),
      confirm: z.string(),
      roleIds: z.array(z.number()),
    })
    .superRefine((values, ctx) => {
      if (!creating) return
      if (!USERNAME_PATTERN.test(values.username.trim())) {
        ctx.addIssue({
          code: 'custom',
          message: '3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线',
          path: ['username'],
        })
      }
      if (!passwordPassed(values.password, [values.username, values.displayName, values.phone])) {
        ctx.addIssue({ code: 'custom', message: '口令不满足下列规则', path: ['password'] })
      }
      if (values.confirm !== values.password) {
        ctx.addIssue({ code: 'custom', message: '两次输入的口令不一致', path: ['confirm'] })
      }
    })

type UserFormValues = z.infer<ReturnType<typeof userSchema>>

const EMPTY_FORM: UserFormValues = {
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

function UserFormBody({
  editing,
  departments,
  positions,
  roles,
  busy,
  serverError,
  onCancel,
  onSubmit,
}: {
  editing: UserView | null
  departments: FlatDept[]
  positions: Position[]
  roles: RoleView[]
  busy: boolean
  serverError: string | null
  onCancel: () => void
  onSubmit: (values: UserFormValues) => void
}) {
  const creating = !editing
  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema(creating)),
    defaultValues: editing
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
  })
  const password = form.watch('password')

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing ? '编辑用户' : '新建用户'}</DialogTitle>
      </DialogHeader>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          <div className="grid max-h-[60vh] gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 scrollbar-thin">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>账号</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      readOnly={!creating}
                      disabled={!creating}
                      placeholder="如 zhangsan"
                      autoComplete="off"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="displayName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>姓名</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="真实姓名" autoComplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>邮箱</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="name@example.cn" autoComplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>手机号</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="11 位手机号" autoComplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="deptId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>所属组织</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="选择所属组织" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {departments.map((dept) => (
                        <SelectItem key={dept.id} value={String(dept.id)}>
                          {dept.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="positionId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>岗位</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="选择岗位" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {positions.map((position) => (
                        <SelectItem key={position.id} value={String(position.id)}>
                          {position.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {creating && (
              <>
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>初始口令</FormLabel>
                      <FormControl>
                        <Input {...field} type="password" autoComplete="new-password" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="confirm"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>确认口令</FormLabel>
                      <FormControl>
                        <Input {...field} type="password" autoComplete="new-password" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="sm:col-span-2">
                  <PasswordRules
                    password={password}
                    identity={[form.watch('username'), form.watch('displayName'), form.watch('phone')]}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="roleIds"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>初始角色</FormLabel>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {roles.map((role) => {
                          const id = `create-role-${role.id}`
                          const checked = field.value.includes(role.id)
                          return (
                            <Label
                              key={role.id}
                              htmlFor={id}
                              className="flex cursor-pointer items-start gap-2 rounded-md border border-border px-2.5 py-1.5 text-[12px] leading-snug font-normal transition-colors hover:bg-accent/40"
                            >
                              <Checkbox
                                id={id}
                                className="mt-0.5"
                                checked={checked}
                                onCheckedChange={(next) =>
                                  field.onChange(
                                    next === true
                                      ? [...field.value, role.id]
                                      : field.value.filter((value) => value !== role.id),
                                  )
                                }
                              />
                              <span className="min-w-0">
                                <span className="block font-medium">{role.name}</span>
                                <span className="block truncate font-mono text-[10px] text-muted-foreground">
                                  {role.code}
                                </span>
                              </span>
                            </Label>
                          )
                        })}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        三员分立：系统管理员、安全管理员、审计员不可同时授予同一账号。
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}

            {editing && (
              <div className="rounded-lg border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground sm:col-span-2">
                当前角色：{editing.roles.map((role) => role.name).join('、') || '未分配'}
                。变更角色请使用行操作「分配角色」。
              </div>
            )}
          </div>

          {serverError && <ServerError message={serverError} />}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
              取消
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? '正在保存…' : editing ? '保存修改' : '创建用户'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  )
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
  onSubmit: (values: UserFormValues) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-2xl">
        {open && (
          <UserFormBody
            editing={editing}
            departments={departments}
            positions={positions}
            roles={roles}
            busy={busy}
            serverError={serverError}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordBody({
  target,
  busy,
  serverError,
  onCancel,
  onSubmit,
}: {
  target: UserView
  busy: boolean
  serverError: string | null
  onCancel: () => void
  onSubmit: (password: string) => void
}) {
  const identity = useMemo(
    () => [target.username, target.displayName, target.phone],
    [target.username, target.displayName, target.phone],
  )
  const schema = useMemo(
    () =>
      z.object({ password: z.string(), confirm: z.string() }).superRefine((values, ctx) => {
        if (!passwordPassed(values.password, identity)) {
          ctx.addIssue({ code: 'custom', message: '口令不满足下列规则', path: ['password'] })
        }
        if (values.confirm !== values.password) {
          ctx.addIssue({ code: 'custom', message: '两次输入的口令不一致', path: ['confirm'] })
        }
      }),
    [identity],
  )
  const form = useForm<{ password: string; confirm: string }>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirm: '' },
  })
  const password = form.watch('password')

  return (
    <>
      <DialogHeader>
        <DialogTitle>重置口令</DialogTitle>
        <p className="text-[12px] text-muted-foreground">
          {target.displayName}（@{target.username}）
        </p>
      </DialogHeader>

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((values) => onSubmit(values.password))}
          className="space-y-3"
          noValidate
        >
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>新口令</FormLabel>
                <FormControl>
                  <Input {...field} type="password" autoComplete="new-password" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="confirm"
            render={({ field }) => (
              <FormItem>
                <FormLabel>确认新口令</FormLabel>
                <FormControl>
                  <Input {...field} type="password" autoComplete="new-password" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <PasswordRules password={password} identity={identity} />

          <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            <KeyRound className="mt-0.5 size-3.5 shrink-0 text-warning" />
            口令需经安全渠道告知本人，该账号下次登录必须修改口令。
          </div>

          {serverError && <ServerError message={serverError} />}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
              取消
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? '正在重置…' : '确认重置'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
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
  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {target && (
          <ResetPasswordBody
            target={target}
            busy={busy}
            serverError={serverError}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AssignRoleBody({
  target,
  roles,
  loading,
  busy,
  serverError,
  onCancel,
  onSubmit,
}: {
  target: UserView
  roles: RoleView[]
  loading: boolean
  busy: boolean
  serverError: string | null
  onCancel: () => void
  onSubmit: (roleIds: number[]) => void
}) {
  const [selected, setSelected] = useState<number[]>(target.roles.map((role) => role.id))

  const sodConflict = useMemo(() => {
    const count = roles.filter(
      (role) => selected.includes(role.id) && DUTY_ROLE_CODES.includes(role.code),
    ).length
    return count >= 2
  }, [roles, selected])

  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]))

  return (
    <>
      <DialogHeader>
        <DialogTitle>分配角色</DialogTitle>
        <p className="text-[12px] text-muted-foreground">
          {target.displayName}（@{target.username}）
        </p>
      </DialogHeader>

      <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
        {loading && <div className="py-6 text-center text-[12px] text-muted-foreground">正在加载角色…</div>}
        {!loading && roles.length === 0 && (
          <div className="py-6 text-center text-[12px] text-muted-foreground">
            无可分配角色（需 system:role:list 权限）
          </div>
        )}
        {roles.map((role) => {
          const id = `assign-role-${role.id}`
          const isDuty = DUTY_ROLE_CODES.includes(role.code)
          return (
            <Label
              key={role.id}
              htmlFor={id}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2 leading-snug font-normal transition-colors hover:bg-accent/40"
            >
              <Checkbox
                id={id}
                className="mt-0.5"
                checked={selected.includes(role.id)}
                onCheckedChange={() => toggle(role.id)}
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
            </Label>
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
      {serverError && !sodConflict && <ServerError message={serverError} />}

      <DialogFooter>
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          取消
        </Button>
        <Button disabled={busy || sodConflict} onClick={() => onSubmit(selected)}>
          {busy ? '正在保存…' : '保存角色'}
        </Button>
      </DialogFooter>
    </>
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
  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {target && (
          <AssignRoleBody
            target={target}
            roles={roles}
            loading={loading}
            busy={busy}
            serverError={serverError}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export function UsersPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const allowed = can('system:user:list')
  const canCreate = can('system:user:create')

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
    mutationFn: async (values: UserFormValues) => {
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
    mutationFn: async (values: UserFormValues) => {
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

  const openCreate = () => {
    setEditing(null)
    setFormError(null)
    setFormOpen(true)
  }

  const openEdit = (user: UserView) => {
    setEditing(user)
    setFormError(null)
    setFormOpen(true)
  }

  const resetAll = () => {
    setKeywordInput('')
    committedRef.current = ''
    resetFilters()
  }

  if (!allowed) {
    return <ForbiddenState permission="system:user:list" />
  }

  const permissionDenied = usersQuery.error instanceof ApiError && usersQuery.error.isPermissionDenied
  if (permissionDenied) {
    return <ForbiddenState permission="system:user:list" />
  }

  const items = usersQuery.data?.items ?? []
  const total = usersQuery.data?.total ?? 0
  const filtering = Boolean(committedKeyword || status || deptId)

  const columns: ColumnDef<UserView>[] = [
    {
      id: 'user',
      header: '用户',
      sortValue: (row) => row.username,
      width: '15rem',
      cell: (row) => (
        <div className="flex items-center gap-2.5">
          <Avatar className="size-8">
            <AvatarFallback>{initials(row.displayName || row.username)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium">{row.displayName}</div>
            <div className="truncate font-mono text-[11px] text-muted-foreground">@{row.username}</div>
          </div>
        </div>
      ),
    },
    {
      id: 'dept',
      header: '组织',
      width: '10rem',
      className: 'text-muted-foreground',
      cell: (row) => deptName(row.deptId),
    },
    {
      id: 'position',
      header: '岗位',
      width: '8rem',
      className: 'text-muted-foreground',
      cell: (row) => positionName(row.positionId),
    },
    {
      id: 'roles',
      header: '角色',
      cell: (row) =>
        row.roles.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">未分配</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {row.roles.map((role) => (
              <Badge key={role.id} variant="secondary" className="font-normal">
                {role.name}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      id: 'status',
      header: '状态',
      width: '6rem',
      sortValue: (row) => row.status,
      cell: (row) => <StatusBadge status={row.status} lockedUntil={row.lockedUntil} />,
    },
    {
      id: 'lastLoginAt',
      header: '最近登录',
      width: '10rem',
      sortValue: (row) => row.lastLoginAt ?? '',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.lastLoginAt)}</div>
          <div className="text-[10px] text-muted-foreground">
            {row.lastLoginAt ? formatRelative(row.lastLoginAt) : '从未登录'}
          </div>
        </>
      ),
    },
  ]

  const rowActions: RowAction<UserView>[] = [
    {
      id: 'edit',
      label: '编辑资料',
      icon: Pencil,
      permission: 'system:user:update',
      onSelect: openEdit,
    },
    {
      id: 'assign-role',
      label: '分配角色',
      icon: UserRoundCog,
      permission: 'system:user:assign-role',
      onSelect: (user) => {
        setRoleError(null)
        setRoleTarget(user)
      },
    },
    {
      id: 'reset-password',
      label: '重置口令',
      icon: KeyRound,
      permission: 'system:user:reset-password',
      onSelect: (user) => {
        setResetError(null)
        setResetTarget(user)
      },
    },
    {
      id: 'enable',
      label: '启用账号',
      icon: ShieldCheck,
      permission: 'system:user:status',
      hidden: (user) => user.status === 'active',
      onSelect: (user) => setStatusTarget({ user, status: 'active' }),
    },
    {
      id: 'lock',
      label: '锁定账号',
      icon: ShieldAlert,
      permission: 'system:user:status',
      hidden: (user) => user.status === 'locked',
      onSelect: (user) => setStatusTarget({ user, status: 'locked' }),
    },
    {
      id: 'disable',
      label: '停用账号',
      icon: X,
      variant: 'destructive',
      permission: 'system:user:status',
      hidden: (user) => user.status === 'disabled',
      onSelect: (user) => setStatusTarget({ user, status: 'disabled' }),
    },
  ]

  const filterDefs: FilterDef[] = [
    {
      kind: 'text',
      id: 'keyword',
      label: '关键字',
      placeholder: '账号、姓名、邮箱或手机号',
      width: '14rem',
    },
    {
      kind: 'select',
      id: 'status',
      label: '状态',
      allLabel: '全部状态',
      options: [
        { value: 'active', label: '正常' },
        { value: 'locked', label: '锁定' },
        { value: 'disabled', label: '停用' },
      ],
    },
    {
      kind: 'select',
      id: 'deptId',
      label: '所属组织',
      allLabel: '全部组织',
      options: departments.map((dept) => ({ value: String(dept.id), label: dept.label })),
    },
  ]

  const confirmTitle =
    statusTarget?.status === 'disabled'
      ? '确认停用账号？'
      : statusTarget?.status === 'locked'
        ? '确认锁定账号？'
        : '确认启用账号？'
  const confirmDescription =
    statusTarget?.status === 'disabled'
      ? `停用后 ${statusTarget.user.displayName}（@${statusTarget.user.username}）的在线会话立即失效且无法登录，直到重新启用。该操作将写入审计。`
      : statusTarget?.status === 'locked'
        ? `锁定后 ${statusTarget?.user.displayName}（@${statusTarget?.user.username}）无法登录，需管理员重新启用或等待锁定到期。操作将写入审计。`
        : `启用后 ${statusTarget?.user.displayName}（@${statusTarget?.user.username}）恢复登录能力。`

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        rows={usersQuery.data ? items : undefined}
        rowKey={(row) => row.id}
        loading={usersQuery.isPending}
        error={usersQuery.isError ? usersQuery.error : undefined}
        onRetry={() => void usersQuery.refetch()}
        empty={
          filtering
            ? {
                title: '没有匹配的用户',
                description: '可调整关键词或重置筛选条件。',
                action: (
                  <Button variant="outline" size="sm" onClick={resetAll}>
                    重置筛选
                  </Button>
                ),
              }
            : { title: '暂无用户' }
        }
        filters={filterDefs}
        filterValues={{ keyword: keywordInput, status, deptId }}
        onFilterChange={(id, value) => {
          if (id === 'keyword') {
            setKeywordInput(value)
            return
          }
          if (id === 'status') {
            setFilter({ status: value, page: 1 })
            return
          }
          if (id === 'deptId') {
            setFilter({ deptId: value, page: 1 })
            return
          }
        }}
        onFilterReset={resetAll}
        actions={rowActions}
        pagination={{
          page,
          pageSize,
          total,
          onPageChange: (next) => setFilter({ page: Math.max(1, next) }),
          onPageSizeChange: (size) => setFilter({ pageSize: size, page: 1 }),
        }}
        toolbarLeading={
          <Button
            variant="outline"
            size="sm"
            disabled={usersQuery.isFetching}
            onClick={() => void usersQuery.refetch()}
          >
            <RefreshCw className={cn('size-3.5', usersQuery.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-3.5" />
              新建用户
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>
                  <Button size="sm" disabled>
                    <Plus className="size-3.5" />
                    新建用户
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>需要 system:user:create 权限</TooltipContent>
            </Tooltip>
          )
        }
      />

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
