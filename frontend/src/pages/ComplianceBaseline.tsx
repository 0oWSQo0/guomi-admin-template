import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardCheck, Network, Plus, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { ComplianceAssessment, ComplianceItem } from '@/lib/api/types'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<ComplianceAssessment['status'], { label: string; variant: BadgeVariant }> = {
  in_progress: { label: '填报中', variant: 'warning' },
  completed: { label: '已完成', variant: 'success' },
}

const CONCLUSION_META: Record<string, { label: string; variant: BadgeVariant }> = {
  pass: { label: '通过', variant: 'success' },
  fail: { label: '不通过', variant: 'destructive' },
  '': { label: '—', variant: 'outline' },
}

export function ComplianceBaselinePage() {
  const can = usePermission()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const allowed = can('compliance:assessment:view')
  const canCreate = can('compliance:assessment:create')
  const [mappingKeyword, setMappingKeyword] = useState('')

  const list = useQuery({
    queryKey: ['compliance', 'assessments'],
    queryFn: () => api.compliance.assessments.list({ page: 1, size: 50 }),
    enabled: allowed,
  })
  const baseline = useQuery({
    queryKey: ['compliance', 'baseline'],
    queryFn: api.compliance.baseline,
    enabled: allowed,
  })

  const create = useMutation({
    mutationFn: api.compliance.assessments.create,
    onSuccess: (data) => {
      toast.success(`自检批次 #${data.id} 已创建`)
      void queryClient.invalidateQueries({ queryKey: ['compliance', 'assessments'] })
      navigate(`/compliance/baseline/${data.id}`)
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '创建失败'),
  })

  const mappingItems = useMemo(() => {
    const items = baseline.data?.items ?? []
    const keyword = mappingKeyword.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((item) =>
      [String(item.id), item.title, item.category, ...(item.dengbaoControls ?? []), ...(item.mipingControls ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(keyword),
    )
  }, [baseline.data?.items, mappingKeyword])

  const mappingCompleteCount = (baseline.data?.items ?? []).filter((item) => item.mappingComplete).length

  if (!allowed) return <ForbiddenState permission="compliance:assessment:view" />

  const mappingColumns: ColumnDef<ComplianceItem>[] = [
    {
      id: 'item',
      header: '检查项',
      sortValue: (row) => row.id,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] text-muted-foreground">#{row.id}</span>
            <span className="truncate text-[12px]">{row.title}</span>
          </div>
          <div className="text-[10px] text-muted-foreground">
            {row.category}
            {row.mandatory ? ' · M' : ''}
          </div>
        </div>
      ),
    },
    {
      id: 'dengbao',
      header: '等保条款',
      cell: (row) => <MappingList items={row.dengbaoControls} className="max-w-[11rem]" />,
    },
    {
      id: 'miping',
      header: '密评条款',
      cell: (row) => <MappingList items={row.mipingControls} className="max-w-[11rem]" />,
    },
    {
      id: 'config',
      header: '配置项',
      cell: (row) => <MappingList items={row.configItems} mono className="max-w-[13rem]" />,
    },
    {
      id: 'impl',
      header: '实现位置',
      cell: (row) => <MappingList items={row.implementations} mono className="max-w-[15rem]" />,
    },
    {
      id: 'evidence',
      header: '证据接口',
      cell: (row) => <MappingList items={row.evidenceRefs} mono className="max-w-[15rem]" />,
    },
    {
      id: 'complete',
      header: '完整性',
      align: 'center',
      sortValue: (row) => (row.mappingComplete ? 0 : 1),
      cell: (row) => (
        <Badge variant={row.mappingComplete ? 'success' : 'warning'} className="font-normal">
          {row.mappingComplete ? '四方齐全' : '待补齐'}
        </Badge>
      ),
    },
  ]

  const columns: ColumnDef<ComplianceAssessment>[] = [
    {
      id: 'id',
      header: '批次',
      sortValue: (row) => row.id,
      cell: (row) => <span className="font-mono text-[12px]">#{row.id}</span>,
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={STATUS_META[row.status].variant} className="font-normal">
          {STATUS_META[row.status].label}
        </Badge>
      ),
    },
    {
      id: 'result',
      header: '结果',
      cell: (row) => (
        <div className="text-[11px]">
          <div>
            符合 {row.passedItems} · 部分 {row.partialItems} · 不符合 {row.failedItems} · N/A {row.naItems}
          </div>
          {row.mandatoryFailed > 0 && (
            <div className="text-destructive">M 项不符合 {row.mandatoryFailed}</div>
          )}
        </div>
      ),
    },
    {
      id: 'score',
      header: '得分',
      sortValue: (row) => row.score,
      cell: (row) => <span className="tabular">{row.status === 'completed' ? `${row.score}%` : '—'}</span>,
    },
    {
      id: 'conclusion',
      header: '结论',
      cell: (row) => {
        const meta = CONCLUSION_META[row.conclusion ?? '']
        return (
          <Badge variant={meta.variant} className="font-normal">
            {meta.label}
          </Badge>
        )
      },
    },
    {
      id: 'started',
      header: '发起',
      sortValue: (row) => row.startedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDateTime(row.startedAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.startedBy}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<ComplianceAssessment>[] = [
    {
      id: 'open',
      label: '打开',
      icon: ClipboardCheck,
      inline: true,
      onSelect: (row) => navigate(`/compliance/baseline/${row.id}`),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px]">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">基线</span>
            <span className="font-mono text-[11px]">{baseline.data?.version ?? 'baseline-v1.0'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">检查项</span>
            <span className="tabular">{baseline.data?.total ?? 64}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">M 项</span>
            <span className="tabular">{baseline.data?.mandatory ?? 39}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">通过阈值</span>
            <span className="tabular">{baseline.data?.threshold ?? 90}%</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canCreate && (
            <Button size="sm" disabled={create.isPending} onClick={() => create.mutate()}>
              <Plus className="size-3.5" />
              发起自检
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={list.isFetching} onClick={() => void list.refetch()}>
            <RefreshCw className={list.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={list.data?.items}
        rowKey={(row) => row.id}
        loading={list.isPending}
        error={list.isError ? list.error : undefined}
        onRetry={() => void list.refetch()}
        empty={{ title: '暂无自检批次' }}
        actions={actions}
        actionsWidth="w-16"
        footerNote={<span>自检结论为合规就绪，不等同第三方测评通过</span>}
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-[13px] font-medium">
            <Network className="size-3.5" />
            指标 → 等保 / 密评 / 配置项 / 实现位置 / 证据
          </div>
          <Badge variant="outline" className="font-normal">
            映射完整 {mappingCompleteCount}/{baseline.data?.total ?? mappingItems.length}
          </Badge>
          <span className="text-[11px] text-muted-foreground">
            第 58 项自满足，随证据包导出
          </span>
          <div className="ml-auto w-56">
            <Input
              className="h-8 text-[12px]"
              value={mappingKeyword}
              placeholder="按条款、配置项或检查项搜索"
              aria-label="搜索四方映射"
              onChange={(event) => setMappingKeyword(event.target.value)}
            />
          </div>
        </div>
        <DataTable
          columns={mappingColumns}
          rows={mappingItems}
          rowKey={(row) => row.id}
          loading={baseline.isPending}
          error={baseline.isError ? baseline.error : undefined}
          onRetry={() => void baseline.refetch()}
          empty={{ title: '暂无基线映射' }}
          skeletonRows={6}
          footerNote="映射来自锁定基线，仅用于追溯；补齐缺口需更新后端 baseline 映射并重新生成证据包。"
        />
      </div>
    </div>
  )
}

function MappingList({
  items,
  mono,
  className,
}: {
  items?: string[]
  mono?: boolean
  className?: string
}) {
  if (!items || items.length === 0) {
    return <span className="text-[11px] text-muted-foreground">—</span>
  }
  return (
    <div className={`space-y-0.5 text-[10px] ${className ?? ''}`} title={items.join('\n')}>
      {items.slice(0, 2).map((item) => (
        <div key={item} className={`truncate ${mono ? 'font-mono' : ''}`}>
          {item}
        </div>
      ))}
      {items.length > 2 && (
        <div className="text-muted-foreground">+{items.length - 2} 项</div>
      )}
    </div>
  )
}
