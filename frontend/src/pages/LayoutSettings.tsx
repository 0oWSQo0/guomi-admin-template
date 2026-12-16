import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, RotateCcw, Save, ShieldAlert } from 'lucide-react'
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { LayoutConfigPatch, LayoutOverrideUser, LayoutSource, RoleLayoutView } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { useAuthStore, usePermission } from '@/stores/auth'
import {
  mergeLayout,
  useLayoutConfig,
  useLayoutStore,
  SYSTEM_DEFAULT,
  type LayoutConfig,
} from '@/stores/layout'

const MODE_LABEL: Record<LayoutConfig['layout'], string> = {
  side: '侧边',
  top: '顶部',
  dual: '双栏',
  mix: '混合',
}

const SOURCE_META: Record<LayoutSource, { label: string; variant: 'success' | 'warning' | 'secondary' }> = {
  system: { label: '系统默认', variant: 'secondary' },
  role: { label: '角色默认', variant: 'warning' },
  user: { label: '用户偏好', variant: 'success' },
}

const PRIORITY_KEYS: Array<{ key: string; label: string; format?: (value: unknown) => string }> = [
  { key: 'layout', label: '布局模式', format: (value) => MODE_LABEL[value as LayoutConfig['layout']] ?? String(value) },
  { key: 'sidebarWidth', label: '侧栏宽度', format: (value) => `${value}px` },
  { key: 'sidebarCollapsed', label: '默认收起侧栏', format: (value) => (value ? '是' : '否') },
  { key: 'sidebarTheme', label: '侧栏配色', format: (value) => (value === 'dark' ? '深色' : '随主题') },
  { key: 'fixedHeader', label: '固定顶栏', format: (value) => (value ? '是' : '否') },
  { key: 'breadcrumb', label: '面包屑', format: (value) => (value ? '是' : '否') },
  { key: 'footer', label: '页脚', format: (value) => (value ? '是' : '否') },
  { key: 'contentWidth', label: '内容宽度', format: (value) => (value === 'boxed' ? '定宽' : '流式') },
  { key: 'tabs.enabled', label: '页签栏', format: (value) => (value ? '开启' : '关闭') },
  { key: 'tabs.max', label: '页签上限', format: (value) => `${value} 个` },
  { key: 'tabs.persist', label: '页签持久化', format: (value) => (value ? '是' : '否') },
  { key: 'density', label: '内容密度', format: (value) => (value === 'compact' ? '紧凑' : '舒适') },
  { key: 'radius', label: '圆角', format: (value) => `${value}px` },
  { key: 'motion', label: '动效', format: (value) => ({ full: '完整', standard: '标准', off: '关闭' })[String(value)] ?? String(value) },
  { key: 'theme', label: '主题', format: (value) => ({ light: '浅色', dark: '深色', system: '跟随系统' })[String(value)] ?? String(value) },
  { key: 'watermark.enabled', label: '水印', format: (value) => (value ? '开启' : '关闭') },
  { key: 'watermark.fields', label: '水印字段' },
]

function pickNested(config: Record<string, unknown>, path: string) {
  return path.split('.').reduce<unknown>((value, key) => {
    if (value && typeof value === 'object') return (value as Record<string, unknown>)[key]
    return undefined
  }, config)
}

function RoleForm({
  initial,
  role,
  onSubmit,
  pending,
}: {
  initial: LayoutConfig
  role: RoleLayoutView
  onSubmit: (config: LayoutConfigPatch) => void
  pending: boolean
}) {
  const [draft, setDraft] = useState<LayoutConfig>(initial)
  const patch = <K extends keyof LayoutConfig>(key: K, value: LayoutConfig[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }))

  return (
    <>
      <div className="max-h-[62vh] space-y-4 overflow-y-auto pr-1">
        <div className="space-y-2">
          <Label className="text-[11px] text-muted-foreground">布局模式</Label>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(MODE_LABEL) as Array<LayoutConfig['layout']>).map((mode) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={draft.layout === mode ? 'default' : 'outline'}
                onClick={() => patch('layout', mode)}
              >
                {MODE_LABEL[mode]}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">内容密度</Label>
            <Select value={draft.density} onValueChange={(value) => patch('density', value as LayoutConfig['density'])}>
              <SelectTrigger aria-label="内容密度">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="comfortable">舒适</SelectItem>
                <SelectItem value="compact">紧凑</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">内容宽度</Label>
            <Select
              value={draft.contentWidth}
              onValueChange={(value) => patch('contentWidth', value as LayoutConfig['contentWidth'])}
            >
              <SelectTrigger aria-label="内容宽度">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fluid">流式</SelectItem>
                <SelectItem value="boxed">定宽</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">主题</Label>
            <Select value={draft.theme} onValueChange={(value) => patch('theme', value as LayoutConfig['theme'])}>
              <SelectTrigger aria-label="主题">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">浅色</SelectItem>
                <SelectItem value="dark">深色</SelectItem>
                <SelectItem value="system">跟随系统</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">动效</Label>
            <Select value={draft.motion} onValueChange={(value) => patch('motion', value as LayoutConfig['motion'])}>
              <SelectTrigger aria-label="动效">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="full">完整</SelectItem>
                <SelectItem value="standard">标准</SelectItem>
                <SelectItem value="off">关闭</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">侧栏宽度</Label>
            <Select
              value={String(draft.sidebarWidth)}
              onValueChange={(value) => patch('sidebarWidth', Number(value))}
            >
              <SelectTrigger aria-label="侧栏宽度">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[220, 240, 280].map((width) => (
                  <SelectItem key={width} value={String(width)}>
                    {width}px
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">侧栏配色</Label>
            <Select
              value={draft.sidebarTheme}
              onValueChange={(value) => patch('sidebarTheme', value as LayoutConfig['sidebarTheme'])}
            >
              <SelectTrigger aria-label="侧栏配色">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">随主题</SelectItem>
                <SelectItem value="dark">深色</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border p-3">
          {[
            ['fixedHeader', '固定顶栏'],
            ['breadcrumb', '面包屑'],
            ['footer', '页脚'],
            ['sidebarCollapsed', '默认收起侧栏'],
            ['tabs', '页签栏'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-[12px]">
              {label}
              {key === 'tabs' ? (
                <Switch
                  checked={draft.tabs.enabled}
                  onCheckedChange={(enabled) => patch('tabs', { ...draft.tabs, enabled })}
                />
              ) : (
                <Switch
                  checked={Boolean(draft[key as keyof LayoutConfig])}
                  onCheckedChange={(checked) => patch(key as 'fixedHeader', checked)}
                />
              )}
            </label>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">页签上限</Label>
            <Select
              value={String(draft.tabs.max)}
              onValueChange={(value) => patch('tabs', { ...draft.tabs, max: Number(value) })}
            >
              <SelectTrigger aria-label="页签上限">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[8, 12, 16, 20].map((max) => (
                  <SelectItem key={max} value={String(max)}>
                    {max} 个
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">圆角 {draft.radius}px</Label>
            <Slider
              min={0}
              max={16}
              step={2}
              value={[draft.radius]}
              aria-label="圆角"
              onValueChange={([radius]) => patch('radius', radius)}
            />
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            onSubmit({
              layout: draft.layout,
              sidebarWidth: draft.sidebarWidth,
              sidebarCollapsed: draft.sidebarCollapsed,
              sidebarTheme: draft.sidebarTheme,
              fixedHeader: draft.fixedHeader,
              breadcrumb: draft.breadcrumb,
              footer: draft.footer,
              contentWidth: draft.contentWidth,
              tabs: draft.tabs,
              density: draft.density,
              radius: draft.radius,
              motion: draft.motion,
              theme: draft.theme,
            })
          }
        >
          <Save className="size-3.5" />
          {pending ? '保存中…' : `保存 ${role.roleName} 默认布局`}
        </Button>
      </DialogFooter>
    </>
  )
}

export function LayoutSettingsPage() {
  const can = usePermission()
  const profile = useAuthStore((state) => state.profile)
  const queryClient = useQueryClient()
  const config = useLayoutConfig()
  const userLayer = useLayoutStore((state) => state.userLayer)
  const resetUserLayer = useLayoutStore((state) => state.resetUserLayer)
  const [editing, setEditing] = useState<RoleLayoutView | null>(null)
  const [resetting, setResetting] = useState<LayoutOverrideUser | null>(null)

  const allowed = can('system:layout:view')

  const overview = useQuery({ queryKey: ['layouts', 'overview'], queryFn: api.layouts.overview, enabled: allowed })
  const me = useQuery({ queryKey: ['layout', 'me'], queryFn: api.layouts.me, enabled: allowed })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['layouts'] })
    void queryClient.invalidateQueries({ queryKey: ['layout', 'me'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const saveRole = useMutation({
    mutationFn: (input: { roleId: number; config: LayoutConfigPatch }) =>
      api.layouts.setRole(input.roleId, input.config),
    onSuccess: (data) => {
      toast.success(`${data.roleName} 默认布局已保存（${data.version}），下次登录生效`)
      setEditing(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '保存失败'),
  })

  const saveMine = useMutation({
    mutationFn: (patch: LayoutConfigPatch) => api.layouts.saveMine(patch),
    onSuccess: () => {
      toast.success('个人偏好已保存到服务端')
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const resetOverride = useMutation({
    mutationFn: (user: LayoutOverrideUser) => api.layouts.resetUser(user.userId),
    onSuccess: () => {
      toast.success('已重置该用户的布局覆盖，回到角色默认')
      setResetting(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (!allowed) return <ForbiddenState permission="system:layout:view" />

  const roleColumns: ColumnDef<RoleLayoutView>[] = [
    {
      id: 'role',
      header: '角色',
      sortValue: (row) => row.roleCode,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.roleName}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.roleCode}</div>
        </div>
      ),
    },
    {
      id: 'layout',
      header: '布局 / 密度',
      sortValue: (row) => String(row.config.layout ?? 'side'),
      cell: (row) => {
        const mode = (row.config.layout ?? 'side') as LayoutConfig['layout']
        const density = (row.config.density ?? 'comfortable') as LayoutConfig['density']
        return (
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="font-normal">
              {MODE_LABEL[mode]}
            </Badge>
            <span className="text-[11px] text-muted-foreground">{density === 'compact' ? '紧凑' : '舒适'}</span>
          </div>
        )
      },
    },
    {
      id: 'tabs',
      header: '页签 / 宽度',
      cell: (row) => (
        <div className="text-[11px] text-muted-foreground">
          {row.config.tabs?.enabled === false ? '关闭' : `${row.config.tabs?.max ?? SYSTEM_DEFAULT.tabs.max} 个`}
          {' · '}
          {row.config.contentWidth === 'boxed' ? '定宽' : '流式'}
        </div>
      ),
    },
    {
      id: 'version',
      header: '版本',
      sortValue: (row) => row.version,
      cell: (row) => <span className="font-mono text-[11px]">{row.version}</span>,
    },
    {
      id: 'updatedAt',
      header: '更新',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <>
          <div className="tabular">{formatDateTime(row.updatedAt)}</div>
          <div className="text-[10px] text-muted-foreground">{row.updatedBy}</div>
        </>
      ),
    },
  ]

  const roleActions: RowAction<RoleLayoutView>[] = [
    {
      id: 'edit',
      label: '配置默认',
      icon: Pencil,
      permission: 'system:layout:update',
      onSelect: setEditing,
    },
  ]

  const overrideColumns: ColumnDef<LayoutOverrideUser>[] = [
    {
      id: 'user',
      header: '用户',
      sortValue: (row) => row.username,
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.displayName}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{row.username}</div>
        </div>
      ),
    },
    {
      id: 'role',
      header: '角色',
      cell: (row) => <span className="text-[12px]">{row.roleNames.join('、') || '—'}</span>,
    },
    {
      id: 'keys',
      header: '覆盖字段',
      cell: (row) => (
        <div className="flex max-w-[14rem] flex-wrap gap-1">
          {row.keys.slice(0, 5).map((key) => (
            <Badge key={key} variant="outline" className="font-mono text-[10px] font-normal">
              {key}
            </Badge>
          ))}
          {row.keys.length > 5 && <span className="text-[10px] text-muted-foreground">+{row.keys.length - 5}</span>}
        </div>
      ),
    },
    {
      id: 'updatedAt',
      header: '更新',
      sortValue: (row) => row.updatedAt,
      className: 'whitespace-nowrap',
      cell: (row) => <span className="tabular">{formatDateTime(row.updatedAt)}</span>,
    },
  ]

  const overrideActions: RowAction<LayoutOverrideUser>[] = [
    {
      id: 'reset',
      label: '重置覆盖',
      icon: RotateCcw,
      variant: 'destructive',
      permission: 'system:layout:reset',
      onSelect: setResetting,
    },
  ]

  const priorityRows = PRIORITY_KEYS.map((item) => {
    const systemValue = pickNested(me.data?.system ?? (SYSTEM_DEFAULT as unknown as Record<string, unknown>), item.key)
    const roleValue = pickNested((me.data?.role ?? {}) as Record<string, unknown>, item.key)
    const userValue = pickNested((me.data?.user ?? {}) as Record<string, unknown>, item.key)
    const mergedValue = pickNested(me.data?.merged ?? (config as unknown as Record<string, unknown>), item.key)
    const source = (me.data?.sources?.[item.key] ?? 'system') as LayoutSource
    const format = (value: unknown) => {
      if (value === undefined) return '—'
      if (Array.isArray(value)) return value.join('、') || '—'
      return item.format ? item.format(value) : String(value)
    }
    return {
      item,
      system: format(systemValue),
      role: format(roleValue),
      user: format(userValue),
      effective: format(mergedValue),
      source,
    }
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px]">
        <span className="text-muted-foreground">合并优先级</span>
        <Badge variant="success" className="font-normal">
          用户偏好
        </Badge>
        <span className="text-muted-foreground">›</span>
        <Badge variant="warning" className="font-normal">
          角色默认
        </Badge>
        <span className="text-muted-foreground">›</span>
        <Badge variant="secondary" className="font-normal">
          系统默认
        </Badge>
        <span className="ml-auto text-muted-foreground">
          当前角色 {profile?.roles.map((role) => role.name).join('、') || '—'} · 版本 {me.data?.version ?? '—'}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="min-w-0 space-y-2">
          <div className="text-[13px] font-medium">角色默认布局</div>
          <DataTable
            columns={roleColumns}
            rows={overview.data?.roles}
            rowKey={(row) => row.roleId}
            loading={overview.isPending}
            error={overview.isError ? overview.error : undefined}
            onRetry={() => void overview.refetch()}
            empty={{ title: '暂无角色' }}
            actions={roleActions}
            actionsWidth="w-24"
            skeletonRows={6}
            footerNote="角色默认存服务端 sys_role_layout，变更后下一次登录生效。"
          />
        </section>

        <section className="min-w-0 space-y-2">
          <div className="text-[13px] font-medium">用户覆盖</div>
          <DataTable
            columns={overrideColumns}
            rows={overview.data?.overrides}
            rowKey={(row) => row.userId}
            loading={overview.isPending}
            error={overview.isError ? overview.error : undefined}
            onRetry={() => void overview.refetch()}
            empty={{ title: '没有用户覆盖布局' }}
            actions={overrideActions}
            actionsWidth="w-24"
            skeletonRows={6}
            footerNote="管理员强制重置后，该用户回到角色默认，操作写入审计。"
          />
        </section>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-medium">当前账号生效值与来源</div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                resetUserLayer()
                saveMine.mutate({})
              }}
              disabled={saveMine.isPending}
            >
              <RotateCcw className="size-3.5" />
              恢复默认
            </Button>
            <Button
              size="sm"
              onClick={() => saveMine.mutate(userLayer as LayoutConfigPatch)}
              disabled={saveMine.isPending}
            >
              <Save className="size-3.5" />
              {saveMine.isPending ? '保存中…' : '保存个人偏好'}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-[12px]">
            <thead className="bg-muted/50 text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">字段</th>
                <th className="px-3 py-2 text-left font-medium">系统默认</th>
                <th className="px-3 py-2 text-left font-medium">角色默认</th>
                <th className="px-3 py-2 text-left font-medium">用户偏好</th>
                <th className="px-3 py-2 text-left font-medium">生效值</th>
                <th className="px-3 py-2 text-left font-medium">来源</th>
              </tr>
            </thead>
            <tbody>
              {priorityRows.map((row) => (
                <tr key={row.item.key} className="border-t border-border">
                  <td className="px-3 py-1.5">{row.item.label}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">{row.system}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">{row.role}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">{row.user}</td>
                  <td className="px-3 py-1.5 font-medium">{row.effective}</td>
                  <td className="px-3 py-1.5">
                    <Badge variant={SOURCE_META[row.source].variant} className="font-normal">
                      {SOURCE_META[row.source].label}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          用户“恢复默认”回到角色默认（P-09），不会回到系统默认；管理员重置覆盖与角色默认变更均写入审计。
        </div>
      </section>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>配置 {editing?.roleName} 默认布局</DialogTitle>
            <DialogDescription>保存后该角色所有字段以角色默认覆盖系统默认；用户偏好仍优先。</DialogDescription>
          </DialogHeader>
          {editing && (
            <RoleForm
              key={editing.roleId}
              role={editing}
              initial={mergeLayout(editing.config)}
              pending={saveRole.isPending}
              onSubmit={(config) => saveRole.mutate({ roleId: editing.roleId, config })}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(resetting)} onOpenChange={(open) => !open && setResetting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>重置用户布局覆盖？</AlertDialogTitle>
            <AlertDialogDescription>
              {resetting?.displayName}（{resetting?.username}）的 {resetting?.keys.length ?? 0} 个覆盖字段将被清除，
              回到角色默认布局，操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetOverride.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetOverride.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (resetting) resetOverride.mutate(resetting)
              }}
            >
              {resetOverride.isPending ? '重置中…' : '确认重置'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
