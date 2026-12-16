import { Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { SavedViewBar } from '@/components/views/SavedViewBar'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

/**
 * BL-020 列表页模板：复制本文件到 src/pages/<YourPage>.tsx 后：
 * 1. 替换 Row / TODO 数据源与权限码；
 * 2. 在 App.tsx 注册路由，在 app/navigation.ts 注册菜单；
 * 3. 页面外壳已自动继承权限、明水印、审计与水印导出（由 AppLayout 提供）。
 */
type Row = {
  id: number
  name: string
  status: 'active' | 'disabled'
  updatedAt: string
}

// TODO 替换为真实接口：api.yourResource.list({ status, page, pageSize })
const SAMPLE_ROWS: Row[] = [
  { id: 1, name: '示例对象 A', status: 'active', updatedAt: '2026-12-16T08:00:00Z' },
  { id: 2, name: '示例对象 B', status: 'disabled', updatedAt: '2026-12-15T09:30:00Z' },
]

const STATUS_FILTERS: FilterDef[] = [
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: [
      { value: 'active', label: '启用' },
      { value: 'disabled', label: '停用' },
    ],
  },
]

export function TemplateListPage() {
  const can = usePermission()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const { filters, setFilter, resetFilters } = usePersistentFilters('/your-module/your-page', {
    status: '',
    keyword: '',
  })

  const allowed = can('your:resource:view')

  const columns: ColumnDef<Row>[] = [
    {
      id: 'name',
      header: '名称',
      sortValue: (row) => row.name,
      cell: (row) => <span className="font-medium">{row.name}</span>,
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (row.status === 'active' ? '启用' : '停用'),
    },
    {
      id: 'updatedAt',
      header: '更新时间',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => <span className="tabular">{row.updatedAt.slice(0, 19).replace('T', ' ')}</span>,
    },
  ]

  const actions: RowAction<Row>[] = [
    {
      id: 'edit',
      label: '编辑',
      icon: Plus,
      permission: 'your:resource:update',
      onSelect: (row) => {
        // TODO 打开编辑弹层或跳转详情
        void row
      },
    },
  ]

  if (!allowed) return <ForbiddenState permission="your:resource:view" />

  return (
    <DataTable
      columns={columns}
      rows={SAMPLE_ROWS}
      rowKey={(row) => row.id}
      loading={false}
      error={undefined}
      onRetry={() => undefined}
      empty={{ title: '暂无数据' }}
      filters={STATUS_FILTERS}
      filterValues={{ status: String(filters.status ?? '') }}
      onFilterChange={(id, value) => {
        if (id === 'status') setFilter({ status: value })
      }}
      onFilterReset={() => resetFilters()}
      pagination={{
        page,
        pageSize,
        total: SAMPLE_ROWS.length,
        onPageChange: setPage,
        onPageSizeChange: (size) => {
          setPageSize(size)
          setPage(1)
        },
      }}
      actions={actions}
      toolbar={
        <>
          <SavedViewBar
            pageKey="/your-module/your-page"
            pageTitle="示例列表"
            path="/your-module/your-page"
            state={{ ...filters, page, pageSize }}
            onApply={(next) => {
              setFilter({ status: String(next.status ?? '') })
              setPage(Number(next.page) || 1)
              setPageSize(Number(next.pageSize) || 20)
            }}
          />
          <Button variant="outline" size="sm" onClick={() => undefined}>
            <RefreshCw className="size-3.5" />
            刷新
          </Button>
        </>
      }
      footerNote="列表模板：筛选、排序、分页、个人视图与权限已接好，替换数据源即可。"
    />
  )
}
