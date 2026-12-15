import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Info, KeyRound, Layers, ListTree, Search } from 'lucide-react'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'

import { EmptyState, ErrorState, ForbiddenState, PageHeader } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api/endpoints'
import type { MenuNode } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

const MODULE_LABEL: Record<string, string> = {
  system: '系统模块',
  audit: '审计模块',
  biz: '业务模块',
}

const TYPE_LABEL: Record<string, string> = {
  api: '接口',
  button: '按钮',
  menu: '菜单',
}

function moduleLabel(module: string) {
  return MODULE_LABEL[module] ?? module
}

function flattenMenus(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => [node, ...flattenMenus(node.children)])
}

function StatCard({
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

export function MenusPage() {
  const can = usePermission()
  const allowed = can('system:menu:list')

  const menusQuery = useQuery({
    queryKey: ['menus', 'all'],
    queryFn: api.menus.all,
    enabled: allowed,
    staleTime: 5 * 60_000,
  })
  const catalogQuery = useQuery({
    queryKey: ['roles', 'catalog'],
    queryFn: api.roles.catalog,
    enabled: allowed,
    staleTime: 5 * 60_000,
  })

  const [tab, setTab] = useState('tree')
  const [collapsedIds, setCollapsedIds] = useState<number[]>([])
  const [keyword, setKeyword] = useState('')
  const [moduleFilter, setModuleFilter] = useState('all')

  const allMenus = useMemo(() => flattenMenus(menusQuery.data ?? []), [menusQuery.data])
  const permissions = useMemo(() => catalogQuery.data?.permissions ?? [], [catalogQuery.data])

  const moduleCount = useMemo(() => {
    const modules = new Set<string>()
    for (const menu of allMenus) if (menu.module) modules.add(menu.module)
    for (const item of permissions) if (item.module) modules.add(item.module)
    return modules.size
  }, [allMenus, permissions])

  const visibleRows = useMemo(() => {
    const rows: Array<{ node: MenuNode; depth: number }> = []
    const walk = (nodes: MenuNode[], depth: number) => {
      for (const node of nodes) {
        rows.push({ node, depth })
        if (!collapsedIds.includes(node.id)) walk(node.children, depth + 1)
      }
    }
    walk(menusQuery.data ?? [], 0)
    return rows
  }, [menusQuery.data, collapsedIds])

  const permissionModules = useMemo(
    () => [...new Set(permissions.map((item) => item.module))].sort(),
    [permissions],
  )

  const filteredPermissions = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    return permissions.filter((item) => {
      if (moduleFilter !== 'all' && item.module !== moduleFilter) return false
      if (!kw) return true
      return item.code.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw)
    })
  }, [permissions, keyword, moduleFilter])

  const toggleCollapse = (id: number) => {
    setCollapsedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  if (!allowed) return <ForbiddenState permission="system:menu:list" />

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="身份与权限 · AUTHZ-01"
        title="菜单与权限"
        description="菜单与权限点在构建期随模块注册（路由、菜单、权限码同源声明），运行期按当前账号的授权装配导航与按钮，不做远程模块加载。"
      />

      <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-[12px]">
        <Info className="mt-0.5 size-4 shrink-0 text-info" />
        <div>
          <div className="font-medium text-info">M1 只读：契约未覆盖菜单与权限点写入</div>
          <div className="text-muted-foreground">
            当前 OpenAPI
            契约（1.0.0-M1）仅提供菜单查询与权限点目录，未定义菜单/权限点的增删改接口，因此本页不提供新增或编辑入口；模块变更需随版本发布（构建期注册）。
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          index={0}
          label="菜单数"
          icon={ListTree}
          value={menusQuery.isPending ? '—' : allMenus.length}
          hint="含目录（dir）与菜单（menu）节点"
        />
        <StatCard
          index={1}
          label="权限点数"
          icon={KeyRound}
          value={catalogQuery.isPending ? '—' : permissions.length}
          hint="接口与按钮级权限码总量"
        />
        <StatCard
          index={2}
          label="模块数"
          icon={Layers}
          value={menusQuery.isPending && catalogQuery.isPending ? '—' : moduleCount}
          hint="菜单与权限点覆盖的注册模块"
        />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="tree">菜单树</TabsTrigger>
          <TabsTrigger value="permissions">权限点目录</TabsTrigger>
        </TabsList>

        <TabsContent value="tree">
          <Card className="animate-rise gap-0 py-0">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ListTree className="size-4 text-primary" />
                菜单树
                <span className="text-[11px] font-normal text-muted-foreground">
                  共 {allMenus.length} 个节点
                </span>
              </CardTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCollapsedIds([])}
                  disabled={collapsedIds.length === 0}
                >
                  全部展开
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setCollapsedIds(
                      allMenus.filter((node) => node.children.length > 0).map((node) => node.id),
                    )
                  }
                  disabled={allMenus.every((node) => node.children.length === 0)}
                >
                  全部收起
                </Button>
              </div>
            </CardHeader>

            <CardContent className="py-2">
              {menusQuery.isPending && (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-full" />
                  ))}
                </div>
              )}

              {menusQuery.isError && (
                <ErrorState compact error={menusQuery.error} onRetry={() => void menusQuery.refetch()} />
              )}

              {menusQuery.isSuccess && allMenus.length === 0 && (
                <EmptyState title="暂无菜单" description="后端未返回任何菜单节点。" />
              )}

              {allMenus.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>名称</TableHead>
                      <TableHead>编码</TableHead>
                      <TableHead>路径</TableHead>
                      <TableHead>类型</TableHead>
                      <TableHead>图标</TableHead>
                      <TableHead className="text-right">排序</TableHead>
                      <TableHead>可见</TableHead>
                      <TableHead>模块</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleRows.map(({ node, depth }) => {
                      const hasChildren = node.children.length > 0
                      const collapsed = collapsedIds.includes(node.id)
                      return (
                        <TableRow key={node.id}>
                          <TableCell>
                            <span className="flex items-center gap-1.5" style={{ paddingLeft: depth * 16 }}>
                              {hasChildren ? (
                                <button
                                  type="button"
                                  aria-label={collapsed ? `展开 ${node.name}` : `收起 ${node.name}`}
                                  onClick={() => toggleCollapse(node.id)}
                                  className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
                                >
                                  <ChevronRight
                                    className={cn(
                                      'size-3.5 transition-transform duration-200',
                                      !collapsed && 'rotate-90',
                                    )}
                                  />
                                </button>
                              ) : (
                                <span className="size-4 shrink-0" />
                              )}
                              <span className="text-[12px] whitespace-nowrap">{node.name}</span>
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {node.code}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {node.path || '—'}
                          </TableCell>
                          <TableCell>
                            <Badge variant={node.type === 'dir' ? 'secondary' : 'outline'}>
                              {node.type === 'dir' ? '目录' : '菜单'}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {node.icon || '—'}
                          </TableCell>
                          <TableCell className="text-right tabular text-[11px] text-muted-foreground">
                            {node.sort}
                          </TableCell>
                          <TableCell>
                            <Badge variant={node.visible ? 'success' : 'outline'}>
                              {node.visible ? '显示' : '隐藏'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-[11px] text-muted-foreground">
                            {moduleLabel(node.module)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="permissions">
          <Card className="animate-rise gap-0 py-0">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <KeyRound className="size-4 text-primary" />
                权限点目录
                <span className="text-[11px] font-normal text-muted-foreground">
                  {filteredPermissions.length} / {permissions.length}
                </span>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                    placeholder="按 code 或名称过滤"
                    className="h-8 w-52 pl-7 text-[12px]"
                  />
                </div>
                <Select value={moduleFilter} onValueChange={setModuleFilter}>
                  <SelectTrigger size="sm" className="w-36 text-[12px]">
                    <SelectValue placeholder="全部模块" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部模块</SelectItem>
                    {permissionModules.map((module) => (
                      <SelectItem key={module} value={module}>
                        {moduleLabel(module)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="py-2">
              {catalogQuery.isPending && (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-full" />
                  ))}
                </div>
              )}

              {catalogQuery.isError && (
                <ErrorState compact error={catalogQuery.error} onRetry={() => void catalogQuery.refetch()} />
              )}

              {catalogQuery.isSuccess && filteredPermissions.length === 0 && (
                <EmptyState title="没有匹配的权限点" description="请调整关键词或模块筛选条件后重试。" />
              )}

              {filteredPermissions.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>权限编码</TableHead>
                      <TableHead>名称</TableHead>
                      <TableHead>模块</TableHead>
                      <TableHead>类型</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPermissions.map((item) => (
                      <TableRow key={item.code}>
                        <TableCell className="font-mono text-[11px]">{item.code}</TableCell>
                        <TableCell className="text-[12px]">{item.name}</TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {moduleLabel(item.module)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{TYPE_LABEL[item.type] ?? item.type}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="text-[10px] text-muted-foreground">
        新增模块或权限点时需同步更新构建期注册表与后端 seed，前端不提供运行期写入口。
      </div>
    </div>
  )
}
