import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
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
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { RoleView } from '@/lib/api/types'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '角色', placeholder: '角色编码或名称', width: '14rem' },
  {
    kind: 'select',
    id: 'required',
    label: 'TOTP',
    options: [
      { value: 'yes', label: '要求 TOTP' },
      { value: 'no', label: '不要求' },
    ],
    width: '9rem',
  },
]

export function MfaPoliciesPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/mfa-policies', {
    keyword: '',
    required: '',
  })
  const [editing, setEditing] = useState<RoleView | null>(null)
  const [required, setRequired] = useState(false)

  const allowed = can('auth:totp:policy')
  const roles = useQuery({ queryKey: ['roles'], queryFn: api.roles.list, enabled: allowed })

  const save = useMutation({
    mutationFn: () => api.roles.setTotp(editing!.id, required),
    onSuccess: () => {
      toast.success('角色 TOTP 策略已更新')
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['roles'] })
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  if (!allowed) return <ForbiddenState permission="auth:totp:policy" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (roles.data ?? []).filter((role) => {
    if (keyword && !`${role.code} ${role.name}`.toLowerCase().includes(keyword)) return false
    if (filters.required === 'yes' && !role.totpRequired) return false
    if (filters.required === 'no' && role.totpRequired) return false
    return true
  })

  const columns: ColumnDef<RoleView>[] = [
    {
      id: 'role',
      header: '角色',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div>
          <div className="text-[12px] font-medium">{row.name}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.code}</div>
        </div>
      ),
    },
    {
      id: 'required',
      header: 'TOTP 策略',
      sortValue: (row) => (row.totpRequired ? 0 : 1),
      cell: (row) => (
        <Badge variant={row.totpRequired ? 'success' : 'secondary'} className="font-normal">
          {row.totpRequired ? '要求 TOTP' : '默认关闭'}
        </Badge>
      ),
    },
    {
      id: 'users',
      header: '角色人数',
      sortValue: (row) => row.userCount,
      cell: (row) => <span className="tabular">{row.userCount}</span>,
    },
    {
      id: 'builtin',
      header: '类型',
      cell: (row) => (
        <span className="text-[11px] text-muted-foreground">{row.builtin ? '内置' : '自定义'}</span>
      ),
    },
  ]

  const actions: RowAction<RoleView>[] = [
    {
      id: 'edit',
      label: '配置策略',
      icon: ShieldCheck,
      inline: true,
      onSelect: (row) => {
        setRequired(Boolean(row.totpRequired))
        setEditing(row)
      },
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          TOTP 默认关闭、可按角色要求；UKey 与证书实机登录由 AUTH-05 在 V1.1 交付。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={roles.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={roles.isPending}
        error={roles.isError ? roles.error : undefined}
        onRetry={() => void roles.refetch()}
        empty={{ title: '暂无角色' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, required: filters.required }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-24"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={roles.isFetching} onClick={() => void roles.refetch()}>
            <RefreshCw className={roles.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
        }
      />

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>认证策略 · {editing?.name}</DialogTitle>
            <DialogDescription>角色要求 TOTP 时，已绑定账号登录需二次校验，未绑定账号登录后须先绑定。</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
            <div className="text-[12px]">要求 TOTP</div>
            <Switch checked={required} onCheckedChange={setRequired} aria-label="要求 TOTP" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
