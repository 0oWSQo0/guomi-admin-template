import { create } from 'zustand'

import { api } from '@/lib/api/endpoints'
import type { BrandingSettings } from '@/lib/api/types'

/** P-08：占位品牌，生产环境必须替换 Logo、备案号与版权主体。 */
export const DEFAULT_BRANDING: BrandingSettings = {
  productName: '国密合规管理平台',
  productNameEn: 'Guomi Compliance Admin',
  shortName: 'GuomiAdmin',
  logoUrl: '',
  logoMark: 'shield',
  icpNumber: '京ICP备00000000号-1（占位）',
  policeRecord: '京公网安备 11000000000000号（占位）',
  copyright: '© 2026 国密合规管理平台（占位主体）',
  loginSubtitle: '统一身份与国密合规管理基座',
  updatedBy: 'sysadmin',
  updatedAt: new Date().toISOString(),
  placeholder: true,
}

type BrandingState = {
  branding: BrandingSettings
  loaded: boolean
  setBranding: (branding: BrandingSettings) => void
  load: () => Promise<void>
}

export const useBrandingStore = create<BrandingState>((set) => ({
  branding: DEFAULT_BRANDING,
  loaded: false,
  setBranding: (branding) => set({ branding, loaded: true }),
  load: async () => {
    try {
      const branding = await api.branding.get()
      set({ branding, loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
}))

export function useBranding() {
  return useBrandingStore((state) => state.branding)
}
