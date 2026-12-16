import { create } from 'zustand'

import { api } from '@/lib/api/endpoints'
import type { BrandManifest } from '@/lib/api/types'

/**
 * P-08：品牌只来自 GET /api/v1/brand（brand.json），前端不再内置名称、
 * 版权主体或备案号；加载完成前一律回退为空字符串，由组件决定占位。
 */
const PENDING_BRAND: BrandManifest = {
  productName: '',
  productNameEn: '',
  shortName: '',
  logoText: '',
  logoUrl: '',
  faviconUrl: '',
  icp: '',
  policeRecord: '',
  copyright: '',
  supportEmail: '',
  placeholders: true,
  notice: '',
  tokens: {
    colorPrimary: '',
    colorAccent: '',
    colorBackground: '',
    radius: '',
    fontFamily: '',
    motion: '',
  },
  source: 'pending',
}

type BrandingState = {
  branding: BrandManifest
  loaded: boolean
  load: () => Promise<void>
}

export const useBrandingStore = create<BrandingState>((set) => ({
  branding: PENDING_BRAND,
  loaded: false,
  load: async () => {
    try {
      const branding = await api.brand.get()
      applyBrandTokens(branding)
      set({ branding, loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
}))

export function useBranding() {
  return useBrandingStore((state) => state.branding)
}

/** 把 brand.json 的 tokens 注入 CSS 变量，业务代码不写死颜色与圆角。 */
export function applyBrandTokens(manifest: BrandManifest) {
  const root = document.documentElement
  const { tokens } = manifest
  if (tokens.colorPrimary) root.style.setProperty('--brand-color-primary', tokens.colorPrimary)
  if (tokens.colorAccent) root.style.setProperty('--brand-color-accent', tokens.colorAccent)
  if (tokens.colorBackground) root.style.setProperty('--brand-color-background', tokens.colorBackground)
  if (tokens.radius) root.style.setProperty('--brand-radius', tokens.radius)
  if (tokens.fontFamily) root.style.setProperty('--brand-font-family', tokens.fontFamily)
  if (tokens.motion) root.dataset.brandMotion = tokens.motion
  if (tokens.colorPrimary) root.style.setProperty('--primary', tokens.colorPrimary)
  if (tokens.colorAccent) root.style.setProperty('--accent', tokens.colorAccent)
  if (manifest.faviconUrl) {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (link) link.href = manifest.faviconUrl
  }
  document.title = manifest.productName || document.title
}
