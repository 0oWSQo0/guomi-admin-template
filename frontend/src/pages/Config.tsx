import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  KeyRound,
  LogIn,
  MonitorSmartphone,
  ScrollText,
  ServerCog,
  Sliders,
  Wrench,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, PageHeader } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ConfigItem } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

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

const GROUPS = [
  {
    title: '口令策略',
    description: '口令复杂度、有效期与历史复用限制',
    icon: KeyRound,
    match: (key: string) => key.startsWith('security.password.'),
  },
  {
    title: '登录与锁定',
    description: '连续失败锁定阈值与锁定时长',
    icon: LogIn,
    match: (key: string) => key.startsWith('security.login.'),
  },
  {
    title: '会话控制',
    description: '空闲超时、绝对有效期与并发上限',
    icon: MonitorSmartphone,
    match: (key: string) => key.startsWith('security.session.'),
  },
  {
    title: '审计留存与锚定',
    description: '在线留存天数与批次签名条数',
    icon: ScrollText,
    match: (key: string) => key.startsWith('audit.'),
  },
  {
    title: '系统与密码服务',
    description: '密码服务模式、版本与初始化状态（只读）',
    icon: ServerCog,
    match: (key: string) => key.startsWith('system.') || key.startsWith('crypto.'),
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

  const items = configs.data ?? []
  const groups = GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) => group.match(item.key)),
  })).filter((group) => group.items.length > 0)

  const matched = new Set(
    GROUPS.flatMap((group) => items.filter((item) => group.match(item.key)).map((item) => item.key)),
  )
  const others = items.filter((item) => !matched.has(item.key))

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

  const renderTable = (rows: ConfigItem[]) => (
    <CardContent className="px-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">参数名</TableHead>
            <TableHead>当前值</TableHead>
            <TableHead>说明</TableHead>
            <TableHead>最近修改</TableHead>
            <TableHead className="pr-5 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((item) => {
            const readOnly = isReadOnly(item.key)
            return (
              <TableRow key={item.key} className={cn('text-[12px]', readOnly && 'text-muted-foreground')}>
                <TableCell className="pl-5">
                  <div className="font-medium">{LABELS[item.key] ?? item.key}</div>
                  <div className="font-mono text-[10px] text-muted-foreground">{item.key}</div>
                </TableCell>
                <TableCell>{renderValue(item.key, item.value)}</TableCell>
                <TableCell className="max-w-[280px] text-[11px] text-muted-foreground">
                  {item.description || '—'}
                </TableCell>
                <TableCell className="whitespace-nowrap text-[11px]">
                  <div>{item.updatedBy || '—'}</div>
                  <div className="text-[10px] text-muted-foreground">{formatDateTime(item.updatedAt)}</div>
                </TableCell>
                <TableCell className="pr-5 text-right">
                  {readOnly ? (
                    <div className="flex items-center justify-end gap-2">
                      <Badge variant="outline" className="font-normal">
                        只读
                      </Badge>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span tabIndex={0}>
                            <Button variant="outline" size="sm" disabled>
                              <Wrench className="size-3.5" />
                              修改
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>该参数由系统维护，不允许在此修改</TooltipContent>
                      </Tooltip>
                    </div>
                  ) : canUpdate ? (
                    <Button variant="outline" size="sm" onClick={() => openEditor(item)}>
                      <Wrench className="size-3.5" />
                      修改
                    </Button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={0}>
                          <Button variant="outline" size="sm" disabled>
                            <Wrench className="size-3.5" />
                            修改
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>需要 system:config:update 权限</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </CardContent>
  )

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="SYS · 安全基线"
        title="安全基线"
        description="参数变更会记录变更前后值并写入审计；security.* 与 audit.* 属安全参数，需二次确认；取值范围由前后端一致校验，越界禁止保存。"
      />

      {configs.isPending && (
        <Card className="animate-rise">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sliders className="size-4 text-primary" />
              正在加载安全基线
            </CardTitle>
          </CardHeader>
          <div className="space-y-2 px-5">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      )}

      {configs.isError && (
        <Card className="animate-rise">
          <CardContent className="pt-1">
            <ErrorState error={configs.error} onRetry={() => void configs.refetch()} />
          </CardContent>
        </Card>
      )}

      {configs.data && items.length === 0 && (
        <Card className="animate-rise">
          <EmptyState
            title="暂无安全基线参数"
            description="服务端未返回任何配置项，请确认初始化迁移已执行。"
          />
        </Card>
      )}

      {configs.data &&
        groups.map((group, index) => {
          const Icon = group.icon
          return (
            <Card
              key={group.title}
              className="animate-rise overflow-hidden stagger"
              style={{ '--stagger-index': index } as CSSProperties}
            >
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Icon className="size-4 text-primary" />
                  {group.title}
                  <span className="text-[11px] font-normal text-muted-foreground">
                    {group.items.length} 项
                  </span>
                </CardTitle>
                <p className="text-[11px] text-muted-foreground">{group.description}</p>
              </CardHeader>
              {renderTable(group.items)}
            </Card>
          )
        })}

      {configs.data && others.length > 0 && (
        <Card className="animate-rise overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sliders className="size-4 text-primary" />
              其他参数
            </CardTitle>
          </CardHeader>
          {renderTable(others)}
        </Card>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="size-4 text-primary" />
              修改安全参数
            </DialogTitle>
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
