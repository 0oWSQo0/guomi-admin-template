import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type RowAction } from '@/components/data-table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api/endpoints'
import type { Dictionary, DictionaryItem } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type Category = Dictionary['category']

type TypeForm = {
  code: string
  name: string
  category: Category
  status: Dictionary['status']
  description: string
}
type ItemForm = {
  label: string
  value: string
  sort: string
  status: DictionaryItem['status']
  extra: string
}

const EMPTY_TYPE: TypeForm = {
  code: '',
  name: '',
  category: 'business',
  status: 'active',
  description: '',
}
const EMPTY_ITEM: ItemForm = { label: '', value: '', sort: '10', status: 'active', extra: '' }

const CATEGORY_LABEL: Record<Category, string> = {
  business: '业务',
  system: '系统',
  security: '安全',
}

type DeleteTarget = { kind: 'type' | 'item'; id: number; itemId?: number; label: string }

export function DictionaryPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [typeOpen, setTypeOpen] = useState(false)
  const [editingType, setEditingType] = useState<Dictionary | null>(null)
  const [typeForm, setTypeForm] = useState<TypeForm>(EMPTY_TYPE)
  const [itemOpen, setItemOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<DictionaryItem | null>(null)
  const [itemForm, setItemForm] = useState<ItemForm>(EMPTY_ITEM)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)

  const allowed = can('system:dict:view')
  const canCreate = can('system:dict:create')
  const canUpdate = can('system:dict:update')

  const types = useQuery({
    queryKey: ['dictionaries', keyword],
    queryFn: () => api.dictionaries.list({ keyword: keyword || undefined }),
    enabled: allowed,
  })

  const activeId = selectedId ?? types.data?.[0]?.id ?? null
  const activeType = types.data?.find((item) => item.id === activeId) ?? null

  const items = useQuery({
    queryKey: ['dictionary-items', activeId],
    queryFn: () => api.dictionaries.items(activeId!),
    enabled: allowed && Boolean(activeId),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['dictionaries'] })
    void queryClient.invalidateQueries({ queryKey: ['dictionary-items'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const saveType = useMutation({
    mutationFn: () =>
      editingType
        ? api.dictionaries.update(editingType.id, {
            name: typeForm.name.trim(),
            category: typeForm.category,
            status: typeForm.status,
            description: typeForm.description.trim(),
          })
        : api.dictionaries.create({
            code: typeForm.code.trim(),
            name: typeForm.name.trim(),
            category: typeForm.category,
            status: typeForm.status,
            description: typeForm.description.trim(),
          }),
    onSuccess: (data) => {
      toast.success(editingType ? '字典已更新' : '字典已创建')
      setTypeOpen(false)
      setEditingType(null)
      setSelectedId(data.id)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const saveItem = useMutation({
    mutationFn: () =>
      editingItem
        ? api.dictionaries.updateItem(activeId!, editingItem.id, {
            label: itemForm.label.trim(),
            value: itemForm.value.trim(),
            sort: Number(itemForm.sort) || 10,
            status: itemForm.status,
            extra: itemForm.extra.trim(),
          })
        : api.dictionaries.createItem(activeId!, {
            label: itemForm.label.trim(),
            value: itemForm.value.trim(),
            sort: Number(itemForm.sort) || 10,
            status: itemForm.status,
            extra: itemForm.extra.trim(),
          }),
    onSuccess: () => {
      toast.success(editingItem ? '字典项已更新' : '字典项已创建')
      setItemOpen(false)
      setEditingItem(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const remove = useMutation({
    mutationFn: () =>
      deleteTarget!.kind === 'type'
        ? api.dictionaries.remove(deleteTarget!.id)
        : api.dictionaries.removeItem(deleteTarget!.id, deleteTarget!.itemId!),
    onSuccess: () => {
      toast.success(deleteTarget?.kind === 'type' ? '字典已删除' : '字典项已删除')
      if (deleteTarget?.kind === 'type' && deleteTarget.id === activeId) setSelectedId(null)
      setDeleteTarget(null)
      invalidate()
    },
    onError: (error: Error) => {
      toast.error(error.message)
      setDeleteTarget(null)
    },
  })

  if (!allowed) return <ForbiddenState permission="system:dict:view" />

  const openCreateType = () => {
    setEditingType(null)
    setTypeForm(EMPTY_TYPE)
    saveType.reset()
    setTypeOpen(true)
  }

  const openEditType = (row: Dictionary) => {
    setEditingType(row)
    setTypeForm({
      code: row.code,
      name: row.name,
      category: row.category,
      status: row.status,
      description: row.description,
    })
    saveType.reset()
    setTypeOpen(true)
  }

  const openCreateItem = () => {
    setEditingItem(null)
    setItemForm(EMPTY_ITEM)
    saveItem.reset()
    setItemOpen(true)
  }

  const openEditItem = (row: DictionaryItem) => {
    setEditingItem(row)
    setItemForm({
      label: row.label,
      value: row.value,
      sort: String(row.sort),
      status: row.status,
      extra: row.extra,
    })
    saveItem.reset()
    setItemOpen(true)
  }

  const typeColumns: ColumnDef<Dictionary>[] = [
    {
      id: 'name',
      header: '字典',
      sortValue: (row) => row.code,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            {row.name}
            {row.builtin && (
              <Badge variant="secondary" className="font-normal">
                内置
              </Badge>
            )}
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.code}</div>
        </div>
      ),
    },
    {
      id: 'category',
      header: '分类',
      sortValue: (row) => row.category,
      cell: (row) => (
        <Badge variant={row.category === 'business' ? 'outline' : 'secondary'} className="font-normal">
          {CATEGORY_LABEL[row.category] ?? row.category}
        </Badge>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={row.status === 'active' ? 'success' : 'outline'} className="font-normal">
          {row.status === 'active' ? '启用' : '停用'}
        </Badge>
      ),
    },
  ]

  const typeActions: RowAction<Dictionary>[] = [
    {
      id: 'edit',
      label: '编辑',
      icon: Pencil,
      permission: 'system:dict:update',
      onSelect: openEditType,
    },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:dict:delete',
      disabled: (row) => (row.builtin ? '内置字典不允许删除' : false),
      onSelect: (row) => setDeleteTarget({ kind: 'type', id: row.id, label: row.name }),
    },
  ]

  const itemColumns: ColumnDef<DictionaryItem>[] = [
    {
      id: 'label',
      header: '标签 / 值',
      sortValue: (row) => row.label,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.label}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.value}</div>
        </div>
      ),
    },
    {
      id: 'sort',
      header: '排序',
      align: 'right',
      sortValue: (row) => row.sort,
      cell: (row) => <span className="font-mono tabular">{row.sort}</span>,
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => row.status,
      cell: (row) => (
        <Badge variant={row.status === 'active' ? 'success' : 'outline'} className="font-normal">
          {row.status === 'active' ? '启用' : '停用'}
        </Badge>
      ),
    },
    {
      id: 'extra',
      header: '扩展',
      cell: (row) => <span className="text-[12px] text-muted-foreground">{row.extra || '—'}</span>,
    },
    {
      id: 'updatedAt',
      header: '更新',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => <span className="tabular text-[11px]">{formatDateTime(row.updatedAt)}</span>,
    },
  ]

  const itemActions: RowAction<DictionaryItem>[] = [
    { id: 'edit', label: '编辑', icon: Pencil, permission: 'system:dict:update', onSelect: openEditItem },
    {
      id: 'delete',
      label: '删除',
      icon: Trash2,
      variant: 'destructive',
      permission: 'system:dict:delete',
      onSelect: (row) =>
        setDeleteTarget({
          kind: 'item',
          id: activeId!,
          itemId: row.id,
          label: `${row.label}（${row.value}）`,
        }),
    },
  ]

  return (
    <div className="grid gap-3 xl:grid-cols-[24rem_minmax(0,1fr)]">
      <section className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-[13px] font-medium">字典</div>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="icon-sm" aria-label="刷新字典" onClick={() => void types.refetch()}>
              <RefreshCw className={types.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            </Button>
            {canCreate && (
              <Button size="sm" onClick={openCreateType}>
                <Plus className="size-3.5" />
                新建字典
              </Button>
            )}
          </div>
        </div>
        <div className="mb-2">
          <Input
            value={keyword}
            placeholder="按编码或名称搜索"
            aria-label="搜索字典"
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
        <DataTable
          columns={typeColumns}
          rows={types.data}
          rowKey={(row) => row.id}
          loading={types.isPending}
          error={types.isError ? types.error : undefined}
          onRetry={() => void types.refetch()}
          empty={{ title: keyword ? '没有匹配的字典' : '暂无字典' }}
          onRowClick={(row) => setSelectedId(row.id)}
          rowClassName={(row) => (row.id === activeId ? 'bg-primary/[0.06]' : undefined)}
          actions={typeActions}
          actionsWidth="w-16"
          skeletonRows={6}
        />
      </section>

      <section className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium">{activeType?.name ?? '字典项'}</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {activeType ? `${activeType.code} · ${activeType.description || '—'}` : '选择左侧字典'}
            </div>
          </div>
          {canUpdate && (
            <Button size="sm" disabled={!activeId} onClick={openCreateItem}>
              <Plus className="size-3.5" />
              新增字典项
            </Button>
          )}
        </div>
        <DataTable
          columns={itemColumns}
          rows={activeId ? items.data : undefined}
          rowKey={(row) => row.id}
          loading={Boolean(activeId) && items.isPending}
          error={items.isError ? items.error : undefined}
          onRetry={() => void items.refetch()}
          empty={{ title: activeId ? '该字典暂无字典项' : '请选择字典' }}
          actions={itemActions}
          actionsWidth="w-16"
          skeletonRows={6}
          footerNote={activeType ? `共 ${items.data?.length ?? 0} 项 · 值在同一字典内唯一` : undefined}
        />
      </section>

      <Dialog open={typeOpen} onOpenChange={setTypeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingType ? '编辑字典' : '新建字典'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="dict-code" className="text-[11px] text-muted-foreground">
                编码
              </Label>
              <Input
                id="dict-code"
                className="font-mono"
                value={typeForm.code}
                disabled={Boolean(editingType)}
                placeholder="snake_case_code"
                onChange={(event) => setTypeForm((prev) => ({ ...prev, code: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dict-name" className="text-[11px] text-muted-foreground">
                名称
              </Label>
              <Input
                id="dict-name"
                value={typeForm.name}
                onChange={(event) => setTypeForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">分类</Label>
                <Select
                  value={typeForm.category}
                  onValueChange={(value) => setTypeForm((prev) => ({ ...prev, category: value as Category }))}
                >
                  <SelectTrigger aria-label="分类">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CATEGORY_LABEL) as Category[]).map((value) => (
                      <SelectItem key={value} value={value}>
                        {CATEGORY_LABEL[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">状态</Label>
                <Select
                  value={typeForm.status}
                  onValueChange={(value) =>
                    setTypeForm((prev) => ({ ...prev, status: value as Dictionary['status'] }))
                  }
                >
                  <SelectTrigger aria-label="状态">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">启用</SelectItem>
                    <SelectItem value="disabled">停用</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dict-description" className="text-[11px] text-muted-foreground">
                说明
              </Label>
              <Input
                id="dict-description"
                value={typeForm.description}
                onChange={(event) => setTypeForm((prev) => ({ ...prev, description: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTypeOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={saveType.isPending || !typeForm.name.trim() || (!editingType && !typeForm.code.trim())}
              onClick={() => saveType.mutate()}
            >
              {saveType.isPending ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={itemOpen} onOpenChange={setItemOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingItem ? '编辑字典项' : '新增字典项'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dict-item-label" className="text-[11px] text-muted-foreground">
                  标签
                </Label>
                <Input
                  id="dict-item-label"
                  value={itemForm.label}
                  onChange={(event) => setItemForm((prev) => ({ ...prev, label: event.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dict-item-value" className="text-[11px] text-muted-foreground">
                  值
                </Label>
                <Input
                  id="dict-item-value"
                  className="font-mono"
                  value={itemForm.value}
                  onChange={(event) => setItemForm((prev) => ({ ...prev, value: event.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dict-item-sort" className="text-[11px] text-muted-foreground">
                  排序
                </Label>
                <Input
                  id="dict-item-sort"
                  type="number"
                  value={itemForm.sort}
                  onChange={(event) => setItemForm((prev) => ({ ...prev, sort: event.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">状态</Label>
                <Select
                  value={itemForm.status}
                  onValueChange={(value) =>
                    setItemForm((prev) => ({ ...prev, status: value as DictionaryItem['status'] }))
                  }
                >
                  <SelectTrigger aria-label="字典项状态">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">启用</SelectItem>
                    <SelectItem value="disabled">停用</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dict-item-extra" className="text-[11px] text-muted-foreground">
                扩展
              </Label>
              <Input
                id="dict-item-extra"
                value={itemForm.extra}
                onChange={(event) => setItemForm((prev) => ({ ...prev, extra: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setItemOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={saveItem.isPending || !itemForm.label.trim() || !itemForm.value.trim()}
              onClick={() => saveItem.mutate()}
            >
              {saveItem.isPending ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTarget?.kind === 'type' ? '确认删除字典？' : '确认删除字典项？'}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.label} 将被移除，操作写入审计。内置字典由服务端拒绝删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault()
                remove.mutate()
              }}
            >
              {remove.isPending ? '删除中…' : '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
