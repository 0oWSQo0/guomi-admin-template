import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Info } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api/endpoints'
import type { MenuNode, PermissionItem } from '@/lib/api/types'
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

type MenuRow = { node: MenuNode; depth: number }

function moduleLabel(module: string) {
  return MODULE_LABEL[module] ?? module
}

function flattenMenus(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => [node, ...flattenMenus(node.children ?? [])])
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
  const [moduleFilter, setModuleFilter] = useState('')

  const allMenus = useMemo(() => flattenMenus(menusQuery.data ?? []), [menusQuery.data])
  const permissions = useMemo(() => catalogQuery.data?.permissions ?? [], [catalogQuery.data])

  const visibleRows = useMemo(() => {
    const rows: MenuRow[] = []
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
      if (moduleFilter && item.module !== moduleFilter) return false
      if (!kw) return true
      return item.code.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw)
    })
  }, [permissions, keyword, moduleFilter])

  const toggleCollapse = (id: number) => {
    setCollapsedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  if (!allowed) return <ForbiddenState permission="system:menu:list" />

  const treeColumns: ColumnDef<MenuRow>[] = [
    {
      id: 'name',
      header: '名称',
      className: 'min-w-[260px]',
      cell: ({ node, depth }) => {
        const hasChildren = node.children.length > 0
        const collapsed = collapsedIds.includes(node.id)
        return (
          <span className="flex items-center gap-1" style={{ paddingLeft: depth * 16 }}>
            {hasChildren ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-5 shrink-0"
                aria-label={collapsed ? `展开 ${node.name}` : `收起 ${node.name}`}
                aria-expanded={!collapsed}
                onClick={() => toggleCollapse(node.id)}
              >
                <ChevronRight
                  className={cn('size-3.5 transition-transform duration-200', !collapsed && 'rotate-90')}
                />
              </Button>
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <span className="text-[12px] whitespace-nowrap">{node.name}</span>
          </span>
        )
      },
    },
    {
      id: 'code',
      header: '编码',
      className: 'font-mono text-[11px] text-muted-foreground',
      cell: (row) => row.node.code,
    },
    {
      id: 'path',
      header: '路径',
      className: 'font-mono text-[11px] text-muted-foreground',
      cell: (row) => row.node.path || '—',
    },
    {
      id: 'type',
      header: '类型',
      cell: (row) => (
        <Badge variant={row.node.type === 'dir' ? 'secondary' : 'outline'}>
          {row.node.type === 'dir' ? '目录' : '菜单'}
        </Badge>
      ),
    },
    {
      id: 'icon',
      header: '图标',
      className: 'font-mono text-[11px] text-muted-foreground',
      cell: (row) => row.node.icon || '—',
    },
    {
      id: 'sort',
      header: '排序',
      align: 'right',
      width: '80px',
      className: 'tabular text-[11px] text-muted-foreground',
      cell: (row) => row.node.sort,
    },
    {
      id: 'visible',
      header: '可见',
      width: '90px',
      cell: (row) => (
        <Badge variant={row.node.visible ? 'success' : 'outline'}>
          {row.node.visible ? '显示' : '隐藏'}
        </Badge>
      ),
    },
    {
      id: 'module',
      header: '模块',
      className: 'text-[11px] text-muted-foreground',
      cell: (row) => moduleLabel(row.node.module),
    },
  ]

  const permissionColumns: ColumnDef<PermissionItem>[] = [
    {
      id: 'code',
      header: '权限编码',
      sortValue: (row) => row.code,
      className: 'font-mono text-[11px]',
      cell: (row) => row.code,
    },
    {
      id: 'name',
      header: '名称',
      sortValue: (row) => row.name,
      cell: (row) => row.name,
    },
    {
      id: 'module',
      header: '模块',
      sortValue: (row) => row.module,
      className: 'text-[11px] text-muted-foreground',
      cell: (row) => moduleLabel(row.module),
    },
    {
      id: 'type',
      header: '类型',
      sortValue: (row) => row.type,
      cell: (row) => <Badge variant="outline">{TYPE_LABEL[row.type] ?? row.type}</Badge>,
    },
  ]

  const permissionFilters: FilterDef[] = [
    { kind: 'text', id: 'keyword', label: '关键字', placeholder: 'code 或名称', width: '11rem' },
    {
      kind: 'select',
      id: 'module',
      label: '模块',
      allLabel: '全部模块',
      options: permissionModules.map((module) => ({ value: module, label: moduleLabel(module) })),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <Info className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          当前契约只提供菜单与权限点查询，节点随构建期注册表发布，本页不提供写入入口。
        </span>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="tree">菜单树</TabsTrigger>
          <TabsTrigger value="permissions">权限点目录</TabsTrigger>
        </TabsList>

        <TabsContent value="tree">
          <DataTable
            columns={treeColumns}
            rows={menusQuery.data ? visibleRows : undefined}
            rowKey={(row) => row.node.id}
            loading={menusQuery.isPending}
            error={menusQuery.isError ? menusQuery.error : undefined}
            onRetry={() => void menusQuery.refetch()}
            empty={{ title: '暂无菜单' }}
            toolbarLeading={
              <>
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
              </>
            }
            toolbar={
              <span className="text-[11px] text-muted-foreground">共 {allMenus.length} 个节点</span>
            }
          />
        </TabsContent>

        <TabsContent value="permissions">
          <DataTable
            columns={permissionColumns}
            rows={catalogQuery.data ? filteredPermissions : undefined}
            rowKey={(row) => row.code}
            loading={catalogQuery.isPending}
            error={catalogQuery.isError ? catalogQuery.error : undefined}
            onRetry={() => void catalogQuery.refetch()}
            empty={{ title: '没有匹配的权限点' }}
            filters={permissionFilters}
            filterValues={{ keyword, module: moduleFilter }}
            onFilterChange={(id, value) => {
              if (id === 'keyword') setKeyword(value)
              else setModuleFilter(value)
            }}
            onFilterReset={() => {
              setKeyword('')
              setModuleFilter('')
            }}
            toolbar={
              <span className="text-[11px] text-muted-foreground">
                {filteredPermissions.length} / {permissions.length}
              </span>
            }
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
