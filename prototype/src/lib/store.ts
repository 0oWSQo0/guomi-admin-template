import { useSyncExternalStore } from 'react'

/**
 * 极简本地 store：模块级状态 + localStorage 持久化 + useSyncExternalStore。
 * 原型用它在内存里模拟「服务端已保存」的权限、审计与菜单配置，
 * 让「保存后立即影响界面 / 写审计」可被评审直接验证。
 */
export function createLocalStore<T>(key: string, seed: T) {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key)
      if (raw) return JSON.parse(raw) as T
    } catch {
      /* 忽略损坏缓存 */
    }
    return seed
  }

  let current = read()
  const listeners = new Set<() => void>()

  const emit = () => listeners.forEach((l) => l())

  return {
    key,
    get: () => current,
    set(next: T | ((prev: T) => T)) {
      current = typeof next === 'function' ? (next as (prev: T) => T)(current) : next
      try {
        localStorage.setItem(key, JSON.stringify(current))
      } catch {
        /* 容量不足时只保留内存态 */
      }
      emit()
    },
    reset() {
      current = seed
      try {
        localStorage.removeItem(key)
      } catch {
        /* ignore */
      }
      emit()
    },
    subscribe(l: () => void) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

export function useStore<T>(store: { get: () => T; subscribe: (l: () => void) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
