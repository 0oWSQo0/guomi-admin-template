import { create } from 'zustand'

import type { WatermarkPolicy } from '@/lib/api/types'

export type LayoutMode = 'side' | 'top' | 'dual' | 'mix'
export type ThemeMode = 'light' | 'dark' | 'system'
export type MotionLevel = 'full' | 'standard' | 'off'
export type Density = 'comfortable' | 'compact'
export type ContentWidth = 'fluid' | 'boxed'

export type WatermarkConfig = {
  enabled: boolean
  fields: string[]
}

export type LayoutConfig = {
  layout: LayoutMode
  sidebarWidth: number
  sidebarCollapsed: boolean
  sidebarTheme: 'light' | 'dark'
  fixedHeader: boolean
  breadcrumb: boolean
  footer: boolean
  contentWidth: ContentWidth
  tabs: {
    enabled: boolean
    max: number
    persist: boolean
  }
  density: Density
  radius: number
  motion: MotionLevel
  theme: ThemeMode
  watermark: WatermarkConfig
}

/** 系统默认（PRD V4.4 §5.6.1 / §3.5：侧边 + 页签、动效标准、水印开启） */
export const SYSTEM_DEFAULT: LayoutConfig = {
  layout: 'side',
  sidebarWidth: 240,
  sidebarCollapsed: false,
  sidebarTheme: 'light',
  fixedHeader: true,
  breadcrumb: true,
  footer: true,
  contentWidth: 'fluid',
  tabs: { enabled: true, max: 12, persist: true },
  density: 'comfortable',
  radius: 8,
  motion: 'standard',
  theme: 'system',
  watermark: { enabled: true, fields: ['name', 'account', 'time'] },
}

/**
 * 角色默认布局（UI-02「支持按角色下发默认布局」）。
 * 契约缺口：/auth/me 未返回布局配置，PRD 也未给出各角色的具体取值（P-09）。
 * 在补齐之前不臆造差异，保持与系统默认一致；服务端下发后覆盖本层即可。
 */
export const ROLE_LAYOUT_DEFAULTS: Record<string, Partial<LayoutConfig>> = {}

type Layer = Omit<Partial<LayoutConfig>, 'tabs' | 'watermark'> & {
  tabs?: Partial<LayoutConfig['tabs']>
  watermark?: Partial<WatermarkConfig>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 逐字段合并：系统默认 < 角色默认 < 用户偏好。
 * 对象型字段（tabs / watermark）递归合并，undefined 不覆盖已有值。
 */
export function mergeLayout(...layers: Layer[]): LayoutConfig {
  let result = structuredClone(SYSTEM_DEFAULT) as unknown as Record<string, unknown>
  for (const layer of layers) {
    result = mergeInto(result, layer as Record<string, unknown>)
  }
  return result as unknown as LayoutConfig
}

function mergeInto(base: Record<string, unknown>, layer: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(layer)) {
    if (value === undefined) continue
    const current = base[key]
    if (isPlainObject(value) && isPlainObject(current)) {
      out[key] = mergeInto(current, value)
    } else {
      out[key] = value
    }
  }
  return out
}

export const LAYOUT_STORAGE_KEY = 'gm.layout.user.v1'

function readUserLayer(): Layer {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Layer) : {}
  } catch {
    return {}
  }
}

export const MODE_META: Record<LayoutMode, { label: string; description: string }> = {
  side: { label: '侧边', description: '左侧竖向菜单 + 顶部工具条，适合功能多、层级深' },
  top: { label: '顶部', description: '一级菜单横排，二级以下在内容区上方展开' },
  dual: { label: '双栏', description: '图标轨 + 二级菜单列 + 内容区，适合对象型模块' },
  mix: { label: '混合', description: '顶部一级 + 左侧二级，兼顾横向空间与扩展' },
}

type LayoutState = {
  userLayer: Layer
  roleLayer: Layer
  config: LayoutConfig
  panelOpen: boolean
  watermarkPolicy: WatermarkPolicy | null
  setUserLayer: (patch: Layer) => void
  resetUserLayer: () => void
  setRoleLayer: (layer: Layer) => void
  setPanelOpen: (open: boolean) => void
  setWatermarkPolicy: (policy: WatermarkPolicy | null) => void
}

export const useLayoutStore = create<LayoutState>((set, get) => ({
  userLayer: readUserLayer(),
  roleLayer: {},
  config: mergeLayout(readUserLayer()),
  panelOpen: false,
  watermarkPolicy: null,
  setUserLayer: (patch) => {
    const userLayer = { ...get().userLayer, ...patch }
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(userLayer))
    } catch {
      /* 忽略存储异常 */
    }
    set({ userLayer, config: mergeLayout(get().roleLayer, userLayer) })
  },
  resetUserLayer: () => {
    try {
      localStorage.removeItem(LAYOUT_STORAGE_KEY)
    } catch {
      /* 忽略存储异常 */
    }
    set({ userLayer: {}, config: mergeLayout(get().roleLayer) })
  },
  setRoleLayer: (roleLayer) => {
    set({ roleLayer, config: mergeLayout(roleLayer, get().userLayer) })
  },
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setWatermarkPolicy: (watermarkPolicy) => set({ watermarkPolicy }),
}))

export function useLayoutConfig() {
  return useLayoutStore((state) => state.config)
}

/** 将令牌应用到文档根节点：主题、动效、密度、圆角与侧栏宽度 */
export function applyLayoutTokens(config: LayoutConfig, options: { reducedMotion?: boolean } = {}) {
  const root = document.documentElement
  const effective =
    config.motion === 'off' || options.reducedMotion ? 'off' : config.motion === 'full' ? 'full' : 'standard'
  root.dataset.motion = effective
  root.dataset.density = config.density
  root.style.setProperty('--radius', `${config.radius}px`)
  root.style.setProperty('--sidebar-width', `${config.sidebarWidth}px`)
  const dark =
    config.theme === 'dark' ||
    (config.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.classList.toggle('dark', dark)
}
