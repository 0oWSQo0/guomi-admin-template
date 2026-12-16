import { useMutation } from '@tanstack/react-query'
import { ArrowRight, Bookmark, LayoutPanelLeft, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { api } from '@/lib/api/endpoints'
import { deleteSavedView, listSavedViews } from '@/lib/saved-views'
import { cn, formatDateTime } from '@/lib/utils'
import { visibleNavGroups } from '@/app/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuthStore, usePermission } from '@/stores/auth'
import { useFilterStore } from '@/stores/filters'
import { MODE_META, useLayoutConfig, useLayoutStore, type LayoutConfig } from '@/stores/layout'

const MODES: LayoutConfig['layout'][] = ['side', 'top', 'dual', 'mix']

/**
 * SYS-08 / BL-035：个人工作台。
 * 布局偏好复用布局引擎（用户偏好 > 角色默认 > 系统默认），
 * 个人视图为列表页保存的筛选与分页快照。
 */
export function WorkspacePage() {
  const profile = useAuthStore((state) => state.profile)
  const navigate = useNavigate()
  const can = usePermission()
  const config = useLayoutConfig()
  const sources = useLayoutStore((state) => state.sources)
  const userLayer = useLayoutStore((state) => state.userLayer)
  const setUserLayer = useLayoutStore((state) => state.setUserLayer)
  const resetUserLayer = useLayoutStore((state) => state.resetUserLayer)
  const [views, setViews] = useState(() => (profile ? listSavedViews(profile.username) : []))

  const savePreference = useMutation({
    mutationFn: () =>
      api.layouts.saveMine({
        layout: config.layout,
        density: config.density,
        motion: config.motion,
        radius: config.radius,
        tabs: config.tabs,
        sidebar: { width: config.sidebarWidth, collapsed: config.sidebarCollapsed, theme: config.sidebarTheme },
      }),
    onSuccess: () => toast.success('布局偏好已保存到服务端'),
    onError: (error: Error) => toast.error(error.message),
  })

  const shortcuts = useMemo(() => {
    if (!profile) return []
    return visibleNavGroups(profile.permissions)
      .flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })))
      .slice(0, 8)
  }, [profile])

  if (!profile) return null

  const layer = userLayer as unknown as Record<string, unknown>
  const fieldSource = (path: string) => {
    const [head, leaf] = path.split('.')
    const value = leaf
      ? (layer[head] as Record<string, unknown> | undefined)?.[leaf]
      : layer[path]
    if (value !== undefined) return '用户偏好'
    return sources.some((item) => item.startsWith('role')) ? '角色默认' : '系统默认'
  }

  const preferenceRows: Array<[string, string, string]> = [
    ['布局模式', MODE_META[config.layout].label, 'layout'],
    ['内容密度', config.density === 'compact' ? '紧凑' : '舒适', 'density'],
    ['动效', { full: '完整', standard: '标准', off: '关闭' }[config.motion], 'motion'],
    ['页签栏', config.tabs.enabled ? `${config.tabs.max} 个` : '关闭', 'tabs.max'],
  ]

  const openView = (path: string, state: Record<string, string | number>) => {
    useFilterStore.getState().set(path, state)
    navigate(path)
  }

  const removeView = (id: string) => {
    deleteSavedView(profile.username, id)
    setViews(listSavedViews(profile.username))
    toast.success('视图已删除')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium">{profile.displayName} 的个人工作台</div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {profile.username} · {profile.roles.map((role) => role.name).join(' · ') || '未分配角色'}
          </div>
        </div>
        <Badge variant="outline" className="font-normal">
          布局来源 {sources.join(' › ') || 'system'}
        </Badge>
        <Button variant="outline" size="sm" onClick={() => resetUserLayer()}>
          <RotateCcw className="size-3.5" />
          恢复角色默认
        </Button>
        <Button size="sm" onClick={() => savePreference.mutate()} disabled={savePreference.isPending}>
          {savePreference.isPending ? '保存中…' : '保存布局偏好'}
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4">
          <section className="rounded-lg border border-border">
            <div className="flex items-center gap-1.5 border-b border-border px-3.5 py-2.5 text-[13px] font-medium">
              <LayoutPanelLeft className="size-3.5" />
              布局偏好
              {can('system:layout:view') && (
                <Link
                  to="/system/layout"
                  className="ml-auto inline-flex items-center gap-0.5 text-[11px] font-normal text-muted-foreground hover:text-foreground"
                >
                  布局下发
                  <ArrowRight className="size-3" />
                </Link>
              )}
            </div>

            <div className="space-y-3 px-3.5 py-3">
              <div className="space-y-2">
                <div className="text-[11px] text-muted-foreground">布局模式</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MODES.map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={config.layout === mode ? 'default' : 'outline'}
                      onClick={() => setUserLayer({ layout: mode })}
                    >
                      {MODE_META[mode].label}
                    </Button>
                  ))}
                </div>
                <div className="text-[11px] text-muted-foreground">{MODE_META[config.layout].description}</div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] text-muted-foreground">内容密度</div>
                  <Select
                    value={config.density}
                    onValueChange={(value) => setUserLayer({ density: value as LayoutConfig['density'] })}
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
                  <div className="text-[11px] text-muted-foreground">动效</div>
                  <Select
                    value={config.motion}
                    onValueChange={(value) => setUserLayer({ motion: value as LayoutConfig['motion'] })}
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
                  <div className="text-[11px] text-muted-foreground">页签上限</div>
                  <Select
                    value={String(config.tabs.max)}
                    onValueChange={(value) =>
                      setUserLayer({ tabs: { ...config.tabs, max: Number(value) } })
                    }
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
                  <div className="text-[11px] text-muted-foreground">侧栏配色</div>
                  <Select
                    value={config.sidebarTheme}
                    onValueChange={(value) =>
                      setUserLayer({ sidebarTheme: value as LayoutConfig['sidebarTheme'] })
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

              <div className="space-y-1">
                {preferenceRows.map(([label, value, path]) => (
                  <div key={label} className="flex items-center justify-between gap-2 py-1 text-[12px]">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{value}</span>
                      <Badge
                        variant={fieldSource(path) === '用户偏好' ? 'success' : fieldSource(path) === '角色默认' ? 'warning' : 'secondary'}
                        className="font-normal"
                      >
                        {fieldSource(path)}
                      </Badge>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border">
            <div className="flex items-center gap-1.5 border-b border-border px-3.5 py-2.5 text-[13px] font-medium">
              <Bookmark className="size-3.5" />
              我的视图
              <span className="ml-auto text-[11px] font-normal text-muted-foreground">
                共 {views.length} 个
              </span>
            </div>
            {views.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[12px] text-muted-foreground">
                还没有保存的视图。在支持视图的列表页点击「保存视图」即可保存当前筛选与分页。
              </div>
            ) : (
              <div className="divide-y divide-border">
                {views.map((view) => (
                  <div key={view.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12px] font-medium">{view.name}</span>
                        <Badge variant="outline" className="font-normal">
                          {view.pageTitle}
                        </Badge>
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {view.path} · {formatDateTime(view.createdAt)}
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openView(view.path, view.state)}>
                      打开
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`删除视图 ${view.name}`}
                      onClick={() => removeView(view.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-lg border border-border">
            <div className="border-b border-border px-3.5 py-2.5 text-[13px] font-medium">快捷入口</div>
            <div className="grid grid-cols-2 gap-1.5 p-2">
              {shortcuts.map((item) => {
                const Icon = item.icon
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-2 py-2 text-[12px] transition-colors',
                      'hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    <Icon className="size-4 text-muted-foreground" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </section>

          <section className="rounded-lg border border-border p-3.5 text-[11px] text-muted-foreground">
            <div className="mb-1 text-[12px] font-medium text-foreground">偏好优先级</div>
            用户偏好 › 角色默认 › 系统默认。个人布局写回服务端，切换布局不丢页签与表单状态；
            个人视图当前按账号保存在本地，后端提供视图接口后可平移。
          </section>
        </aside>
      </div>
    </div>
  )
}
