import { Boxes } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ComponentType, LazyExoticComponent } from 'react'

import type { ModuleInfo } from '@/lib/api/types'
import type { NavGroup, NavItem } from './navigation'

/** 业务模块可挂载的页面；path 必须与后端 /api/v1/modules 的 menus[].path 一致 */
export type ModulePage = {
  path: string
  component: LazyExoticComponent<ComponentType>
  icon?: LucideIcon
}

/** 约定：src/modules/<name>/module.tsx 默认导出一个 FrontendModule */
export type FrontendModule = {
  /** 与后端 modules.Register 的 ID 一致 */
  id: string
  pages: ModulePage[]
}

/**
 * BL-023：业务模块自注册。新增页面只新建 src/modules/<name>/module.ts，
 * 路由与菜单由后端 /api/v1/modules 下发的菜单/权限驱动，
 * 无需修改 App.tsx 与 app/navigation.ts。
 */
const discovered = import.meta.glob<{ default: FrontendModule }>('../modules/*/module.ts', {
  eager: true,
})

export const FRONTEND_MODULES: FrontendModule[] = Object.values(discovered)
  .map((entry) => entry?.default)
  .filter((mod): mod is FrontendModule => Boolean(mod?.id && mod.pages?.length))

const PAGE_INDEX = new Map<string, ModulePage>()
for (const mod of FRONTEND_MODULES) {
  for (const page of mod.pages) PAGE_INDEX.set(page.path, page)
}

/** 前端已实现的模块页面（静态声明，用于页签恢复等无需后端数据的场景） */
export function modulePageIndex() {
  return PAGE_INDEX
}

/** 用户是否持有该模块的任一权限码；模块未声明权限时视为公开 */
export function canUseModule(module: ModuleInfo, permissions: string[]) {
  if (module.permissions.length === 0) return true
  return module.permissions.some((code) => permissions.includes(code))
}

/** 后端已注册模块 ∩ 前端已实现页面 ∩ 当前用户权限 → 可挂载路由 */
export function buildModuleRoutes(modules: ModuleInfo[], permissions: string[]): ModulePage[] {
  const allowed = new Set<string>()
  for (const mod of modules) {
    if (!canUseModule(mod, permissions)) continue
    for (const menu of mod.menus) allowed.add(menu.path)
  }
  const routes: ModulePage[] = []
  for (const [path, page] of PAGE_INDEX) {
    if (allowed.has(path)) routes.push(page)
  }
  return routes
}

/** 由后端菜单生成侧边导航：父级菜单成组，子菜单成条目（只展示已实现页面） */
export function buildModuleNavGroups(modules: ModuleInfo[], permissions: string[]): NavGroup[] {
  const groups: NavGroup[] = []
  for (const mod of modules) {
    if (!canUseModule(mod, permissions)) continue
    const items: NavItem[] = []
    const push = (code: string) => {
      const menu = mod.menus.find((entry) => entry.code === code)
      if (!menu) return
      const page = PAGE_INDEX.get(menu.path)
      if (!page) return
      items.push({
        path: menu.path,
        label: menu.name,
        icon: page.icon ?? Boxes,
        domain: `MODULE:${mod.id}`,
      })
    }
    for (const menu of mod.menus) {
      if (menu.parent) push(menu.code)
    }
    if (items.length === 0) {
      for (const menu of mod.menus) {
        if (!menu.parent) push(menu.code)
      }
    }
    if (items.length === 0) continue
    const root = mod.menus.find((menu) => !menu.parent)
    groups.push({
      id: `module:${mod.id}`,
      label: root?.name ?? mod.name,
      icon: items[0].icon ?? Boxes,
      items,
    })
  }
  return groups
}
