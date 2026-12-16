import { create } from 'zustand'

import { api } from '@/lib/api/endpoints'
import type { LayoutBootstrap, LayoutBootstrapLayout, WatermarkEffective } from '@/lib/api/types'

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

/** 与 backend/internal/logic/m2s3_layout.go#systemDefaultLayout 保持一致 */
export const SYSTEM_DEFAULT: LayoutConfig = {
  layout: 'side',
  sidebarWidth: 240,
  sidebarCollapsed: false,
  sidebarTheme: 'dark',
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

export type Layer = Omit<Partial<LayoutConfig>, 'tabs' | 'watermark'> & {
  tabs?: Partial<LayoutConfig['tabs']>
  watermark?: Partial<WatermarkConfig>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 逐字段合并：系统默认 < 角色默认 < 用户偏好。
 * 服务端已给出合并结果，这里仅把布局片段映射到前端完整配置。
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

/** 服务端布局片段 → 前端配置（水印强制开启，用户不可关闭） */
export function fromServerLayout(layout: LayoutBootstrapLayout | null | undefined): LayoutConfig {
  if (!layout) return mergeLayout()
  const sidebar = (layout.sidebar ?? {}) as { width?: number; collapsed?: boolean; theme?: 'light' | 'dark' }
  const layer: Layer = {
    layout: layout.layout as LayoutMode | undefined,
    sidebarWidth: sidebar.width,
    sidebarCollapsed: sidebar.collapsed,
    sidebarTheme: sidebar.theme,
    tabs: layout.tabs as LayoutConfig['tabs'] | undefined,
    density: layout.density as Density | undefined,
    radius: layout.radius,
    motion: layout.motion as MotionLevel | undefined,
    watermark: { enabled: true, fields: (layout.watermark?.fields as string[] | undefined) ?? undefined },
  }
  return mergeLayout(layer)
}

/** 前端用户偏好 → 服务端接受的布局片段（主题/顶栏等纯前端项不落库） */
export function toServerLayout(layer: Layer): LayoutBootstrapLayout {
  const out: LayoutBootstrapLayout = {}
  if (layer.layout) out.layout = layer.layout
  if (layer.density) out.density = layer.density
  if (layer.radius !== undefined) out.radius = layer.radius
  if (layer.motion) out.motion = layer.motion
  if (layer.tabs) out.tabs = layer.tabs as LayoutBootstrapLayout['tabs']
  const sidebar: NonNullable<LayoutBootstrapLayout['sidebar']> = {}
  if (layer.sidebarWidth !== undefined) sidebar.width = layer.sidebarWidth
  if (layer.sidebarCollapsed !== undefined) sidebar.collapsed = layer.sidebarCollapsed
  if (layer.sidebarTheme) sidebar.theme = layer.sidebarTheme
  if (Object.keys(sidebar).length > 0) out.sidebar = sidebar
  if (layer.watermark?.fields) out.watermark = { enabled: true, fields: layer.watermark.fields }
  return out
}

export const MODE_META: Record<LayoutMode, { label: string; description: string }> = {
  side: { label: '侧边', description: '左侧竖向菜单 + 顶部工具条，适合功能多、层级深' },
  top: { label: '顶部', description: '一级菜单横排，二级以下在内容区上方展开' },
  dual: { label: '双栏', description: '图标轨 + 二级菜单列 + 内容区，适合对象型模块' },
  mix: { label: '混合', description: '顶部一级 + 左侧二级，兼顾横向空间与扩展' },
}

const LAYOUT_SNAPSHOT_KEY = 'gm.layout.snapshot.v1'

type LayoutSnapshot = {
  config: LayoutConfig
  etag: string | null
  version: string
  sources: string[]
}

/** 刷新页面时复用上次引导结果与 ETag，304 时不重绘、不闪默认布局 */
function loadSnapshot(): LayoutSnapshot | null {
  try {
    const raw = sessionStorage.getItem(LAYOUT_SNAPSHOT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LayoutSnapshot
    if (!parsed?.config?.layout) return null
    return parsed
  } catch {
    return null
  }
}

function saveSnapshot(snapshot: LayoutSnapshot) {
  try {
    sessionStorage.setItem(LAYOUT_SNAPSHOT_KEY, JSON.stringify(snapshot))
  } catch {
    /* 存储不可用时退化为每次 200 引导 */
  }
}

type LayoutState = {
  userLayer: Layer
  roleLayer: Layer
  config: LayoutConfig
  version: string
  etag: string | null
  sources: string[]
  syncing: boolean
  panelOpen: boolean
  watermark: WatermarkEffective | null
  /** 立即本地生效，随后异步写回 /layout/me（失败不回滚界面） */
  setUserLayer: (patch: Layer) => void
  resetUserLayer: () => void
  applyBootstrap: (bootstrap: LayoutBootstrap) => void
  setPanelOpen: (open: boolean) => void
  setWatermark: (watermark: WatermarkEffective | null) => void
}

const initialSnapshot = typeof window === 'undefined' ? null : loadSnapshot()

export const useLayoutStore = create<LayoutState>((set, get) => ({
  userLayer: {},
  roleLayer: {},
  config: initialSnapshot?.config ?? mergeLayout(),
  version: initialSnapshot?.version ?? '',
  etag: initialSnapshot?.etag ?? null,
  sources: initialSnapshot?.sources ?? ['system'],
  syncing: false,
  panelOpen: false,
  watermark: null,
  setUserLayer: (patch) => {
    const config = mergeInto(
      get().config as unknown as Record<string, unknown>,
      patch as Record<string, unknown>,
    ) as unknown as LayoutConfig
    const next: LayoutConfig = { ...config, watermark: { enabled: true, fields: config.watermark.fields } }
    // 保存完整快照：/layout/me 以整体替换语义持久化用户偏好（见后端 PutUserLayout）
    const snapshot = toServerLayout(next as unknown as Layer)
    set({ config: next, userLayer: toFrontendLayer(snapshot), syncing: true })
    saveSnapshot({
      config: next,
      etag: get().etag,
      version: get().version,
      sources: get().sources,
    })
    void api.layouts
      .saveMine(snapshot)
      .then((bootstrap) => {
        get().applyBootstrap(bootstrap)
      })
      .catch(() => {
        /* 保存失败保留本地视图，下次引导以服务端为准 */
      })
      .finally(() => set({ syncing: false }))
  },
  resetUserLayer: () => {
    set({ userLayer: {} })
    void api.layouts.resetMine().then((bootstrap) => get().applyBootstrap(bootstrap)).catch(() => undefined)
  },
  applyBootstrap: (bootstrap) => {
    const sources = bootstrap.sources ?? []
    const config = fromServerLayout(bootstrap.layout)
    // 优先使用服务端返回的用户增量层；旧响应无 userLayer 时回退到整快照
    const userLayerSource =
      bootstrap.userLayer ?? (sources.includes('user') ? bootstrap.layout : undefined)
    set({
      config,
      userLayer: userLayerSource ? toFrontendLayer(userLayerSource) : {},
      version: bootstrap.version,
      etag: bootstrap.etag,
      sources,
    })
    saveSnapshot({ config, etag: bootstrap.etag, version: bootstrap.version, sources })
  },
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setWatermark: (watermark) => set({ watermark }),
}))

function toFrontendLayer(layout: LayoutBootstrapLayout): Layer {
  return {
    layout: layout.layout as LayoutMode | undefined,
    sidebarWidth: layout.sidebar?.width,
    sidebarCollapsed: layout.sidebar?.collapsed,
    sidebarTheme: layout.sidebar?.theme,
    tabs: layout.tabs as LayoutConfig['tabs'] | undefined,
    density: layout.density as Density | undefined,
    radius: layout.radius,
    motion: layout.motion as MotionLevel | undefined,
    watermark: { enabled: true, fields: layout.watermark?.fields },
  }
}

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
