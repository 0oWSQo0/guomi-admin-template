import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Pencil, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import type { DataFieldLevel, DataFieldPolicy, DataMaskingMode, FieldValidationResult } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const LEVEL_META: Record<DataFieldLevel, { label: string; variant: BadgeVariant }> = {
  public: { label: '公开', variant: 'secondary' },
  internal: { label: '内部', variant: 'outline' },
  sensitive: { label: '敏感', variant: 'warning' },
  core: { label: '核心', variant: 'destructive' },
}

const MODE_LABEL: Record<DataMaskingMode, string> = {
  server: '服务端脱敏',
  client: '前端脱敏',
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '表 / 字段 / 名称', width: '12rem' },
  {
    kind: 'select',
    id: 'level',
    label: '数据级别',
    allLabel: '全部级别',
    options: (Object.keys(LEVEL_META) as DataFieldLevel[]).map((level) => ({
      value: level,
      label: LEVEL_META[level].label,
    })),
  },
  {
    kind: 'select',
    id: 'encrypted',
    label: '字段加密',
    allLabel: '全部',
    options: [
      { value: 'true', label: '已加密' },
      { value: 'false', label: '未加密' },
    ],
  },
  {
    kind: 'select',
    id: 'blindIndex',
    label: '盲索引',
    allLabel: '全部',
    options: [
      { value: 'true', label: '已建立' },
      { value: 'false', label: '未建立' },
    ],
  },
]

type RegisterForm = {
  tableName: string
  columnName: string
  label: string
  level: DataFieldLevel
  maskingMode: DataMaskingMode
}

const EMPTY_REGISTER: RegisterForm = {
  tableName: '',
  columnName: '',
  label: '',
  level: 'sensitive',
  maskingMode: 'server',
}

const IDENTIFIER = /^[a-z][a-z0-9_]{1,63}$/

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

export function DataFieldsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/data/fields', {
    keyword: '',
    level: '',
    encrypted: '',
    blindIndex: '',
  })
  const [registerOpen, setRegisterOpen] = useState(false)
  const [registerForm, setRegisterForm] = useState<RegisterForm>(EMPTY_REGISTER)
  const [editing, setEditing] = useState<DataFieldPolicy | null>(null)
  const [draft, setDraft] = useState<DataFieldPolicy | null>(null)
  const [validation, setValidation] = useState<FieldValidationResult | null>(null)
  const [deleting, setDeleting] = useState<DataFieldPolicy | null>(null)

  const allowed = can('data:field:view')
  const fields = useQuery({
    queryKey: ['data', 'fields'],
    queryFn: api.data.fields.list,
    enabled: allowed,
  })
  const maskRules = useQuery({
    queryKey: ['data', 'masking-rules'],
    queryFn: api.data.maskingRules.list,
    enabled: allowed && can('data:masking:view'),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['data', 'fields'] })
    void queryClient.invalidateQueries({ queryKey: ['data', 'masking-rules'] })
  }

  const register = useMutation({
    mutationFn: async () => {
      const input = {
        tableName: registerForm.tableName.trim(),
        columnName: registerForm.columnName.trim(),
        label: registerForm.label.trim(),
        level: registerForm.level,
        encrypted: false,
        algorithm: 'SM4-GCM' as const,
        blindIndex: false,
        maskingMode: registerForm.maskingMode,
      }
      const check = await api.data.fields.validate(input)
      setValidation(check)
      if (!check.valid) throw new Error('校验未通过')
      return api.data.fields.create(input)
    },
    onSuccess: (policy) => {
      toast.success('字段已登记', { description: `${policy.tableName}.${policy.columnName}` })
      setRegisterOpen(false)
      setRegisterForm(EMPTY_REGISTER)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '登记失败'),
  })

  const update = useMutation({
    mutationFn: async (policy: DataFieldPolicy) => {
      const input = {
        tableName: policy.tableName,
        columnName: policy.columnName,
        label: policy.label,
        level: policy.level,
        encrypted: policy.encrypted,
        algorithm: policy.algorithm,
        keyAlias: policy.keyAlias,
        keyVersion: policy.keyVersion,
        blindIndex: policy.blindIndex,
        indexKeyAlias: policy.indexKeyAlias,
        maskRuleId: policy.maskRuleId,
        maskingMode: policy.maskingMode,
        status: policy.status,
      }
      const check = await api.data.fields.validate(input)
      setValidation(check)
      if (!check.valid) throw new Error('校验未通过')
      return api.data.fields.update(policy.id, input)
    },
    onSuccess: () => {
      toast.success('字段策略已更新', { description: '变更前后值已写入审计' })
      setEditing(null)
      setDraft(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const remove = useMutation({
    mutationFn: (policy: DataFieldPolicy) => api.data.fields.remove(policy.id),
    onSuccess: () => {
      toast.success('字段策略已删除', { description: '仅删除策略声明，不会改动业务数据' })
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '删除失败'),
  })

  if (!allowed) return <ForbiddenState permission="data:field:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (fields.data ?? []).filter((policy) => {
    if (filters.level && policy.level !== filters.level) return false
    if (filters.encrypted && String(policy.encrypted) !== filters.encrypted) return false
    if (filters.blindIndex && String(policy.blindIndex) !== filters.blindIndex) return false
    if (keyword) {
      const haystack = `${policy.tableName}.${policy.columnName} ${policy.label}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const registerInvalid =
    !IDENTIFIER.test(registerForm.tableName.trim()) ||
    !IDENTIFIER.test(registerForm.columnName.trim()) ||
    !registerForm.label.trim()
  const registerError = register.error ? describeError(register.error) : null
  const updateError = update.error ? describeError(update.error) : null

  const columns: ColumnDef<DataFieldPolicy>[] = [
    {
      id: 'field',
      header: '字段',
      sortValue: (row) => `${row.tableName}.${row.columnName}`,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <Lock className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{row.label}</span>
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">
            {row.tableName}.{row.columnName}
          </div>
        </div>
      ),
    },
    {
      id: 'level',
      header: '级别',
      sortValue: (row) => ['public', 'internal', 'sensitive', 'core'].indexOf(row.level),
      cell: (row) => (
        <Badge variant={LEVEL_META[row.level].variant} className="font-normal">
          {LEVEL_META[row.level].label}
        </Badge>
      ),
    },
    {
      id: 'encrypted',
      header: '加密',
      sortValue: (row) => (row.encrypted ? 1 : 0),
      cell: (row) =>
        row.encrypted ? (
          <div>
            <Badge variant="success" className="font-normal">
              已加密
            </Badge>
            <div className="mt-1 font-mono text-[10px] text-muted-foreground">
              {row.algorithm} · {row.keyAlias} v{row.keyVersion}
            </div>
          </div>
        ) : (
          <Badge variant="outline" className="font-normal">
            未加密
          </Badge>
        ),
    },
    {
      id: 'blindIndex',
      header: '盲索引',
      sortValue: (row) => (row.blindIndex ? 1 : 0),
      cell: (row) =>
        row.blindIndex ? (
          <div>
            <Badge variant="success" className="font-normal">
              已建立
            </Badge>
            <div className="mt-1 font-mono text-[10px] text-muted-foreground">{row.indexKeyAlias}</div>
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">—</span>
        ),
    },
    {
      id: 'masking',
      header: '脱敏',
      cell: (row) => (
        <div>
          <div className="text-[12px]">{row.maskRuleName ?? '未绑定规则'}</div>
          <div className="text-[10px] text-muted-foreground">{MODE_LABEL[row.maskingMode]}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={row.status === 'enabled' ? 'success' : 'secondary'} className="font-normal">
          {row.status === 'enabled' ? '启用' : '停用'}
        </Badge>
      ),
    },
    {
      id: 'updatedAt',
      header: '更新时间',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div>
          <div className="text-[12px] tabular">{formatDateTime(row.updatedAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.updatedBy}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<DataFieldPolicy>[] = [
    {
      id: 'edit',
      label: '配置',
      icon: Pencil,
      inline: true,
      permission: 'data:field:update',
      onSelect: (row) => {
        update.reset()
        setValidation(null)
        setEditing(row)
        setDraft(structuredClone(row))
      },
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'data:field:delete',
      onSelect: (row) => setDeleting(row),
    },
  ]

  const draftInvalid =
    draft !== null && draft.blindIndex && !draft.encrypted ? '盲索引仅可用于已加密字段' : null

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          盲索引基于 HMAC-SM3，仅支持等值精确查询；模糊查询不受支持，密文按密钥版本解密后按角色脱敏返回。
        </span>
      </div>

      <DataTable
        columns={columns}
        rows={fields.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={fields.isPending}
        error={fields.isError ? fields.error : undefined}
        onRetry={() => void fields.refetch()}
        empty={{ title: '暂无加密字段', description: '登记业务字段后可开启字段加密、盲索引与脱敏。' }}
        filters={FILTERS}
        filterValues={{
          keyword: filters.keyword,
          level: filters.level,
          encrypted: filters.encrypted,
          blindIndex: filters.blindIndex,
        }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-20"
        toolbarLeading={
          <Button variant="outline" size="sm" disabled={fields.isFetching} onClick={() => void fields.refetch()}>
            <RefreshCw className={cn('size-3.5', fields.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={() => { setValidation(null); register.reset(); setRegisterOpen(true) }}>
            <Plus className="size-3.5" />
            登记字段
          </Button>
        }
      />

      <Dialog
        open={registerOpen}
        onOpenChange={(open) => {
          setRegisterOpen(open)
          if (open) register.reset()
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>登记加密字段</DialogTitle>
            <DialogDescription>登记后立即启用，可继续配置加密、盲索引与脱敏规则。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="field-table" className="text-[11px] text-muted-foreground">
                表名
              </Label>
              <Input
                id="field-table"
                className="font-mono"
                value={registerForm.tableName}
                onChange={(event) => setRegisterForm({ ...registerForm, tableName: event.target.value })}
                placeholder="biz_customer"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="field-column" className="text-[11px] text-muted-foreground">
                字段名
              </Label>
              <Input
                id="field-column"
                className="font-mono"
                value={registerForm.columnName}
                onChange={(event) => setRegisterForm({ ...registerForm, columnName: event.target.value })}
                placeholder="mobile"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="field-label" className="text-[11px] text-muted-foreground">
                显示名称
              </Label>
              <Input
                id="field-label"
                value={registerForm.label}
                onChange={(event) => setRegisterForm({ ...registerForm, label: event.target.value })}
                placeholder="客户手机号"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="field-level" className="text-[11px] text-muted-foreground">
                数据级别
              </Label>
              <Select
                value={registerForm.level}
                onValueChange={(value) => setRegisterForm({ ...registerForm, level: value as DataFieldLevel })}
              >
                <SelectTrigger id="field-level" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(LEVEL_META) as DataFieldLevel[]).map((level) => (
                    <SelectItem key={level} value={level}>
                      {LEVEL_META[level].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="field-mode" className="text-[11px] text-muted-foreground">
                脱敏模式
              </Label>
              <Select
                value={registerForm.maskingMode}
                onValueChange={(value) =>
                  setRegisterForm({ ...registerForm, maskingMode: value as DataMaskingMode })
                }
              >
                <SelectTrigger id="field-mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="server">服务端脱敏（低权限响应体即为脱敏值）</SelectItem>
                  <SelectItem value="client">前端展示脱敏</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {validation && (
            <div className="space-y-1 rounded-lg border border-border px-3 py-2 text-[11px]">
              {validation.errors.map((error) => (
                <div key={error} className="text-destructive">{error}</div>
              ))}
              {validation.warnings.map((warning) => (
                <div key={warning} className="text-warning">{warning}</div>
              ))}
            </div>
          )}
          {registerError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {registerError}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRegisterOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={registerInvalid || register.isPending}
              onClick={() => register.mutate()}
            >
              {register.isPending ? '正在登记…' : '登记'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null)
            setDraft(null)
          }
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>字段加密与脱敏配置</DialogTitle>
            <DialogDescription>
              {editing ? `${editing.tableName}.${editing.columnName} · ${editing.label}` : ''}
            </DialogDescription>
          </DialogHeader>

          {draft && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div>
                  <div className="text-[12px] font-medium">字段级加密</div>
                  <div className="text-[10px] text-muted-foreground">密文含版本号与密钥标识</div>
                </div>
                <Switch
                  checked={draft.encrypted}
                  onCheckedChange={(checked) =>
                    setDraft({
                      ...draft,
                      encrypted: checked,
                      blindIndex: checked ? draft.blindIndex : false,
                    })
                  }
                  aria-label="字段级加密"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">加密算法</Label>
                  <Select
                    value={draft.algorithm}
                    onValueChange={(value) =>
                      setDraft({ ...draft, algorithm: value as DataFieldPolicy['algorithm'] })
                    }
                    disabled={!draft.encrypted}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SM4-GCM">SM4-GCM</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="draft-key" className="text-[11px] text-muted-foreground">
                    数据密钥别名
                  </Label>
                  <Input
                    id="draft-key"
                    className="font-mono"
                    value={draft.keyAlias}
                    disabled={!draft.encrypted}
                    onChange={(event) => setDraft({ ...draft, keyAlias: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="draft-version" className="text-[11px] text-muted-foreground">
                    密钥版本
                  </Label>
                  <Input
                    id="draft-version"
                    inputMode="numeric"
                    value={String(draft.keyVersion)}
                    disabled={!draft.encrypted}
                    onChange={(event) =>
                      setDraft({ ...draft, keyVersion: Number(event.target.value) || 0 })
                    }
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div>
                  <div className="text-[12px] font-medium">加密盲索引</div>
                  <div className="text-[10px] text-muted-foreground">仅等值精确查询，不支持模糊查询</div>
                </div>
                <Switch
                  checked={draft.blindIndex}
                  disabled={!draft.encrypted}
                  onCheckedChange={(checked) => setDraft({ ...draft, blindIndex: checked })}
                  aria-label="加密盲索引"
                />
              </div>

              {draft.blindIndex && (
                <div className="space-y-1.5">
                  <Label htmlFor="draft-index-key" className="text-[11px] text-muted-foreground">
                    索引密钥别名
                  </Label>
                  <Input
                    id="draft-index-key"
                    className="font-mono"
                    value={draft.indexKeyAlias ?? ''}
                    onChange={(event) => setDraft({ ...draft, indexKeyAlias: event.target.value })}
                  />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">脱敏规则</Label>
                  <Select
                    value={draft.maskRuleId ? String(draft.maskRuleId) : 'none'}
                    onValueChange={(value) => {
                      const rule = (maskRules.data ?? []).find((item) => String(item.id) === value)
                      setDraft({
                        ...draft,
                        maskRuleId: rule?.id,
                        maskRuleName: rule?.name,
                        maskingMode: rule?.mode ?? draft.maskingMode,
                      })
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="选择脱敏规则" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">未绑定</SelectItem>
                      {(maskRules.data ?? []).map((rule) => (
                        <SelectItem key={rule.id} value={String(rule.id)}>
                          {rule.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">脱敏模式</Label>
                  <Select
                    value={draft.maskingMode}
                    onValueChange={(value) =>
                      setDraft({ ...draft, maskingMode: value as DataMaskingMode })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="server">服务端脱敏</SelectItem>
                      <SelectItem value="client">前端脱敏</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">状态</Label>
                  <Select
                    value={draft.status}
                    onValueChange={(value) =>
                      setDraft({ ...draft, status: value as DataFieldPolicy['status'] })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="enabled">启用</SelectItem>
                      <SelectItem value="disabled">停用</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {validation && (
                <div className="space-y-1 rounded-lg border border-border px-3 py-2 text-[11px]">
                  {validation.errors.map((error) => (
                    <div key={error} className="text-destructive">{error}</div>
                  ))}
                  {validation.warnings.map((warning) => (
                    <div key={warning} className="text-warning">{warning}</div>
                  ))}
                  {validation.valid && <div className="text-success">校验通过</div>}
                </div>
              )}
              {draftInvalid && <div className="text-[11px] text-destructive">{draftInvalid}</div>}
              {updateError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
                  {updateError}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditing(null)
                setDraft(null)
              }}
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={!draft || Boolean(draftInvalid) || update.isPending}
              onClick={() => draft && update.mutate(draft)}
            >
              {update.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除字段策略</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${deleting.tableName}.${deleting.columnName}` : ''} 的策略声明将被删除，业务数据保持不变；删除前请确认已停止读写路径。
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
