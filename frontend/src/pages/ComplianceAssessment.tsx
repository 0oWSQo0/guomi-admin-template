import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, BadgeCheck, Download, FileSearch, Loader2, Play } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState, ErrorState, ForbiddenState, LoadingBlock } from '@/components/common/states'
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
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type {
  AssessmentItem,
  ComplianceResultCode,
  EvidenceEnvelope,
  EvidenceVerification,
} from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const RESULTS: Record<Exclude<ComplianceResultCode, ''>, { label: string; variant: BadgeVariant }> = {
  P: { label: '符合', variant: 'success' },
  A: { label: '部分符合', variant: 'warning' },
  F: { label: '不符合', variant: 'destructive' },
  NA: { label: 'N/A', variant: 'secondary' },
}

const CATEGORIES = ['身份', '访问', '审计', '密码', '数据', '运维', '管理']

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '检查项', placeholder: '编号 / 标题 / 需求', width: '15rem' },
  {
    kind: 'select',
    id: 'category',
    label: '类别',
    options: CATEGORIES.map((value) => ({ value, label: value })),
    width: '8.5rem',
  },
  {
    kind: 'select',
    id: 'result',
    label: '结论',
    options: [
      { value: 'empty', label: '未填报' },
      ...(Object.keys(RESULTS) as Array<Exclude<ComplianceResultCode, ''>>).map((value) => ({
        value,
        label: RESULTS[value].label,
      })),
    ],
    width: '9rem',
  },
  {
    kind: 'select',
    id: 'mandatory',
    label: 'M 项',
    options: [
      { value: 'yes', label: '仅 M 项' },
      { value: 'no', label: '仅非 M 项' },
    ],
    width: '8.5rem',
  },
]

function resultMeta(result: AssessmentItem['result']) {
  if (!result) return { label: '未填报', variant: 'outline' as BadgeVariant }
  return RESULTS[result]
}

export function ComplianceAssessmentPage() {
  const { id } = useParams()
  const assessmentId = Number(id)
  const can = usePermission()
  const queryClient = useQueryClient()
  const [filters, setFilters] = useState({
    keyword: '',
    category: '',
    result: '',
    mandatory: '',
  })
  const [editing, setEditing] = useState<AssessmentItem | null>(null)
  const [editForm, setEditForm] = useState<{
    result: ComplianceResultCode
    note: string
    evidenceRef: string
    naReason: string
  }>({ result: 'P', note: '', evidenceRef: '', naReason: '' })
  const [approving, setApproving] = useState<AssessmentItem | null>(null)
  const [approvalReason, setApprovalReason] = useState('')
  const [envelope, setEnvelope] = useState<EvidenceEnvelope | null>(null)
  const [packagePath, setPackagePath] = useState('')
  const [verification, setVerification] = useState<EvidenceVerification | null>(null)

  const allowed = can('compliance:assessment:view')
  const canUpdate = can('compliance:assessment:update')
  const canComplete = can('compliance:assessment:complete')
  const canCollect = can('compliance:evidence:collect')
  const canExport = can('compliance:evidence:export')
  const canApprove = can('compliance:na:approve')
  const canVerify = can('compliance:package:verify')

  const query = useQuery({
    queryKey: ['compliance', 'assessment', assessmentId],
    queryFn: () => api.compliance.assessments.get(assessmentId),
    enabled: allowed && Number.isFinite(assessmentId),
  })

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ['compliance', 'assessment', assessmentId] })

  const update = useMutation({
    mutationFn: () =>
      api.compliance.assessments.updateItem(assessmentId, editing!.id, {
        result: editForm.result,
        note: editForm.note,
        evidenceRef: editForm.evidenceRef,
        naReason: editForm.result === 'NA' ? editForm.naReason : undefined,
      }),
    onSuccess: () => {
      toast.success('结论已保存')
      setEditing(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const approve = useMutation({
    mutationFn: () =>
      api.compliance.assessments.approveNa(assessmentId, approving!.id, approvalReason.trim()),
    onSuccess: () => {
      toast.success('N/A 已审批')
      setApproving(null)
      setApprovalReason('')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '审批失败'),
  })

  const collect = useMutation({
    mutationFn: () => api.compliance.assessments.collect(assessmentId),
    onSuccess: () => {
      toast.success('证据采集完成')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '采集失败'),
  })

  const complete = useMutation({
    mutationFn: () => api.compliance.assessments.complete(assessmentId),
    onSuccess: (data) => {
      queryClient.setQueryData(['compliance', 'assessment', assessmentId], data)
      toast.success(`自检已完成：${data.score}%`)
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '完成失败'),
  })

  const exportPackage = useMutation({
    mutationFn: () => api.compliance.assessments.exportPackage(assessmentId),
    onSuccess: (data) => {
      setEnvelope(data.package)
      setPackagePath(data.filePath)
      setVerification(null)
      toast.success('证据包已导出')
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '导出失败'),
  })

  const verify = useMutation({
    mutationFn: () => api.compliance.verifyPackage(envelope!),
    onSuccess: setVerification,
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '校验失败'),
  })

  const detail = query.data
  const items = detail?.items ?? []

  const live = useMemo(() => {
    if (items.length === 0) {
      return { passed: 0, partial: 0, failed: 0, na: 0, pending: 0, score: 0, mandatoryFailed: 0 }
    }
    const approvedNa = items.filter((item) => item.result === 'NA' && item.naApprovedBy)
    const naIds = new Set(approvedNa.map((item) => item.id))
    const counted = items.filter((item) => !naIds.has(item.id) && item.result)
    const totalWeight = counted.reduce((sum, item) => sum + item.weight, 0)
    const passedWeight = items.filter((item) => item.result === 'P').reduce((sum, item) => sum + item.weight, 0)
    const partialWeight = items.filter((item) => item.result === 'A').reduce((sum, item) => sum + item.weight, 0)
    return {
      passed: items.filter((item) => item.result === 'P').length,
      partial: items.filter((item) => item.result === 'A').length,
      failed: items.filter((item) => item.result === 'F').length,
      na: approvedNa.length,
      pending: items.filter((item) => !item.result).length,
      score: totalWeight === 0 ? 0 : Math.round(((passedWeight + partialWeight * 0.5) / totalWeight) * 1000) / 10,
      mandatoryFailed: items.filter((item) => item.mandatory && item.result === 'F').length,
    }
  }, [items])

  if (!allowed) return <ForbiddenState permission="compliance:assessment:view" />
  if (query.isPending) return <LoadingBlock />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (!detail) return <EmptyState title="自检批次不存在" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = items.filter((item) => {
    if (keyword && !`${item.id} ${item.title} ${item.requirement}`.toLowerCase().includes(keyword)) return false
    if (filters.category && item.category !== filters.category) return false
    if (filters.result === 'empty' && item.result) return false
    if (filters.result && filters.result !== 'empty' && item.result !== filters.result) return false
    if (filters.mandatory === 'yes' && !item.mandatory) return false
    if (filters.mandatory === 'no' && item.mandatory) return false
    return true
  })

  const columns: ColumnDef<AssessmentItem>[] = [
    {
      id: 'id',
      header: '#',
      sortValue: (item) => item.id,
      className: 'w-12',
      cell: (item) => <span className="font-mono text-[11px] text-muted-foreground">{item.id}</span>,
    },
    {
      id: 'title',
      header: '检查项',
      cell: (item) => (
        <div className="min-w-0">
          <div className="text-[12px]">{item.title}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{item.requirement}</div>
        </div>
      ),
    },
    {
      id: 'category',
      header: '类别',
      sortValue: (item) => item.category,
      cell: (item) => <span className="text-[11px] text-muted-foreground">{item.category}</span>,
    },
    {
      id: 'mandatory',
      header: 'M',
      sortValue: (item) => (item.mandatory ? 0 : 1),
      align: 'center',
      cell: (item) =>
        item.mandatory ? (
          <Badge variant="destructive" className="font-normal">
            M
          </Badge>
        ) : (
          <span className="text-[11px] text-muted-foreground">—</span>
        ),
    },
    {
      id: 'result',
      header: '结论',
      sortValue: (item) => item.result,
      cell: (item) => {
        const meta = resultMeta(item.result)
        return (
          <div className="space-y-1">
            <Badge variant={meta.variant} className="font-normal">
              {meta.label}
            </Badge>
            {item.result === 'NA' && (
              <div className="text-[10px] text-muted-foreground">
                {item.naApprovedBy ? `已审批 · ${item.naApprovedBy}` : '待审批'}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'mapping',
      header: '四方映射',
      cell: (item) => {
        const lines = [
          ...(item.dengbaoControls ?? []).map((value) => `等保：${value}`),
          ...(item.mipingControls ?? []).map((value) => `密评：${value}`),
          ...(item.configItems ?? []).map((value) => `配置：${value}`),
          ...(item.implementations ?? []).map((value) => `实现：${value}`),
          ...(item.evidenceRefs ?? []).map((value) => `证据：${value}`),
        ]
        return (
          <div className="space-y-1" title={lines.join('\n')}>
            <Badge variant={item.mappingComplete ? 'success' : 'warning'} className="font-normal">
              {item.mappingComplete ? '四方齐全' : '待补齐'}
            </Badge>
            <div className="text-[10px] text-muted-foreground">
              等保 {item.dengbaoControls?.length ?? 0} · 密评 {item.mipingControls?.length ?? 0} · 配置{' '}
              {item.configItems?.length ?? 0} · 证据 {item.evidenceRefs?.length ?? 0}
            </div>
          </div>
        )
      },
    },
    {
      id: 'note',
      header: '备注 / 证据',
      cell: (item) => (
        <div className="text-[10px] text-muted-foreground">
          <div>{item.note || '—'}</div>
          {item.evidenceRef && <div className="font-mono">{item.evidenceRef}</div>}
        </div>
      ),
    },
  ]

  const actions: RowAction<AssessmentItem>[] = [
    {
      id: 'update',
      label: '填报',
      icon: FileSearch,
      inline: true,
      permission: 'compliance:assessment:update',
      disabled: () => (detail.status === 'in_progress' ? false : '自检已完成，不能修改'),
      onSelect: (item) => {
        setEditForm({
          result: item.result || 'P',
          note: item.note,
          evidenceRef: item.evidenceRef,
          naReason: item.naReason,
        })
        setEditing(item)
      },
    },
    {
      id: 'approve',
      label: 'N/A 审批',
      icon: BadgeCheck,
      permission: 'compliance:na:approve',
      hidden: (item) => item.result !== 'NA' || Boolean(item.naApprovedBy),
      onSelect: (item) => {
        setApprovalReason('')
        setApproving(item)
      },
    },
  ]

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px]">
            <Button variant="ghost" size="sm" asChild className="-ml-2 px-2">
              <Link to="/compliance/baseline">
                <ArrowLeft className="size-3.5" />
                批次
              </Link>
            </Button>
            <div>
              <span className="text-muted-foreground">批次</span>{' '}
              <span className="font-mono">#{detail.id}</span>
            </div>
            <div>
              <span className="text-muted-foreground">状态</span>{' '}
              {detail.status === 'completed' ? '已完成' : '填报中'}
            </div>
            <div>
              <span className="text-muted-foreground">符合</span>{' '}
              <span className="tabular text-success">{live.passed}</span>
            </div>
            <div>
              <span className="text-muted-foreground">部分</span>{' '}
              <span className="tabular">{live.partial}</span>
            </div>
            <div>
              <span className="text-muted-foreground">不符合</span>{' '}
              <span className="tabular text-destructive">{live.failed}</span>
            </div>
            <div>
              <span className="text-muted-foreground">N/A</span> <span className="tabular">{live.na}</span>
            </div>
            <div>
              <span className="text-muted-foreground">未填报</span>{' '}
              <span className="tabular">{live.pending}</span>
            </div>
            <div>
              <span className="text-muted-foreground">证据</span>{' '}
              <span className="tabular">{detail.evidenceCount}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canCollect && (
              <Button variant="outline" size="sm" disabled={collect.isPending} onClick={() => collect.mutate()}>
                {collect.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                采集证据
              </Button>
            )}
            {canComplete && detail.status === 'in_progress' && (
              <Button
                size="sm"
                disabled={complete.isPending || live.pending > 0}
                title={live.pending > 0 ? '仍有未填报检查项' : undefined}
                onClick={() => complete.mutate()}
              >
                <Play className={complete.isPending ? 'size-3.5 animate-pulse' : 'size-3.5'} />
                完成自检
              </Button>
            )}
            {canExport && (
              <Button
                variant="outline"
                size="sm"
                disabled={exportPackage.isPending}
                onClick={() => exportPackage.mutate()}
              >
                <Download className="size-3.5" />
                导出证据包
              </Button>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Progress value={detail.status === 'completed' ? detail.score : live.score} className="h-1.5 max-w-md flex-1" />
          <span className="text-[12px] tabular">
            {detail.status === 'completed' ? detail.score : live.score}% / 阈值 90%
          </span>
          {live.mandatoryFailed > 0 && (
            <span className="text-[11px] text-destructive">
              M 项不符合 {live.mandatoryFailed} 项，直接判定不通过
            </span>
          )}
          {detail.completedAt && (
            <span className="text-[11px] text-muted-foreground">
              完成于 {formatDateTime(detail.completedAt)}
            </span>
          )}
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(item) => item.id}
        empty={{ title: '没有符合条件的检查项' }}
        filters={FILTERS}
        filterValues={filters}
        onFilterChange={(key, value) => setFilters({ ...filters, [key]: value })}
        onFilterReset={() => setFilters({ keyword: '', category: '', result: '', mandatory: '' })}
        actions={actions}
        actionsWidth="w-28"
        footerNote={<span>N/A 需安全管理员书面审批后方可计入完成项</span>}
      />

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>填报 · #{editing?.id}</DialogTitle>
            <DialogDescription>{editing?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">结论</Label>
              <Select
                value={editForm.result}
                onValueChange={(value) =>
                  setEditForm({ ...editForm, result: value as ComplianceResultCode })
                }
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(RESULTS) as Array<Exclude<ComplianceResultCode, ''>>).map((value) => (
                    <SelectItem key={value} value={value}>
                      {RESULTS[value].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assessment-evidence" className="text-[11px] text-muted-foreground">
                证据引用
              </Label>
              <Input
                id="assessment-evidence"
                placeholder="例如 evidence/audit-chain.json"
                value={editForm.evidenceRef}
                onChange={(event) => setEditForm({ ...editForm, evidenceRef: event.target.value })}
              />
            </div>
            {editForm.result === 'NA' && (
              <div className="space-y-1.5">
                <Label htmlFor="assessment-na" className="text-[11px] text-muted-foreground">
                  N/A 理由
                </Label>
                <Textarea
                  id="assessment-na"
                  rows={3}
                  value={editForm.naReason}
                  onChange={(event) => setEditForm({ ...editForm, naReason: event.target.value })}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="assessment-note" className="text-[11px] text-muted-foreground">
                备注
              </Label>
              <Textarea
                id="assessment-note"
                rows={2}
                value={editForm.note}
                onChange={(event) => setEditForm({ ...editForm, note: event.target.value })}
              />
            </div>
            {editing?.mandatory && editForm.result === 'F' && (
              <p className="text-[11px] text-destructive">该检查项为 M 项，判定不符合将直接导致基线不通过。</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={
                !canUpdate ||
                update.isPending ||
                (editForm.result === 'NA' && !editForm.naReason.trim())
              }
              onClick={() => update.mutate()}
            >
              {update.isPending ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(approving)} onOpenChange={(open) => !open && setApproving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>N/A 审批 · #{approving?.id}</DialogTitle>
            <DialogDescription>{approving?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="rounded-lg border border-border px-3 py-2 text-[11px] text-muted-foreground">
              {approving?.naReason || '未填写理由'}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="na-approve-reason" className="text-[11px] text-muted-foreground">
                审批意见
              </Label>
              <Textarea
                id="na-approve-reason"
                rows={3}
                value={approvalReason}
                onChange={(event) => setApprovalReason(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApproving(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!canApprove || !approvalReason.trim() || approve.isPending}
              onClick={() => approve.mutate()}
            >
              {approve.isPending ? '正在审批…' : '通过审批'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(envelope)}
        onOpenChange={(open) => {
          if (!open) {
            setEnvelope(null)
            setVerification(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>证据包 · 批次 #{detail.id}</DialogTitle>
            <DialogDescription>证据包已落盘，摘要与签名用于离线验真。</DialogDescription>
          </DialogHeader>
          {envelope && (
            <div className="space-y-2 text-[12px]">
              <div className="rounded-lg border border-border px-3 py-2">
                <div className="text-muted-foreground">SM3 摘要</div>
                <div className="break-all font-mono text-[10px]">{envelope.digest}</div>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <div className="text-muted-foreground">SM2 签名</div>
                <div className="break-all font-mono text-[10px]">{envelope.signature}</div>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <div className="text-muted-foreground">落盘路径</div>
                <div className="break-all font-mono text-[10px]">{packagePath}</div>
              </div>
              {verification && (
                <div className="rounded-lg border border-border px-3 py-2 text-[11px]">
                  <div className={verification.valid ? 'text-success' : 'text-destructive'}>
                    {verification.valid ? '摘要与签名校验通过' : '校验未通过'}
                  </div>
                  <div className="text-muted-foreground">
                    条目 {verification.items} · 证据 {verification.evidence}
                    {verification.reason ? ` · ${verification.reason}` : ''}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {canVerify && envelope && (
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={() => verify.mutate()}>
                {verify.isPending ? '正在校验…' : '校验证据包'}
              </Button>
            )}
            <Button size="sm" onClick={() => setEnvelope(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
