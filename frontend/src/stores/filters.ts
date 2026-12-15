import { useCallback } from 'react'
import { create } from 'zustand'

/**
 * 页面筛选条件缓存（按路由路径）。
 * 布局切换只改变外壳，不卸载页面；本缓存额外保证页签切换后筛选不丢。
 */
type FilterState = {
  values: Record<string, Record<string, unknown>>
  set: (path: string, patch: Record<string, unknown>) => void
  get: (path: string) => Record<string, unknown>
  clear: (path: string) => void
}

const STORAGE_KEY = 'gm.filters.v1'

function readState(): Record<string, Record<string, unknown>> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, Record<string, unknown>>) : {}
  } catch {
    return {}
  }
}

function persist(values: Record<string, Record<string, unknown>>) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values))
  } catch {
    /* 忽略存储异常 */
  }
}

export const useFilterStore = create<FilterState>((set, get) => ({
  values: readState(),
  set: (path, patch) => {
    const values = { ...get().values, [path]: { ...(get().values[path] ?? {}), ...patch } }
    persist(values)
    set({ values })
  },
  get: (path) => get().values[path] ?? {},
  clear: (path) => {
    const values = { ...get().values, [path]: {} }
    persist(values)
    set({ values })
  },
}))

export function usePersistentFilters<T extends Record<string, unknown>>(path: string, initial: T) {
  const values = useFilterStore((state) => state.values[path])
  const setValues = useFilterStore((state) => state.set)

  const filters = { ...initial, ...(values ?? {}) } as T
  const setFilter = useCallback(
    (patch: Partial<T>) => {
      setValues(path, patch as Record<string, unknown>)
    },
    [path, setValues],
  )
  const resetFilters = useCallback(() => {
    useFilterStore.getState().clear(path)
  }, [path])

  return { filters, setFilter, resetFilters } as const
}
