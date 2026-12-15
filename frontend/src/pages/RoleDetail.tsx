import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ChevronRight,
  KeyRound,
  ListTree,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { MenuNode, PermissionItem } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

const MODULE_META: Record<string, { label: string; order: number }> = {
  SYS: { label: '系统与身份', order: 10 },
  AUTHZ: { label: '角色与授权', order: 20 },
  AUTH: { label: '认证与会话', order: 30 },
  AUDIT: { label: '审计与合规', order: 40 },
  OPS: { label: '运维与许可', order: 50 },
}

const TYPE_META: Record<string, string> = {
  api: '接口',
  button: '按钮',
  menu: '菜单',
}

function moduleLabel(module: string) {
  return MODULE_META[module]?.label ?? `其他模块（${module}）`
}

function moduleOrder(module: string) {
  return MODULE_META[module]?.order ?? 99
}

function reportError(error: unknown) {
  if (error instanceof ApiError) {
    toast.error(error.message)
    return
  }
  toast.error(error instanceof Error ? error.message : '操作失败，请稍后重试')
}

function collectIds(node: MenuNode): number[] {
  return [node.id, ...node.children.flatMap(collectIds)]
}

function sameStringSet(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const set = new Set(right)
  return left.every((item) => set.has(item))
}

function sameNumberSet(left: number[], right: number[]) {
  if (left.length !== right.length) return false
  const set = new Set(right)
  return left.every((item) => set.has(item))
}

function PermissionRow({
  item,
  checked,
  onToggle,
}: {
  item: PermissionItem
  checked: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex items-start gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50">
      <Checkbox className="mt-0.5" checked={checked} aria-label={item.name} onCheckedChange={onToggle} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onToggle}
        className="h-auto min-w-0 flex-1 flex-col items-start justify-center gap-0 px-1.5 py-1 font-normal"
      >
        <span className="block max-w-full truncate text-[12px]">{item.name}</span>
        <span className="block max-w-full truncate font-mono text-[10px] text-muted-foreground">
          {item.code}
        </span>
      </Button>
      <Badge variant="outline" className="shrink-0">
        {TYPE_META[item.type] ?? item.type}
      </Badge>
    </div>
  )
}

function MenuTreeNode({
  node,
  depth,
  collapsedIds,
  checkedIds,
  onToggleCheck,
  onToggleCollapse,
}: {
  node: MenuNode
  depth: number
  collapsedIds: number[]
  checkedIds: Set<number>
  onToggleCheck: (node: MenuNode) => void
  onToggleCollapse: (id: number) => void
}) {
  const ids = collectIds(node)
  const selectedCount = ids.filter((id) => checkedIds.has(id)).length
  const checked: boolean | 'indeterminate' =
    selectedCount === 0 ? false : selectedCount === ids.length ? true : 'indeterminate'
  const hasChildren = node.children.length > 0
  const collapsed = collapsedIds.includes(node.id)

  return (
    <>
      <div
        className="flex items-center gap-2 rounded-md pr-2 transition-colors hover:bg-muted/45"
        style={{ paddingLeft: 8 + depth * 18 }}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={collapsed ? `展开 ${node.name}` : `收起 ${node.name}`}
            onClick={() => onToggleCollapse(node.id)}
            className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronRight
              className={cn('size-3.5 transition-transform duration-200', !collapsed && 'rotate-90')}
            />
          </button>
        ) : (
          <span className="size-4 shrink-0" />
        )}
        <Checkbox
          checked={checked}
          aria-label={`授权 ${node.name}`}
          onCheckedChange={() => onToggleCheck(node)}
        />
        <button
          type="button"
          onClick={() => onToggleCheck(node)}
          className="min-w-0 flex-1 truncate py-1.5 text-left text-[12px] outline-none"
        >
          {node.name}
          <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">{node.code}</span>
        </button>
        {node.path && (
          <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground md:inline">
            {node.path}
          </span>
        )}
        <Badge variant={node.type === 'dir' ? 'secondary' : 'outline'} className="shrink-0">
          {node.type === 'dir' ? '目录' : '菜单'}
        </Badge>
      </div>
      {hasChildren &&
        !collapsed &&
        node.children.map((child) => (
          <MenuTreeNode
            key={child.id}
            node={child}
            depth={depth + 1}
            collapsedIds={collapsedIds}
            checkedIds={checkedIds}
            onToggleCheck={onToggleCheck}
            onToggleCollapse={onToggleCollapse}
          />
        ))}
    </>
  )
}

function SaveBar({
  dirty,
  pending,
  granted,
  count,
  onSave,
  onReset,
}: {
  dirty: boolean
  pending: boolean
  granted: boolean
  count: number
  onSave: () => void
  onReset: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
      <div className="text-[11px] text-muted-foreground">
        {dirty ? <span className="text-warning">存在未保存的变更</span> : '当前授权已与保存结果一致'}
        <span className="ml-1.5">· 已选 {count} 项</span>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" disabled={!dirty || pending} onClick={onReset}>
          <RotateCcw className="size-3.5" />
          撤销变更
        </Button>
        {granted ? (
          <Button size="sm" disabled={!dirty || pending} onClick={onSave}>
            <Save className="size-3.5" />
            {pending ? '正在保存…' : '保存授权'}
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex">
                <Button size="sm" disabled>
                  <Save className="size-3.5" />
                  保存授权
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>缺少 system:role:grant 权限，无法保存授权变更</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  )
}

export function RoleDetailPage() {
  const params = useParams()
  const roleId = Number(params.id)
  const validId = Number.isInteger(roleId) && roleId > 0
  const can = usePermission()
  const allowed = can('system:role:list')
  const granted = can('system:role:grant')
  const queryClient = useQueryClient()

  const roleQuery = useQuery({
    queryKey: ['roles', 'detail', roleId],
    queryFn: () => api.roles.get(roleId),
    enabled: allowed && validId,
  })
  const catalogQuery = useQuery({
    queryKey: ['roles', 'catalog'],
    queryFn: api.roles.catalog,
    enabled: allowed && validId,
    staleTime: 5 * 60_000,
  })

  const role = roleQuery.data
  const catalog = catalogQuery.data

  const [tab, setTab] = useState('permissions')
  const [permDraft, setPermDraft] = useState<string[] | null>(null)
  const [menuDraft, setMenuDraft] = useState<number[] | null>(null)
  const [keyword, setKeyword] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const [collapsedIds, setCollapsedIds] = useState<number[]>([])

  const savedPermissions = useMemo(() => role?.permissions ?? [], [role])
  const savedMenuIds = useMemo(() => role?.menuIds ?? [], [role])

  const permSelected = useMemo(() => new Set(permDraft ?? savedPermissions), [permDraft, savedPermissions])
  const menuSelected = useMemo(() => new Set(menuDraft ?? savedMenuIds), [menuDraft, savedMenuIds])

  const permDirty = permDraft !== null && !sameStringSet(permDraft, savedPermissions)
  const menuDirty = menuDraft !== null && !sameNumberSet(menuDraft, savedMenuIds)

  const groups = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    const filtered = (catalog?.permissions ?? []).filter((item) => {
      if (onlySelected && !permSelected.has(item.code)) return false
      if (!kw) return true
      return (
        item.code.toLowerCase().includes(kw) ||
        item.name.toLowerCase().includes(kw) ||
        item.module.toLowerCase().includes(kw)
      )
    })
    const map = new Map<string, PermissionItem[]>()
    for (const item of filtered) {
      const list = map.get(item.module)
      if (list) list.push(item)
      else map.set(item.module, [item])
    }
    return [...map.entries()]
      .sort((a, b) => moduleOrder(a[0]) - moduleOrder(b[0]))
      .map(([module, items]) => ({ module, items }))
  }, [catalog?.permissions, keyword, onlySelected, permSelected])

  const menuNodeIndex = useMemo(() => {
    const map = new Map<number, MenuNode>()
    const walk = (nodes: MenuNode[]) => {
      for (const node of nodes) {
        map.set(node.id, node)
        walk(node.children)
      }
    }
    walk(catalog?.menus ?? [])
    return map
  }, [catalog?.menus])

  const savePermissions = useMutation({
    mutationFn: (codes: string[]) => api.roles.setPermissions(roleId, codes),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['roles'] })
      toast.success('权限点授权已保存', { description: '服务端已写入审计链' })
    },
    onError: reportError,
  })

  const saveMenus = useMutation({
    mutationFn: (menuIds: number[]) => api.roles.setMenus(roleId, menuIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['roles'] })
      toast.success('菜单授权已保存', { description: '服务端已写入审计链' })
    },
    onError: reportError,
  })

  const togglePermission = (code: string) => {
    setPermDraft((prev) => {
      const base = new Set(prev ?? savedPermissions)
      if (base.has(code)) base.delete(code)
      else base.add(code)
      return [...base]
    })
  }

  const toggleModule = (items: PermissionItem[]) => {
    setPermDraft((prev) => {
      const base = new Set(prev ?? savedPermissions)
      const allSelected = items.every((item) => base.has(item.code))
      for (const item of items) {
        if (allSelected) base.delete(item.code)
        else base.add(item.code)
      }
      return [...base]
    })
  }

  const toggleMenu = (node: MenuNode) => {
    setMenuDraft((prev) => {
      const base = new Set(prev ?? savedMenuIds)
      const ids = collectIds(node)
      const fullySelected = ids.every((id) => base.has(id))
      for (const id of ids) {
        if (fullySelected) base.delete(id)
        else base.add(id)
      }
      let parentId = node.parentId
      while (parentId) {
        const parent = menuNodeIndex.get(parentId)
        if (!parent) break
        const siblingIds = parent.children.flatMap(collectIds)
        if (siblingIds.length > 0 && siblingIds.every((id) => base.has(id))) base.add(parent.id)
        else base.delete(parent.id)
        parentId = parent.parentId
      }
      return [...base]
    })
  }

  const toggleCollapse = (id: number) => {
    setCollapsedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  if (!allowed) return <ForbiddenState permission="system:role:list" />

  if (!validId) {
    return <ErrorState error={new Error('角色 ID 不合法，请从角色列表重新进入')} />
  }

  const backLink = (
    <Link
      to="/system/roles"
      className="inline-flex items-center gap-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-3.5" />
      返回角色列表
    </Link>
  )

  if (roleQuery.isPending) {
    return (
      <div className="space-y-4">
        {backLink}
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-10 w-64 rounded-lg" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    )
  }

  if (roleQuery.isError || !role) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorState
          error={roleQuery.error ?? new Error('角色不存在或已被删除')}
          onRetry={() => void roleQuery.refetch()}
        />
      </div>
    )
  }

  const selectedPermissionCount = permSelected.size
  const totalPermissionCount = catalog?.permissions.length ?? 0
  const isSuperAdmin = role.code === 'super_admin'

  return (
    <div className="space-y-4">
      {backLink}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex flex-wrap items-center gap-2 text-[15px] font-medium">
          {role.name}
          {role.builtin ? (
            <Badge variant="warning" className="font-normal">
              内置角色
            </Badge>
          ) : (
            <Badge variant="outline" className="font-normal">
              自定义角色
            </Badge>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <KeyRound className="size-3.5" />
            权限点 <span className="tabular text-foreground">{selectedPermissionCount}</span>
            {totalPermissionCount > 0 && <span className="tabular">/ {totalPermissionCount}</span>}
          </span>
          <span className="flex items-center gap-1">
            <ListTree className="size-3.5" />
            菜单 <span className="tabular text-foreground">{menuSelected.size}</span>
          </span>
          <span className="flex items-center gap-1">
            <ShieldCheck className="size-3.5" />
            用户 <span className="tabular text-foreground">{role.userCount}</span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-[11px] text-muted-foreground">
        <span className="font-mono text-[11px] text-foreground">{role.code}</span>
        <span className="opacity-40">·</span>
        <span>继承自 {role.parentId > 0 ? `角色 #${role.parentId}` : '无（顶级角色）'}</span>
        <span className="opacity-40">·</span>
        <span>保存后写入审计链（SYS_ROLE_GRANTED），在线会话权限随之收敛。</span>
      </div>

      {isSuperAdmin && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <div className="font-medium text-warning">super_admin 为初始化专用角色</div>
            <div className="text-muted-foreground">
              完成三员账号配置后应对初始超管降权（AUTHZ-04 / OPS-03）；保存本页授权需具备{' '}
              <span className="font-mono">system:role:grant</span>。
            </div>
          </div>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="permissions">
            权限点授权
            {permDirty && (
              <span title="有未保存的变更" className="size-1.5 rounded-full bg-warning" aria-hidden />
            )}
          </TabsTrigger>
          <TabsTrigger value="menus">
            菜单授权
            {menuDirty && (
              <span title="有未保存的变更" className="size-1.5 rounded-full bg-warning" aria-hidden />
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="permissions">
          <Card className="animate-rise gap-0 py-0">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <KeyRound className="size-4 text-primary" />
                权限点授权
                <span className="text-[11px] font-normal text-muted-foreground">
                  已选 {selectedPermissionCount} / {totalPermissionCount}
                </span>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="按名称、code 或模块过滤"
                  className="h-8 w-52 text-[12px]"
                />
                <Label
                  htmlFor="perm-only-selected"
                  className="cursor-pointer text-[11px] font-normal text-muted-foreground"
                >
                  <Checkbox
                    id="perm-only-selected"
                    checked={onlySelected}
                    onCheckedChange={(value) => setOnlySelected(value === true)}
                  />
                  仅看已选
                </Label>
              </div>
            </CardHeader>

            <CardContent className="space-y-2.5 py-4">
              {catalogQuery.isPending && (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              )}

              {catalogQuery.isError && (
                <ErrorState compact error={catalogQuery.error} onRetry={() => void catalogQuery.refetch()} />
              )}

              {catalogQuery.isSuccess && groups.length === 0 && (
                <EmptyState
                  title="没有匹配的权限点"
                  description={
                    onlySelected
                      ? '当前角色尚未授权任何匹配的权限点，可关闭「仅看已选」后重新选择。'
                      : '请调整关键词或模块过滤条件。'
                  }
                />
              )}

              {groups.map((group) => {
                const picked = group.items.filter((item) => permSelected.has(item.code)).length
                const allPicked = picked === group.items.length
                return (
                  <div key={group.module} className="overflow-hidden rounded-lg border border-border/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{moduleLabel(group.module)}</Badge>
                        <span className="font-mono text-[10px] text-muted-foreground">{group.module}</span>
                        <span className="text-[11px] text-muted-foreground tabular">
                          {picked} / {group.items.length}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 text-[11px] text-primary"
                        onClick={() => toggleModule(group.items)}
                      >
                        {allPicked ? '取消全选' : '全选本组'}
                      </Button>
                    </div>
                    <div className="grid gap-0.5 p-1.5 sm:grid-cols-2 xl:grid-cols-3">
                      {group.items.map((item) => (
                        <PermissionRow
                          key={item.code}
                          item={item}
                          checked={permSelected.has(item.code)}
                          onToggle={() => togglePermission(item.code)}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}
            </CardContent>

            <SaveBar
              dirty={permDirty}
              pending={savePermissions.isPending}
              granted={granted}
              count={selectedPermissionCount}
              onSave={() => savePermissions.mutate([...permSelected])}
              onReset={() => setPermDraft(null)}
            />
          </Card>
        </TabsContent>

        <TabsContent value="menus">
          <Card className="animate-rise gap-0 py-0">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ListTree className="size-4 text-primary" />
                菜单授权
                <span className="text-[11px] font-normal text-muted-foreground">
                  已选 {menuSelected.size} 项 · 父子联动
                </span>
              </CardTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMenuDraft([...menuNodeIndex.values()].map((node) => node.id))}
                >
                  全选
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setMenuDraft([])}>
                  清空
                </Button>
              </div>
            </CardHeader>

            <CardContent className="py-3">
              {catalogQuery.isPending && (
                <div className="space-y-2">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-full" />
                  ))}
                </div>
              )}

              {catalogQuery.isError && (
                <ErrorState compact error={catalogQuery.error} onRetry={() => void catalogQuery.refetch()} />
              )}

              {catalogQuery.isSuccess && (catalog?.menus.length ?? 0) === 0 && (
                <EmptyState title="暂无菜单数据" description="后端未返回可授权的菜单树。" />
              )}

              {(catalog?.menus ?? []).map((node) => (
                <MenuTreeNode
                  key={node.id}
                  node={node}
                  depth={0}
                  collapsedIds={collapsedIds}
                  checkedIds={menuSelected}
                  onToggleCheck={toggleMenu}
                  onToggleCollapse={toggleCollapse}
                />
              ))}
            </CardContent>

            <SaveBar
              dirty={menuDirty}
              pending={saveMenus.isPending}
              granted={granted}
              count={menuSelected.size}
              onSave={() => saveMenus.mutate([...menuSelected])}
              onReset={() => setMenuDraft(null)}
            />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
