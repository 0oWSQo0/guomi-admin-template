import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { Suspense, useEffect, useMemo } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'

import { BrandLockup } from '@/components/common/brand'
import { LayoutSettingsPanel } from '@/components/layout/LayoutSettingsPanel'
import { GroupTabs, ItemBar, SecondaryColumn, SidebarNav } from '@/components/layout/Nav'
import { Breadcrumbs, TabsBar, useTabSync } from '@/components/layout/TabsBar'
import { LayoutTrigger, MotionMenu, ThemeMenu, UserMenu } from '@/components/layout/HeaderActions'
import { IdleGuard, LockScreen } from '@/components/layout/IdleGuard'
import { Watermark } from '@/components/layout/Watermark'
import { Skeleton } from '@/components/ui/skeleton'
import { findNavGroup, findNavItem, visibleNavGroups } from '@/app/navigation'
import { buildModuleNavGroups } from '@/app/modules'
import { api } from '@/lib/api/endpoints'
import { useLayoutConfig, useLayoutStore } from '@/stores/layout'
import { useAuthStore } from '@/stores/auth'
import { useBranding } from '@/stores/branding'
import { useModuleNavStore } from '@/stores/modules'
import { cn, formatDate } from '@/lib/utils'

export function AppLayout() {
  const profile = useAuthStore((state) => state.profile)
  const status = useAuthStore((state) => state.status)
  const setIdleMinutes = useAuthStore((state) => state.setIdleMinutes)
  const config = useLayoutConfig()
  const setUserLayer = useLayoutStore((state) => state.setUserLayer)
  const applyBootstrap = useLayoutStore((state) => state.applyBootstrap)
  const setWatermark = useLayoutStore((state) => state.setWatermark)
  const branding = useBranding()
  const { pathname } = useLocation()

  useTabSync()

  const canReadConfig = profile?.permissions.includes('system:config:read') ?? false
  const { data: configs } = useQuery({
    queryKey: ['config', 'list'],
    queryFn: api.config.list,
    enabled: Boolean(profile) && canReadConfig,
    staleTime: 5 * 60_000,
  })

  // 布局引导：带 If-None-Match，304 时保留当前渲染，不重绘。
  useQuery({
    queryKey: ['layout', 'bootstrap'],
    queryFn: async () => {
      const etag = useLayoutStore.getState().etag
      const result = await api.layouts.bootstrap(etag)
      if (!result.notModified && result.data) applyBootstrap(result.data)
      return result
    },
    enabled: Boolean(profile),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
  })

  // 水印由服务端决定，用户不可关闭。
  const watermark = useQuery({
    queryKey: ['watermark', 'effective'],
    queryFn: api.watermark.effective,
    enabled: Boolean(profile),
    staleTime: 5 * 60_000,
  })

  const canReadBusinessInit = profile?.permissions.includes('system:business-init:view') ?? false
  const businessInit = useQuery({
    queryKey: ['business-init'],
    queryFn: api.businessInit.get,
    enabled: Boolean(profile) && canReadBusinessInit,
    staleTime: 30_000,
  })

  useEffect(() => {
    setWatermark(watermark.data ?? null)
  }, [watermark.data, setWatermark])

  // BL-023：业务模块菜单由 GET /api/v1/modules 下发，按权限过滤后注册运行期导航
  const canReadModules = profile?.permissions.includes('system:module:view') ?? false
  const registeredModules = useQuery({
    queryKey: ['modules'],
    queryFn: api.modules.list,
    enabled: Boolean(profile) && canReadModules,
    staleTime: 5 * 60_000,
  })
  const registeredModuleNav = useMemo(
    () => buildModuleNavGroups(registeredModules.data?.modules ?? [], profile?.permissions ?? []),
    [registeredModules.data, profile?.permissions],
  )
  const moduleGroups = useModuleNavStore((state) => state.groups)
  const setModuleGroups = useModuleNavStore((state) => state.setGroups)
  useEffect(() => {
    setModuleGroups(registeredModuleNav)
  }, [registeredModuleNav, setModuleGroups])

  useEffect(() => {
    const idle = configs?.find((item) => item.key === 'security.session.idle_minutes')
    if (idle?.value) {
      const minutes = Number(idle.value)
      if (Number.isFinite(minutes) && minutes > 0) setIdleMinutes(minutes)
    }
  }, [configs, setIdleMinutes])

  const navGroups = useMemo(
    () => [...visibleNavGroups(profile?.permissions ?? []), ...moduleGroups],
    [profile?.permissions, moduleGroups],
  )
  const active = findNavGroup(pathname)
  const activeItem = findNavItem(pathname)

  useEffect(() => {
    document.title = activeItem ? `${activeItem.label} · ${branding.productName}` : branding.productName
  }, [activeItem, branding.productName])

  if (status !== 'authenticated' || !profile) {
    return <Navigate to="/login" replace state={{ from: pathname }} />
  }

  if (profile.mustChangePassword || profile.passwordExpired) {
    return <Navigate to="/change-password" replace />
  }

  const sidebarCollapsed = config.sidebarCollapsed
  const showSidebar = config.layout === 'side' || config.layout === 'mix'

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <header
        className={cn(
          'z-20 flex shrink-0 items-center gap-3 border-b border-border bg-card/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-card/80',
          config.fixedHeader ? 'sticky top-0' : '',
        )}
        style={{ height: 'var(--header-height)' }}
      >
        <div className="flex items-center">
          <BrandLockup />
        </div>
        <div className="hidden h-5 w-px bg-border sm:block" />
        {(config.layout === 'top' || config.layout === 'mix') && (
          <GroupTabs groups={navGroups} activeGroupId={active?.group.id} />
        )}
        {(config.layout === 'side' || config.layout === 'dual') && (
          <div className="hidden min-w-0 items-center gap-2 md:flex">
            <span className="text-[13px] font-medium">{active?.group.label ?? '工作台'}</span>
            {active && <span className="text-[11px] text-muted-foreground">/ {active.item.label}</span>}
          </div>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <LayoutTrigger />
          <ThemeMenu />
          <MotionMenu />
          <div className="mx-1 h-5 w-px bg-border" />
          <UserMenu />
        </div>
      </header>

      {config.layout === 'top' && active && (
        <div key="itembar" className="shrink-0 border-b border-border bg-card/60">
          <ItemBar items={active.group.items} />
        </div>
      )}

      <div key="workspace" className="flex min-h-0 flex-1">
        {showSidebar && (
          <aside
            key="sidebar"
            className={cn(
              'flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-[var(--ease-standard)]',
              config.sidebarTheme === 'dark' && 'dark',
            )}
            style={{
              width: sidebarCollapsed ? 'var(--sidebar-width-collapsed)' : 'var(--sidebar-width)',
            }}
          >
            <SidebarNav
              groups={navGroups}
              collapsed={sidebarCollapsed}
              activeOnlyGroup={config.layout === 'mix' ? active?.group.id : undefined}
              onToggleCollapse={() => setUserLayer({ sidebarCollapsed: !sidebarCollapsed })}
            />
          </aside>
        )}

        {config.layout === 'dual' && (
          <div key="rail" className="flex shrink-0">
            <GroupTabs groups={navGroups} activeGroupId={active?.group.id} variant="rail" />
            <SecondaryColumn group={active?.group} />
          </div>
        )}

        <main key="main" className="flex min-w-0 flex-1 flex-col bg-background">
          <TabsBar />
          {businessInit.data && businessInit.data.status !== 'completed' && (
            <div className="flex flex-wrap items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-1.5 text-[12px] text-muted-foreground">
              <span>业务初始化未完成，业务功能受限。</span>
              <Link
                to="/system/business-init"
                className="inline-flex items-center gap-1 font-medium text-warning hover:underline"
              >
                继续初始化
                <ArrowRight className="size-3" />
              </Link>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            <div
              className={cn(
                config.contentWidth === 'boxed' && 'mx-auto w-full max-w-[1440px]',
                'flex min-h-full flex-col',
              )}
            >
              <div className="px-4 pt-1.5">
                <Breadcrumbs />
              </div>
              <div key={pathname} className="flex-1 animate-rise px-4 pt-1 pb-6">
                <Suspense
                  fallback={
                    <div className="space-y-3 pt-2">
                      <Skeleton className="h-8 w-48" />
                      <Skeleton className="h-24 w-full" />
                      <Skeleton className="h-64 w-full" />
                    </div>
                  }
                >
                  <Outlet />
                </Suspense>
              </div>
              {config.footer && (
                <footer className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
                  <span>
                    {branding.copyright}
                    {branding.icp ? ` · ${branding.icp}` : ''}
                    {branding.policeRecord ? ` · ${branding.policeRecord}` : ''}
                  </span>
                  <span className="flex items-center gap-2 font-mono">
                    <span>SM2 传输加密</span>
                    <span className="opacity-40">·</span>
                    <span>{formatDate(new Date().toISOString())}</span>
                  </span>
                </footer>
              )}
            </div>
          </div>
        </main>
      </div>

      <LayoutSettingsPanel />
      <Watermark />
      <IdleGuard />
      <LockScreen />
    </div>
  )
}
