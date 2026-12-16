import { create } from 'zustand'

import type { NavGroup } from '@/app/navigation'

type ModuleNavState = {
  /** 由 /api/v1/modules 下发并经权限过滤后的模块菜单 */
  groups: NavGroup[]
  setGroups: (groups: NavGroup[]) => void
}

/**
 * 模块菜单在运行期注册，navigation.ts 的面包屑/页签/标题解析直接读取该状态，
 * 因此新增模块无需修改静态 NAV_GROUPS。
 */
export const useModuleNavStore = create<ModuleNavState>((set) => ({
  groups: [],
  setGroups: (groups) => set({ groups }),
}))
