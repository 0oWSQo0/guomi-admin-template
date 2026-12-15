import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type ColumnAlign = 'left' | 'center' | 'right'

/** 列定义：单元格渲染、排序取值、对齐与宽度全部由配置决定。 */
export type ColumnDef<T> = {
  id: string
  header: ReactNode
  cell: (row: T) => ReactNode
  /** 提供取值即开启该列排序（点击表头升序 → 降序 → 取消）。 */
  sortValue?: (row: T) => string | number
  align?: ColumnAlign
  className?: string
  headClassName?: string
  width?: string
}

export type FilterOption = { value: string; label: string }

/** 筛选项：文本、下拉、日期三种，统一由表格渲染。 */
export type FilterDef =
  | { kind: 'text'; id: string; label: string; placeholder?: string; mono?: boolean; width?: string }
  | { kind: 'select'; id: string; label: string; options: FilterOption[]; allLabel?: string; width?: string }
  | { kind: 'date'; id: string; label: string; width?: string }

/** 行操作：权限码、显隐、禁用原因与回调都由配置声明。 */
export type RowAction<T> = {
  id: string
  label: string
  icon?: LucideIcon
  variant?: 'default' | 'destructive'
  permission?: string
  hidden?: (row: T) => boolean
  /** 返回 true 或禁用原因字符串。 */
  disabled?: (row: T) => boolean | string
  onSelect: (row: T) => void
  /** 直接显示为行内按钮，其余收进「更多」菜单。 */
  inline?: boolean
}

export type PaginationConfig = {
  page: number
  pageSize: number
  total: number
  pageSizes?: number[]
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

export type SortState = { columnId: string; direction: 'asc' | 'desc' }

export type DataTableProps<T> = {
  columns: ColumnDef<T>[]
  /** undefined 表示尚未加载完成。 */
  rows?: T[]
  rowKey: (row: T) => string | number
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  empty?: { title: string; description?: string; action?: ReactNode }
  filters?: FilterDef[]
  filterValues?: Record<string, string>
  onFilterChange?: (id: string, value: string) => void
  onFilterReset?: () => void
  pagination?: PaginationConfig
  actions?: RowAction<T>[]
  renderRowActions?: (row: T) => ReactNode
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string | undefined
  toolbar?: ReactNode
  /** 工具栏左侧附加内容（如刷新按钮）。 */
  toolbarLeading?: ReactNode
  footerNote?: ReactNode
  skeletonRows?: number
  className?: string
  defaultSort?: SortState | null
  onSortChange?: (sort: SortState | null) => void
  /** 行操作列是否固定占位，避免加载态与数据态列宽跳动。 */
  actionsWidth?: string
}
