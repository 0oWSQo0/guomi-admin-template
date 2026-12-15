import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export type LayoutMode = 'sidebar' | 'top' | 'dual' | 'hybrid'
export type Density = 'comfortable' | 'compact'
export type ThemeMode = 'light' | 'dark' | 'system'
export type ContentWidth = 'fluid' | 1440 | 1200

export type LayoutConfig = {
  mode: LayoutMode
  sidebarWidth: 200 | 240 | 280
  sidebarCollapsed: boolean
  fixedHeader: boolean
  showBreadcrumb: boolean
  showTabs: boolean
  contentWidth: ContentWidth
  density: Density
  theme: ThemeMode
  accent: string
  watermark: boolean
  showFooter: boolean
}

/** 系统默认（§3.5：默认布局 = 侧边 + 页签） */
export const SYSTEM_DEFAULT: LayoutConfig = {
  mode: 'sidebar',
  sidebarWidth: 240,
  sidebarCollapsed: false,
  fixedHeader: true,
  showBreadcrumb: true,
  showTabs: true,
  contentWidth: 'fluid',
  density: 'comfortable',
  theme: 'system',
  accent: '#1d4ed8',
  // PRD V4.4 §5.6.1：watermark.enabled = true；字段=姓名/账号/时间
  watermark: true,
  showFooter: true,
}

/** 角色默认（模拟：安全管理员，UI-02 支持按角色下发默认布局） */
export const ROLE_DEFAULT: Partial<LayoutConfig> = {
  mode: 'sidebar',
  showTabs: true,
}

/**
 * 可锁定字段：默认不锁死，保留系统锁定机制。
 * PRD V4.4 §5.6.1 给的是默认开启；是否强制不可关闭见计划 6.4 P-01（待拍板）。
 */
export const LOCKED_FIELDS: Partial<Record<keyof LayoutConfig, string>> = {}

const STORAGE_KEY = 'atm.layout.user.v1'

function readUserLayer(): Partial<LayoutConfig> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Partial<LayoutConfig>) : {}
  } catch {
    return {}
  }
}

export function resolveConfig(userLayer: Partial<LayoutConfig>): LayoutConfig {
  const merged = { ...SYSTEM_DEFAULT, ...ROLE_DEFAULT, ...userLayer }
  const locked = Object.keys(LOCKED_FIELDS) as (keyof LayoutConfig)[]
  for (const key of locked) {
    // 锁定字段强制回落系统值
    ;(merged as Record<string, unknown>)[key as string] = SYSTEM_DEFAULT[key]
  }
  return merged
}

type Ctx = {
  cfg: LayoutConfig
  userLayer: Partial<LayoutConfig>
  setUserLayer: (patch: Partial<LayoutConfig>) => void
  replaceUserLayer: (layer: Partial<LayoutConfig>) => void
  reset: () => void
  panelOpen: boolean
  openPanel: () => void
  closePanel: () => void
}

const LayoutCtx = createContext<Ctx | null>(null)

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const [userLayer, setUserLayerState] = useState<Partial<LayoutConfig>>(() => readUserLayer())
  const [panelOpen, setPanelOpen] = useState(false)
  // ?layout= 仅用于 #/compare 的嵌入演示；应用内切换一律走配置状态，不读 URL、不改 URL
  const [urlMode] = useState<LayoutMode | null>(() => (isEmbed() ? readUrlLayout() : null))
  const cfg = useMemo(() => {
    const base = resolveConfig(userLayer)
    return urlMode ? { ...base, mode: urlMode } : base
  }, [userLayer, urlMode])

  // 主题
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const dark =
        cfg.theme === 'dark' ||
        (cfg.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      root.classList.toggle('dark', dark)
    }
    apply()
    if (cfg.theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [cfg.theme])

  // 密度与主色
  useEffect(() => {
    document.documentElement.dataset.density = cfg.density
    document.documentElement.style.setProperty('--brand', cfg.accent)
  }, [cfg.density, cfg.accent])

  const setUserLayer = useCallback((patch: Partial<LayoutConfig>) => {
    setUserLayerState((prev) => {
      const next = { ...prev, ...patch }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const reset = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setUserLayerState({})
  }, [])

  const replaceUserLayer = useCallback((layer: Partial<LayoutConfig>) => {
    if (Object.keys(layer).length === 0) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(layer))
    setUserLayerState(layer)
  }, [])

  const value: Ctx = {
    cfg,
    userLayer,
    setUserLayer,
    replaceUserLayer,
    reset,
    panelOpen,
    openPanel: () => setPanelOpen(true),
    closePanel: () => setPanelOpen(false),
  }
  return <LayoutCtx.Provider value={value}>{children}</LayoutCtx.Provider>
}

export function useLayout() {
  const ctx = useContext(LayoutCtx)
  if (!ctx) throw new Error('useLayout must be used inside LayoutProvider')
  return ctx
}

export const MODE_LABEL: Record<LayoutMode, string> = {
  sidebar: '侧边',
  top: '顶部',
  dual: '双栏',
  hybrid: '混合',
}

export const MODE_DESC: Record<LayoutMode, string> = {
  sidebar: '左侧固定竖向菜单，适合功能多、层级深',
  top: '顶栏横排一级 + 二级条，内容区最宽',
  dual: '图标栏 + 二级列 + 内容，适合对象型模块',
  hybrid: '顶部一级 + 左侧二级，兼顾扩展与横向空间',
}

/** URL 覆盖：?layout=top，用于四布局对照的并排渲染 */
export function readUrlLayout(): LayoutMode | null {
  const p = new URLSearchParams(window.location.search).get('layout')
  return p === 'sidebar' || p === 'top' || p === 'dual' || p === 'hybrid' ? p : null
}

export function isEmbed() {
  return new URLSearchParams(window.location.search).get('embed') === '1'
}
