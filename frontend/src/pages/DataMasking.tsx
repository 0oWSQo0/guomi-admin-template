import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EyeOff, Pencil, Play, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { DataMaskingMode, MaskingPreviewResult, MaskingRule, MaskingRuleTarget } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

const TARGET_LABEL: Record<MaskingRuleTarget, string> = {
  name: '姓名',
  phone: '手机号',
  idcard: '身份证',
  bankcard: '银行卡',
  address: '地址',
  custom: '自定义',
}

const MODE_LABEL: Record<DataMaskingMode, string> = {
  server: '服务端脱敏',
  client: '前端脱敏',
}

const ROLE_OPTIONS = [
  { code: 'biz_user', label: '业务用户' },
  { code: 'ops_viewer', label: '运维只读' },
  { code: 'sys_admin', label: '系统管理员' },
  { code: 'sec_admin', label: '安全管理员' },
  { code: 'aud_admin', label: '审计员' },
]

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '规则名称 / 表达式', width: '12rem' },
  {
    kind: 'select',
    id: 'target',
    label: '对象类型',
    allLabel: '全部类型',
    options: (Object.keys(TARGET_LABEL) as MaskingRuleTarget[]).map((target) => ({
      value: target,
      label: TARGET_LABEL[target],
    })),
  },
  {
    kind: 'select',
    id: 'mode',
    label: '脱敏模式',
    allLabel: '全部模式',
    options: [
      { value: 'server', label: '服务端脱敏' },
      { value: 'client', label: '前端脱敏' },
    ],
  },
  {
    kind: 'select',
    id: 'enabled',
    label: '状态',
    allLabel: '全部',
    options: [
      { value: 'true', label: '启用' },
      { value: 'false', label: '停用' },
    ],
  },
]

type RuleForm = {
  name: string
  target: MaskingRuleTarget
  pattern: string
  maskExpr: string
  exampleBefore: string
  exampleAfter: string
  appliesToRoles: string[]
  mode: DataMaskingMode
  enabled: boolean
}

const EMPTY_FORM: RuleForm = {
  name: '',
  target: 'phone',
  pattern: '',
  maskExpr: '',
  exampleBefore: '',
  exampleAfter: '',
  appliesToRoles: ['biz_user'],
  mode: 'server',
  enabled: true,
}

function toForm(rule: MaskingRule): RuleForm {
  return {
    name: rule.name,
    target: rule.target,
    pattern: rule.pattern,
    maskExpr: rule.maskExpr,
    exampleBefore: rule.exampleBefore,
    exampleAfter: rule.exampleAfter,
    appliesToRoles: rule.appliesToRoles,
    mode: rule.mode,
    enabled: rule.enabled,
  }
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

export function DataMaskingPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/data/masking', {
    keyword: '',
    target: '',
    mode: '',
    enabled: '',
  })
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<MaskingRule | null>(null)
  const [form, setForm] = useState<RuleForm>(EMPTY_FORM)
  const [preview, setPreview] = useState<MaskingPreviewResult | null>(null)
  const [deleting, setDeleting] = useState<MaskingRule | null>(null)

  const allowed = can('data:masking:view')
  const rules = useQuery({
    queryKey: ['data', 'masking-rules'],
    queryFn: api.data.maskingRules.list,
    enabled: allowed,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['data', 'masking-rules'] })
  }

  const save = useMutation({
    mutationFn: () =>
      editing
        ? api.data.maskingRules.update(editing.id, {
            name: form.name.trim(),
            target: form.target,
            pattern: form.pattern.trim(),
            maskExpr: form.maskExpr.trim(),
            mode: form.mode,
            enabled: form.enabled,
            appliesToRoles: form.appliesToRoles,
            exampleBefore: form.exampleBefore,
            exampleAfter: form.exampleAfter,
          })
        : api.data.maskingRules.create({
            name: form.name.trim(),
            target: form.target,
            pattern: form.pattern.trim(),
            maskExpr: form.maskExpr.trim(),
            exampleBefore: form.exampleBefore,
            exampleAfter: form.exampleAfter,
            appliesToRoles: form.appliesToRoles,
            mode: form.mode,
            enabled: form.enabled,
          }),
    onSuccess: () => {
      toast.success(editing ? '脱敏规则已更新' : '脱敏规则已创建')
      setDialogOpen(false)
      setEditing(null)
      setForm(EMPTY_FORM)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const runPreview = useMutation({
    mutationFn: () =>
      api.data.maskingRules.preview({
        target: form.target,
        maskExpr: form.maskExpr.trim(),
        exampleBefore: form.exampleBefore,
        exampleAfter: form.exampleAfter,
        mode: form.mode,
      }),
    onSuccess: setPreview,
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '示例校验失败'),
  })

  const remove = useMutation({
    mutationFn: (rule: MaskingRule) => api.data.maskingRules.remove(rule.id),
    onSuccess: () => {
      toast.success('脱敏规则已删除')
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '删除失败'),
  })

  if (!allowed) return <ForbiddenState permission="data:masking:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (rules.data ?? []).filter((rule) => {
    if (filters.target && rule.target !== filters.target) return false
    if (filters.mode && rule.mode !== filters.mode) return false
    if (filters.enabled && String(rule.enabled) !== filters.enabled) return false
    if (keyword) {
      const haystack = `${rule.name} ${rule.pattern} ${rule.maskExpr}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  let patternInvalid = false
  if (form.pattern.trim()) {
    try {
      new RegExp(form.pattern.trim())
    } catch {
      patternInvalid = true
    }
  }
  const invalid =
    !form.name.trim() || !form.pattern.trim() || !form.maskExpr.trim() || patternInvalid
  const serverError = save.error ? describeError(save.error) : null

  const columns: ColumnDef<MaskingRule>[] = [
    {
      id: 'name',
      header: '规则',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <EyeOff className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{row.name}</span>
            {row.builtin && (
              <Badge variant="outline" className="font-normal">
                内置
              </Badge>
            )}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {TARGET_LABEL[row.target]} · {formatDateTime(row.updatedAt)}
          </div>
        </div>
      ),
    },
    {
      id: 'pattern',
      header: '匹配 / 脱敏 / 示例',
      className: 'max-w-[320px]',
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.pattern}</div>
          <div className="truncate text-[11px]">{row.maskExpr}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">
            {row.exampleBefore || '—'} → {row.exampleAfter || '—'}
          </div>
        </div>
      ),
    },
    {
      id: 'roles',
      header: '适用角色',
      className: 'max-w-[150px] whitespace-nowrap',
      cell: (row) =>
        row.appliesToRoles.length > 0 ? (
          <span className="text-[11px]">
            {row.appliesToRoles
              .map((role) => ROLE_OPTIONS.find((option) => option.code === role)?.label ?? role)
              .join(' / ')}
          </span>
        ) : (
          <span className="text-[11px] text-muted-foreground">全部角色</span>
        ),
    },
    {
      id: 'mode',
      header: '模式',
      sortValue: (row) => row.mode,
      cell: (row) => (
        <Badge variant={row.mode === 'server' ? 'success' : 'outline'} className="font-normal">
          {MODE_LABEL[row.mode]}
        </Badge>
      ),
    },
    {
      id: 'enabled',
      header: '状态',
      sortValue: (row) => (row.enabled ? 1 : 0),
      cell: (row) => (
        <Badge variant={row.enabled ? 'success' : 'secondary'} className="font-normal">
          {row.enabled ? '启用' : '停用'}
        </Badge>
      ),
    },
  ]

  const actions: RowAction<MaskingRule>[] = [
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      inline: true,
      permission: 'data:masking:update',
      onSelect: (row) => {
        save.reset()
        setPreview(null)
        setEditing(row)
        setForm(toForm(row))
        setDialogOpen(true)
      },
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'data:masking:delete',
      disabled: (row) => (row.builtin ? '内置规则不可删除，可停用' : false),
      onSelect: (row) => setDeleting(row),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          低权限用户命中服务端脱敏规则时，响应体中即为脱敏值；前端脱敏仅用于兼容存量接口。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={rules.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={rules.isPending}
        error={rules.isError ? rules.error : undefined}
        onRetry={() => void rules.refetch()}
        empty={{ title: '暂无脱敏规则' }}
        filters={FILTERS}
        filterValues={{
          keyword: filters.keyword,
          target: filters.target,
          mode: filters.mode,
          enabled: filters.enabled,
        }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-20"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={rules.isFetching} onClick={() => void rules.refetch()}>
            <RefreshCw className={cn('size-3.5', rules.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button
            size="sm"
            onClick={() => {
              save.reset()
              setPreview(null)
              setEditing(null)
              setForm(EMPTY_FORM)
              setDialogOpen(true)
            }}
          >
            <Plus className="size-3.5" />
            新建规则
          </Button>
        }
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) {
            setEditing(null)
            setForm(EMPTY_FORM)
          }
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑脱敏规则' : '新建脱敏规则'}</DialogTitle>
            <DialogDescription>规则变更写入审计，变更后对低权限查询立即生效。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-name" className="text-[11px] text-muted-foreground">
                规则名称
              </Label>
              <Input
                id="rule-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="如 手机号保留前三后四"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-target" className="text-[11px] text-muted-foreground">
                对象类型
              </Label>
              <Select
                value={form.target}
                onValueChange={(value) => setForm({ ...form, target: value as MaskingRuleTarget })}
              >
                <SelectTrigger id="rule-target" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TARGET_LABEL) as MaskingRuleTarget[]).map((target) => (
                    <SelectItem key={target} value={target}>
                      {TARGET_LABEL[target]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-mode" className="text-[11px] text-muted-foreground">
                脱敏模式
              </Label>
              <Select
                value={form.mode}
                onValueChange={(value) => setForm({ ...form, mode: value as DataMaskingMode })}
              >
                <SelectTrigger id="rule-mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="server">服务端脱敏</SelectItem>
                  <SelectItem value="client">前端脱敏</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-pattern" className="text-[11px] text-muted-foreground">
                匹配模式（正则）
              </Label>
              <Input
                id="rule-pattern"
                className="font-mono"
                value={form.pattern}
                aria-invalid={patternInvalid}
                onChange={(event) => setForm({ ...form, pattern: event.target.value })}
                placeholder="^1\\d{10}$"
              />
              {patternInvalid && <div className="text-[11px] text-destructive">匹配模式不是合法正则</div>}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-expr" className="text-[11px] text-muted-foreground">
                脱敏表达式
              </Label>
              <Input
                id="rule-expr"
                value={form.maskExpr}
                onChange={(event) => setForm({ ...form, maskExpr: event.target.value })}
                placeholder="保留前 3 位与后 4 位"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-before" className="text-[11px] text-muted-foreground">
                脱敏前示例
              </Label>
              <Input
                id="rule-before"
                className="font-mono"
                value={form.exampleBefore}
                onChange={(event) => setForm({ ...form, exampleBefore: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-after" className="text-[11px] text-muted-foreground">
                脱敏后示例
              </Label>
              <Input
                id="rule-after"
                className="font-mono"
                value={form.exampleAfter}
                onChange={(event) => setForm({ ...form, exampleAfter: event.target.value })}
              />
            </div>
            {preview && (
              <div className="space-y-1 rounded-lg border border-border px-3 py-2 text-[11px] sm:col-span-2">
                <div className="font-mono">
                  {preview.before || '—'} → {preview.after || '—'}
                </div>
                <div className={preview.supported ? 'text-success' : 'text-warning'}>
                  {preview.supported ? '表达式可执行' : '表达式不受支持'}
                  {preview.matchesExample ? ' · 与脱敏后示例一致' : ' · 与脱敏后示例不一致'}
                </div>
              </div>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[11px] text-muted-foreground">适用角色</Label>
              <div className="grid gap-2 rounded-lg border border-border px-3 py-2 sm:grid-cols-2">
                {ROLE_OPTIONS.map((role) => {
                  const checked = form.appliesToRoles.includes(role.code)
                  const toggle = (value: boolean) =>
                    setForm({
                      ...form,
                      appliesToRoles: value
                        ? [...form.appliesToRoles, role.code]
                        : form.appliesToRoles.filter((code) => code !== role.code),
                    })
                  return (
                    <div key={role.code} className="flex items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => toggle(value === true)}
                        aria-label={role.label}
                      />
                      <span className="cursor-pointer select-none" onClick={() => toggle(!checked)}>
                        {role.label}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">{role.code}</span>
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 sm:col-span-2">
              <div className="text-[12px] font-medium">启用规则</div>
              <Switch
                checked={form.enabled}
                onCheckedChange={(checked) => setForm({ ...form, enabled: checked })}
                aria-label="启用规则"
              />
            </div>
          </div>

          {serverError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {serverError}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="mr-auto"
              disabled={!form.exampleBefore || runPreview.isPending}
              onClick={() => runPreview.mutate()}
            >
              <Play className="size-3.5" />
              {runPreview.isPending ? '校验中…' : '示例校验'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={invalid || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除脱敏规则</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} 将被删除；已绑定该规则的字段会变为未绑定，请先调整字段策略。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting)}
            >
              {remove.isPending ? '正在删除…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
