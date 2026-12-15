import { useMemo, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  KeyRound,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserPlus,
  UserX,
} from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  StatusDot,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../components/ui'
import { ExportRequestDialog } from '../components/ExportRequestDialog'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import {
  ORGS,
  ORG_DESCENDANTS,
  orgPath,
  getCurrentUser,
  ORG_KEYS,
  type MockUser,
  type UserStatus,
} from '../lib/mock'
import {
  DATA_SCOPES,
  FIELD_DEFS,
  detectRoleConflicts,
  scopeLabel,
  type DataScope,
  type Role,
} from '../lib/rbac'
import { recordAudit, useRoles, useUsers, usersStore } from '../lib/adminStore'

const PAGE_SIZE = 8
const STATUSES: UserStatus[] = ['正常', '锁定', '停用', '待激活']

export function UsersPage() {
  const users = useUsers()
  const roles = useRoles()
  const toast = useToast()

  const [org, setOrg] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('all')
  const [roleFilter, setRoleFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string[]>([])

  // 数据范围：模拟当前登录角色被下发的范围，前端只呈现，拼接受后端控制
  const [scope, setScope] = useState<DataScope>('dept_sub')
  const [customOrgs, setCustomOrgs] = useState<string[]>(['crypto', 'platform'])

  const [editing, setEditing] = useState<MockUser | null>(null)
  const [creating, setCreating] = useState(false)
  const [assignTo, setAssignTo] = useState<MockUser | null>(null)
  const [resetTo, setResetTo] = useState<MockUser | null>(null)
  const [actionTarget, setActionTarget] = useState<{ user: MockUser; kind: 'disable' | 'delete' } | null>(null)
  const [bulkDisable, setBulkDisable] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [fieldSheet, setFieldSheet] = useState(false)

  const myRole = roles.find((r) => r.id === getCurrentUser().roleId)
  const me = getCurrentUser()
  const fields = myRole?.fields ?? me.fields

  const inScope = (u: MockUser) => {
    switch (scope) {
      case 'all':
        return true
      case 'self':
        return u.name === me.name
      case 'dept':
        return u.org === me.org
      case 'dept_sub':
        return [me.org, ...(ORG_DESCENDANTS[me.org] ?? [])].includes(u.org)
      case 'custom':
        return customOrgs.includes(u.org)
    }
  }

  const orgInScope = (id: string) => {
    if (scope === 'all') return true
    if (scope === 'self' || scope === 'dept') return id === me.org
    if (scope === 'dept_sub') return [me.org, ...(ORG_DESCENDANTS[me.org] ?? [])].includes(id)
    return customOrgs.includes(id)
  }
  const orgOutOfScope = org !== 'all' && !orgInScope(org)
  const scopeCount = users.filter(inScope).length

  const filtered = useMemo(() => {
    const kw = keyword.trim()
    return users.filter((u) => {
      if (!inScope(u)) return false
      if (org !== 'all' && u.org !== org) return false
      if (status !== 'all' && u.status !== status) return false
      if (roleFilter !== 'all' && !u.roleIds.includes(roleFilter)) return false
      if (!kw) return true
      return (
        u.account.includes(kw) ||
        u.name.includes(kw) ||
        u.phone.includes(kw) ||
        u.roleIds.some((r) => roles.find((x) => x.id === r)?.name.includes(kw))
      )
    })
  }, [users, roles, scope, customOrgs, org, status, roleFilter, keyword])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id))

  const toggleAll = () =>
    setSelected(
      allChecked
        ? selected.filter((id) => !rows.some((r) => r.id === id))
        : [...new Set([...selected, ...rows.map((r) => r.id)])],
    )

  const reset = () => {
    setKeyword('')
    setStatus('all')
    setRoleFilter('all')
    setOrg('all')
    setScope('dept_sub')
    setPage(1)
  }

  const saveUser = (next: MockUser, before?: MockUser) => {
    if (before) {
      usersStore.set((prev) => prev.map((u) => (u.id === next.id ? next : u)))
      const beforeMap: Record<string, string> = {}
      const afterMap: Record<string, string> = {}
      const put = (k: string, a: string, b: string) => {
        if (a !== b) {
          beforeMap[k] = a
          afterMap[k] = b
        }
      }
      put('姓名', before.name, next.name)
      put('组织', orgPath(before.org), orgPath(next.org))
      put('状态', before.status, next.status)
      put('角色', roleNames(before.roleIds, roles).join('、'), roleNames(next.roleIds, roles).join('、'))
      put('手机号', before.phone, next.phone)
      recordAudit({
        action: '编辑用户',
        type: '账号',
        target: `用户 ${next.id}`,
        risk: '中',
        detail: {
          summary: `编辑用户 ${next.account} 的资料。`,
          before: Object.keys(beforeMap).length ? beforeMap : { 变更: '无字段变化' },
          after: Object.keys(afterMap).length ? afterMap : { 变更: '无字段变化' },
          sensitive: ['手机号'],
        },
      })
      toast('用户已更新，变更已记入审计')
    } else {
      usersStore.set((prev) => [next, ...prev])
      recordAudit({
        action: '新增用户',
        type: '账号',
        target: `用户 ${next.id}`,
        risk: '中',
        detail: {
          summary: `新增账号 ${next.account}，初始状态 ${next.status}。`,
          before: { 存在: '否' },
          after: { 账号: next.account, 组织: orgPath(next.org), 状态: next.status },
          sensitive: ['手机号'],
        },
      })
      toast('用户已创建（首次登录强制改密）')
    }
    setEditing(null)
    setCreating(false)
  }

  const doDisable = () => {
    if (!actionTarget) return
    const { user, kind } = actionTarget
    const nextStatus: UserStatus = kind === 'delete' ? '停用' : user.status === '停用' ? '正常' : '停用'
    usersStore.set((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: nextStatus } : u)))
    recordAudit({
      action: kind === 'delete' ? '注销用户' : nextStatus === '停用' ? '停用用户' : '启用用户',
      type: '账号',
      target: `用户 ${user.id}`,
      risk: nextStatus === '停用' || kind === 'delete' ? '高' : '中',
      result: '成功',
      detail: {
        summary:
          kind === 'delete'
            ? `注销账号 ${user.account}，保留审计与历史数据。`
            : `${nextStatus === '停用' ? '停用' : '启用'}账号 ${user.account}。`,
        before: { 状态: user.status },
        after: { 状态: nextStatus },
        steps: [
          { at: '提交', text: '二次确认（影响面：在线会话强制下线）', ok: true },
          { at: '校验', text: '权限 sys:user:disable 通过', ok: true },
          { at: '落链', text: '写入审计并落链', ok: true },
        ],
      },
    })
    toast(kind === 'delete' ? '已注销，审计已记录' : `已${nextStatus === '停用' ? '停用' : '启用'}`)
    setActionTarget(null)
  }

  const doBulkDisable = () => {
    const targets = users.filter((u) => selected.includes(u.id))
    usersStore.set((prev) => prev.map((u) => (selected.includes(u.id) ? { ...u, status: '停用' as UserStatus } : u)))
    recordAudit({
      action: '批量停用用户',
      type: '账号',
      target: `${targets.length} 个用户`,
      risk: '高',
      detail: {
        summary: `批量停用 ${targets.length} 个账号。`,
        before: { 状态: targets.map((t) => `${t.account}:${t.status}`).join('，') },
        after: { 状态: targets.map((t) => `${t.account}:停用`).join('，') },
      },
    })
    setSelected([])
    setBulkDisable(false)
    toast(`已停用 ${targets.length} 个账号，审计已记录`)
  }

  return (
    <>
      <PageHeader
        title="用户管理"
        desc="SYS-02 / AUTH-01 · PN-SYS-02。左组织树 + 右列表；状态机（正常/锁定/停用/待激活）、分配角色、重置口令、停用/注销、批量导入。数据范围与字段级权限在界面上可见，但真正的过滤与脱敏由服务端执行。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-SYS-02</Badge>
            <Badge variant="brand">R2</Badge>
          </div>
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              <Upload size={13} /> 批量导入
            </Button>
            <Button size="sm" variant="outline" onClick={() => setExportOpen(true)}>
              <Download size={13} /> 导出（需审批）
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus size={13} /> 新增用户
            </Button>
          </>
        }
      />

      <Note label="数据范围" tone="brand">
        当前角色「{me.roleName}」的数据范围：<b>{scopeLabel(scope)}</b>。下方范围切换只用于评审演示——
        真实场景由后端按角色拼接查询条件，越权查询返回空集且分页总数同步过滤（AUTHZ-02）。
      </Note>

      {/* 数据范围条 */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-[var(--radius)] border border-line bg-surface px-3 py-2">
        <span className="mr-1 text-[11.5px] text-muted">模拟下发的数据范围</span>
        {DATA_SCOPES.map((s) => (
          <button
            key={s.value}
            onClick={() => {
              setScope(s.value)
              setPage(1)
            }}
            className={cn(
              'h-6 rounded-full border px-2.5 text-[11.5px] transition-colors',
              scope === s.value
                ? 'border-brand bg-brandweak font-medium text-brand'
                : 'border-line text-muted hover:bg-surface2',
            )}
          >
            {s.label}
          </button>
        ))}
        {scope === 'custom' && (
          <div className="ml-1 flex items-center gap-1.5 border-l border-line pl-2">
            {ORG_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-1 text-[11.5px] text-ink2">
                <Checkbox
                  checked={customOrgs.includes(k)}
                  onCheckedChange={(v) =>
                    setCustomOrgs((prev) => (v ? [...prev, k] : prev.filter((x) => x !== k)))
                  }
                />
                {ORGS.find((o) => o.id === k)?.name}
              </label>
            ))}
          </div>
        )}
        <div className="flex-1" />
        <span className="text-[11.5px] text-muted">
          命中 <b className="text-ink">{filtered.length}</b> 条
          {orgOutOfScope && (
            <span className="ml-1 text-warn">（越权数据被过滤）</span>
          )}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="xs" variant="ghost" onClick={() => setFieldSheet(true)}>
              <Lock size={12} /> 字段级权限
            </Button>
          </TooltipTrigger>
          <TooltipContent>按当前角色的字段可见 / 脱敏 / 隐藏策略渲染（P1）</TooltipContent>
        </Tooltip>
      </div>

      <div className="org-split">
        {/* 组织树 */}
        <Card className="org-tree overflow-hidden">
          <CardHeader className="py-2.5">
            <CardTitle className="text-[12.5px]">组织架构</CardTitle>
            <Badge variant="outline">SYS-01</Badge>
          </CardHeader>
          <div className="p-1.5">
            {ORGS.map((o) => {
              const count = users.filter(
                (u) => (o.id === 'hq' ? true : (ORG_DESCENDANTS[o.id] ?? [o.id]).includes(u.org)) && inScope(u),
              ).length
              const active = org === o.id
              const hasChild = o.id === 'hq' || o.id === 'tech'
              return (
                <button
                  key={o.id}
                  onClick={() => {
                    setOrg(o.id)
                    setPage(1)
                  }}
                  className={cn(
                    'flex h-7 w-full items-center gap-1 rounded-[6px] pr-1.5 text-[12px] transition-colors duration-150',
                    active ? 'bg-brandweak font-medium text-brand' : 'text-ink2 hover:bg-surface2',
                  )}
                  style={{ paddingLeft: 4 + o.depth * 14 }}
                >
                  {hasChild ? <ChevronDown size={11} className="text-muted2" /> : <span className="w-[11px]" />}
                  <Building2 size={12} className="text-muted2" />
                  <span className="min-w-0 flex-1 truncate text-left">{o.name}</span>
                  <span className="text-[10.5px] text-muted2">{count}</span>
                </button>
              )
            })}
          </div>
        </Card>

        {/* 主区 */}
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-2.5">
            <div className="org-select items-center gap-1.5">
              <span className="text-[11.5px] text-muted">组织</span>
              <Select value={org} onValueChange={(v) => { setOrg(v); setPage(1) }}>
                <SelectTrigger size="sm" className="w-[124px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部组织</SelectItem>
                  {ORGS.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="relative">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
              <Input
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPage(1)
                }}
                placeholder="账号 / 姓名 / 手机号 / 角色"
                className="h-7 w-[210px] pl-7 text-[12px]"
              />
            </div>
            <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); setPage(1) }}>
              <SelectTrigger size="sm" className="w-[132px]">
                <SelectValue placeholder="全部角色" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部角色</SelectItem>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1) }}>
              <SelectTrigger size="sm" className="w-[110px]">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="xs" variant="secondary" onClick={reset}>
              重置
            </Button>
            <div className="flex-1" />
            <span className="text-[11.5px] text-muted">共 {filtered.length} 条</span>
          </div>

          {selected.length > 0 && (
            <div className="flex items-center gap-2 border-b border-line bg-brandweak/60 px-3 py-1.5 text-[11.5px] text-brand">
              已选 {selected.length} 项
              <Button size="xs" variant="ghost" className="h-6 text-brand" onClick={() => setSelected([])}>
                取消选择
              </Button>
              <Button size="xs" variant="ghost" className="h-6 text-brand" onClick={() => setBulkDisable(true)}>
                批量停用
              </Button>
              <Button
                size="xs"
                variant="ghost"
                className="h-6 text-brand"
                onClick={() => {
                  setAssignTo(users.find((u) => u.id === selected[0]) ?? null)
                }}
              >
                批量分配角色
              </Button>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-14 text-center">
              <div className="grid size-10 place-items-center rounded-full bg-surface2 text-muted2">
                <Inbox size={18} />
              </div>
              <div className="text-[13px] text-ink">
                {orgOutOfScope ? '当前数据范围内没有记录' : '没有匹配的用户'}
              </div>
              <div className="text-[11.5px] text-muted">
                {orgOutOfScope
                  ? '越权查询返回空集：分页总数同步过滤；请切换数据范围或联系管理员调整角色范围'
                  : '试着放宽筛选条件，或清空关键字'}
              </div>
              <Button size="sm" variant="outline" onClick={reset} className="mt-1">
                清空筛选
              </Button>
            </div>
          ) : (
            <Table className="[&_td]:px-2 [&_th]:px-2">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <Checkbox checked={allChecked} onCheckedChange={toggleAll} aria-label="全选" />
                  </TableHead>
                  <TableHead>账号</TableHead>
                  <TableHead>姓名</TableHead>
                  <TableHead>组织</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead>
                    <span className="flex items-center gap-1">
                      手机号 <Lock size={10} />
                    </span>
                  </TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>最后登录</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((u) => (
                  <TableRow key={u.id} data-state={selected.includes(u.id) ? 'selected' : undefined}>
                    <TableCell>
                      <Checkbox
                        checked={selected.includes(u.id)}
                        onCheckedChange={() =>
                          setSelected((prev) =>
                            prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id],
                          )
                        }
                        aria-label={`选择 ${u.name}`}
                      />
                    </TableCell>
                    <TableCell className="font-medium text-ink">{u.account}</TableCell>
                    <TableCell>{u.name}</TableCell>
                    <TableCell className="text-muted">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="max-w-[110px] truncate">{ORGS.find((o) => o.id === u.org)?.name}</span>
                        </TooltipTrigger>
                        <TooltipContent>{orgPath(u.org)}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {roleNames(u.roleIds, roles)
                          .slice(0, 2)
                          .map((r) => (
                            <Badge key={r} variant={r === '审计员' || r === '系统管理员' ? 'warn' : 'outline'}>
                              {r}
                            </Badge>
                          ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <FieldValue field="phone" value={u.phone} scope={fields.phone} />
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1.5">
                        <StatusDot
                          tone={
                            u.status === '正常'
                              ? 'ok'
                              : u.status === '锁定'
                                ? 'danger'
                                : u.status === '待激活'
                                  ? 'warn'
                                  : 'neutral'
                          }
                        />
                        {u.status}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted">{u.lastLogin}</TableCell>
                    <TableCell className="text-muted">{u.createdAt}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon-sm" variant="ghost" aria-label="行操作">
                            <MoreHorizontal size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>{u.account}</DropdownMenuLabel>
                          <DropdownMenuItem onSelect={() => setEditing(u)}>
                            <Pencil size={13} /> 编辑
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setAssignTo(u)}>
                            <UserPlus size={13} /> 分配角色
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setResetTo(u)}>
                            <KeyRound size={13} /> 重置口令
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => setActionTarget({ user: u, kind: 'disable' })}>
                            {u.status === '停用' ? <UserPlus size={13} /> : <UserX size={13} />}
                            {u.status === '停用' ? '启用' : '停用'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setActionTarget({ user: u, kind: 'delete' })}
                          >
                            <Trash2 size={13} /> 注销
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-[11.5px] text-muted">
              第 {current} / {totalPages} 页 · 每页 {PAGE_SIZE} 条 · 当前范围 {scopeLabel(scope)}
            </span>
            <div className="flex items-center gap-1">
              <Button size="xs" variant="outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                <ChevronLeft size={12} /> 上一页
              </Button>
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => setPage(i + 1)}
                  className={cn(
                    'h-7 min-w-7 rounded-[6px] px-1.5 text-[12px]',
                    current === i + 1 ? 'bg-brandweak font-medium text-brand' : 'text-muted hover:bg-surface2',
                  )}
                >
                  {i + 1}
                </button>
              ))}
              <Button size="xs" variant="outline" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>
                下一页 <ChevronRight size={12} />
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* 编辑 / 新增抽屉 */}
      <UserFormSheet
        open={creating || !!editing}
        user={editing}
        roles={roles}
        onOpenChange={(v) => {
          if (!v) {
            setEditing(null)
            setCreating(false)
          }
        }}
        onSave={saveUser}
      />

      {/* 分配角色 */}
      <AssignRoleDialog
        user={assignTo}
        roles={roles}
        onOpenChange={(v) => !v && setAssignTo(null)}
        onSave={(roleIds) => {
          if (!assignTo) return
          const before = roleNames(assignTo.roleIds, roles).join('、')
          usersStore.set((prev) => prev.map((u) => (u.id === assignTo.id ? { ...u, roleIds } : u)))
          recordAudit({
            action: '分配角色',
            type: '授权',
            target: `用户 ${assignTo.id}`,
            risk: '高',
            detail: {
              before: { 角色: before },
              after: { 角色: roleNames(roleIds, roles).join('、') || '无' },
              steps: [
                { at: '提交', text: '保存角色绑定', ok: true },
                { at: '校验', text: '三员分立互斥检查通过', ok: true },
                { at: '落链', text: '权限变更写入审计（C-01）', ok: true },
              ],
            },
          })
          toast('角色已更新，变更已记入审计')
          setAssignTo(null)
        }}
      />

      {/* 重置口令 */}
      <ResetPasswordDialog
        user={resetTo}
        onOpenChange={(v) => !v && setResetTo(null)}
        onDone={(temp) => {
          if (!resetTo) return
          recordAudit({
            action: '重置口令',
            type: '账号',
            target: `用户 ${resetTo.id}`,
            risk: '中',
            detail: {
              before: { 口令状态: '已设置' },
              after: { 口令状态: '临时口令', 强制改密: '是' },
              sensitive: ['临时口令'],
            },
          })
          toast('临时口令已生成，用户首次登录需改密')
          void temp
          setResetTo(null)
        }}
      />

      {/* 停用 / 注销确认 */}
      <Dialog open={!!actionTarget} onOpenChange={(v) => !v && setActionTarget(null)}>
        <DialogContent className="sm:max-w-[430px]">
          <DialogHeader>
            <DialogTitle>
              {actionTarget?.kind === 'delete'
                ? '注销用户'
                : actionTarget?.user.status === '停用'
                  ? '启用用户'
                  : '停用用户'}
            </DialogTitle>
            <DialogDescription>
              {actionTarget?.kind === 'delete'
                ? '注销后账号不可登录，历史审计与业务数据保留。'
                : '停用后该账号立即无法登录，在线会话被强制下线。'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 px-4 py-3 text-[12.5px]">
            <div className="rounded-[8px] border border-line bg-surface2/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-ink">{actionTarget?.user.name}</span>
                <span className="text-muted">{actionTarget?.user.account}</span>
              </div>
              <div className="mt-1 text-[11.5px] text-muted">
                组织：{actionTarget ? orgPath(actionTarget.user.org) : '—'} · 角色：
                {actionTarget ? roleNames(actionTarget.user.roleIds, roles).join('、') : '—'}
              </div>
            </div>
            <div className="flex items-start gap-1.5 text-[11.5px] text-warn">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              影响面：在线会话 1 个将被强制下线；操作会记入审计（含前后值）。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setActionTarget(null)}>
              取消
            </Button>
            <Button size="sm" variant={actionTarget?.kind === 'delete' ? 'destructive' : 'default'} onClick={doDisable}>
              确认{actionTarget?.kind === 'delete' ? '注销' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 批量停用 */}
      <Dialog open={bulkDisable} onOpenChange={setBulkDisable}>
        <DialogContent className="sm:max-w-[430px]">
          <DialogHeader>
            <DialogTitle>批量停用 {selected.length} 个账号</DialogTitle>
            <DialogDescription>停用后立即生效，在线会话强制下线；每条变更都会写审计。</DialogDescription>
          </DialogHeader>
          <div className="max-h-[180px] overflow-y-auto px-4 py-2 text-[12px] text-ink2 scroll-thin">
            {users
              .filter((u) => selected.includes(u.id))
              .map((u) => (
                <div key={u.id} className="flex items-center justify-between border-b border-line py-1 last:border-0">
                  <span>
                    {u.name} <span className="text-muted">{u.account}</span>
                  </span>
                  <Badge variant="outline">{u.status}</Badge>
                </div>
              ))}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setBulkDisable(false)}>
              取消
            </Button>
            <Button size="sm" variant="destructive" onClick={doBulkDisable}>
              确认停用
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <ExportRequestDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        preset={{
          target: '用户列表',
          scope: `${scopeLabel(scope)} · 当前筛选`,
          rows: filtered.length,
          fields: ['账号', '姓名', '组织', '角色', '手机号'],
          risk: '高',
        }}
      />

      {/* 字段级权限 */}
      <Sheet open={fieldSheet} onOpenChange={setFieldSheet}>
        <SheetContent className="w-[440px] max-w-[94vw]">
          <SheetHeader>
            <SheetTitle>字段级权限（P1）</SheetTitle>
            <SheetDescription>
              当前角色：{me.roleName}。与 DATA-04 脱敏联动；原型只在权限树中体现字段节点，不做字段级策略编辑器。
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 scroll-thin">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>字段</TableHead>
                  <TableHead>敏感度</TableHead>
                  <TableHead>当前策略</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {FIELD_DEFS.map((f) => (
                  <TableRow key={f.key}>
                    <TableCell className="text-ink">{f.label}</TableCell>
                    <TableCell>
                      <Badge variant={f.sensitivity === '高' ? 'danger' : f.sensitivity === '中' ? 'warn' : 'outline'}>
                        {f.sensitivity}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={fields[f.key] === 'visible' ? 'ok' : fields[f.key] === 'masked' ? 'warn' : 'secondary'}>
                        {fields[f.key] === 'visible' ? '可见' : fields[f.key] === 'masked' ? '脱敏' : '隐藏'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="mt-3 rounded-[8px] border border-dashed border-line2 bg-surface2/60 p-2.5 text-[11px] leading-5 text-muted">
              字段策略在「角色管理 → 权限配置 → 字段级权限」里调整；调整后本页手机号列立即按新策略渲染。
              导出包含敏感字段时必须走审批（DATA-05），水印包含账号 / 时间 / IP。
            </div>
          </div>
          <SheetFooter>
            <Button size="sm" variant="outline" onClick={() => setFieldSheet(false)}>
              关闭
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}

/* ----------------------------- 子组件 ------------------------------ */

function roleNames(ids: string[], roles: Role[]) {
  return ids.map((id) => roles.find((r) => r.id === id)?.name ?? id)
}

function FieldValue({ field, value, scope }: { field: string; value: string; scope?: 'visible' | 'masked' | 'hidden' }) {
  const def = FIELD_DEFS.find((f) => f.key === field)
  if (scope === 'hidden' || !def) return <span className="text-muted2">无权查看</span>
  if (scope === 'masked')
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex w-fit items-center gap-1 text-muted">
            {def.mask(value)} <Lock size={10} className="text-muted2" />
          </span>
        </TooltipTrigger>
        <TooltipContent>字段级权限：{def.label}按角色脱敏（P1）</TooltipContent>
      </Tooltip>
    )
  return <span className="text-ink2">{value}</span>
}

function UserFormSheet({
  open,
  user,
  roles,
  onOpenChange,
  onSave,
}: {
  open: boolean
  user: MockUser | null
  roles: Role[]
  onOpenChange: (v: boolean) => void
  onSave: (next: MockUser, before?: MockUser) => void
}) {
  const [draft, setDraft] = useState<MockUser | null>(null)
  const base = draft ?? user
  const isEdit = !!user

  const patch = (p: Partial<MockUser>) => setDraft({ ...(base as MockUser), ...p })

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) setDraft(null)
        onOpenChange(v)
      }}
    >
      <SheetContent className="w-[480px] max-w-[94vw]">
        <SheetHeader>
          <SheetTitle>{isEdit ? '编辑用户' : '新增用户'}</SheetTitle>
          <SheetDescription>
            {isEdit ? '变更将记录前后值并写入审计；敏感字段按角色策略脱敏。' : '创建后账号为「待激活」，首次登录强制改密。'}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 scroll-thin">
          <Field label="账号">
            <Input
              value={base?.account ?? ''}
              disabled={isEdit}
              onChange={(e) => patch({ account: e.target.value })}
              placeholder="如 user1024"
            />
          </Field>
          <Field label="姓名">
            <Input value={base?.name ?? ''} onChange={(e) => patch({ name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="组织">
              <Select value={base?.org ?? 'crypto'} onValueChange={(v) => patch({ org: v })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ORGS.filter((o) => o.depth > 0).map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="状态">
              <Select value={base?.status ?? '待激活'} onValueChange={(v) => patch({ status: v as UserStatus })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="岗位">
            <Input value={base?.position ?? ''} onChange={(e) => patch({ position: e.target.value })} />
          </Field>
          <Field label="手机号" hint="字段级权限：当前角色可见明文才可编辑">
            <Input value={base?.phone ?? ''} onChange={(e) => patch({ phone: e.target.value })} />
          </Field>
          <Field label="角色">
            <div className="grid grid-cols-2 gap-1.5">
              {roles.map((r) => {
                const checked = (base?.roleIds ?? []).includes(r.id)
                return (
                  <label
                    key={r.id}
                    className={cn(
                      'flex items-center gap-1.5 rounded-[6px] border px-2 py-1.5 text-[12px]',
                      checked ? 'border-brand bg-brandweak/50 text-brand' : 'border-line text-ink2',
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        patch({
                          roleIds: v
                            ? [...(base?.roleIds ?? []), r.id]
                            : (base?.roleIds ?? []).filter((x) => x !== r.id),
                        })
                      }
                    />
                    {r.name}
                  </label>
                )
              })}
            </div>
          </Field>
          <Field label="备注">
            <Textarea placeholder="变更原因（选填，会写入审计摘要）" />
          </Field>
        </div>
        <SheetFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            size="sm"
            disabled={!base?.account || !base?.name}
            onClick={() => base && onSave(base, user ?? undefined)}
          >
            {isEdit ? '保存变更' : '创建用户'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[12px] text-muted">{label}</Label>
      {children}
      {hint && <div className="text-[11px] text-muted2">{hint}</div>}
    </div>
  )
}

function AssignRoleDialog({
  user,
  roles,
  onOpenChange,
  onSave,
}: {
  user: MockUser | null
  roles: Role[]
  onOpenChange: (v: boolean) => void
  onSave: (roleIds: string[]) => void
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [key, setKey] = useState('')

  // 用 user.id 作为重置依据
  if (user && key !== user.id) {
    setKey(user.id)
    setPicked(user.roleIds)
  }

  const conflicts = detectRoleConflicts(picked)

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[470px]">
        <DialogHeader>
          <DialogTitle>分配角色 · {user?.name}</DialogTitle>
          <DialogDescription>
            角色可多选；保存后当前会话菜单刷新，其他会话下次请求生效（T-04）。变更必须写审计。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 px-4 py-3">
          {roles.map((r) => (
            <label
              key={r.id}
              className={cn(
                'flex items-start gap-2 rounded-[7px] border px-2.5 py-2 transition-colors',
                picked.includes(r.id) ? 'border-brand bg-brandweak/40' : 'border-line hover:bg-surface2/60',
              )}
            >
              <Checkbox
                checked={picked.includes(r.id)}
                onCheckedChange={(v) =>
                  setPicked((prev) => (v ? [...prev, r.id] : prev.filter((x) => x !== r.id)))
                }
                className="mt-[2px]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[12.5px] text-ink">
                  {r.name}
                  {r.trio && <Badge variant="warn">三员</Badge>}
                  <span className="font-mono text-[10.5px] text-muted2">{r.code}</span>
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted">{r.description}</span>
              </span>
            </label>
          ))}

          {conflicts.length > 0 && (
            <div className="mt-2 rounded-[8px] border border-[color:var(--danger)] bg-dangerweak/70 p-2.5 text-[11.5px] leading-5 text-danger">
              <div className="flex items-center gap-1.5 font-medium">
                <ShieldAlert size={13} /> 三员分立冲突（P0）
              </div>
              <ul className="mt-1 list-inside list-disc">
                {conflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" disabled={conflicts.length > 0} onClick={() => onSave(picked)}>
            保存角色
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({
  user,
  onOpenChange,
  onDone,
}: {
  user: MockUser | null
  onOpenChange: (v: boolean) => void
  onDone: (temp: string) => void
}) {
  const temp = useMemo(() => `TmP@${Math.random().toString(36).slice(2, 8)}`, [user?.id])
  const [force, setForce] = useState(true)

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>重置口令 · {user?.name}</DialogTitle>
          <DialogDescription>生成一次性临时口令，仅在本次展示；审计只记录「已重置」，不记录口令明文。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-4 py-3">
          <div className="flex items-center justify-between rounded-[8px] border border-line bg-secondary px-3 py-2 font-mono text-[13px] text-ink">
            {temp}
            <Badge variant="warn">一次性</Badge>
          </div>
          <label className="flex items-center justify-between text-[12.5px] text-ink">
            首次登录强制改密
            <Switch checked={force} onCheckedChange={setForce} />
          </label>
          <div className="text-[11.5px] leading-5 text-muted">
            口令策略：≥10 位、大小写 + 数字 + 符号；90 天过期、不得复用近 5 次（R4 认证策略页可配）。
          </div>
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" onClick={() => onDone(temp)}>
            确认重置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [started, setStarted] = useState(false)
  const toast = useToast()

  const failures = [
    { row: 7, account: 'user133', reason: '账号已存在' },
    { row: 12, account: 'user138', reason: '手机号格式不正确' },
    { row: 19, account: 'user145', reason: '组织不存在或已停用' },
  ]

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setStarted(false)
        onOpenChange(v)
      }}
    >
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>批量导入用户</DialogTitle>
          <DialogDescription>SYS-07 · 异步批量任务；失败明细逐行返回，成功行写入审计（汇总一条）。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-4 py-3">
          {!started ? (
            <>
              <button
                onClick={() => setStarted(true)}
                className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-[8px] border border-dashed border-line2 bg-surface2/50 text-[12px] text-muted hover:border-brand hover:text-brand"
              >
                <Upload size={18} />
                点击选择文件（.xlsx，≤5MB）
                <span className="text-[11px] text-muted2">原型模拟：本地上传不离开浏览器</span>
              </button>
              <div className="flex items-center justify-between text-[11.5px] text-muted">
                <span>模板：账号 / 姓名 / 组织编码 / 手机号 / 角色编码</span>
                <Button size="xs" variant="link" className="px-0">
                  下载模板
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[12px] text-ink">
                <Badge variant="ok">成功 25</Badge>
                <Badge variant="danger">失败 3</Badge>
                <span className="text-muted">users-20261215.xlsx · 28 行</span>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>行号</TableHead>
                    <TableHead>账号</TableHead>
                    <TableHead>失败原因</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {failures.map((f) => (
                    <TableRow key={f.row}>
                      <TableCell className="text-muted">{f.row}</TableCell>
                      <TableCell>{f.account}</TableCell>
                      <TableCell className="text-danger">{f.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button
            size="sm"
            disabled={!started}
            onClick={() => {
              recordAudit({
                action: '批量导入用户',
                type: '账号',
                target: 'users-20261215.xlsx',
                risk: '中',
                detail: {
                  summary: '导入 28 行，成功 25、失败 3。',
                  before: { 用户数: '28' },
                  after: { 用户数: '53' },
                },
              })
              toast('导入任务已完成，结果与审计已生成')
              setStarted(false)
              onOpenChange(false)
            }}
          >
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
