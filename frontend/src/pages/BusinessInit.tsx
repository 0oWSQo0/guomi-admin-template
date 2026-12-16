import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Circle, RefreshCw, Rocket, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api/endpoints'
import type { BusinessInitStep, BusinessInitStepKey } from '@/lib/api/types'
import { formatDateTime, percent } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

const STATUS_LABEL: Record<BusinessInitStep['status'], string> = {
  pending: '待完成',
  done: '已完成',
  skipped: '已跳过',
}

/**
 * OPS-03：业务初始化向导。未完成时服务端对业务接口返回
 * BUSINESS_INIT_REQUIRED，前端统一跳转到本页。
 */
export function BusinessInitPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [notes, setNotes] = useState<Record<string, string>>({})

  const allowed = can('system:business-init:view')
  const canUpdate = can('system:business-init:update')

  const init = useQuery({
    queryKey: ['business-init'],
    queryFn: api.businessInit.get,
    enabled: allowed,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['business-init'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const updateStep = useMutation({
    mutationFn: (input: { key: BusinessInitStepKey; status: BusinessInitStep['status']; note?: string }) =>
      api.businessInit.updateStep(input.key, { status: input.status, note: input.note }),
    onSuccess: (data) => {
      toast.success('步骤状态已更新')
      queryClient.setQueryData(['business-init'], data)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const complete = useMutation({
    mutationFn: () => api.businessInit.complete(),
    onSuccess: (data) => {
      queryClient.setQueryData(['business-init'], data)
      toast.success('业务初始化已完成，业务功能已开放')
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (!allowed) {
    return (
      <div className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-3 text-[12px] text-muted-foreground">
        业务初始化尚未完成，业务接口暂时受限。当前账号没有
        <span className="mx-1 font-mono">system:business-init:view</span>
        权限，请联系系统管理员继续完成初始化。
      </div>
    )
  }

  const data = init.data
  const steps = data?.steps ?? []
  const settled = steps.filter((step) => step.status !== 'pending').length
  const progress = steps.length ? percent(settled, steps.length) : 0
  const allSettled = steps.length > 0 && settled === steps.length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium">业务初始化</span>
            <Badge variant={data?.status === 'completed' ? 'success' : 'warning'} className="font-normal">
              {data?.status === 'completed' ? '已完成' : `进行中 ${settled}/${steps.length || 5}`}
            </Badge>
            {data?.enforce && data.status !== 'completed' && (
              <Badge variant="outline" className="font-normal">
                未完成时业务接口返回 BUSINESS_INIT_REQUIRED
              </Badge>
            )}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-muted">
            <div className="h-full rounded bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void init.refetch()}>
          <RefreshCw className={init.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
          刷新
        </Button>
        {data?.completedAt && (
          <span className="text-[11px] text-muted-foreground">完成于 {formatDateTime(data.completedAt)}</span>
        )}
      </div>

      <div className="divide-y divide-border rounded-lg border border-border">
        {steps.map((step, index) => (
          <div key={step.key} className="space-y-2 px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mt-0.5">
                {step.status === 'done' ? (
                  <Check className="size-4 text-success" />
                ) : (
                  <Circle className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="text-[13px] font-medium">
                {index + 1}. {step.title}
              </span>
              <Badge
                variant={step.status === 'done' ? 'success' : step.status === 'skipped' ? 'secondary' : 'warning'}
                className="font-normal"
              >
                {STATUS_LABEL[step.status]}
              </Badge>
              <span className="font-mono text-[10px] text-muted-foreground">{step.key}</span>
              <div className="ml-auto flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canUpdate || step.status === 'done' || updateStep.isPending}
                  onClick={() => updateStep.mutate({ key: step.key, status: 'done', note: step.note })}
                >
                  <Check className="size-3.5" />
                  标记完成
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!canUpdate || step.status === 'skipped' || updateStep.isPending}
                  onClick={() => updateStep.mutate({ key: step.key, status: 'skipped', note: step.note })}
                >
                  <SkipForward className="size-3.5" />
                  跳过
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <Input
                className="h-8 max-w-md text-[12px]"
                placeholder="备注（可选）"
                aria-label={`${step.title}备注`}
                value={notes[step.key] ?? step.note}
                disabled={!canUpdate}
                onChange={(event) => setNotes((prev) => ({ ...prev, [step.key]: event.target.value }))}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!canUpdate || updateStep.isPending || (notes[step.key] ?? step.note) === step.note}
                onClick={() =>
                  updateStep.mutate({
                    key: step.key,
                    status: step.status,
                    note: notes[step.key] ?? step.note,
                  })
                }
              >
                保存备注
              </Button>
              {step.updatedAt && (
                <span className="text-[10px] text-muted-foreground">
                  {step.updatedBy} · {formatDateTime(step.updatedAt)}
                </span>
              )}
            </div>
          </div>
        ))}
        {init.isPending && (
          <div className="px-3.5 py-6 text-center text-[12px] text-muted-foreground">加载初始化状态…</div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-3">
        <div className="text-[11px] text-muted-foreground">
          所有步骤完成或跳过后可提交；未完成时业务接口持续返回 BUSINESS_INIT_REQUIRED。
        </div>
        <Button
          size="sm"
          disabled={!canUpdate || !allSettled || data?.status === 'completed' || complete.isPending}
          onClick={() => complete.mutate()}
        >
          <Rocket className="size-3.5" />
          {complete.isPending ? '提交中…' : '完成业务初始化'}
        </Button>
      </div>
    </div>
  )
}
