import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Fingerprint,
  Layers,
  PlayCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState } from '@/components/common/states'
import { Reveal, SpotlightCard, StaggerGroup, StaggerItem } from '@/components/motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { AuditAnchor, AuditVerifyResult } from '@/lib/api/types'
import { cn, formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

function KpiCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: React.ReactNode
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <SpotlightCard className="rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">{label}</span>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="text-2xl font-semibold tracking-tight tabular">{value}</div>
      </div>
    </SpotlightCard>
  )
}

function anchorStatus(anchor: AuditAnchor) {
  if (anchor.verified === true) return { label: '已验证', variant: 'success' as const }
  if (anchor.verified === false) return { label: '验证失败', variant: 'destructive' as const }
  return { label: '待验证', variant: 'secondary' as const }
}

export function AuditVerifyPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [fromSeq, setFromSeq] = useState('')
  const [toSeq, setToSeq] = useState('')
  const [result, setResult] = useState<AuditVerifyResult | null>(null)

  const allowed = can('audit:verify')
  const canAnchor = can('audit:anchor:list')

  const summary = useQuery({
    queryKey: ['audit', 'summary'],
    queryFn: api.audit.summary,
    enabled: allowed && canAnchor,
  })

  const anchors = useQuery({
    queryKey: ['audit', 'anchors'],
    queryFn: api.audit.anchors,
    enabled: allowed && canAnchor,
  })

  const verify = useMutation({
    mutationFn: () =>
      api.audit.verify(fromSeq ? Number(fromSeq) : undefined, toSeq ? Number(toSeq) : undefined),
    onSuccess: (data) => {
      setResult(data)
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      if (data.valid) {
        toast.success('链完整性校验通过', { description: `已校验 ${data.checked} 条事件` })
      } else {
        toast.error('链完整性校验未通过', { description: '请立即隔离并联系审计员' })
      }
    },
    onError: (error: Error) => {
      toast.error(error instanceof ApiError ? error.message : '校验失败，请稍后重试')
    },
  })

  if (!allowed) return <ForbiddenState permission="audit:verify" />

  const seqValid = (value: string) => value === '' || (Number.isInteger(Number(value)) && Number(value) >= 1)
  const fromValid = seqValid(fromSeq)
  const toValid = seqValid(toSeq)
  const rangeValid =
    !fromValid || !toValid || fromSeq === '' || toSeq === '' || Number(fromSeq) <= Number(toSeq)
  const canSubmit = fromValid && toValid && rangeValid && !verify.isPending

  return (
    <div className="space-y-5">
      {canAnchor && (
        <StaggerGroup className="grid gap-3 sm:grid-cols-3">
          <StaggerItem>
            <KpiCard label="事件总数" icon={Database} value={summary.data ? summary.data.totalEvents : '—'} />
          </StaggerItem>
          <StaggerItem>
            <KpiCard label="批次锚定数" icon={Layers} value={summary.data ? summary.data.anchors : '—'} />
          </StaggerItem>
          <StaggerItem>
            <KpiCard
              label="在线留存天数"
              icon={ShieldCheck}
              value={summary.data ? `${summary.data.retentionDays} 天` : '—'}
            />
          </StaggerItem>
        </StaggerGroup>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Fingerprint className="size-4 text-primary" />
                校验范围
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="verify-from" className="text-[11px] text-muted-foreground">
                    起始 seq
                  </Label>
                  <Input
                    id="verify-from"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="留空表示从头"
                    className="font-mono"
                    value={fromSeq}
                    aria-invalid={!fromValid}
                    onChange={(event) => setFromSeq(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="verify-to" className="text-[11px] text-muted-foreground">
                    结束 seq
                  </Label>
                  <Input
                    id="verify-to"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="留空表示到最新"
                    className="font-mono"
                    value={toSeq}
                    aria-invalid={!toValid}
                    onChange={(event) => setToSeq(event.target.value)}
                  />
                </div>
              </div>
              {(!fromValid || !toValid) && (
                <div className="text-[11px] text-destructive">seq 必须为正整数，或留空。</div>
              )}
              {!rangeValid && <div className="text-[11px] text-destructive">起始 seq 不得大于结束 seq。</div>}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  校验会写入一条 AUDIT_CHAIN_VERIFIED 审计事件。
                </span>
                <Button size="sm" disabled={!canSubmit} onClick={() => verify.mutate()}>
                  <PlayCircle className="size-3.5" />
                  {verify.isPending ? '正在校验…' : '执行校验'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.06}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                {result?.valid ? (
                  <CheckCircle2 className="size-4 text-success" />
                ) : result ? (
                  <XCircle className="size-4 text-destructive" />
                ) : (
                  <ShieldCheck className="size-4 text-primary" />
                )}
                校验结果
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!result && (
                <div className="py-8 text-center text-[12px] text-muted-foreground">尚未执行校验</div>
              )}

              {result && (
                <>
                  <div
                    className={cn(
                      'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[12px]',
                      result.valid
                        ? 'border-success/35 bg-success/10 text-success'
                        : 'border-destructive/35 bg-destructive/[0.06] text-destructive',
                    )}
                  >
                    {result.valid ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <div>
                      <div className="font-medium">{result.valid ? '校验通过' : '校验失败'}</div>
                      <div className="text-[11px] opacity-80">
                        {result.valid
                          ? 'SM3 链式哈希连续，批次 SM2 签名全部有效。'
                          : '链式哈希或批次签名校验不匹配，请立即隔离并联系审计员。'}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-2 text-[12px] sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">校验条数</span>
                      <span className="font-medium tabular">{result.checked}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">区间</span>
                      <span className="font-mono">
                        {result.fromSeq} → {result.toSeq}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">断链位置</span>
                      <span className="font-mono">
                        {result.brokenSeq === undefined
                          ? result.valid
                            ? '无'
                            : '未提供'
                          : `seq ${result.brokenSeq}`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">锚定签名</span>
                      <span className="font-medium tabular">
                        {result.anchorsValid} / {result.anchorsChecked} 有效
                      </span>
                    </div>
                  </div>

                  {result.reason && (
                    <div className="rounded-md border border-destructive/30 bg-destructive/[0.04] px-3 py-2 text-[11px] text-destructive">
                      {result.reason}
                    </div>
                  )}

                  {result.anchorErrors && result.anchorErrors.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-muted-foreground">锚定错误</div>
                      <ul className="space-y-1">
                        {result.anchorErrors.map((item) => (
                          <li
                            key={item}
                            className="rounded-md bg-muted px-2.5 py-1.5 font-mono text-[11px] break-all"
                          >
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!result.valid && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/[0.05] px-3 py-2 text-[12px] text-destructive">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <span>请立即隔离并联系审计员，保留当前区间证据，禁止清理或重建审计表。</span>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <Reveal delay={0.1}>
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Layers className="size-4 text-primary" />
              批次锚定
            </CardTitle>
          </CardHeader>

          {!canAnchor && <EmptyState title="无权限查看锚定批次" description="需要 audit:anchor:list 权限" />}

          {canAnchor && anchors.isPending && (
            <div className="space-y-2 px-5 pb-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          )}

          {canAnchor && anchors.isError && (
            <div className="px-5 pb-2">
              <ErrorState error={anchors.error} onRetry={() => void anchors.refetch()} compact />
            </div>
          )}

          {canAnchor && anchors.data && anchors.data.length === 0 && <EmptyState title="暂无批次锚定" />}

          {canAnchor && anchors.data && anchors.data.length > 0 && (
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">批次</TableHead>
                    <TableHead>区间</TableHead>
                    <TableHead>签名</TableHead>
                    <TableHead>时间</TableHead>
                    <TableHead className="pr-5">状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {anchors.data.map((anchor) => {
                    const status = anchorStatus(anchor)
                    return (
                      <TableRow key={anchor.id} className="text-[12px]">
                        <TableCell className="pl-5 font-mono">#{anchor.id}</TableCell>
                        <TableCell className="font-mono">
                          {anchor.fromSeq} → {anchor.toSeq}
                        </TableCell>
                        <TableCell className="max-w-[260px]">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="block max-w-[260px] cursor-help truncate font-mono text-[11px] text-muted-foreground">
                                {anchor.signature}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-sm break-all">{anchor.signature}</TooltipContent>
                          </Tooltip>
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular">
                          {formatDateTime(anchor.createdAt)}
                        </TableCell>
                        <TableCell className="pr-5">
                          <Badge variant={status.variant} className="font-normal">
                            {status.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          )}
        </Card>
      </Reveal>
    </div>
  )
}
