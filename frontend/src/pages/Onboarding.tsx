import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Circle, RefreshCw, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { OnboardingStepInput, OnboardingStepKey, OnboardingView } from '@/lib/api/types'
import { cn, formatDateTime, percent } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type StepKey = Exclude<OnboardingStepKey, 'done'>

type Draft = {
  organization: OnboardingView['organization']
  accounts: OnboardingView['accounts']
  crypto: OnboardingView['crypto']
  baseline: OnboardingView['baseline']
}

const EMPTY_DRAFT: Draft = {
  organization: { name: '', code: '', deptCount: 1 },
  accounts: [],
  crypto: { provider: '', deviceEndpoint: '', certificateCount: 0 },
  baseline: { passwordMinLength: 12, sessionIdleMinutes: 30, auditRetentionDays: 180, totpRequired: true },
}

export function OnboardingPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [activeOverride, setActiveOverride] = useState<OnboardingStepKey | null>(null)
  const [localDraft, setLocalDraft] = useState<Draft | null>(null)

  const allowed = can('ops:onboarding:view')
  const canUpdate = can('ops:onboarding:update')

  const onboarding = useQuery({
    queryKey: ['onboarding'],
    queryFn: api.onboarding.get,
    enabled: allowed,
  })

  const data = onboarding.data
  const draft = localDraft ?? (data
    ? {
        organization: data.organization,
        accounts: data.accounts,
        crypto: data.crypto,
        baseline: data.baseline,
      }
    : EMPTY_DRAFT)
  const { organization, accounts, crypto, baseline } = draft
  const active = activeOverride ?? data?.currentStep ?? 'organization'

  const setOrganization = (updater: (prev: Draft['organization']) => Draft['organization']) =>
    setLocalDraft({ ...draft, organization: updater(organization) })
  const setAccounts = (updater: (prev: Draft['accounts']) => Draft['accounts']) =>
    setLocalDraft({ ...draft, accounts: updater(accounts) })
  const setCrypto = (updater: (prev: Draft['crypto']) => Draft['crypto']) =>
    setLocalDraft({ ...draft, crypto: updater(crypto) })
  const setBaseline = (updater: (prev: Draft['baseline']) => Draft['baseline']) =>
    setLocalDraft({ ...draft, baseline: updater(baseline) })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['onboarding'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const save = useMutation({
    mutationFn: (input: { key: StepKey; payload: OnboardingStepInput }) =>
      api.onboarding.saveStep(input.key, input.payload),
    onSuccess: (data) => {
      toast.success('步骤已保存')
      invalidate()
      setActiveOverride(data.currentStep)
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const complete = useMutation({
    mutationFn: () => api.onboarding.complete(),
    onSuccess: () => {
      toast.success('业务初始化已完成，业务功能已开放')
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (!allowed) return <ForbiddenState permission="ops:onboarding:view" />

  const doneCount = data?.steps.filter((step) => step.status === 'done').length ?? 0
  const progress = data ? percent(doneCount, data.steps.length) : 0

  const stepPayload = (key: StepKey): OnboardingStepInput => {
    if (key === 'organization') return { organization }
    if (key === 'accounts') return { accounts }
    if (key === 'crypto') return { crypto }
    return { baseline }
  }

  const canSubmit = (key: StepKey) => {
    if (key === 'organization') return Boolean(organization.name.trim() && organization.code.trim())
    if (key === 'accounts') return accounts.length >= 3 && accounts.every((account) => account.username && account.displayName)
    if (key === 'crypto') return /^(https?|sdf):\/\//.test(crypto.deviceEndpoint) && crypto.certificateCount > 0
    return baseline.passwordMinLength >= 8
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium">业务初始化</span>
            <Badge variant={data?.completed ? 'success' : 'warning'} className="font-normal">
              {data?.completed ? '已完成' : `进行中 ${doneCount}/${data?.steps.length ?? 5}`}
            </Badge>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-muted">
            <div className="h-full rounded bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void onboarding.refetch()}>
          <RefreshCw className={onboarding.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
          刷新
        </Button>
        {data?.completed && data.completedAt && (
          <span className="text-[11px] text-muted-foreground">完成于 {formatDateTime(data.completedAt)}</span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <ol className="space-y-1">
          {data?.steps.map((step, index) => {
            const isActive = step.key === active
            return (
              <li key={step.key}>
                <button
                  type="button"
                  onClick={() => setActiveOverride(step.key)}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors',
                    isActive ? 'border-primary/50 bg-primary/[0.06]' : 'border-border hover:bg-accent/40',
                  )}
                >
                  <span className="mt-0.5">
                    {step.status === 'done' ? (
                      <Check className="size-4 text-success" />
                    ) : (
                      <Circle className="size-4 text-muted-foreground" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12px] font-medium">
                      {index + 1}. {step.title}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground">{step.summary}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>

        <section className="space-y-4 rounded-lg border border-border p-4">
          {active === 'organization' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-org" className="text-[11px] text-muted-foreground">
                    组织名称
                  </Label>
                  <Input
                    id="onboard-org"
                    value={organization.name}
                    disabled={!canUpdate}
                    onChange={(event) => setOrganization((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-code" className="text-[11px] text-muted-foreground">
                    组织编码
                  </Label>
                  <Input
                    id="onboard-code"
                    className="font-mono"
                    value={organization.code}
                    disabled={!canUpdate}
                    onChange={(event) => setOrganization((prev) => ({ ...prev, code: event.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-dept" className="text-[11px] text-muted-foreground">
                    部门数量
                  </Label>
                  <Input
                    id="onboard-dept"
                    type="number"
                    min={1}
                    value={organization.deptCount}
                    disabled={!canUpdate}
                    onChange={(event) =>
                      setOrganization((prev) => ({ ...prev, deptCount: Number(event.target.value) || 1 }))
                    }
                  />
                </div>
              </div>
            </>
          )}

          {active === 'accounts' && (
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_1fr_9rem] gap-2 text-[10px] text-muted-foreground">
                <span>账号</span>
                <span>姓名</span>
                <span>角色</span>
              </div>
              {accounts.map((account, index) => (
                <div key={index} className="grid grid-cols-[1fr_1fr_9rem] gap-2">
                  <Input
                    className="font-mono"
                    value={account.username}
                    disabled={!canUpdate}
                    onChange={(event) =>
                      setAccounts((prev) =>
                        prev.map((item, i) => (i === index ? { ...item, username: event.target.value } : item)),
                      )
                    }
                  />
                  <Input
                    value={account.displayName}
                    disabled={!canUpdate}
                    onChange={(event) =>
                      setAccounts((prev) =>
                        prev.map((item, i) => (i === index ? { ...item, displayName: event.target.value } : item)),
                      )
                    }
                  />
                  <Input
                    className="font-mono"
                    value={account.roleCode}
                    disabled
                    aria-label="角色编码"
                  />
                </div>
              ))}
              {accounts.length === 0 && (
                <div className="rounded-lg border border-border px-3 py-6 text-center text-[11px] text-muted-foreground">
                  暂无三员账号
                </div>
              )}
            </div>
          )}

          {active === 'crypto' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="onboard-provider" className="text-[11px] text-muted-foreground">
                  密码服务提供方
                </Label>
                <Input
                  id="onboard-provider"
                  value={crypto.provider}
                  disabled={!canUpdate}
                  onChange={(event) => setCrypto((prev) => ({ ...prev, provider: event.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-endpoint" className="text-[11px] text-muted-foreground">
                  密码设备地址
                </Label>
                <Input
                  id="onboard-endpoint"
                  className="font-mono"
                  placeholder="https://hsm.local:8443 或 sdf://hsm-primary"
                  value={crypto.deviceEndpoint}
                  disabled={!canUpdate}
                  onChange={(event) => setCrypto((prev) => ({ ...prev, deviceEndpoint: event.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-cert" className="text-[11px] text-muted-foreground">
                  双证书数量
                </Label>
                <Input
                  id="onboard-cert"
                  type="number"
                  min={0}
                  value={crypto.certificateCount}
                  disabled={!canUpdate}
                  onChange={(event) =>
                    setCrypto((prev) => ({ ...prev, certificateCount: Number(event.target.value) || 0 }))
                  }
                />
              </div>
              <div className="flex items-end pb-1.5 text-[11px] text-muted-foreground">
                至少导入 1 张签名证书与 1 张加密证书。
              </div>
            </div>
          )}

          {active === 'baseline' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="onboard-pwd" className="text-[11px] text-muted-foreground">
                  口令最小长度
                </Label>
                <Input
                  id="onboard-pwd"
                  type="number"
                  min={8}
                  max={64}
                  value={baseline.passwordMinLength}
                  disabled={!canUpdate}
                  onChange={(event) =>
                    setBaseline((prev) => ({ ...prev, passwordMinLength: Number(event.target.value) || 8 }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-idle" className="text-[11px] text-muted-foreground">
                  空闲超时（分钟）
                </Label>
                <Input
                  id="onboard-idle"
                  type="number"
                  min={5}
                  max={60}
                  value={baseline.sessionIdleMinutes}
                  disabled={!canUpdate}
                  onChange={(event) =>
                    setBaseline((prev) => ({ ...prev, sessionIdleMinutes: Number(event.target.value) || 30 }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onboard-audit" className="text-[11px] text-muted-foreground">
                  审计留存（天）
                </Label>
                <Input
                  id="onboard-audit"
                  type="number"
                  min={180}
                  max={3650}
                  value={baseline.auditRetentionDays}
                  disabled={!canUpdate}
                  onChange={(event) =>
                    setBaseline((prev) => ({ ...prev, auditRetentionDays: Number(event.target.value) || 180 }))
                  }
                />
              </div>
              <div className="flex items-end justify-between pb-1.5">
                <span className="text-[11px] text-muted-foreground">管理账号强制 TOTP</span>
                <Switch
                  aria-label="强制 TOTP"
                  checked={baseline.totpRequired}
                  disabled={!canUpdate}
                  onCheckedChange={(totpRequired) => setBaseline((prev) => ({ ...prev, totpRequired }))}
                />
              </div>
            </div>
          )}

          {active === 'done' && (
            <div className="space-y-3 text-[12px]">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <ShieldCheck className="size-4 text-success" />
                {data?.completed ? '业务初始化已完成' : '确认完成业务初始化'}
              </div>
              <div className="space-y-1.5 rounded-lg border border-border p-3">
                <div>组织：{organization.name || '—'}（{organization.code || '—'}）</div>
                <div>三员账号：{accounts.map((account) => account.username).join('、') || '—'}</div>
                <div>密码服务：{crypto.provider || '—'} · {crypto.deviceEndpoint || '—'} · {crypto.certificateCount} 张证书</div>
                <div>
                  安全基线：口令 ≥ {baseline.passwordMinLength} 位，空闲 {baseline.sessionIdleMinutes} 分钟，审计留存{' '}
                  {baseline.auditRetentionDays} 天
                </div>
              </div>
              {!data?.completed && (
                <Button
                  size="sm"
                  disabled={!canUpdate || complete.isPending}
                  onClick={() => complete.mutate()}
                >
                  {complete.isPending ? '提交中…' : '完成初始化'}
                </Button>
              )}
            </div>
          )}

          {active !== 'done' && (
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const order: StepKey[] = ['organization', 'accounts', 'crypto', 'baseline']
                  const index = order.indexOf(active)
                  if (index > 0) setActiveOverride(order[index - 1])
                }}
              >
                <ArrowLeft className="size-3.5" />
                上一步
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={!canUpdate || !canSubmit(active) || save.isPending}
                  onClick={() => save.mutate({ key: active, payload: stepPayload(active) })}
                >
                  保存步骤
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const order: StepKey[] = ['organization', 'accounts', 'crypto', 'baseline']
                    const index = order.indexOf(active)
                    if (index < order.length - 1) setActiveOverride(order[index + 1])
                  }}
                >
                  下一步
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
