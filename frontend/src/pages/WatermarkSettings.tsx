import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Save, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api/endpoints'
import type { WatermarkPolicy, WatermarkPolicyInput } from '@/lib/api/types'
import { watermarkFields } from '@/lib/watermark'
import { formatDateTime } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'
import { useLayoutStore } from '@/stores/layout'

const FIELD_OPTIONS = [
  { value: 'name', label: '姓名' },
  { value: 'account', label: '账号' },
  { value: 'time', label: '时间' },
]

const EXPORT_FIELD_OPTIONS = [...FIELD_OPTIONS, { value: 'ip', label: 'IP' }, { value: 'traceId', label: 'TraceId' }]

function toInput(policy: WatermarkPolicy): WatermarkPolicyInput {
  return {
    enabled: policy.enabled,
    forced: policy.forced,
    fields: policy.fields,
    exportFields: policy.exportFields,
    returnTraceId: policy.returnTraceId,
    scopes: policy.scopes.map((scope) => ({ id: scope.id, enabled: scope.enabled })),
  }
}

export function WatermarkSettingsPage() {
  const can = usePermission()
  const profile = useAuthStore((state) => state.profile)
  const setPolicy = useLayoutStore((state) => state.setWatermarkPolicy)
  const queryClient = useQueryClient()
  const [localDraft, setDraft] = useState<WatermarkPolicyInput | null>(null)

  const allowed = can('system:watermark:view')
  const canUpdate = can('system:watermark:update')

  const policy = useQuery({
    queryKey: ['watermark', 'policy'],
    queryFn: api.watermark.policy,
    enabled: allowed,
  })

  const draft = localDraft ?? (policy.data ? toInput(policy.data) : null)

  const save = useMutation({
    mutationFn: (input: WatermarkPolicyInput) => api.watermark.update(input),
    onSuccess: (data) => {
      setDraft(toInput(data))
      setPolicy(data)
      void queryClient.invalidateQueries({ queryKey: ['watermark', 'policy'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      toast.success('水印策略已保存，敏感页面即时生效')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const preview = useMemo(() => {
    if (!draft) return ''
    return watermarkFields(
      draft.fields,
      profile,
      new Date(),
      { ip: '127.0.0.1', traceId: 'tr_preview' },
    )
  }, [draft, profile])

  if (!allowed) return <ForbiddenState permission="system:watermark:view" />

  if (!draft) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-16 animate-pulse rounded-lg border border-border bg-muted/40" />
        ))}
      </div>
    )
  }

  const current = policy.data
  const dirty = current ? JSON.stringify(toInput(current)) !== JSON.stringify(draft) : false
  const update = (patch: Partial<WatermarkPolicyInput>) => setDraft({ ...draft, ...patch })

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3">
        <section className="divide-y divide-border rounded-lg border border-border px-3.5">
          <div className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                强制水印
                {draft.forced && (
                  <Badge variant="warning" className="font-normal">
                    <Lock className="size-3" />
                    用户不可关闭
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground">开启后敏感页面强制显示明水印，个人设置中的水印开关被锁定。</div>
            </div>
            <Switch
              aria-label="强制水印"
              checked={draft.forced}
              disabled={!canUpdate}
              onCheckedChange={(forced) => update({ forced, enabled: forced ? true : draft.enabled })}
            />
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <div className="text-[13px] font-medium">全局水印</div>
              <div className="text-[11px] text-muted-foreground">关闭后仅敏感页面受强制策略约束，非敏感页面不再显示。</div>
            </div>
            <Switch
              aria-label="全局水印"
              checked={draft.enabled}
              disabled={!canUpdate || draft.forced}
              onCheckedChange={(enabled) => update({ enabled })}
            />
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <div className="text-[13px] font-medium">返回 TraceId</div>
              <div className="text-[11px] text-muted-foreground">响应与导出文件附带 TraceId，便于审计溯源。</div>
            </div>
            <Switch
              aria-label="返回 TraceId"
              checked={draft.returnTraceId}
              disabled={!canUpdate}
              onCheckedChange={(returnTraceId) => update({ returnTraceId })}
            />
          </div>
        </section>

        <section className="space-y-3 rounded-lg border border-border p-3.5">
          <Label className="text-[12px]">页面水印字段</Label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FIELD_OPTIONS.map((option) => {
              const checked = draft.fields.includes(option.value)
              return (
                <label key={option.value} className="flex cursor-pointer items-center gap-2 text-[12px]">
                  <Checkbox
                    checked={checked}
                    disabled={!canUpdate}
                    onCheckedChange={(next) =>
                      update({
                        fields:
                          next === true
                            ? [...draft.fields, option.value]
                            : draft.fields.filter((field) => field !== option.value),
                      })
                    }
                  />
                  {option.label}
                </label>
              )
            })}
          </div>
          {draft.fields.length === 0 && <div className="text-[11px] text-destructive">至少保留一个水印字段</div>}

          <div className="border-t border-border pt-3">
            <Label className="text-[12px]">导出水印字段</Label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EXPORT_FIELD_OPTIONS.map((option) => {
                const checked = draft.exportFields.includes(option.value)
                return (
                  <label key={option.value} className="flex cursor-pointer items-center gap-2 text-[12px]">
                    <Checkbox
                      checked={checked}
                      disabled={!canUpdate}
                      onCheckedChange={(next) =>
                        update({
                          exportFields:
                            next === true
                              ? [...draft.exportFields, option.value]
                              : draft.exportFields.filter((field) => field !== option.value),
                        })
                      }
                    />
                    {option.label}
                  </label>
                )
              })}
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-border">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <div className="text-[13px] font-medium">敏感页面范围</div>
            <span className="text-[11px] text-muted-foreground">按权限码与路由前缀匹配</span>
          </div>
          <div className="divide-y divide-border">
            {(current?.scopes ?? []).map((scope) => {
              const enabled = draft.scopes.find((item) => item.id === scope.id)?.enabled ?? scope.enabled
              return (
                <div key={scope.id} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium">{scope.label}</div>
                    <div className="truncate font-mono text-[10px] text-muted-foreground">
                      {scope.permission} · {scope.pathPrefix}
                    </div>
                  </div>
                  <Switch
                    aria-label={`${scope.label}水印范围`}
                    checked={enabled}
                    disabled={!canUpdate}
                    onCheckedChange={(next) =>
                      update({
                        scopes: draft.scopes.map((item) =>
                          item.id === scope.id ? { ...item, enabled: next } : item,
                        ),
                      })
                    }
                  />
                </div>
              )
            })}
          </div>
        </section>

        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] text-muted-foreground">
            {current ? `最近更新 ${current.updatedBy} · ${formatDateTime(current.updatedAt)}` : ''}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!dirty}
              onClick={() => setDraft(null)}
            >
              撤销
            </Button>
            <Button
              size="sm"
              disabled={!canUpdate || !dirty || draft.fields.length === 0 || save.isPending}
              onClick={() => save.mutate(draft)}
            >
              <Save className="size-3.5" />
              {save.isPending ? '保存中…' : '保存策略'}
            </Button>
          </div>
        </div>
      </div>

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
            style={{ opacity: 'var(--watermark-opacity, 0.055)' }}
          >
            {Array.from({ length: 8 }).map((_, index) => (
              <span key={index} className="rotate-[-22deg] text-[11px] whitespace-nowrap text-foreground">
                {preview}
              </span>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-border p-3 text-[11px] text-muted-foreground">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="size-3.5" />
            生效规则
          </div>
          <div>敏感页面强制水印，删除 DOM 后 1 秒内恢复；范围与字段变更写入审计。</div>
          {draft.forced && <div className="mt-1 text-warning">当前强制开启，用户无法在布局设置中关闭水印。</div>}
        </div>
      </aside>
    </div>
  )
}
