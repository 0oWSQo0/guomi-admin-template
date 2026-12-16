import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import { SchemaForm, useSchemaForm, type Schema } from '@/components/schema-form'
import { api } from '@/lib/api/endpoints'
import type { Dictionary, DictionaryItem } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

type Category = Dictionary['category']

const CATEGORY_LABEL: Record<Category, string> = {
  business: '业务',
  system: '系统',
  security: '安全',
}

/** 字典表单只由 schema 描述，页面不再手写字段与校验（SYS-09 / BL-036） */
function dictionarySchema(editing: boolean): Schema {
  return {
    columns: 2,
    fields: [
      {
        name: 'code',
        label: '编码',
        type: 'input',
        required: true,
        minLength: 3,
        maxLength: 32,
        disabled: editing,
        placeholder: 'snake_case_code',
        description: '创建后不可修改，业务侧按编码引用',
        pattern: {
          value: '^[a-z][a-z0-9_]*$',
          message: '以小写字母开头，仅含小写字母、数字与下划线',
        },
      },
      { name: 'name', label: '名称', type: 'input', required: true, maxLength: 64 },
      {
        name: 'category',
        label: '分类',
        type: 'select',
        required: true,
        options: (Object.keys(CATEGORY_LABEL) as Category[]).map((value) => ({
          value,
          label: CATEGORY_LABEL[value],
        })),
      },
      { name: 'enabled', label: '启用', type: 'switch', description: '停用后该字典不再参与业务选项' },
      {
        name: 'description',
        label: '说明',
        type: 'textarea',
        maxLength: 200,
        span: 2,
        placeholder: '用途与取值范围',
      },
    ],
  }
}

const DICTIONARY_INITIAL = {
  code: '',
  name: '',
  category: 'business',
  enabled: true,
  description: '',
}

const dictionaryItemSchema: Schema = {
  columns: 2,
  fields: [
    { name: 'label', label: '标签', type: 'input', required: true, maxLength: 64 },
    {
      name: 'value',
      label: '值',
      type: 'input',
      required: true,
      maxLength: 64,
      pattern: {
        value: '^[A-Za-z0-9_.:-]+$',
        message: '仅允许字母、数字与 _ . : -',
      },
    },
    { name: 'sort', label: '排序', type: 'number', min: 0, max: 9999 },
    { name: 'enabled', label: '启用', type: 'switch', description: '停用后不参与选项渲染' },
    { name: 'extra', label: '扩展', type: 'input', maxLength: 200, span: 2, placeholder: 'JSON 或备注，可选' },
  ],
}

const ITEM_INITIAL = { label: '', value: '', sort: 10, enabled: true, extra: '' }

type DeleteTarget = { kind: 'type' | 'item'; id: number; itemId?: number; label: string }

export function DictionaryPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [typeOpen, setTypeOpen] = useState(false)
  const [editingType, setEditingType] = useState<Dictionary | null>(null)
  const typeSchema = useMemo(() => dictionarySchema(Boolean(editingType)), [editingType])
  const typeForm = useSchemaForm(typeSchema, DICTIONARY_INITIAL)
  const [itemOpen, setItemOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<DictionaryItem | null>(null)
  const itemForm = useSchemaForm(dictionaryItemSchema, ITEM_INITIAL)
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
    mutationFn: () => {
      const values = typeForm.values
      const payload = {
        name: String(values.name).trim(),
        category: String(values.category) as Category,
        status: (values.enabled === true ? 'active' : 'disabled') as Dictionary['status'],
        description: String(values.description ?? '').trim(),
      }
      return editingType
        ? api.dictionaries.update(editingType.id, payload)
        : api.dictionaries.create({ ...payload, code: String(values.code).trim() })
    },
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
    mutationFn: () => {
      const values = itemForm.values
      const payload = {
        label: String(values.label).trim(),
        value: String(values.value).trim(),
        sort: Number(values.sort) || 10,
        status: (values.enabled === true ? 'active' : 'disabled') as DictionaryItem['status'],
        extra: String(values.extra ?? '').trim(),
      }
      return editingItem
        ? api.dictionaries.updateItem(activeId!, editingItem.id, payload)
        : api.dictionaries.createItem(activeId!, payload)
    },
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
    typeForm.reset(DICTIONARY_INITIAL)
    saveType.reset()
    setTypeOpen(true)
  }

  const openEditType = (row: Dictionary) => {
    setEditingType(row)
    typeForm.reset({
      code: row.code,
      name: row.name,
      category: row.category,
      enabled: row.status === 'active',
      description: row.description,
    })
    saveType.reset()
    setTypeOpen(true)
  }

  const openCreateItem = () => {
    setEditingItem(null)
    itemForm.reset(ITEM_INITIAL)
    saveItem.reset()
    setItemOpen(true)
  }

  const openEditItem = (row: DictionaryItem) => {
    setEditingItem(row)
    itemForm.reset({
      label: row.label,
      value: row.value,
      sort: row.sort,
      enabled: row.status === 'active',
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
          <SchemaForm schema={typeSchema} form={typeForm} idPrefix="dict-type" disabled={saveType.isPending} />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTypeOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={saveType.isPending}
              onClick={() => {
                if (typeForm.validate()) saveType.mutate()
              }}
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
          <SchemaForm schema={dictionaryItemSchema} form={itemForm} idPrefix="dict-item" disabled={saveItem.isPending} />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setItemOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={saveItem.isPending}
              onClick={() => {
                if (itemForm.validate()) saveItem.mutate()
              }}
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
