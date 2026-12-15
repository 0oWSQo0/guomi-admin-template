import React from 'react'
import {
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  KeyRound,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  Settings,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react'
import { type MenuGroup, type MenuItem } from '../lib/menu'
import { MODE_LABEL, useLayout } from '../lib/layout'
import { useMenuGroups } from '../lib/adminStore'
import { cn } from '../lib/utils'
import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui'
import type { Session } from '../lib/session'

const GROUP_ICON: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  home: LayoutDashboard,
  identity: Building2,
  crypto: KeyRound,
  audit: ScrollText,
  settings: Settings,
}

type ShellProps = {
  children: React.ReactNode
  group?: MenuGroup
  item?: MenuItem
  tabs: { page: string; label: string }[]
  currentPage: string
  session: Session | null
  onNavigate: (page: string) => void
  onCloseTab: (page: string) => void
  onOpenPanel: () => void
  onLock: () => void
  onLogout: () => void
}

export function AppShell({
  children,
  group,
  item,
  tabs,
  currentPage,
  session,
  onNavigate,
  onCloseTab,
  onOpenPanel,
  onLock,
  onLogout,
}: ShellProps) {
  const { cfg } = useLayout()
  const menu = useMenuGroups()
  const collapsed = cfg.sidebarCollapsed
  const sideW = collapsed ? 60 : cfg.sidebarWidth

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-canvas">
      <TopBar
        menu={menu}
        group={group}
        item={item}
        session={session}
        onOpenPanel={onOpenPanel}
        onLock={onLock}
        onLogout={onLogout}
      />

      <div className="flex min-h-0 flex-1">
        {cfg.mode === 'sidebar' && (
          <Sidebar
            menu={menu}
            width={sideW}
            collapsed={collapsed}
            currentPage={currentPage}
            onNavigate={onNavigate}
            showGroupTitle
          />
        )}
        {cfg.mode === 'hybrid' && (
          <Sidebar
            menu={menu}
            width={sideW}
            collapsed={collapsed}
            currentPage={currentPage}
            onNavigate={onNavigate}
            onlyGroup={group?.id}
          />
        )}
        {cfg.mode === 'dual' && (
          <>
            <DualRail menu={menu} activeGroup={group?.id} onNavigate={onNavigate} />
            <DualColumn group={group} currentPage={currentPage} onNavigate={onNavigate} />
          </>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          {cfg.mode === 'top' && group && (
            <div className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface px-3 scroll-thin">
              {group.items.map((it) => (
                <button
                  key={it.id}
                  onClick={() => it.page && it.enabled && onNavigate(it.page)}
                  disabled={!it.enabled}
                  title={it.enabled ? undefined : `该页 ${it.round} 交付`}
                  className={cn(
                    'h-7 shrink-0 rounded-full px-3 text-[12.5px] transition-colors duration-150',
                    it.page === currentPage
                      ? 'bg-brandweak font-medium text-brand'
                      : it.enabled
                        ? 'text-ink2 hover:bg-surface2'
                        : 'text-muted2',
                  )}
                >
                  {it.label}
                </button>
              ))}
            </div>
          )}

          {cfg.showTabs && (
            <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-surface2/60 px-2">
              {tabs.map((t) => {
                const active = t.page === currentPage
                return (
                  <div
                    key={t.page}
                    className={cn(
                      'group flex h-7 items-center gap-1.5 rounded-[6px] border px-2.5 text-[12px] transition-colors duration-150',
                      active
                        ? 'border-line2 bg-surface text-ink shadow-[var(--shadow-1)]'
                        : 'border-transparent text-muted hover:bg-surface',
                    )}
                  >
                    <button onClick={() => onNavigate(t.page)} className="max-w-[160px] truncate">
                      {t.label}
                    </button>
                    {tabs.length > 1 && (
                      <button
                        onClick={() => onCloseTab(t.page)}
                        className="rounded p-0.5 text-muted2 opacity-0 transition-opacity group-hover:opacity-100 hover:text-ink"
                        aria-label="关闭页签"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto scroll-thin">
            <div
              className={cn('content-container p-5', cfg.contentWidth !== 'fluid' && 'mx-auto w-full')}
              style={cfg.contentWidth !== 'fluid' ? { maxWidth: cfg.contentWidth } : undefined}
            >
              {children}
            </div>
            {cfg.showFooter && (
              <footer className="mt-2 flex items-center justify-between border-t border-line px-5 py-3 text-[11.5px] text-muted">
                <span>后台管理系统模板 V1.0 · R3/R4 安装向导与设置收口（低保真）</span>
                <span>Chrome 最近三个稳定版本 · 仅桌面端 · 断点 1280</span>
              </footer>
            )}
          </div>
        </main>
      </div>

      {cfg.watermark && (
        <Watermark name={session?.displayName ?? 'guest'} account={session?.name ?? 'guest'} />
      )}
    </div>
  )
}

/* -------------------------------- TopBar ------------------------------- */
function TopBar({
  menu,
  group,
  item,
  session,
  onOpenPanel,
  onLock,
  onLogout,
}: {
  menu: MenuGroup[]
  group?: MenuGroup
  item?: MenuItem
  session: Session | null
  onOpenPanel: () => void
  onLock: () => void
  onLogout: () => void
}) {
  const { cfg } = useLayout()
  const inlineL1 = cfg.mode === 'top' || cfg.mode === 'hybrid'

  return (
    <header className="flex h-13 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <div className="flex items-center gap-2.5">
        <div className="grid size-7 place-items-center rounded-[7px] bg-brand text-[13px] font-bold text-onbrand">密</div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold text-ink">管理基座</div>
          <div className="text-[10.5px] text-muted2">Template V1.0</div>
        </div>
        <Badge variant="outline" className="ml-1">
          R3/R4
        </Badge>
      </div>

      {inlineL1 ? (
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pl-2 scroll-thin">
          {menu.map((g) => (
            <button
              key={g.id}
              onClick={() => {
                const first = g.items.find((i) => i.enabled)
                if (first?.page) window.location.hash = first.page
                else window.location.hash = `/pending/${g.items[0].id}`
              }}
              className={cn(
                'relative h-13 shrink-0 px-3 text-[13px] transition-colors duration-150',
                g.id === group?.id ? 'font-medium text-ink' : 'text-muted hover:text-ink',
              )}
            >
              {g.label}
              {g.id === group?.id && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-t bg-brand" />}
            </button>
          ))}
        </nav>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[12.5px] text-muted">
          <span className="truncate">{group?.label ?? '框架'}</span>
          <ChevronRight size={12} className="text-muted2" />
          <span className="truncate font-medium text-ink2">{item?.label ?? '四布局对照'}</span>
        </div>
      )}

      <div className="flex items-center gap-1">
        <div className="mr-1 hidden h-7 w-[188px] items-center gap-1.5 rounded-[8px] border border-line bg-surface2 px-2 text-muted2 xl:flex">
          <Search size={13} />
          <span className="flex-1 text-[12px]">搜索菜单 / 页面</span>
          <Kbd>⌘K</Kbd>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onOpenPanel}
              className="flex h-7 items-center gap-1.5 rounded-[7px] border border-line bg-surface px-2 text-[12px] text-ink2 hover:bg-surface2"
            >
              <SlidersHorizontal size={12.5} />
              {MODE_LABEL[cfg.mode]}
            </button>
          </TooltipTrigger>
          <TooltipContent>当前布局：{MODE_LABEL[cfg.mode]}（点击调整，不改变 URL）</TooltipContent>
        </Tooltip>

        <IconButton label="通知">
          <Bell size={15} />
        </IconButton>
        <IconButton label="帮助">
          <CircleHelp size={15} />
        </IconButton>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="ml-1 flex h-8 items-center gap-2 rounded-[8px] px-1.5 hover:bg-surface2">
              <div className="grid size-6 place-items-center rounded-full bg-brandweak text-[11px] font-semibold text-brand">
                {session?.displayName?.[0] ?? 'A'}
              </div>
              <div className="hidden text-left leading-tight md:block">
                <div className="text-[12px] text-ink">{session?.displayName ?? '未登录'}</div>
                <div className="text-[10.5px] text-muted2">{session?.role ?? '—'}</div>
              </div>
              <ChevronRight size={12} className="-rotate-90 text-muted2" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              账号：{session?.name} · {session?.role}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenPanel} className="gap-2">
              <LayoutTemplate size={14} /> 外观与布局
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                window.location.hash = '/profile'
              }}
              className="gap-2"
            >
              <UserRound size={14} /> 个人资料
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                window.location.hash = '/profile/security'
              }}
              className="gap-2"
            >
              <KeyRound size={14} /> 账号安全
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onLock} className="gap-2">
              <Lock size={14} /> 锁定屏幕
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLogout} className="gap-2">
              <LogOut size={14} /> 退出登录
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

/* -------------------------------- Sidebar ------------------------------ */
function Sidebar({
  menu,
  width,
  collapsed,
  currentPage,
  onNavigate,
  showGroupTitle,
  onlyGroup,
}: {
  menu: MenuGroup[]
  width: number
  collapsed: boolean
  currentPage: string
  onNavigate: (p: string) => void
  showGroupTitle?: boolean
  onlyGroup?: string
}) {
  const { cfg, setUserLayer } = useLayout()
  const groups = onlyGroup ? menu.filter((g) => g.id === onlyGroup) : menu

  return (
    <aside
      className="flex shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150"
      style={{ width }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto py-2 scroll-thin">
        {groups.map((g) => (
          <div key={g.id} className="mb-1">
            {showGroupTitle && !collapsed && (
              <div className="px-3 pb-1 pt-2 text-[10.5px] font-medium tracking-wide text-muted2">{g.label}</div>
            )}
            {collapsed && !onlyGroup && <div className="mx-3 my-1 h-px bg-line" />}
            {g.items.map((it) => (
              <NavRow
                key={it.id}
                item={it}
                active={it.page === currentPage}
                collapsed={collapsed}
                onClick={() => it.page && onNavigate(it.page)}
              />
            ))}
          </div>
        ))}
      </div>
      <button
        onClick={() => setUserLayer({ sidebarCollapsed: !cfg.sidebarCollapsed })}
        className="flex h-9 shrink-0 items-center justify-center gap-1.5 border-t border-line text-[11.5px] text-muted hover:bg-surface2"
      >
        {collapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
        {!collapsed && '收起侧边'}
      </button>
    </aside>
  )
}

function NavRow({
  item,
  active,
  collapsed,
  onClick,
}: {
  item: MenuItem
  active: boolean
  collapsed: boolean
  onClick: () => void
}) {
  const content = (
    <button
      onClick={onClick}
      disabled={!item.enabled}
      className={cn(
        'group relative mx-2 flex h-8 w-[calc(100%-16px)] items-center gap-2 rounded-[7px] px-2 text-left text-[12.5px] transition-colors duration-150',
        active
          ? 'bg-brandweak font-medium text-brand'
          : item.enabled
            ? 'text-ink2 hover:bg-surface2'
            : 'text-muted2',
        collapsed && 'justify-center px-0',
      )}
    >
      {active && <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-r bg-brand" />}
      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {!collapsed && !item.enabled && <span className="text-[10px] text-muted2">{item.round}</span>}
      {!collapsed && item.sample && <span className="size-1.5 rounded-full bg-[color:var(--warn)]" />}
    </button>
  )

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent>{`${item.label}${item.enabled ? '' : ` · ${item.round} 交付`}`}</TooltipContent>
      </Tooltip>
    )
  }
  if (!item.enabled) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent>{`该页在 ${item.round} 交付（${item.domain}）`}</TooltipContent>
      </Tooltip>
    )
  }
  return content
}

/* ------------------------------- Dual ------------------------------- */
function DualRail({
  menu,
  activeGroup,
  onNavigate,
}: {
  menu: MenuGroup[]
  activeGroup?: string
  onNavigate: (p: string) => void
}) {
  return (
    <aside className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-line bg-surface py-2">
      {menu.map((g) => {
        const Icon = GROUP_ICON[g.id] ?? LayoutDashboard
        const active = g.id === activeGroup
        const first = g.items.find((i) => i.enabled)
        return (
          <Tooltip key={g.id}>
            <TooltipTrigger asChild>
              <button
                onClick={() => {
                  if (first?.page) onNavigate(first.page)
                  else window.location.hash = `/pending/${g.items[0].id}`
                }}
                className={cn(
                  'grid size-9 place-items-center rounded-[9px] transition-colors duration-150',
                  active ? 'bg-brandweak text-brand' : 'text-muted hover:bg-surface2 hover:text-ink',
                )}
              >
                <Icon size={17} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{g.label}</TooltipContent>
          </Tooltip>
        )
      })}
    </aside>
  )
}

function DualColumn({
  group,
  currentPage,
  onNavigate,
}: {
  group?: MenuGroup
  currentPage: string
  onNavigate: (p: string) => void
}) {
  return (
    <aside className="flex w-[218px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex h-11 items-center justify-between border-b border-line px-3">
        <span className="text-[12.5px] font-semibold text-ink">{group?.label}</span>
        <ChevronLeft size={13} className="text-muted2" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 scroll-thin">
        {(group?.items ?? []).map((it) => {
          const active = it.page === currentPage
          return (
            <button
              key={it.id}
              onClick={() => it.page && onNavigate(it.page)}
              disabled={!it.enabled}
              className={cn(
                'mb-0.5 flex h-8 w-full items-center gap-2 rounded-[7px] px-2 text-left text-[12.5px] transition-colors duration-150',
                active ? 'bg-brandweak font-medium text-brand' : it.enabled ? 'text-ink2 hover:bg-surface2' : 'text-muted2',
              )}
            >
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {!it.enabled && <span className="text-[10px]">{it.round}</span>}
            </button>
          )
        })}
      </div>
    </aside>
  )
}

/* ------------------------------ Watermark ------------------------------ */
/** PRD §5.6.1：水印字段 = 姓名 / 账号 / 时间 */
function Watermark({ name, account }: { name: string; account: string }) {
  const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const stamp = `${name} · ${account} · ${time}`
  return (
    <div className="watermark-layer" aria-hidden>
      {Array.from({ length: 40 }).map((_, i) => (
        <div key={i} className="watermark-cell">
          {stamp}
        </div>
      ))}
    </div>
  )
}
