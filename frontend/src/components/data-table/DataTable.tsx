import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  MoreHorizontal,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { EmptyState, ErrorState } from '@/components/common/states'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { ColumnDef, DataTableProps, FilterDef, RowAction, SortState } from '@/components/data-table/types'
import { cn } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

const ALL = '__all__'

function alignClass(align: ColumnDef<unknown>['align']) {
  if (align === 'right') return 'text-right'
  if (align === 'center') return 'text-center'
  return ''
}

function FilterField({
  filter,
  value,
  onChange,
  idPrefix,
}: {
  filter: FilterDef
  value: string
  onChange: (value: string) => void
  idPrefix: string
}) {
  const id = `${idPrefix}-${filter.id}`
  return (
    <div className="space-y-1" style={filter.width ? { width: filter.width } : undefined}>
      <Label htmlFor={id} className="text-[11px] font-normal text-muted-foreground">
        {filter.label}
      </Label>
      {filter.kind === 'text' && (
        <Input
          id={id}
          value={value}
          placeholder={filter.placeholder}
          className={cn('h-8 text-[12px]', filter.mono && 'font-mono')}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {filter.kind === 'date' && (
        <Input
          id={id}
          type="date"
          value={value}
          className="h-8 text-[12px]"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {filter.kind === 'select' && (
        <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : next)}>
          <SelectTrigger id={id} size="sm" className="h-8 w-full text-[12px]" aria-label={filter.label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{filter.allLabel ?? '全部'}</SelectItem>
            {filter.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

function ActionItem<T>({
  action,
  row,
  allowed,
}: {
  action: RowAction<T>
  row: T
  allowed: boolean
}) {
  const disabled = action.disabled?.(row)
  const reason = typeof disabled === 'string' ? disabled : undefined
  const blocked = Boolean(disabled)

  if (!allowed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="block">
            <DropdownMenuItem disabled variant={action.variant}>
              {action.icon && <action.icon className="size-3.5" />}
              {action.label}
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">{action.permission}</span>
            </DropdownMenuItem>
          </span>
        </TooltipTrigger>
        <TooltipContent>需要权限 {action.permission}</TooltipContent>
      </Tooltip>
    )
  }

  const item = (
    <DropdownMenuItem
      variant={action.variant}
      disabled={blocked}
      onSelect={() => {
        if (!blocked) action.onSelect(row)
      }}
    >
      {action.icon && <action.icon className="size-3.5" />}
      {action.label}
    </DropdownMenuItem>
  )

  if (reason) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="block">{item}</span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    )
  }
  return item
}

function RowActions<T>({ row, actions }: { row: T; actions: RowAction<T>[] }) {
  const can = usePermission()
  const visible = actions.filter((action) => !action.hidden?.(row))
  const inline = visible.filter((action) => action.inline)
  const menu = visible.filter((action) => !action.inline)
  if (visible.length === 0) return null

  return (
    <div className="flex items-center justify-end gap-1">
      {inline.map((action) => {
        const allowed = can(action.permission)
        const disabled = action.disabled?.(row)
        const reason = typeof disabled === 'string' ? disabled : allowed ? undefined : `需要权限 ${action.permission}`
        const button = (
          <Button
            variant="outline"
            size="sm"
            disabled={Boolean(disabled) || !allowed}
            onClick={() => action.onSelect(row)}
          >
            {action.icon && <action.icon className="size-3.5" />}
            {action.label}
          </Button>
        )
        if (!reason) return <span key={action.id}>{button}</span>
        return (
          <Tooltip key={action.id}>
            <TooltipTrigger asChild>
              <span tabIndex={0}>{button}</span>
            </TooltipTrigger>
            <TooltipContent>{reason}</TooltipContent>
          </Tooltip>
        )
      })}

      {menu.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="行操作">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuLabel className="text-[10px] text-muted-foreground">操作</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {menu.map((action) => (
              <ActionItem key={action.id} action={action} row={row} allowed={can(action.permission)} />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

function pageWindow(page: number, totalPages: number) {
  const size = Math.min(5, totalPages)
  let start = Math.max(1, page - Math.floor(size / 2))
  const end = Math.min(totalPages, start + size - 1)
  start = Math.max(1, end - size + 1)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  filters,
  filterValues,
  onFilterChange,
  onFilterReset,
  pagination,
  actions,
  renderRowActions,
  onRowClick,
  rowClassName,
  toolbar,
  toolbarLeading,
  footerNote,
  skeletonRows = 8,
  className,
  defaultSort = null,
  onSortChange,
  actionsWidth = 'w-12',
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState | null>(defaultSort)

  const sortedRows = useMemo(() => {
    const list = rows ?? []
    if (!sort) return list
    const column = columns.find((item) => item.id === sort.columnId)
    if (!column?.sortValue) return list
    const factor = sort.direction === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      const left = column.sortValue!(a)
      const right = column.sortValue!(b)
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor
      return String(left).localeCompare(String(right), 'zh-CN') * factor
    })
  }, [rows, sort, columns])

  const toggleSort = (columnId: string) => {
    setSort((current) => {
      let next: SortState | null
      if (!current || current.columnId !== columnId) {
        next = { columnId, direction: 'asc' }
      } else if (current.direction === 'asc') {
        next = { columnId, direction: 'desc' }
      } else {
        next = null
      }
      onSortChange?.(next)
      return next
    })
  }

  const activeFilters =
    filters?.filter((filter) => Boolean(filterValues?.[filter.id])) ?? []
  const hasActions = Boolean(actions?.length || renderRowActions)
  const columnCount = columns.length + (hasActions ? 1 : 0)
  const loaded = rows !== undefined
  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1

  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>
      {(filters?.length || toolbar || toolbarLeading) && (
        <div className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
          {filters && filters.length > 0 && (
            <>
              <div className="hidden flex-1 flex-wrap items-end gap-2 lg:flex">
                {filters.map((filter) => (
                  <FilterField
                    key={filter.id}
                    filter={filter}
                    value={filterValues?.[filter.id] ?? ''}
                    idPrefix="dt"
                    onChange={(value) => onFilterChange?.(filter.id, value)}
                  />
                ))}
              </div>
              <div className="lg:hidden">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm">
                      <SlidersHorizontal className="size-3.5" />
                      筛选
                      {activeFilters.length > 0 && (
                        <span className="ml-0.5 rounded-full bg-primary/12 px-1.5 text-[10px] text-primary tabular">
                          {activeFilters.length}
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
                    <div className="space-y-2.5">
                      {filters.map((filter) => (
                        <FilterField
                          key={filter.id}
                          filter={filter}
                          value={filterValues?.[filter.id] ?? ''}
                          idPrefix="dt-pop"
                          onChange={(value) => onFilterChange?.(filter.id, value)}
                        />
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </>
          )}
          <div className="ml-auto flex items-center gap-2">
            {toolbarLeading}
            {activeFilters.length > 0 && onFilterReset && (
              <Button variant="ghost" size="sm" onClick={onFilterReset}>
                <RotateCcw className="size-3.5" />
                重置
              </Button>
            )}
            {toolbar}
          </div>
        </div>
      )}

      {error ? (
        <div className="p-4">
          <ErrorState error={error} onRetry={onRetry} compact />
        </div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead
                    key={column.id}
                    style={column.width ? { width: column.width } : undefined}
                    className={cn('h-9 text-[11px] font-medium', alignClass(column.align), column.headClassName)}
                  >
                    {column.sortValue ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className={cn('-mx-1.5 h-7 gap-1 px-1.5 text-[11px] font-medium', column.align === 'right' && 'ml-auto')}
                        onClick={() => toggleSort(column.id)}
                      >
                        {column.header}
                        {sort?.columnId === column.id ? (
                          sort.direction === 'asc' ? (
                            <ArrowUp className="size-3" />
                          ) : (
                            <ArrowDown className="size-3" />
                          )
                        ) : (
                          <ChevronsUpDown className="size-3 opacity-45" />
                        )}
                      </Button>
                    ) : (
                      column.header
                    )}
                  </TableHead>
                ))}
                {hasActions && (
                  <TableHead className={cn('text-right', actionsWidth)}>
                    <span className="sr-only">操作</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading &&
                Array.from({ length: skeletonRows }).map((_, index) => (
                  <TableRow key={`skeleton-${index}`}>
                    {Array.from({ length: columnCount }).map((__, cellIndex) => (
                      <TableCell key={cellIndex} className="py-2.5">
                        <Skeleton className={cn('h-4', cellIndex === 0 ? 'w-32' : 'w-full max-w-28')} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}

              {!loading && loaded && sortedRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columnCount} className="p-0 hover:bg-transparent">
                    <EmptyState
                      title={empty?.title ?? '暂无数据'}
                      description={empty?.description}
                      action={empty?.action}
                    />
                  </TableCell>
                </TableRow>
              )}

              {!loading &&
                sortedRows.map((row, index) => (
                  <TableRow
                    key={rowKey(row)}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn(
                      'animate-rise stagger text-[12px]',
                      onRowClick && 'cursor-pointer',
                      rowClassName?.(row),
                    )}
                    style={{ '--stagger-index': Math.min(index, 8) } as React.CSSProperties}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              onRowClick(row)
                            }
                          }
                        : undefined
                    }
                  >
                    {columns.map((column) => (
                      <TableCell key={column.id} className={cn(alignClass(column.align), column.className)}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    {hasActions && (
                      <TableCell
                        className="text-right"
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        {renderRowActions ? renderRowActions(row) : null}
                        {!renderRowActions && actions ? <RowActions row={row} actions={actions} /> : null}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              共 <span className="font-medium text-foreground tabular">{pagination.total}</span> 条 · 第{' '}
              {pagination.page} / {totalPages} 页
            </span>
            {footerNote}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {pagination.onPageSizeChange && (
              <div className="flex items-center gap-1.5">
                <span>每页</span>
                <Select
                  value={String(pagination.pageSize)}
                  onValueChange={(value) => pagination.onPageSizeChange?.(Number(value))}
                >
                  <SelectTrigger size="sm" className="h-7 w-[76px] text-[11px]" aria-label="每页条数">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(pagination.pageSizes ?? [10, 20, 50]).map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size} 条
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    disabled={pagination.page <= 1 || loading}
                    onClick={() => pagination.onPageChange(Math.max(1, pagination.page - 1))}
                  />
                </PaginationItem>
                {pageWindow(pagination.page, totalPages).map((page) => (
                  <PaginationItem key={page}>
                    <PaginationLink
                      isActive={page === pagination.page}
                      disabled={loading}
                      onClick={() => pagination.onPageChange(page)}
                    >
                      {page}
                    </PaginationLink>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext
                    disabled={pagination.page >= totalPages || loading}
                    onClick={() => pagination.onPageChange(Math.min(totalPages, pagination.page + 1))}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>
      )}
    </div>
  )
}
