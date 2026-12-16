import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, RefreshCw, Save, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type RowAction } from '@/components/data-table'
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
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api/endpoints'
import type { WatermarkPolicy, WatermarkPolicyInput } from '@/lib/api/types'
import { WATERMARK_FIELD_LABELS, watermarkFields } from '@/lib/watermark'
import { cn, formatDateTime } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'

const FIELDS = ['name', 'account', 'time', 'dept', 'ip', 'traceId']

function fieldList(fields: string) {
  return fields
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean)
}

function toInput(policy: WatermarkPolicy): WatermarkPolicyInput {
  return {
    enabled: policy.enabled,
    opacity: policy.opacity,
    rotate: policy.rotate,
    fields: policy.fields,
    includeExport: policy.includeExport,
  }
}

export function WatermarkSettingsPage() {
  const can = usePermission()
  const profile = useAuthStore((state) => state.profile)
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<WatermarkPolicy | null>(null)
  const [draft, setDraft] = useState<WatermarkPolicyInput | null>(null)

  const allowed = can('data:watermark:view')
  const canUpdate = can('data:watermark:update')

  const policies = useQuery({
    queryKey: ['watermark', 'policies'],
    queryFn: api.watermark.policies,
    enabled: allowed,
  })

  const effective = useQuery({
    queryKey: ['watermark', 'effective'],
    queryFn: api.watermark.effective,
    enabled: allowed,
    staleTime: 30_000,
  })

  const open = (policy: WatermarkPolicy) => {
    setEditing(policy)
    setDraft(toInput(policy))
  }

  const save = useMutation({
    mutationFn: () => api.watermark.updatePolicy(editing!.permissionCode, draft!),
    onSuccess: () => {
      toast.success('水印策略已保存，敏感页面即时生效')
      setEditing(null)
      setDraft(null)
      void queryClient.invalidateQueries({ queryKey: ['watermark'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const preview = useMemo(() => {
    if (!effective.data) return ''
    return watermarkFields(effective.data.fields, profile, new Date(), {
      ip: '127.0.0.1',
      traceId: 'tr_preview',
    })
  }, [effective.data, profile])

  if (!allowed) return <ForbiddenState permission="data:watermark:view" />

  const columns: ColumnDef<WatermarkPolicy>[] = [
    {
      id: 'scope',
      header: '敏感范围（权限码）',
      sortValue: (row) => row.permissionCode,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-mono text-[12px] font-medium">{row.permissionCode}</div>
          <div className="text-[10px] text-muted-foreground">
            {fieldList(row.fields)
              .map((field) => WATERMARK_FIELD_LABELS[field] ?? field)
              .join(' · ')}
          </div>
        </div>
      ),
    },
    {
      id: 'enabled',
      header: '强制水印',
      sortValue: (row) => String(row.enabled),
      cell: (row) => (
        <Badge variant={row.enabled ? 'success' : 'outline'} className="font-normal">
          {row.enabled ? '开启' : '关闭'}
        </Badge>
      ),
    },
    {
      id: 'opacity',
      header: '透明度 / 角度',
      align: 'right',
      sortValue: (row) => row.opacity,
      cell: (row) => (
        <span className="font-mono text-[12px] tabular">
          {row.opacity}% · {row.rotate}°
        </span>
      ),
    },
    {
      id: 'export',
      header: '导出水印',
      sortValue: (row) => String(row.includeExport),
      cell: (row) => (
        <span className="text-[12px]">{row.includeExport ? '导出文件附带' : '仅页面'}</span>
      ),
    },
    {
      id: 'updatedAt',
      header: '最近更新',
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

  const actions: RowAction<WatermarkPolicy>[] = [
    {
      id: 'edit',
      label: '配置',
      icon: Lock,
      permission: 'data:watermark:update',
      onSelect: open,
    },
  ]

  const draftFields = draft ? fieldList(draft.fields) : []
  const draftPreview = draft
    ? watermarkFields(draftFields, profile, new Date(), { ip: '127.0.0.1', traceId: 'tr_preview' })
    : ''

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-muted-foreground">
            按权限码配置强制水印范围与参数；用户不可关闭，删除 DOM 后 1 秒内恢复。
          </div>
          <Button variant="outline" size="sm" onClick={() => void policies.refetch()}>
            <RefreshCw className={cn('size-3.5', policies.isFetching && 'animate-spin')} />
            刷新
          </Button>
        </div>
        <DataTable
          columns={columns}
          rows={policies.data}
          rowKey={(row) => row.permissionCode}
          loading={policies.isPending}
          error={policies.isError ? policies.error : undefined}
          onRetry={() => void policies.refetch()}
          empty={{ title: '暂无水印策略' }}
          actions={actions}
          actionsWidth="w-20"
          skeletonRows={6}
          footerNote="范围与参数变更记录前后值并写入审计。"
        />
      </section>

      <aside className="space-y-3">
        <div className="relative h-72 overflow-hidden rounded-lg border border-border bg-card">
          <div className="space-y-2 p-4">
            <div className="h-3 w-24 rounded bg-muted" />
            <div className="h-8 w-full rounded bg-muted/70" />
            <div className="h-8 w-5/6 rounded bg-muted/60" />
            <div className="h-8 w-4/5 rounded bg-muted/50" />
            <div className="h-8 w-full rounded bg-muted/40" />
          </div>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-4 place-items-center"
            style={{ opacity: (effective.data?.opacity ?? 12) / 100 }}
          >
            {Array.from({ length: 8 }).map((_, index) => (
              <span
                key={index}
                className="text-[11px] whitespace-nowrap text-foreground"
                style={{ transform: `rotate(${effective.data?.rotate ?? -22}deg)` }}
              >
                {preview}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-border p-3 text-[11px] text-muted-foreground">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="size-3.5" />
            当前账号生效水印
          </div>
          <div className="space-y-1">
            <div>
              状态：
              {effective.data?.enforced ? '强制显示（userCanDisable=false）' : '未命中强制范围'}
            </div>
            <div>字段：{(effective.data?.fields ?? []).join(' · ') || '—'}</div>
            <div>命中权限码：{(effective.data?.matchedPermissionCodes ?? []).join('、') || '—'}</div>
          </div>
        </div>
      </aside>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null)
            setDraft(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>配置水印策略</DialogTitle>
            <DialogDescription className="font-mono">{editing?.permissionCode}</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
                <div>
                  <div className="text-[13px] font-medium">强制水印</div>
                  <div className="text-[11px] text-muted-foreground">关闭仅代表该权限码未强制，用户仍不可自行关闭。</div>
                </div>
                <Switch
                  aria-label="强制水印"
                  checked={draft.enabled}
                  disabled={!canUpdate}
                  onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12px]">水印字段</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FIELDS.map((field) => {
                    const checked = draftFields.includes(field)
                    return (
                      <label key={field} className="flex cursor-pointer items-center gap-2 text-[12px]">
                        <Checkbox
                          checked={checked}
                          disabled={!canUpdate}
                          onCheckedChange={(next) =>
                            setDraft({
                              ...draft,
                              fields:
                                next === true
                                  ? [...draftFields, field].join(',')
                                  : draftFields.filter((item) => item !== field).join(','),
                            })
                          }
                        />
                        {WATERMARK_FIELD_LABELS[field] ?? field}
                      </label>
                    )
                  })}
                </div>
                {draftFields.length === 0 && (
                  <div className="text-[11px] text-destructive">至少保留一个水印字段</div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">透明度 {draft.opacity}%</Label>
                  <Slider
                    min={0}
                    max={50}
                    step={1}
                    value={[draft.opacity]}
                    aria-label="透明度"
                    disabled={!canUpdate}
                    onValueChange={([opacity]) => setDraft({ ...draft, opacity })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">旋转角度 {draft.rotate}°</Label>
                  <Slider
                    min={-90}
                    max={90}
                    step={1}
                    value={[draft.rotate]}
                    aria-label="旋转角度"
                    disabled={!canUpdate}
                    onValueChange={([rotate]) => setDraft({ ...draft, rotate })}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
                <div>
                  <div className="text-[13px] font-medium">导出水印</div>
                  <div className="text-[11px] text-muted-foreground">导出文件附加姓名、账号、时间、IP 与 TraceId。</div>
                </div>
                <Switch
                  aria-label="导出水印"
                  checked={draft.includeExport}
                  disabled={!canUpdate}
                  onCheckedChange={(includeExport) => setDraft({ ...draft, includeExport })}
                />
              </div>

              <div className="relative h-24 overflow-hidden rounded-lg border border-border bg-card">
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-2 place-items-center"
                  style={{ opacity: draft.opacity / 100 }}
                >
                  {Array.from({ length: 4 }).map((_, index) => (
                    <span
                      key={index}
                      className="text-[10px] whitespace-nowrap text-foreground"
                      style={{ transform: `rotate(${draft.rotate}deg)` }}
                    >
                      {draftPreview}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!canUpdate || !draft || draftFields.length === 0 || save.isPending}
              onClick={() => save.mutate()}
            >
              <Save className="size-3.5" />
              {save.isPending ? '保存中…' : '保存策略'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
