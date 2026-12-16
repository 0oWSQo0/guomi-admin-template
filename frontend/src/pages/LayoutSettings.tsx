import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, RotateCcw, Save, ShieldAlert, UserX } from 'lucide-react'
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api/endpoints'
import type { LayoutBootstrapLayout, RoleLayoutView } from '@/lib/api/types'
import { usePermission } from '@/stores/auth'
import { SYSTEM_DEFAULT, useLayoutStore, type LayoutConfig } from '@/stores/layout'

const MODE_LABEL: Record<LayoutConfig['layout'], string> = {
  side: '侧边',
  top: '顶部',
  dual: '双栏',
  mix: '混合',
}

/** 用户增量层是否覆盖了某个字段（userLayer 只含用户自定义项） */
function hasUserOverride(userLayer: Record<string, unknown>, path: string) {
  const [head, leaf] = path.split('.')
  const value = leaf
    ? (userLayer[head] as Record<string, unknown> | undefined)?.[leaf]
    : userLayer[path]
  return value !== undefined
}

type RoleRow = RoleLayoutView & { roleCode: string; roleName: string }

type RoleDraft = {
  layout: LayoutConfig['layout']
  density: LayoutConfig['density']
  motion: LayoutConfig['motion']
  sidebarWidth: number
  sidebarCollapsed: boolean
  sidebarTheme: 'light' | 'dark'
  radius: number
  tabsEnabled: boolean
  tabsMax: number
  tabsPersist: boolean
}

function draftFrom(layout: LayoutBootstrapLayout): RoleDraft {
  return {
    layout: (layout.layout as LayoutConfig['layout']) ?? 'side',
    density: (layout.density as LayoutConfig['density']) ?? 'comfortable',
    motion: (layout.motion as LayoutConfig['motion']) ?? 'standard',
    sidebarWidth: layout.sidebar?.width ?? SYSTEM_DEFAULT.sidebarWidth,
    sidebarCollapsed: layout.sidebar?.collapsed ?? SYSTEM_DEFAULT.sidebarCollapsed,
    sidebarTheme: layout.sidebar?.theme ?? SYSTEM_DEFAULT.sidebarTheme,
    radius: layout.radius ?? SYSTEM_DEFAULT.radius,
    tabsEnabled: layout.tabs?.enabled ?? SYSTEM_DEFAULT.tabs.enabled,
    tabsMax: layout.tabs?.max ?? SYSTEM_DEFAULT.tabs.max,
    tabsPersist: layout.tabs?.persist ?? SYSTEM_DEFAULT.tabs.persist,
  }
}

function draftToPatch(draft: RoleDraft): LayoutBootstrapLayout {
  return {
    layout: draft.layout,
    density: draft.density,
    motion: draft.motion,
    radius: draft.radius,
    sidebar: {
      width: draft.sidebarWidth,
      collapsed: draft.sidebarCollapsed,
      theme: draft.sidebarTheme,
    },
    tabs: { enabled: draft.tabsEnabled, max: draft.tabsMax, persist: draft.tabsPersist },
  }
}

export function LayoutSettingsPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const config = useLayoutStore((state) => state.config)
  const sources = useLayoutStore((state) => state.sources)
  const userLayer = useLayoutStore((state) => state.userLayer)
  const version = useLayoutStore((state) => state.version)
  const resetUserLayer = useLayoutStore((state) => state.resetUserLayer)
  const [editing, setEditing] = useState<RoleRow | null>(null)
  const [draft, setDraft] = useState<RoleDraft | null>(null)
  const [resettingRole, setResettingRole] = useState<RoleRow | null>(null)
  const [resetUserId, setResetUserId] = useState('')
  const [confirmResetUser, setConfirmResetUser] = useState(false)

  const allowed = can('system:layout:view')
  const canEditRole = can('system:layout:update')
  const canReset = can('system:layout:reset')
  const canListRoles = can('system:role:list')

  const roles = useQuery({
    queryKey: ['roles', 'layout'],
    queryFn: () => api.roles.list(),
    enabled: allowed && canListRoles,
  })

  const roleLayouts = useQuery({
    queryKey: ['roles', 'layout', 'detail', roles.data?.map((role) => role.id).join(',') ?? ''],
    queryFn: async () => {
      const items = await Promise.all(
        (roles.data ?? []).map(async (role) => {
          const view = await api.layouts.role(role.id)
          return { ...view, roleCode: role.code, roleName: role.name }
        }),
      )
      return items
    },
    enabled: allowed && canListRoles && Boolean(roles.data?.length),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['roles', 'layout'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
  }

  const saveRole = useMutation({
    mutationFn: () => api.layouts.setRole(editing!.roleId, draftToPatch(draft!)),
    onSuccess: (data) => {
      toast.success(`${editing?.roleName} 默认布局已保存（v${data.version}），下一次登录生效`)
      setEditing(null)
      setDraft(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const resetRole = useMutation({
    mutationFn: () => api.layouts.resetRole(resettingRole!.roleId),
    onSuccess: () => {
      toast.success('角色默认布局已重置为系统默认')
      setResettingRole(null)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const resetUser = useMutation({
    mutationFn: () => api.layouts.resetUser(Number(resetUserId)),
    onSuccess: () => {
      toast.success('已重置该用户的布局覆盖，回到角色默认')
      setResetUserId('')
      setConfirmResetUser(false)
      invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const saveMine = useMutation({
    mutationFn: () =>
      api.layouts.saveMine({
        layout: config.layout,
        density: config.density,
        radius: config.radius,
        motion: config.motion,
        tabs: config.tabs,
        sidebar: { width: config.sidebarWidth, collapsed: config.sidebarCollapsed, theme: config.sidebarTheme },
      }),
    onSuccess: () => {
      toast.success('个人偏好已保存到服务端')
      void queryClient.invalidateQueries({ queryKey: ['layout', 'bootstrap'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const priorityRows = useMemo(
    () =>
      [
        ['布局模式', MODE_LABEL[config.layout], 'layout'],
        ['内容密度', config.density === 'compact' ? '紧凑' : '舒适', 'density'],
        ['动效', { full: '完整', standard: '标准', off: '关闭' }[config.motion], 'motion'],
        ['侧栏宽度', `${config.sidebarWidth}px`, 'sidebarWidth'],
        ['侧栏配色', config.sidebarTheme === 'dark' ? '深色' : '随主题', 'sidebarTheme'],
        ['默认收起侧栏', config.sidebarCollapsed ? '是' : '否', 'sidebarCollapsed'],
        ['页签栏', config.tabs.enabled ? `${config.tabs.max} 个` : '关闭', 'tabs.enabled'],
        ['页签持久化', config.tabs.persist ? '是' : '否', 'tabs.persist'],
        ['圆角', `${config.radius}px`, 'radius'],
      ] as Array<[string, string, string]>,
    [config],
  )

  if (!allowed) return <ForbiddenState permission="system:layout:view" />

  const rows: RoleRow[] = roleLayouts.data ?? []

  const columns: ColumnDef<RoleRow>[] = [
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
      sortValue: (row) => String(row.layout.layout ?? 'side'),
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="secondary" className="font-normal">
            {MODE_LABEL[(row.layout.layout as LayoutConfig['layout']) ?? 'side']}
          </Badge>
          <span className="text-[11px] text-muted-foreground">
            {row.layout.density === 'compact' ? '紧凑' : '舒适'}
          </span>
        </div>
      ),
    },
    {
      id: 'source',
      header: '来源 / 版本',
      cell: (row) => (
        <div className="text-[11px] text-muted-foreground">
          {row.source === 'role' ? '角色默认' : '系统默认'} · v{row.version || 0}
        </div>
      ),
    },
  ]

  const actions: RowAction<RoleRow>[] = [
    {
      id: 'edit',
      label: '配置默认',
      icon: Pencil,
      permission: 'system:layout:update',
      onSelect: (row) => {
        setEditing(row)
        setDraft(draftFrom(row.layout))
      },
    },
    {
      id: 'reset',
      label: '重置',
      icon: RotateCcw,
      variant: 'destructive',
      permission: 'system:layout:reset',
      disabled: (row) => (row.source === 'system' ? '已是系统默认' : false),
      onSelect: setResettingRole,
    },
  ]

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
          来源链 {sources.join(' › ') || 'system'} · 版本 {version || '—'}
        </span>
      </div>

      <section className="min-w-0 space-y-2">
        <div className="text-[13px] font-medium">角色默认布局</div>
        <DataTable
          columns={columns}
          rows={canListRoles ? rows : undefined}
          rowKey={(row) => row.roleId}
          loading={roles.isPending || roleLayouts.isPending}
          error={roleLayouts.isError ? roleLayouts.error : undefined}
          onRetry={() => void roleLayouts.refetch()}
          empty={{ title: canListRoles ? '暂无角色' : '缺少 system:role:list 权限，无法列出角色' }}
          actions={actions}
          actionsWidth="w-32"
          skeletonRows={6}
          footerNote="角色默认存服务端 sys_role_layout，变更在下一次登录生效；用户偏好仍优先。"
        />
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-medium">当前账号生效值与来源</div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => resetUserLayer()}>
              <RotateCcw className="size-3.5" />
              恢复角色默认
            </Button>
            <Button size="sm" onClick={() => saveMine.mutate()} disabled={saveMine.isPending}>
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
                <th className="px-3 py-2 text-left font-medium">生效值</th>
                <th className="px-3 py-2 text-left font-medium">来源</th>
              </tr>
            </thead>
            <tbody>
              {priorityRows.map(([label, value, path]) => {
                const overridden = hasUserOverride(userLayer, path)
                const roleScoped = !overridden && sources.some((item) => item.startsWith('role'))
                return (
                  <tr key={label} className="border-t border-border">
                    <td className="px-3 py-1.5">{label}</td>
                    <td className="px-3 py-1.5 font-medium">{value}</td>
                    <td className="px-3 py-1.5">
                      <Badge
                        variant={overridden ? 'success' : roleScoped ? 'warning' : 'secondary'}
                        className="font-normal"
                      >
                        {overridden ? '用户偏好' : roleScoped ? '角色默认' : '系统默认'}
                      </Badge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          用户恢复默认回到角色默认（P-09），不会回到系统默认；水印强制开启，不在布局偏好中提供关闭开关。
        </div>
      </section>

      <section className="space-y-2">
        <div className="text-[13px] font-medium">管理员重置用户布局</div>
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border px-3 py-2.5">
          <div className="space-y-1.5">
            <Label htmlFor="reset-user-id" className="text-[11px] text-muted-foreground">
              用户 ID
            </Label>
            <Input
              id="reset-user-id"
              type="number"
              min={1}
              className="w-36"
              value={resetUserId}
              disabled={!canReset}
              onChange={(event) => setResetUserId(event.target.value)}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!canReset || !resetUserId || resetUser.isPending}
            onClick={() => setConfirmResetUser(true)}
          >
            <UserX className="size-3.5" />
            清除该用户布局覆盖
          </Button>
          <div className="text-[11px] text-muted-foreground">
            管理员强制重置后该用户回到角色默认，操作写入审计。
          </div>
        </div>
      </section>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null)
            setDraft(null)
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>配置 {editing?.roleName} 默认布局</DialogTitle>
            <DialogDescription>保存后该角色以角色默认覆盖系统默认；用户偏好仍优先。</DialogDescription>
          </DialogHeader>
          {draft && (
            <>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-[11px] text-muted-foreground">布局模式</Label>
                  <div className="grid grid-cols-4 gap-2">
                    {(Object.keys(MODE_LABEL) as Array<LayoutConfig['layout']>).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        size="sm"
                        variant={draft.layout === mode ? 'default' : 'outline'}
                        disabled={!canEditRole}
                        onClick={() => setDraft({ ...draft, layout: mode })}
                      >
                        {MODE_LABEL[mode]}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">内容密度</Label>
                    <Select
                      value={draft.density}
                      onValueChange={(value) =>
                        setDraft({ ...draft, density: value as LayoutConfig['density'] })
                      }
                    >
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
                    <Label className="text-[11px] text-muted-foreground">动效</Label>
                    <Select
                      value={draft.motion}
                      onValueChange={(value) =>
                        setDraft({ ...draft, motion: value as LayoutConfig['motion'] })
                      }
                    >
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
                    <Label className="text-[11px] text-muted-foreground">侧栏宽度 {draft.sidebarWidth}px</Label>
                    <Slider
                      min={180}
                      max={360}
                      step={10}
                      value={[draft.sidebarWidth]}
                      aria-label="侧栏宽度"
                      disabled={!canEditRole}
                      onValueChange={([sidebarWidth]) => setDraft({ ...draft, sidebarWidth })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">圆角 {draft.radius}px</Label>
                    <Slider
                      min={0}
                      max={24}
                      step={2}
                      value={[draft.radius]}
                      aria-label="圆角"
                      disabled={!canEditRole}
                      onValueChange={([radius]) => setDraft({ ...draft, radius })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border p-3">
                  {(
                    [
                      ['sidebarCollapsed', '默认收起侧栏'],
                      ['tabsEnabled', '页签栏'],
                      ['tabsPersist', '页签持久化'],
                    ] as Array<[keyof RoleDraft, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-3 text-[12px]">
                      {label}
                      <Switch
                        checked={Boolean(draft[key])}
                        disabled={!canEditRole}
                        onCheckedChange={(checked) => setDraft({ ...draft, [key]: checked })}
                      />
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">页签上限</Label>
                    <Select
                      value={String(draft.tabsMax)}
                      onValueChange={(value) => setDraft({ ...draft, tabsMax: Number(value) })}
                    >
                      <SelectTrigger aria-label="页签上限">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[8, 12, 16, 20, 30].map((max) => (
                          <SelectItem key={max} value={String(max)}>
                            {max} 个
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">侧栏配色</Label>
                    <Select
                      value={draft.sidebarTheme}
                      onValueChange={(value) =>
                        setDraft({ ...draft, sidebarTheme: value as 'light' | 'dark' })
                      }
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
              </div>

              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
                  取消
                </Button>
                <Button size="sm" disabled={!canEditRole || saveRole.isPending} onClick={() => saveRole.mutate()}>
                  <Save className="size-3.5" />
                  {saveRole.isPending ? '保存中…' : `保存 ${editing?.roleName} 默认布局`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(resettingRole)} onOpenChange={(open) => !open && setResettingRole(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>重置角色默认布局？</AlertDialogTitle>
            <AlertDialogDescription>
              {resettingRole?.roleName} 的默认布局将删除并回到系统默认，下一次登录生效，操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetRole.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetRole.isPending}
              onClick={(event) => {
                event.preventDefault()
                resetRole.mutate()
              }}
            >
              {resetRole.isPending ? '重置中…' : '确认重置'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmResetUser} onOpenChange={setConfirmResetUser}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>清除用户布局覆盖？</AlertDialogTitle>
            <AlertDialogDescription>
              用户 ID {resetUserId} 的个人布局偏好将被删除并回到角色默认，操作写入审计。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetUser.isPending}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetUser.isPending}
              onClick={(event) => {
                event.preventDefault()
                resetUser.mutate()
              }}
            >
              {resetUser.isPending ? '清除中…' : '确认清除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
