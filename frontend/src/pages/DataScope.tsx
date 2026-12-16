import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, RefreshCw, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { DataScopeType, RoleDataScope } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const SCOPE_LABELS: Record<DataScopeType, string> = {
  all: '全部数据',
  dept: '本部门',
  subtree: '本部门及下级',
  self: '仅本人',
  custom: '自定义组织',
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '角色', placeholder: '角色编码或名称', width: '14rem' },
  {
    kind: 'select',
    id: 'scope',
    label: '数据范围',
    options: (Object.keys(SCOPE_LABELS) as DataScopeType[]).map((value) => ({
      value,
      label: SCOPE_LABELS[value],
    })),
    width: '11rem',
  },
]

function rowFilter(scope: DataScopeType, deptIds: number[], selfUserId?: number) {
  if (scope === 'all') return '1 = 1'
  if (scope === 'self') return `user_id = ${selfUserId ?? ':currentUser'}`
  if (deptIds.length > 0) return `dept_id IN (${deptIds.join(', ')})`
  return 'dept_id = :currentDept'
}

export function DataScopePage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/data-scope', {
    keyword: '',
    scope: '',
  })
  const [editing, setEditing] = useState<RoleDataScope | null>(null)
  const [form, setForm] = useState<{ scope: DataScopeType; deptIds: number[] }>({
    scope: 'dept',
    deptIds: [],
  })
  const [previewing, setPreviewing] = useState<RoleDataScope | null>(null)

  const allowed = can('authz:scope:view')
  const canManage = can('authz:scope:manage')
  const scopes = useQuery({ queryKey: ['authz', 'scopes'], queryFn: api.authz.scopes, enabled: allowed })
  const roles = useQuery({ queryKey: ['roles'], queryFn: api.roles.list, enabled: allowed })
  const departments = useQuery({
    queryKey: ['departments'],
    queryFn: api.departments.list,
    enabled: allowed,
  })

  const save = useMutation({
    mutationFn: () =>
      api.roles.setDataScope(editing!.roleId, {
        scope: form.scope,
        customDeptIds: form.deptIds,
      }),
    onSuccess: () => {
      toast.success('数据范围已更新')
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['authz', 'scopes'] })
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  if (!allowed) return <ForbiddenState permission="authz:scope:view" />

  const deptName = (id: number) =>
    departments.data?.find((dept) => dept.id === id)?.name ?? `#${id}`
  const userCount = (roleId: number) =>
    roles.data?.find((role) => role.id === roleId)?.userCount ?? 0

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (scopes.data?.roles ?? []).filter((row) => {
    if (keyword && !`${row.roleCode} ${row.roleName}`.toLowerCase().includes(keyword)) return false
    if (filters.scope && row.scope !== filters.scope) return false
    return true
  })

  const openEdit = (row: RoleDataScope) => {
    setForm({ scope: row.scope, deptIds: [...row.customDeptIds] })
    setEditing(row)
  }

  const columns: ColumnDef<RoleDataScope>[] = [
    {
      id: 'role',
      header: '角色',
      sortValue: (row) => row.roleName,
      cell: (row) => (
        <div>
          <div className="text-[12px] font-medium">{row.roleName}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.roleCode}</div>
        </div>
      ),
    },
    {
      id: 'scope',
      header: '数据范围',
      sortValue: (row) => row.scope,
      cell: (row) => (
        <Badge variant={row.scope === 'all' ? 'warning' : 'secondary'} className="font-normal">
          {SCOPE_LABELS[row.scope]}
        </Badge>
      ),
    },
    {
      id: 'depts',
      header: '组织范围',
      cell: (row) =>
        row.scope === 'all' || row.scope === 'self' || row.customDeptIds.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">—</span>
        ) : (
          <span className="text-[11px]">{row.customDeptIds.map(deptName).join('、')}</span>
        ),
    },
    {
      id: 'users',
      header: '角色人数',
      sortValue: (row) => userCount(row.roleId),
      cell: (row) => <span className="tabular">{userCount(row.roleId)}</span>,
    },
    {
      id: 'configured',
      header: '状态',
      cell: (row) => (
        <span className="text-[11px] text-muted-foreground">{row.configured ? '已配置' : '未配置'}</span>
      ),
    },
    {
      id: 'updated',
      header: '最近变更',
      sortValue: (row) => row.updatedAt ?? '',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{row.updatedAt ? formatDateTime(row.updatedAt) : '—'}</div>
          <div className="text-[10px] text-muted-foreground">{row.updatedBy ?? '—'}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<RoleDataScope>[] = [
    {
      id: 'preview',
      label: '过滤条件',
      icon: Eye,
      inline: true,
      onSelect: setPreviewing,
    },
    {
      id: 'edit',
      label: '配置范围',
      icon: Settings2,
      permission: 'authz:scope:manage',
      onSelect: openEdit,
    },
  ]

  const effective = scopes.data?.effective

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-[12px]">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">当前主体有效范围</span>
          <Badge variant="outline" className="font-normal">
            {effective ? SCOPE_LABELS[effective.scope as DataScopeType] ?? effective.scope : '—'}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">组织</span>
          <span>{effective?.deptIds.length ? effective.deptIds.map(deptName).join('、') : '—'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">来源角色</span>
          <span className="font-mono text-[11px]">{effective?.sources.join(' / ') || '—'}</span>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={scopes.data ? rows : undefined}
        rowKey={(row) => row.roleId}
        loading={scopes.isPending}
        error={scopes.isError ? scopes.error : undefined}
        onRetry={() => void scopes.refetch()}
        empty={{ title: '暂无数据范围配置' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, scope: filters.scope }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-32"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={scopes.isFetching} onClick={() => void scopes.refetch()}>
            <RefreshCw className={scopes.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
        }
      />

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>数据范围 · {editing?.roleName}</DialogTitle>
            <DialogDescription>越权查询返回空集，分页总数同步过滤。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">范围类型</Label>
              <Select
                value={form.scope}
                onValueChange={(value) => setForm({ ...form, scope: value as DataScopeType })}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SCOPE_LABELS) as DataScopeType[]).map((value) => (
                    <SelectItem key={value} value={value}>
                      {SCOPE_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(form.scope === 'dept' || form.scope === 'subtree' || form.scope === 'custom') && (
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">组织</Label>
                <ScrollArea className="h-[200px] rounded-lg border border-border p-2">
                  <div className="space-y-1">
                    {(departments.data ?? []).map((dept) => {
                      const depth = dept.path.split('/').filter(Boolean).length - 1
                      return (
                        <label
                          key={dept.id}
                          className="flex items-center gap-2 rounded px-1.5 py-1 text-[12px] hover:bg-muted/60"
                          style={{ paddingLeft: `${6 + depth * 14}px` }}
                        >
                          <Checkbox
                            checked={form.deptIds.includes(dept.id)}
                            onCheckedChange={(checked) =>
                              setForm({
                                ...form,
                                deptIds: checked
                                  ? [...form.deptIds, dept.id]
                                  : form.deptIds.filter((id) => id !== dept.id),
                              })
                            }
                          />
                          <span>{dept.name}</span>
                          <span className="ml-auto font-mono text-[10px] text-muted-foreground">{dept.code}</span>
                        </label>
                      )
                    })}
                  </div>
                </ScrollArea>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={
                !canManage ||
                save.isPending ||
                (form.scope === 'custom' && form.deptIds.length === 0)
              }
              onClick={() => save.mutate()}
            >
              {save.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(previewing)} onOpenChange={(open) => !open && setPreviewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>过滤条件 · {previewing?.roleName}</DialogTitle>
            <DialogDescription>服务端按该条件拼接查询，跨部门越权记录不会出现在结果与总数中。</DialogDescription>
          </DialogHeader>
          {previewing && (
            <div className="space-y-2 text-[12px]">
              <div className="flex justify-between gap-4 rounded-lg border border-border px-3 py-2">
                <span className="text-muted-foreground">范围</span>
                <span>{SCOPE_LABELS[previewing.scope]}</span>
              </div>
              <div className="flex justify-between gap-4 rounded-lg border border-border px-3 py-2">
                <span className="text-muted-foreground">组织</span>
                <span className="text-right">
                  {previewing.customDeptIds.length
                    ? previewing.customDeptIds.map(deptName).join('、')
                    : '—'}
                </span>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <div className="mb-1 text-muted-foreground">行过滤</div>
                <code className="font-mono text-[11px]">
                  {rowFilter(previewing.scope, previewing.customDeptIds, effective?.selfUserId)}
                </code>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" onClick={() => setPreviewing(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
