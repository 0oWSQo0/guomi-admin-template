import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { NavGroup, NavItem } from '@/app/navigation'
import { cn } from '@/lib/utils'

function isActive(pathname: string, item: NavItem) {
  return pathname === item.path || pathname.startsWith(`${item.path}/`)
}

export function NavBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="ml-auto rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
      {children}
    </span>
  )
}

export function SidebarNav({
  groups,
  collapsed,
  activeOnlyGroup,
  onToggleCollapse,
  onNavigate,
}: {
  groups: NavGroup[]
  collapsed: boolean
  activeOnlyGroup?: string
  onToggleCollapse?: () => void
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const shown = activeOnlyGroup ? groups.filter((group) => group.id === activeOnlyGroup) : groups

  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3 scrollbar-thin">
        {shown.map((group) => {
          const closed = closedGroups.includes(group.id) && !collapsed
          return (
            <div key={group.id} className="space-y-1">
              {!collapsed && (
                <button
                  type="button"
                  onClick={() =>
                    setClosedGroups((prev) =>
                      prev.includes(group.id) ? prev.filter((id) => id !== group.id) : [...prev, group.id],
                    )
                  }
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase transition-colors hover:text-foreground"
                >
                  {group.label}
                  <ChevronDown
                    className={cn('size-3 transition-transform duration-200', closed && '-rotate-90')}
                  />
                </button>
              )}
              {!closed &&
                group.items.map((item) => {
                  const active = isActive(pathname, item)
                  const Icon = item.icon
                  const link = (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'group relative flex items-center gap-2.5 rounded-lg py-2 text-[13px] transition-[color,background-color,transform] duration-150',
                        collapsed ? 'justify-center px-0' : 'px-2.5',
                        active
                          ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-xs'
                          : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/55 hover:text-sidebar-accent-foreground',
                      )}
                    >
                      <span
                        className={cn(
                          'absolute left-0 h-4 w-[3px] rounded-r-full bg-primary transition-all duration-200',
                          active ? 'opacity-100' : 'scale-y-0 opacity-0',
                        )}
                      />
                      <Icon
                        className={cn(
                          'size-4 shrink-0 transition-colors',
                          active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  )
                  if (!collapsed) return link
                  return (
                    <Tooltip key={item.path}>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  )
                })}
            </div>
          )
        })}
      </nav>
      {onToggleCollapse && (
        <div className={cn('border-t border-sidebar-border p-2', collapsed && 'flex justify-center')}>
          <Button
            variant="ghost"
            size={collapsed ? 'icon-sm' : 'sm'}
            className={cn('text-muted-foreground', !collapsed && 'w-full justify-start')}
            onClick={onToggleCollapse}
            aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            {!collapsed && <span>收起侧栏</span>}
          </Button>
        </div>
      )}
    </div>
  )
}

export function GroupTabs({
  groups,
  activeGroupId,
  variant = 'header',
}: {
  groups: NavGroup[]
  activeGroupId?: string
  variant?: 'header' | 'rail'
}) {
  if (variant === 'rail') {
    return (
      <div className="flex h-full w-14 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-3">
        {groups.map((group) => {
          const Icon = group.icon
          const active = group.id === activeGroupId
          const first = group.items[0]
          return (
            <Tooltip key={group.id}>
              <TooltipTrigger asChild>
                <Link
                  to={first.path}
                  aria-label={group.label}
                  className={cn(
                    'relative flex size-10 items-center justify-center rounded-lg transition-all duration-200',
                    active
                      ? 'bg-sidebar-accent text-primary shadow-xs'
                      : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                  )}
                >
                  <Icon className="size-[18px]" />
                  {active && <span className="absolute left-0 h-5 w-[2.5px] rounded-r bg-primary" />}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">{group.label}</TooltipContent>
            </Tooltip>
          )
        })}
        <div className="mt-auto pb-2 text-[9px] text-muted-foreground/70">V1.0.0-RC7</div>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-thin">
      {groups.map((group) => {
        const active = group.id === activeGroupId
        const first = group.items[0]
        return (
          <Link
            key={group.id}
            to={first.path}
            className={cn(
              'relative shrink-0 rounded-md px-2.5 py-1.5 text-[13px] transition-colors duration-150',
              active
                ? 'font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            {group.label}
            <span
              className={cn(
                'absolute inset-x-2 -bottom-[7px] h-[2px] rounded-full bg-primary transition-transform duration-200',
                active ? 'scale-x-100' : 'scale-x-0',
              )}
            />
          </Link>
        )
      })}
    </div>
  )
}

export function ItemBar({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation()
  return (
    <div className="flex items-center gap-1 overflow-x-auto px-3 py-1.5 scrollbar-thin">
      {items.map((item) => {
        const active = isActive(pathname, item)
        const Icon = item.icon
        return (
          <Link
            key={item.path}
            to={item.path}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] transition-all duration-150',
              active
                ? 'bg-primary/10 font-medium text-primary'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" />
            {item.label}
          </Link>
        )
      })}
    </div>
  )
}

export function SecondaryColumn({ group, onNavigate }: { group?: NavGroup; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  if (!group) return <div className="w-52 border-r border-sidebar-border bg-sidebar" />
  return (
    <div className="flex w-52 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="px-4 py-3 text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {group.label}
      </div>
      <nav className="space-y-0.5 px-2">
        {group.items.map((item) => {
          const active = isActive(pathname, item)
          const Icon = item.icon
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] transition-colors duration-150',
                active
                  ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                  : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60',
              )}
            >
              <Icon className={cn('size-4', active ? 'text-primary' : 'text-muted-foreground')} />
              <span className="truncate">{item.label}</span>
            </Link>
          )
        })}
      </nav>
      <div className="mt-auto px-4 py-3 text-[10px] leading-relaxed text-muted-foreground">
        布局切换仅变更外壳，
        <br />
        不改变地址与页面筛选。
      </div>
    </div>
  )
}
