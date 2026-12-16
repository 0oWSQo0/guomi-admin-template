import { MoreHorizontal, X } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { findNavGroup, findNavItem } from '@/app/navigation'
import { useTabStore } from '@/stores/tabs'
import { useModuleNavStore } from '@/stores/modules'
import { useLayoutConfig } from '@/stores/layout'
import { cn } from '@/lib/utils'

export function useTabSync() {
  const { pathname } = useLocation()
  const config = useLayoutConfig()
  const open = useTabStore((state) => state.open)
  // 业务模块菜单在运行期注册（BL-023），注册后重算页签标题
  const moduleGroups = useModuleNavStore((state) => state.groups)

  useEffect(() => {
    const item = findNavItem(pathname)
    const label =
      item?.label ??
      (pathname.startsWith('/system/roles/') ? '权限配置' : pathname === '/profile' ? '个人中心' : '页面')
    open(
      { path: pathname, label, closable: pathname !== '/dashboard' },
      { max: config.tabs.max, persist: config.tabs.persist },
    )
  }, [pathname, config.tabs.max, config.tabs.persist, open, moduleGroups])
}

export function TabsBar() {
  const config = useLayoutConfig()
  const tabs = useTabStore((state) => state.tabs)
  const close = useTabStore((state) => state.close)
  const closeOthers = useTabStore((state) => state.closeOthers)
  const closeAll = useTabStore((state) => state.closeAll)
  const { pathname } = useLocation()
  const navigate = useNavigate()

  if (!config.tabs.enabled) return null

  const onClose = (path: string) => {
    const index = tabs.findIndex((tab) => tab.path === path)
    const next = tabs[index + 1] ?? tabs[index - 1]
    close(path)
    if (path === pathname) navigate(next?.path ?? '/dashboard')
  }

  return (
    <div className="flex h-[var(--tabs-height)] shrink-0 items-center gap-1 border-b border-border bg-card/70 px-2 backdrop-blur-sm">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-thin">
        {tabs.map((tab) => {
          const active = tab.path === pathname
          return (
            <div
              key={tab.path}
              className={cn(
                'group relative flex h-7 shrink-0 items-center rounded-md pr-1 text-[12px] transition-colors duration-150',
                active
                  ? 'bg-primary/10 font-medium text-primary'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
              )}
            >
              <Link to={tab.path} className="max-w-40 truncate px-2.5">
                {tab.label}
              </Link>
              {tab.closable && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`关闭 ${tab.label}`}
                  className="size-5 rounded opacity-50 hover:bg-background/70 hover:opacity-100"
                  onClick={() => onClose(tab.path)}
                >
                  <X className="size-3" />
                </Button>
              )}
            </div>
          )
        })}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="页签操作">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => closeOthers(pathname)}>关闭其他页签</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              closeAll()
              navigate('/dashboard')
            }}
          >
            关闭全部页签
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function Breadcrumbs() {
  const config = useLayoutConfig()
  const { pathname } = useLocation()
  if (!config.breadcrumb) return null
  const match = findNavGroup(pathname)
  const isRoleDetail = pathname.startsWith('/system/roles/')

  return (
    <div className="flex h-9 shrink-0 items-center px-1">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/dashboard">首页</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {match && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>{match.group.label}</BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{isRoleDetail ? '权限配置' : match.item.label}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
          {!match && pathname === '/profile' && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>个人中心</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  )
}

export function TabHint() {
  const config = useLayoutConfig()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="font-mono text-[10px] text-muted-foreground">{config.tabs.max} 标签上限</span>
      </TooltipTrigger>
      <TooltipContent>页签上限由布局配置下发</TooltipContent>
    </Tooltip>
  )
}
