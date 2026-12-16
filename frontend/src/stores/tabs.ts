import { create } from 'zustand'

import { isKnownPath } from '@/app/navigation'

export type WorkspaceTab = {
  path: string
  label: string
  closable: boolean
}

const STORAGE_KEY = 'gm.tabs.v1'

function readTabs(): WorkspaceTab[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const tabs = JSON.parse(raw) as WorkspaceTab[]
    return tabs.filter((tab) => isKnownPath(tab.path))
  } catch {
    return []
  }
}

type TabState = {
  tabs: WorkspaceTab[]
  open: (tab: WorkspaceTab, options?: { max?: number; persist?: boolean }) => void
  close: (path: string) => void
  closeOthers: (path: string) => void
  closeAll: () => void
  rename: (path: string, label: string) => void
  reset: () => void
}

export const useTabStore = create<TabState>((set, get) => ({
  tabs: readTabs(),
  open: (tab, options) => {
    const max = options?.max ?? 12
    const persist = options?.persist ?? true
    const existing = get().tabs
    let next: WorkspaceTab[]
    if (existing.some((item) => item.path === tab.path)) {
      next = existing.map((item) => (item.path === tab.path ? { ...item, label: tab.label } : item))
    } else {
      next = [...existing, tab]
      if (next.length > max) {
        const removableIndex = next.findIndex((item) => item.closable && item.path !== tab.path)
        if (removableIndex >= 0) next.splice(removableIndex, 1)
      }
    }
    if (persist) {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* 忽略存储异常 */
      }
    }
    set({ tabs: next })
  },
  close: (path) => {
    const next = get().tabs.filter((item) => item.path !== path)
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 忽略存储异常 */
    }
    set({ tabs: next })
  },
  closeOthers: (path) => {
    const next = get().tabs.filter((item) => item.path === path || !item.closable)
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 忽略存储异常 */
    }
    set({ tabs: next })
  },
  closeAll: () => {
    const next = get().tabs.filter((item) => !item.closable)
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 忽略存储异常 */
    }
    set({ tabs: next })
  },
  rename: (path, label) => {
    const next = get().tabs.map((item) => (item.path === path ? { ...item, label } : item))
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 忽略存储异常 */
    }
    set({ tabs: next })
  },
  reset: () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略存储异常 */
    }
    set({ tabs: [] })
  },
}))
