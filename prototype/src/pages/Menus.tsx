import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  FolderTree,
  GripVertical,
  Info,
  LayoutGrid,
  Pencil,
  Search,
} from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import { MENU } from '../lib/menu'
import { PERM_TREE } from '../lib/rbac'
import { menuStore, recordAudit } from '../lib/adminStore'
import { useStore as useLocalStore } from '../lib/store'

type Row =
  | { kind: 'group'; id: string; name: string; sort: number }
  | {
      kind: 'item'
      id: string
      groupId: string
      name: string
      sort: number
      page?: string
      round?: string
      hidden: boolean
      enabled: boolean
    }
  | { kind: 'perm'; id: string; name: string; code: string; type: 'button' | 'api'; parent: string }

const USER_PERMS = (PERM_TREE.find((n) => n.id === 'authz')?.children ?? []).find((n) => n.id === 'sys:user')

export function MenusPage() {
  const state = useLocalStore(menuStore)
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ id: string; groupId: string; name: string; sort: number; page?: string } | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftSort, setDraftSort] = useState(1)

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    state.groups.forEach((gid, gi) => {
      const group = MENU.find((g) => g.id === gid)
      if (!group) return
      out.push({ kind: 'group', id: gid, name: group.label, sort: gi + 1 })
      const ids = state.items[gid] ?? group.items.map((i) => i.id)
      ids.forEach((iid, ii) => {
        const item = group.items.find((i) => i.id === iid)
        if (!item) return
        out.push({
          kind: 'item',
          id: iid,
          groupId: gid,
          name: state.labels[iid] ?? item.label,
          sort: ii + 1,
          page: item.page,
          round: item.round,
          hidden: state.hidden.includes(iid),
          enabled: item.enabled,
        })
        if (iid === 'users') {
          ;(USER_PERMS?.children ?? [])
            .filter((c) => c.type === 'button' || c.type === 'api')
            .slice(0, 4)
            .forEach((c) =>
              out.push({ kind: 'perm', id: c.id, name: c.name, code: c.code, type: c.type as 'button' | 'api', parent: iid }),
            )
        }
      })
    })
    return out
  }, [state])

  const visibleRows = rows.filter(
    (r) => !query.trim() || r.name.includes(query) || ('code' in r && r.code.includes(query)),
  )

  const auditOrder = (name: string, before: number, after: number, kind: '上移' | '下移') => {
    recordAudit({
      action: `菜单排序调整（${kind}）`,
      type: '配置',
      target: `菜单：${name}`,
      risk: '中',
      detail: {
        before: { 排序: String(before) },
        after: { 排序: String(after) },
        steps: [
          { at: '提交', text: '排序字段变更（不做拖拽）', ok: true },
          { at: '落链', text: '写入审计并立即影响导航', ok: true },
        ],
      },
    })
  }

  const moveGroup = (id: string, dir: -1 | 1) => {
    const arr = [...state.groups]
    const i = arr.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    menuStore.set({ ...state, groups: arr })
    const name = MENU.find((g) => g.id === id)?.label ?? id
    auditOrder(name, i + 1, j + 1, dir < 0 ? '上移' : '下移')
  }

  const moveItem = (groupId: string, id: string, dir: -1 | 1) => {
    const group = MENU.find((g) => g.id === groupId)
    const arr = [...(state.items[groupId] ?? group?.items.map((i) => i.id) ?? [])]
    const i = arr.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    menuStore.set({ ...state, items: { ...state.items, [groupId]: arr } })
    const item = group?.items.find((x) => x.id === id)
    auditOrder(state.labels[id] ?? item?.label ?? id, i + 1, j + 1, dir < 0 ? '上移' : '下移')
  }

  const toggleHidden = (id: string, name: string, next: boolean) => {
    menuStore.set({
      ...state,
      hidden: next ? [...state.hidden, id] : state.hidden.filter((x) => x !== id),
    })
    recordAudit({
      action: next ? '隐藏菜单项' : '显示菜单项',
      type: '配置',
      target: `菜单：${name}`,
      risk: '中',
      detail: {
        before: { 显隐: next ? '显示' : '隐藏' },
        after: { 显隐: next ? '隐藏' : '显示' },
      },
    })
    toast(next ? '菜单已隐藏（导航立即生效）' : '菜单已显示')
  }

  return (
    <>
      <PageHeader
        title="菜单与权限点"
        desc="AUTHZ-01 · PN-AUTHZ-03。树形表格：名称 / 图标 / 路由 / 权限码 / 排序 / 显隐 / 类型（目录｜菜单｜按钮｜接口）。V1.0 不做拖拽，排序用数字字段 + 上移/下移（I-12）。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-AUTHZ-03</Badge>
            <Badge variant="brand">R2</Badge>
          </div>
        }
      />

      <Note label="排序与显隐" tone="warn">
        上移 / 下移只交换同级顺序，排序字段随之更新，导航立即按新顺序渲染；每次调整都写一条审计（含排序前后值）。
        菜单名称可改；路由与权限码由研发在代码中配置，菜单只引用，避免误改导致 404。
      </Note>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>菜单树</CardTitle>
            <Badge variant="outline">5 个目录 · 34 个菜单项</Badge>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="名称 / 权限码"
                className="h-7 w-[180px] pl-7 text-[12px]"
              />
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="xs" variant="ghost" onClick={() => menuStore.reset()}>
                  <GripVertical size={12} /> 恢复默认顺序
                </Button>
              </TooltipTrigger>
              <TooltipContent>恢复内置初始菜单（不影响权限与审计记录）</TooltipContent>
            </Tooltip>
          </div>
        </CardHeader>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>图标</TableHead>
              <TableHead>路由</TableHead>
              <TableHead>权限码</TableHead>
              <TableHead>类型</TableHead>
              <TableHead className="w-[80px]">排序</TableHead>
              <TableHead className="w-[90px]">显隐</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.map((r) => {
              if (r.kind === 'group') {
                return (
                  <TableRow key={`g-${r.id}`} className="bg-secondary/40">
                    <TableCell>
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        <FolderTree size={13} className="text-muted" />
                        {r.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <IconSlot label={r.id} />
                    </TableCell>
                    <TableCell className="text-muted2">—</TableCell>
                    <TableCell className="font-mono text-[11px] text-muted2">{r.id}</TableCell>
                    <TableCell>
                      <Badge variant="outline">目录</Badge>
                    </TableCell>
                    <TableCell>
                      <SortCell value={r.sort} />
                    </TableCell>
                    <TableCell>
                      <span className="text-[11.5px] text-muted2">始终显示</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <MoveButtons
                        upDisabled={r.sort <= 1}
                        downDisabled={r.sort >= state.groups.length}
                        onUp={() => moveGroup(r.id, -1)}
                        onDown={() => moveGroup(r.id, 1)}
                      />
                    </TableCell>
                  </TableRow>
                )
              }
              if (r.kind === 'item') {
                return (
                  <TableRow key={`i-${r.groupId}-${r.id}`}>
                    <TableCell>
                      <span className="flex items-center gap-1.5 pl-5 text-[12.5px] text-ink2">
                        {r.name}
                        {r.round && <Badge variant="secondary">{r.round}</Badge>}
                        {!r.enabled && <Badge variant="outline">未交付</Badge>}
                      </span>
                    </TableCell>
                    <TableCell>
                      <IconSlot label={r.id} />
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-muted">
                      {r.page ?? (r.round ? `（${r.round} 接入）` : '—')}
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1">
                        <span className="font-mono text-[11px] text-ink2">menu:{r.id}:view</span>
                        <Badge variant="outline">建议值</Badge>
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="brand">菜单</Badge>
                    </TableCell>
                    <TableCell>
                      <SortCell value={r.sort} />
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={!r.hidden}
                        onCheckedChange={(v) => toggleHidden(r.id, r.name, !v)}
                        aria-label={`${r.name} 显隐`}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-0.5">
                        <MoveButtons
                          upDisabled={r.sort <= 1}
                          downDisabled={
                            r.sort >= (state.items[r.groupId] ?? []).length
                          }
                          onUp={() => moveItem(r.groupId, r.id, -1)}
                          onDown={() => moveItem(r.groupId, r.id, 1)}
                        />
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="编辑菜单"
                          onClick={() => {
                            setEditing({
                              id: r.id,
                              groupId: r.groupId,
                              name: r.name,
                              sort: r.sort,
                              page: r.page,
                            })
                            setDraftName(r.name)
                            setDraftSort(r.sort)
                          }}
                        >
                          <Pencil size={12} />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              }
              return (
                <TableRow key={`p-${r.id}`} className="bg-surface2/20">
                  <TableCell>
                    <span className="pl-10 text-[12px] text-muted">{r.name}</span>
                  </TableCell>
                  <TableCell className="text-muted2">—</TableCell>
                  <TableCell className="text-muted2">—</TableCell>
                  <TableCell className="font-mono text-[11px] text-muted">{r.code}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{r.type === 'button' ? '按钮' : '接口'}</Badge>
                  </TableCell>
                  <TableCell className="text-muted2">—</TableCell>
                  <TableCell className="text-muted2">随菜单</TableCell>
                  <TableCell className="text-right">
                    <span className="text-[11px] text-muted2">在权限树中勾选</span>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>

        <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-[11px] text-muted">
          <Info size={12} className="text-muted2" />
          图标在低保真阶段统一用占位块 + 名称标注（计划 1.4）；正式视觉再选 Iconsax。
        </div>
      </Card>

      {/* 编辑弹层 */}
      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>编辑菜单项</DialogTitle>
            <DialogDescription>名称与排序可改；路由、权限码、图标由研发配置，这里只读展示。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 py-3">
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">菜单名称</Label>
              <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">排序（同级）</Label>
                <Select value={String(draftSort)} onValueChange={(v) => setDraftSort(Number(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: (state.items[editing?.groupId ?? ''] ?? []).length }).map((_, i) => (
                      <SelectItem key={i} value={String(i + 1)}>
                        第 {i + 1} 位
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">类型</Label>
                <Input value="菜单" disabled />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">路由（只读）</Label>
              <Input value={editing?.page ?? '（按轮次接入）'} disabled className="font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">权限码（建议值）</Label>
              <Input value={`menu:${editing?.id}:view`} disabled className="font-mono" />
            </div>
            <div className="rounded-[8px] border border-dashed border-line2 bg-surface2/50 p-2.5 text-[11px] leading-5 text-muted">
              名称与排序保存后立即影响导航；变更会写审计。路由改动需研发提交，不在界面里开放。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!draftName.trim() || !editing}
              onClick={() => {
                if (!editing) return
                const list = [...(state.items[editing.groupId] ?? [])]
                const from = list.indexOf(editing.id)
                const to = Math.min(Math.max(draftSort - 1, 0), list.length - 1)
                if (from >= 0 && to !== from) {
                  list.splice(from, 1)
                  list.splice(to, 0, editing.id)
                }
                menuStore.set({
                  ...state,
                  items: { ...state.items, [editing.groupId]: list },
                  labels: { ...state.labels, [editing.id]: draftName },
                })
                recordAudit({
                  action: '编辑菜单项',
                  type: '配置',
                  target: `菜单：${editing.name}`,
                  risk: '中',
                  detail: {
                    before: { 名称: editing.name, 排序: String(editing.sort) },
                    after: { 名称: draftName, 排序: String(to + 1) },
                  },
                })
                toast('菜单已更新，导航立即生效')
                setEditing(null)
              }}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function IconSlot({ label }: { label: string }) {
  const name = label.slice(0, 2)
  return (
    <span className="flex items-center gap-1.5">
      <span className="grid size-5 place-items-center rounded-[4px] border border-line bg-surface2 text-[9px] text-muted2">
        {name}
      </span>
      <span className="text-[10.5px] text-muted2">占位</span>
    </span>
  )
}

function SortCell({ value }: { value: number }) {
  return (
    <span className="inline-flex h-5 min-w-6 items-center justify-center rounded-[4px] border border-line bg-surface px-1 font-mono text-[11px] text-ink2">
      {value}
    </span>
  )
}

function MoveButtons({
  upDisabled,
  downDisabled,
  onUp,
  onDown,
}: {
  upDisabled: boolean
  downDisabled: boolean
  onUp: () => void
  onDown: () => void
}) {
  return (
    <div className="inline-flex items-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="icon-sm" variant="ghost" disabled={upDisabled} onClick={onUp} aria-label="上移">
            <ArrowUp size={12} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>上移一位</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="icon-sm" variant="ghost" disabled={downDisabled} onClick={onDown} aria-label="下移">
            <ArrowDown size={12} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>下移一位</TooltipContent>
      </Tooltip>
      <LayoutGrid size={11} className="ml-0.5 text-line2" />
    </div>
  )
}
