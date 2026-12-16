import { create } from 'zustand'

import { ApiError, getToken, setToken } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { LoginResult, Profile } from '@/lib/api/types'
import { passwordPayload } from '@/lib/sm2'
import { useLayoutStore } from '@/stores/layout'

export type AuthStatus = 'booting' | 'anonymous' | 'authenticated' | 'locked'

type AuthState = {
  status: AuthStatus
  profile: Profile | null
  expiresAt: string | null
  idleMinutes: number
  lastActivityAt: number
  loginAt: number | null
  booted: boolean
  boot: () => Promise<void>
  signIn: (username: string, password: string, allowPlaintext?: boolean) => Promise<LoginResult>
  completeMfa: (result: LoginResult) => void
  signOut: (options?: { silent?: boolean }) => Promise<void>
  refreshProfile: () => Promise<Profile | null>
  replaceProfile: (profile: Profile) => void
  setIdleMinutes: (minutes: number) => void
  touch: () => void
  lock: () => void
  unlock: () => void
  isAllowed: (permission?: string | string[]) => boolean
}

const DEFAULT_IDLE_MINUTES = 30

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'booting',
  profile: null,
  expiresAt: null,
  idleMinutes: DEFAULT_IDLE_MINUTES,
  lastActivityAt: Date.now(),
  loginAt: null,
  booted: false,

  boot: async () => {
    if (!getToken()) {
      set({ status: 'anonymous', booted: true })
      return
    }
    try {
      const profile = await api.auth.me(true)
      set({
        status: 'authenticated',
        profile,
        booted: true,
        lastActivityAt: Date.now(),
        loginAt: get().loginAt ?? Date.now(),
      })
    } catch {
      setToken(null)
      set({ status: 'anonymous', profile: null, booted: true })
    }
  },

  signIn: async (username, password, allowPlaintext = false) => {
    const payload = await passwordPayload(password, allowPlaintext)
    const result = await api.auth.login({ username, ...payload })
    if (result.mfaRequired) return result
    setToken(result.token)
    if (result.layout) useLayoutStore.getState().applyBootstrap(result.layout)
    if (result.user) {
      set({
        status: 'authenticated',
        profile: result.user,
        expiresAt: result.expiresAt,
        loginAt: Date.now(),
        lastActivityAt: Date.now(),
        booted: true,
      })
    }
    return result
  },

  completeMfa: (result) => {
    if (!result.token || !result.user) return
    setToken(result.token)
    if (result.layout) useLayoutStore.getState().applyBootstrap(result.layout)
    set({
      status: 'authenticated',
      profile: result.user,
      expiresAt: result.expiresAt,
      loginAt: Date.now(),
      lastActivityAt: Date.now(),
      booted: true,
    })
  },

  signOut: async (options) => {
    if (!options?.silent) {
      try {
        await api.auth.logout()
      } catch {
        /* 会话可能已失效，本地清理继续 */
      }
    }
    setToken(null)
    set({
      status: 'anonymous',
      profile: null,
      expiresAt: null,
      loginAt: null,
    })
  },

  refreshProfile: async () => {
    try {
      const profile = await api.auth.me(true)
      set((state) => ({
        profile,
        status: state.status === 'locked' ? 'locked' : 'authenticated',
      }))
      return profile
    } catch (error) {
      if (error instanceof ApiError && error.isUnauthenticated) {
        setToken(null)
        set({ status: 'anonymous', profile: null })
      }
      return null
    }
  },

  replaceProfile: (profile) => set({ profile }),

  setIdleMinutes: (minutes) => {
    if (Number.isFinite(minutes) && minutes > 0) set({ idleMinutes: minutes })
  },

  touch: () => set({ lastActivityAt: Date.now() }),

  lock: () => {
    if (get().status === 'authenticated') set({ status: 'locked' })
  },

  unlock: () => {
    if (get().profile) set({ status: 'authenticated', lastActivityAt: Date.now() })
  },

  isAllowed: (permission) => {
    const profile = get().profile
    if (!profile) return false
    if (!permission) return true
    const list = Array.isArray(permission) ? permission : [permission]
    return list.some((code) => profile.permissions.includes(code))
  },
}))

export function useProfile() {
  return useAuthStore((state) => state.profile)
}

export function usePermission() {
  const profile = useAuthStore((state) => state.profile)
  return (permission?: string | string[]) => {
    if (!permission) return true
    if (!profile) return false
    const list = Array.isArray(permission) ? permission : [permission]
    return list.some((code) => profile.permissions.includes(code))
  }
}
