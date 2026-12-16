import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserRound,
  Waves,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuthStore } from '@/stores/auth'
import { useLayoutStore, type MotionLevel, type ThemeMode } from '@/stores/layout'
import { cn, initials } from '@/lib/utils'

export function LayoutTrigger() {
  const setPanelOpen = useLayoutStore((state) => state.setPanelOpen)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={() => setPanelOpen(true)} aria-label="布局与主题设置">
          <SlidersHorizontal className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>布局与主题</TooltipContent>
    </Tooltip>
  )
}

export function ThemeMenu() {
  const config = useLayoutStore((state) => state.config)
  const setUserLayer = useLayoutStore((state) => state.setUserLayer)
  const Icon = config.theme === 'dark' ? Moon : config.theme === 'light' ? Sun : Monitor
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="外观主题">
          <Icon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel>外观主题</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={config.theme}
          onValueChange={(value) => setUserLayer({ theme: value as ThemeMode })}
        >
          <DropdownMenuRadioItem value="light">
            <Sun className="size-3.5" /> 浅色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon className="size-3.5" /> 深色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor className="size-3.5" /> 跟随系统
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function MotionMenu() {
  const config = useLayoutStore((state) => state.config)
  const setUserLayer = useLayoutStore((state) => state.setUserLayer)
  const Icon = config.motion === 'off' ? Waves : Sparkles
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="动效级别">
          <Icon className={cn('size-4', config.motion !== 'off' && 'text-primary')} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>动效级别</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={config.motion}
          onValueChange={(value) => setUserLayer({ motion: value as MotionLevel })}
        >
          <DropdownMenuRadioItem value="full">完整（含页面编排）</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="standard">标准（推荐）</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="off">关闭动效</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <div className="px-2 py-1 text-[11px] leading-relaxed text-muted-foreground">
          已跟随系统 prefers-reduced-motion 自动降级
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function UserMenu() {
  const profile = useAuthStore((state) => state.profile)
  const signOut = useAuthStore((state) => state.signOut)
  const lock = useAuthStore((state) => state.lock)
  const navigate = useNavigate()

  if (!profile) return null
  const roleNames = profile.roles.map((role) => role.name).join(' · ') || '未分配角色'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-1.5">
          <Avatar className="size-7">
            <AvatarFallback className="text-[11px]">{initials(profile.displayName)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-28 truncate text-[13px] font-medium sm:inline">
            {profile.displayName}
          </span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="text-[13px] font-medium text-foreground">{profile.displayName}</span>
          <span className="font-mono text-[11px] font-normal text-muted-foreground">{profile.username}</span>
          <span className="text-[11px] font-normal text-muted-foreground">{roleNames}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/profile')}>
          <UserRound /> 个人中心
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/profile/workspace')}>
          <LayoutDashboard /> 个人工作台
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => lock()}>
          <Moon /> 锁定会话
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            void signOut().then(() => navigate('/login', { replace: true }))
          }}
        >
          <LogOut /> 退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
