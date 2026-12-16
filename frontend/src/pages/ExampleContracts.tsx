import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, FileDown, LockKeyhole, Pencil, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ExampleContract } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<ExampleContract['status'], { label: string; variant: BadgeVariant }> = {
  draft: { label: '草稿', variant: 'outline' },
  pending: { label: '待审批', variant: 'warning' },
  approved: { label: '已审批', variant: 'success' },
  archived: { label: '已归档', variant: 'secondary' },
}

const NEXT_STATUS: Record<ExampleContract['status'], ExampleContract['status'][]> = {
  draft: ['pending'],
  pending: ['approved', 'draft'],
  approved: ['archived'],
  archived: [],
}

const LEVEL_META: Record<ExampleContract['level'], { label: string; variant: BadgeVariant }> = {
  public: { label: '公开', variant: 'outline' },
  internal: { label: '内部', variant: 'secondary' },
  sensitive: { label: '敏感', variant: 'destructive' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '编号 / 标题 / 相对方', width: '14rem' },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: (Object.keys(STATUS_META) as ExampleContract['status'][]).map((status) => ({
      value: status,
      label: STATUS_META[status].label,
    })),
  },
]

type Form = {
  title: string
  counterparty: string
  amount: string
  contactPhone: string
  level: ExampleContract['level']
  status: ExampleContract['status']
}

const EMPTY_FORM: Form = {
  title: '',
  counterparty: '',
  amount: '0',
  contactPhone: '',
  level: 'internal',
  status: 'draft',
}

function formatAmount(amount: number) {
  return `¥ ${amount.toLocaleString('zh-CN')}`
}

export function ExampleContractsPage() {
  const can = usePermission()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/dev/example', {
    keyword: '',
    status: '',
    page: 1,
    pageSize: 20,
  })

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ExampleContract | null>(null)
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [detail, setDetail] = useState<ExampleContract | null>(null)

  const allowed = can('dev:example:view')
  const canCreate = can('dev:example:create')
  const canUpdate = can('dev:example:update')

  const contracts = useQuery({
    queryKey: ['example-contracts', filters.keyword, filters.status, filters.page, filters.pageSize],
    queryFn: () =>
      api.examples.contracts({
        keyword: filters.keyword,
        status: filters.status,
        page: Number(filters.page),
        pageSize: Number(filters.pageSize),
      }),
    enabled: allowed,
  })

  const audits = useQuery({
    queryKey: ['example-contract-audit', detail?.id],
    queryFn: () => api.examples.audit(detail!.id),
    enabled: Boolean(detail),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['example-contracts'] })
    void queryClient.invalidateQueries({ queryKey: ['example-contract-audit'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const save = useMutation({
    mutationFn: () =>
      editing
        ? api.examples.update(editing.id, {
            title: form.title.trim(),
            counterparty: form.counterparty.trim(),
            amount: Number(form.amount) || 0,
            contactPhone: form.contactPhone.trim(),
            level: form.level,
            status: form.status,
          })
        : api.examples.create({
            title: form.title.trim(),
            counterparty: form.counterparty.trim(),
            amount: Number(form.amount) || 0,
            contactPhone: form.contactPhone.trim(),
            level: form.level,
            status: 'draft',
          }),
    onSuccess: () => {
      toast.success(editing ? '合同已更新并写入审计' : '合同已创建')
      setFormOpen(false)
      setEditing(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  if (!allowed) return <ForbiddenState permission="dev:example:view" />

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    save.reset()
    setFormOpen(true)
  }

  const openEdit = (row: ExampleContract) => {
    setEditing(row)
    setForm({
      title: row.title,
      counterparty: row.counterparty,
      amount: String(row.amount),
      contactPhone: row.contactPhone.includes('*') ? '' : row.contactPhone,
      level: row.level,
      status: row.status,
    })
    save.reset()
    setFormOpen(true)
  }

  const columns: ColumnDef<ExampleContract>[] = [
    {
      id: 'code',
      header: '合同',
      sortValue: (row) => row.code,
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium" title={row.title}>
            {row.title}
          </div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.code}</div>
        </div>
      ),
    },
    {
      id: 'counterparty',
      header: '相对方',
      sortValue: (row) => row.counterparty,
      cell: (row) => <span className="text-[12px]">{row.counterparty}</span>,
    },
    {
      id: 'amount',
      header: '金额',
      align: 'right',
      sortValue: (row) => row.amount,
      cell: (row) => <span className="font-mono text-[12px] tabular">{formatAmount(row.amount)}</span>,
    },
    {
      id: 'phone',
      header: '联系人（加密字段）',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 font-mono text-[12px]">
          {row.contactPhone.includes('*') && <LockKeyhole className="size-3 text-muted-foreground" />}
          {row.contactPhone}
        </span>
      ),
    },
    {
      id: 'level',
      header: '分级',
      sortValue: (row) => row.level,
      cell: (row) => {
        const meta = LEVEL_META[row.level]
        return (
          <Badge variant={meta.variant} className="font-normal">
            {meta.label}
          </Badge>
        )
      },
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => {
        const meta = STATUS_META[row.status]
        return (
          <Badge variant={meta.variant} className="font-normal">
            {meta.label}
          </Badge>
        )
      },
    },
    {
      id: 'updatedAt',
      header: '更新',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.updatedAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.owner}</div>
        </>
      ),
    },
  ]

  const actions: RowAction<ExampleContract>[] = [
    { id: 'detail', label: '详情', icon: Eye, inline: true, onSelect: setDetail },
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      permission: 'dev:example:update',
      onSelect: openEdit,
    },
    {
      id: 'export',
      label: '申请导出',
      icon: FileDown,
      inline: true,
      permission: 'data:export:create',
      onSelect: () => navigate('/data/export-approvals'),
    },
  ]

  const nextStatuses = editing ? NEXT_STATUS[editing.status] : []

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-muted-foreground">
          示例模块：加密字段、脱敏、状态流转、审计与导出审批，可直接复制改造。
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void contracts.refetch()}>
            <RefreshCw className={contracts.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
          {canCreate && (
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-3.5" />
              新建合同
            </Button>
          )}
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={contracts.data ? contracts.data.items : undefined}
        rowKey={(row) => row.id}
        loading={contracts.isPending}
        error={contracts.isError ? contracts.error : undefined}
        onRetry={() => void contracts.refetch()}
        empty={{ title: '暂无合同' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, status: filters.status }}
        onFilterChange={(id, value) => {
          if (id === 'keyword') setFilter({ keyword: value, page: 1 })
          if (id === 'status') setFilter({ status: value, page: 1 })
        }}
        onFilterReset={resetFilters}
        pagination={{
          page: Number(filters.page),
          pageSize: Number(filters.pageSize),
          total: contracts.data?.total ?? 0,
          onPageChange: (page) => setFilter({ page }),
          onPageSizeChange: (pageSize) => setFilter({ pageSize, page: 1 }),
        }}
        actions={actions}
        actionsWidth="w-28"
        footerNote="手机号为 SM4-GCM 加密字段；无 data:field:view 权限时服务端直接返回脱敏值。"
      />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑合同' : '新建合同'}</DialogTitle>
            <DialogDescription>{editing ? editing.code : '新建后状态为草稿'}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="contract-title" className="text-[11px] text-muted-foreground">
                标题
              </Label>
              <Input
                id="contract-title"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract-party" className="text-[11px] text-muted-foreground">
                相对方
              </Label>
              <Input
                id="contract-party"
                value={form.counterparty}
                onChange={(event) => setForm((prev) => ({ ...prev, counterparty: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract-amount" className="text-[11px] text-muted-foreground">
                金额（元）
              </Label>
              <Input
                id="contract-amount"
                type="number"
                min={0}
                value={form.amount}
                onChange={(event) => setForm((prev) => ({ ...prev, amount: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract-phone" className="text-[11px] text-muted-foreground">
                联系人手机号
              </Label>
              <Input
                id="contract-phone"
                className="font-mono"
                value={form.contactPhone}
                placeholder={editing?.contactPhone.includes('*') ? '无权限查看原值，可重新填写' : '11 位手机号'}
                onChange={(event) => setForm((prev) => ({ ...prev, contactPhone: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">数据分级</Label>
              <Select
                value={form.level}
                onValueChange={(value) => setForm((prev) => ({ ...prev, level: value as ExampleContract['level'] }))}
              >
                <SelectTrigger aria-label="数据分级">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(LEVEL_META) as ExampleContract['level'][]).map((level) => (
                    <SelectItem key={level} value={level}>
                      {LEVEL_META[level].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {editing && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-[11px] text-muted-foreground">状态流转</Label>
                <Select
                  value={form.status}
                  onValueChange={(value) => setForm((prev) => ({ ...prev, status: value as ExampleContract['status'] }))}
                >
                  <SelectTrigger aria-label="状态流转">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={editing.status}>{STATUS_META[editing.status].label}（当前）</SelectItem>
                    {nextStatuses.map((status) => (
                      <SelectItem key={status} value={status}>
                        {STATUS_META[status].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={save.isPending || !form.title.trim() || !form.counterparty.trim()}
              onClick={() => save.mutate()}
            >
              {save.isPending ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{detail?.title}</DialogTitle>
            <DialogDescription>
              {detail?.code} · {detail?.counterparty}
            </DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <div>
                  <div className="text-[11px] text-muted-foreground">金额</div>
                  <div className="font-mono">{formatAmount(detail.amount)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">联系人（SM4-GCM）</div>
                  <div className="inline-flex items-center gap-1 font-mono">
                    {detail.contactPhone.includes('*') && <LockKeyhole className="size-3" />}
                    {detail.contactPhone}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">分级 / 状态</div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={LEVEL_META[detail.level].variant} className="font-normal">
                      {LEVEL_META[detail.level].label}
                    </Badge>
                    <Badge variant={STATUS_META[detail.status].variant} className="font-normal">
                      {STATUS_META[detail.status].label}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">负责人 / 更新</div>
                  <div>
                    {detail.owner} · {formatDateTime(detail.updatedAt)}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] text-muted-foreground">审计轨迹</div>
                <div className="max-h-52 overflow-y-auto rounded-lg border border-border">
                  {audits.isPending ? (
                    <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">加载中…</div>
                  ) : audits.data && audits.data.length > 0 ? (
                    audits.data.map((item, index) => (
                      <div key={`${item.occurredAt}-${index}`} className="border-b border-border px-3 py-2 last:border-0">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-mono">{item.action}</span>
                          <span className="tabular text-[10px] text-muted-foreground">
                            {formatDateTime(item.occurredAt)}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {item.actorName} · {item.detail}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">暂无审计记录</div>
                  )}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            {canUpdate && detail && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  openEdit(detail)
                  setDetail(null)
                }}
              >
                <Pencil className="size-3.5" />
                编辑
              </Button>
            )}
            <Button size="sm" onClick={() => setDetail(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
