import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, ScanLine, ShieldCheck } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { GovernanceAction, GovernanceFinding, GovernanceIssueType } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const ISSUE_META: Record<GovernanceIssueType, { label: string; variant: BadgeVariant }> = {
  default_name: { label: '默认账号名', variant: 'destructive' },
  default_password: { label: '默认口令', variant: 'destructive' },
  shared_account: { label: '共享账号', variant: 'warning' },
  long_unused: { label: '长期未用', variant: 'outline' },
}

const SEVERITY_META: Record<GovernanceFinding['severity'], { label: string; variant: BadgeVariant }> = {
  critical: { label: '严重', variant: 'destructive' },
  high: { label: '高', variant: 'destructive' },
  medium: { label: '中', variant: 'warning' },
  low: { label: '低', variant: 'outline' },
}

const STATUS_META: Record<GovernanceFinding['status'], { label: string; variant: BadgeVariant }> = {
  open: { label: '待处置', variant: 'warning' },
  handled: { label: '已处置', variant: 'success' },
  ignored: { label: '已忽略', variant: 'secondary' },
}

const ACTIONS: Array<{ value: GovernanceAction; label: string }> = [
  { value: 'reset_password', label: '强制修改口令' },
  { value: 'disable', label: '停用账号' },
  { value: 'rename', label: '改为唯一账号' },
  { value: 'mark_shared', label: '标记共享账号' },
  { value: 'ignore', label: '忽略' },
]

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '账号', placeholder: '账号 / 姓名', width: '14rem' },
  {
    kind: 'select',
    id: 'issueType',
    label: '问题类型',
    options: (Object.keys(ISSUE_META) as GovernanceIssueType[]).map((value) => ({
      value,
      label: ISSUE_META[value].label,
    })),
    width: '10rem',
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    options: [
      { value: 'open', label: '待处置' },
      { value: 'handled', label: '已处置' },
      { value: 'ignored', label: '已忽略' },
    ],
    width: '9rem',
  },
]

export function AccountGovernancePage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/account-governance', {
    keyword: '',
    issueType: '',
    status: '',
  })
  const [handling, setHandling] = useState<GovernanceFinding | null>(null)
  const [form, setForm] = useState<{ action: GovernanceAction; note: string; newUsername: string }>({
    action: 'reset_password',
    note: '',
    newUsername: '',
  })

  const allowed = can('account:governance:view')
  const findings = useQuery({
    queryKey: ['governance', 'findings'],
    queryFn: () => api.governance.findings({ page: 1, size: 200 }),
    enabled: allowed,
  })

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['governance', 'findings'] })

  const scan = useMutation({
    mutationFn: api.governance.scan,
    onSuccess: (data) => {
      toast.success(`扫描完成，新增 ${data.findings} 项，待处置 ${data.openTotal} 项`)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '扫描失败'),
  })

  const handle = useMutation({
    mutationFn: () =>
      api.governance.handle(handling!.id, {
        action: form.action,
        note: form.note,
        newUsername: form.action === 'rename' ? form.newUsername : undefined,
      }),
    onSuccess: () => {
      toast.success('处置已提交')
      setHandling(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '处置失败'),
  })

  if (!allowed) return <ForbiddenState permission="account:governance:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (findings.data?.items ?? []).filter((row) => {
    if (keyword && !`${row.username} ${row.displayName}`.toLowerCase().includes(keyword)) return false
    if (filters.issueType && row.issueType !== filters.issueType) return false
    if (filters.status && row.status !== filters.status) return false
    return true
  })
  const open = (findings.data?.items ?? []).filter((row) => row.status === 'open').length

  const columns: ColumnDef<GovernanceFinding>[] = [
    {
      id: 'account',
      header: '账号',
      sortValue: (row) => row.username,
      cell: (row) => (
        <div>
          <div className="text-[12px]">
            <span className="font-mono">{row.username}</span>
            <span className="ml-1.5 text-muted-foreground">{row.displayName}</span>
          </div>
          <div className="text-[10px] text-muted-foreground">部门 #{row.deptId}</div>
        </div>
      ),
    },
    {
      id: 'issueType',
      header: '问题类型',
      sortValue: (row) => row.issueType,
      cell: (row) => (
        <Badge variant={ISSUE_META[row.issueType].variant} className="font-normal">
          {ISSUE_META[row.issueType].label}
        </Badge>
      ),
    },
    {
      id: 'severity',
      header: '风险',
      sortValue: (row) => ['low', 'medium', 'high', 'critical'].indexOf(row.severity),
      cell: (row) => (
        <Badge variant={SEVERITY_META[row.severity].variant} className="font-normal">
          {SEVERITY_META[row.severity].label}
        </Badge>
      ),
    },
    {
      id: 'evidence',
      header: '识别依据',
      cell: (row) => (
        <span className="text-[10px] leading-relaxed text-muted-foreground">{row.evidence}</span>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={STATUS_META[row.status].variant} className="font-normal">
          {STATUS_META[row.status].label}
        </Badge>
      ),
    },
    {
      id: 'handled',
      header: '处置',
      cell: (row) =>
        row.handledBy ? (
          <div className="text-[11px]">
            <div>{row.note || '—'}</div>
            <div className="text-[10px] text-muted-foreground">
              {row.handledBy} · {row.handledAt ? formatDateTime(row.handledAt) : '—'}
            </div>
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">—</span>
        ),
    },
  ]

  const actions: RowAction<GovernanceFinding>[] = [
    {
      id: 'handle',
      label: '处置',
      icon: ShieldCheck,
      inline: true,
      permission: 'account:governance:handle',
      hidden: (row) => row.status !== 'open',
      onSelect: (row) => {
        setForm({ action: 'reset_password', note: '', newUsername: '' })
        setHandling(row)
      },
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-[12px]">
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">待处置</span>
          <span className="font-medium tabular">{open}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">发现项</span>
          <span className="font-medium tabular">{findings.data?.total ?? 0}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">判定阈值</span>
          <span className="text-muted-foreground">长期未用 180 天</span>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={findings.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={findings.isPending}
        error={findings.isError ? findings.error : undefined}
        onRetry={() => void findings.refetch()}
        empty={{ title: '暂无待治理账号' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, issueType: filters.issueType, status: filters.status }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-20"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={findings.isFetching} onClick={() => void findings.refetch()}>
            <RefreshCw className={findings.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
        }
        toolbar={
          can('account:governance:scan') ? (
            <Button size="sm" disabled={scan.isPending} onClick={() => scan.mutate()}>
              <ScanLine className={scan.isPending ? 'size-3.5 animate-pulse' : 'size-3.5'} />
              重新扫描
            </Button>
          ) : null
        }
      />

      <Dialog open={Boolean(handling)} onOpenChange={(open) => !open && setHandling(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>处置 · {handling?.username}</DialogTitle>
            <DialogDescription>处置立即生效并写入审计；停用与改名会吊销该账号会话。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">处置动作</Label>
              <Select
                value={form.action}
                onValueChange={(value) => setForm({ ...form, action: value as GovernanceAction })}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIONS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {form.action === 'rename' && (
              <div className="space-y-1.5">
                <Label htmlFor="governance-username" className="text-[11px] text-muted-foreground">
                  新账号名
                </Label>
                <Input
                  id="governance-username"
                  value={form.newUsername}
                  placeholder="3-32 位，以字母开头"
                  onChange={(event) => setForm({ ...form, newUsername: event.target.value })}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="governance-note" className="text-[11px] text-muted-foreground">
                处置说明
              </Label>
              <Textarea
                id="governance-note"
                rows={3}
                maxLength={200}
                value={form.note}
                onChange={(event) => setForm({ ...form, note: event.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setHandling(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={
                handle.isPending ||
                (form.action === 'mark_shared' && !form.note.trim()) ||
                (form.action === 'rename' && !/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(form.newUsername))
              }
              onClick={() => handle.mutate()}
            >
              {handle.isPending ? '正在提交…' : '确认处置'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
