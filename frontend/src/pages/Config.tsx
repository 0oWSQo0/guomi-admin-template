import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ShieldAlert, Wrench } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ConfigItem } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

/** 与后端 ranges 保持一致，越界就地禁止保存。 */
const RANGES: Record<string, [number, number]> = {
  'security.password.min_length': [8, 64],
  'security.password.expire_days': [1, 180],
  'security.password.history': [1, 10],
  'security.login.failure_limit': [3, 10],
  'security.login.lock_minutes': [5, 60],
  'security.session.idle_minutes': [5, 60],
  'security.session.absolute_hours': [1, 24],
  'security.session.max_concurrent': [1, 5],
  'audit.retention_days': [180, 3650],
  'audit.anchor_batch': [10, 1000],
}

const BOOLEAN_KEYS = ['security.password.allow_plaintext', 'system.bootstrap_completed']

const READ_ONLY_KEYS = ['crypto.provider', 'system.version', 'system.bootstrap_completed']

const LABELS: Record<string, string> = {
  'security.password.min_length': '口令最小长度（位）',
  'security.password.expire_days': '口令有效期（天）',
  'security.password.history': '最近口令不可复用数',
  'security.password.allow_plaintext': '允许明文口令传输',
  'security.login.failure_limit': '连续失败锁定阈值（次）',
  'security.login.lock_minutes': '锁定时长（分钟）',
  'security.session.idle_minutes': '空闲超时（分钟）',
  'security.session.absolute_hours': '会话绝对有效期（小时）',
  'security.session.max_concurrent': '单账号并发会话上限',
  'audit.retention_days': '审计在线留存（天）',
  'audit.anchor_batch': '批次签名条数',
  'crypto.provider': '密码服务提供方',
  'system.version': '系统版本',
  'system.bootstrap_completed': '初始超管已完成降权',
}

const OTHER_GROUP = '其他'

const GROUPS: { title: string; match: (key: string) => boolean }[] = [
  { title: '口令策略', match: (key) => key.startsWith('security.password.') },
  { title: '登录与锁定', match: (key) => key.startsWith('security.login.') },
  { title: '会话控制', match: (key) => key.startsWith('security.session.') },
  { title: '审计留存与锚定', match: (key) => key.startsWith('audit.') },
  { title: '系统与密码服务', match: (key) => key.startsWith('system.') || key.startsWith('crypto.') },
]

type RiskKey = 'sensitive' | 'normal' | 'readonly'

const RISK_META: Record<RiskKey, { label: string; variant: 'warning' | 'secondary' | 'outline' }> = {
  sensitive: { label: '安全参数', variant: 'warning' },
  normal: { label: '常规参数', variant: 'secondary' },
  readonly: { label: '只读', variant: 'outline' },
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '键或名称', width: '11rem' },
  {
    kind: 'select',
    id: 'group',
    label: '分类',
    allLabel: '全部分类',
    options: [
      ...GROUPS.map((group) => ({ value: group.title, label: group.title })),
      { value: OTHER_GROUP, label: OTHER_GROUP },
    ],
  },
  {
    kind: 'select',
    id: 'risk',
    label: '风险',
    allLabel: '全部风险',
    options: (Object.keys(RISK_META) as RiskKey[]).map((key) => ({
      value: key,
      label: RISK_META[key].label,
    })),
  },
]

function isReadOnly(key: string) {
  return READ_ONLY_KEYS.includes(key)
}

function isBooleanKey(key: string) {
  return BOOLEAN_KEYS.includes(key)
}

function isSensitive(key: string) {
  return key.startsWith('security.') || key.startsWith('audit.')
}

function groupOf(key: string) {
  return GROUPS.find((group) => group.match(key))?.title ?? OTHER_GROUP
}

function riskOf(key: string): RiskKey {
  if (isReadOnly(key)) return 'readonly'
  return isSensitive(key) ? 'sensitive' : 'normal'
}

function validateValue(key: string, value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return '取值不能为空'
  if (isBooleanKey(key)) {
    return ['true', 'false'].includes(trimmed) ? null : '仅支持 true / false'
  }
  const range = RANGES[key]
  if (range) {
    const parsed = Number(trimmed)
    if (!Number.isInteger(parsed)) return '仅支持整数'
    if (parsed < range[0] || parsed > range[1]) return `取值范围 ${range[0]}-${range[1]}`
  }
  if (READ_ONLY_KEYS.includes(key)) return '该参数只读，不允许修改'
  return null
}

function renderValue(key: string, value: string) {
  if (isBooleanKey(key)) {
    return (
      <Badge variant={value === 'true' ? 'warning' : 'secondary'} className="font-normal">
        {value === 'true' ? '开启' : '关闭'}
      </Badge>
    )
  }
  return <span className="font-mono text-[12px] tabular">{value}</span>
}

export function ConfigPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/system/config', {
    keyword: '',
    group: '',
    risk: '',
  })
  const [editing, setEditing] = useState<ConfigItem | null>(null)
  const [draft, setDraft] = useState('')
  const [ack, setAck] = useState(false)

  const allowed = can('system:config:read')
  const canUpdate = can('system:config:update')

  const configs = useQuery({
    queryKey: ['config', 'list'],
    queryFn: api.config.list,
    enabled: allowed,
  })

  const update = useMutation({
    mutationFn: (input: { key: string; value: string }) => api.config.update(input.key, input.value),
    onSuccess: (_data, input) => {
      toast.success('参数已更新', {
        description: `${input.key} 已写入审计（含变更前后值）`,
      })
      void queryClient.invalidateQueries({ queryKey: ['config', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['config'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      setEditing(null)
    },
    onError: (error: Error) => {
      toast.error(error instanceof ApiError ? error.message : '更新失败，请稍后重试')
    },
  })

  if (!allowed) return <ForbiddenState permission="system:config:read" />

  const keyword = filters.keyword.trim().toLowerCase()
  const items = (configs.data ?? []).filter((item) => {
    if (keyword) {
      const label = (LABELS[item.key] ?? '').toLowerCase()
      if (!item.key.toLowerCase().includes(keyword) && !label.includes(keyword)) return false
    }
    if (filters.group && groupOf(item.key) !== filters.group) return false
    if (filters.risk && riskOf(item.key) !== filters.risk) return false
    return true
  })

  const openEditor = (item: ConfigItem) => {
    update.reset()
    setEditing(item)
    setDraft(item.value)
    setAck(false)
  }

  const invalid = editing ? validateValue(editing.key, draft) : null
  const unchanged = editing ? draft.trim() === editing.value : true
  const needAck = editing ? isSensitive(editing.key) : false
  const serverError = update.error instanceof ApiError ? update.error : null
  const serverFields = serverError?.fieldErrors ?? {}
  const canSave =
    Boolean(editing) && !invalid && !unchanged && (!needAck || ack) && !update.isPending && canUpdate
  const range = editing ? RANGES[editing.key] : undefined

  const columns: ColumnDef<ConfigItem>[] = [
    {
      id: 'key',
      header: '键',
      sortValue: (row) => row.key,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{LABELS[row.key] ?? row.key}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.key}</div>
        </div>
      ),
    },
    { id: 'value', header: '值', cell: (row) => renderValue(row.key, row.value) },
    {
      id: 'risk',
      header: '分类 / 风险',
      sortValue: (row) => groupOf(row.key),
      cell: (row) => {
        const risk = RISK_META[riskOf(row.key)]
        return (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{groupOf(row.key)}</span>
            <Badge variant={risk.variant} className="font-normal">
              {risk.label}
            </Badge>
          </div>
        )
      },
    },
    {
      id: 'updatedAt',
      header: '更新时间',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.updatedAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.updatedBy || '—'}</div>
        </>
      ),
    },
  ]

  const actions: RowAction<ConfigItem>[] = [
    {
      id: 'edit',
      label: '编辑',
      icon: Wrench,
      inline: true,
      permission: 'system:config:update',
      disabled: (row) => (isReadOnly(row.key) ? '该参数由系统维护，不允许修改' : false),
      onSelect: openEditor,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px] text-warning">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        <span className="text-muted-foreground">
          安全参数（security.* / audit.*）变更需二次确认，变更前后值写入审计；只读参数由系统维护。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={configs.data ? items : undefined}
        rowKey={(row) => row.key}
        loading={configs.isPending}
        error={configs.isError ? configs.error : undefined}
        onRetry={() => void configs.refetch()}
        empty={{ title: '没有匹配的配置项' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, group: filters.group, risk: filters.risk }}
        onFilterChange={(id, value) => {
          if (id === 'keyword') setFilter({ keyword: value })
          else if (id === 'group') setFilter({ group: value })
          else if (id === 'risk') setFilter({ risk: value })
        }}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-28"
        rowClassName={(row) => (isReadOnly(row.key) ? 'text-muted-foreground' : undefined)}
      />

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>修改参数</DialogTitle>
            <DialogDescription>
              {editing ? `${LABELS[editing.key] ?? editing.key} · ${editing.key}` : ''}
            </DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">变更前后值</div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12px]">
                  <span className="truncate font-mono text-muted-foreground" title={editing.value}>
                    {editing.value}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  <span
                    className={cn('truncate font-mono font-medium', invalid && 'text-destructive')}
                    title={draft}
                  >
                    {draft.trim() || '—'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="config-value" className="text-[11px] text-muted-foreground">
                  新值
                </Label>
                {isBooleanKey(editing.key) ? (
                  <Select value={draft} onValueChange={setDraft}>
                    <SelectTrigger id="config-value" className="w-full">
                      <SelectValue placeholder="请选择 true / false" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">true（开启）</SelectItem>
                      <SelectItem value="false">false（关闭）</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="config-value"
                    type={range ? 'number' : 'text'}
                    min={range?.[0]}
                    max={range?.[1]}
                    step={1}
                    className="font-mono"
                    value={draft}
                    aria-invalid={Boolean(invalid)}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                )}
                {range && (
                  <div className="text-[11px] text-muted-foreground">
                    取值范围 {range[0]}-{range[1]}
                  </div>
                )}
                {invalid && <div className="text-[11px] text-destructive">{invalid}</div>}
                {unchanged && !invalid && draft.trim() !== '' && (
                  <div className="text-[11px] text-muted-foreground">新值与当前值相同，无需保存。</div>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">说明</div>
                <div className="text-[12px]">{editing.description || '—'}</div>
              </div>

              {needAck && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2.5 text-[12px]">
                  <Checkbox
                    checked={ack}
                    onCheckedChange={(checked) => setAck(checked === true)}
                    className="mt-0.5"
                    aria-label="我已知悉风险并确认变更"
                  />
                  <span
                    className="cursor-pointer text-muted-foreground select-none"
                    onClick={() => setAck((prev) => !prev)}
                  >
                    我已知悉风险并确认变更（安全参数调整将影响全体账号，变更前后值会写入审计）
                  </span>
                </div>
              )}

              {serverError && (
                <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
                  <div>{serverError.message}</div>
                  {serverError.reason && <div className="opacity-80">{serverError.reason}</div>}
                  {Object.entries(serverFields).map(([field, message]) => (
                    <div key={field} className="opacity-80">
                      {field}：{message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" disabled={update.isPending} onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!canSave}
              onClick={() => {
                if (editing) update.mutate({ key: editing.key, value: draft.trim() })
              }}
            >
              {update.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
