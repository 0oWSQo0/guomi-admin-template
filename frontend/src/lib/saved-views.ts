/**
 * SYS-08 / BL-035：个人视图保存。
 * 当前后端无视图接口，视图按「用户 + 页面」保存在本地；契约稳定后可平移到
 * GET/PUT /users/{id}/views，调用方无需改页面代码。
 */
export type SavedViewState = Record<string, string | number>

export type SavedView = {
  id: string
  name: string
  pageKey: string
  pageTitle: string
  path: string
  state: SavedViewState
  createdAt: string
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const STORAGE_KEY = 'gm.views.v1'

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

type ViewBook = Record<string, SavedView[]>

function readBook(storage: StorageLike | null): ViewBook {
  if (!storage) return {}
  try {
    const raw = storage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ViewBook) : {}
  } catch {
    return {}
  }
}

function writeBook(storage: StorageLike | null, book: ViewBook) {
  if (!storage) return
  storage.setItem(STORAGE_KEY, JSON.stringify(book))
}

export function listSavedViews(username: string, storage: StorageLike | null = defaultStorage()): SavedView[] {
  return readBook(storage)[username] ?? []
}

export function listSavedViewsForPage(
  username: string,
  pageKey: string,
  storage: StorageLike | null = defaultStorage(),
): SavedView[] {
  return listSavedViews(username, storage).filter((view) => view.pageKey === pageKey)
}

export function saveSavedView(
  username: string,
  input: Omit<SavedView, 'id' | 'createdAt'>,
  storage: StorageLike | null = defaultStorage(),
): SavedView {
  const book = readBook(storage)
  const existing = book[username] ?? []
  const view: SavedView = {
    ...input,
    // 同一页面同名视图覆盖，避免重复堆积
    id: `${input.pageKey}:${input.name}`,
    createdAt: new Date().toISOString(),
  }
  const next = existing.filter((item) => !(item.pageKey === view.pageKey && item.name === view.name))
  book[username] = [view, ...next].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  writeBook(storage, book)
  return view
}

export function deleteSavedView(
  username: string,
  id: string,
  storage: StorageLike | null = defaultStorage(),
) {
  const book = readBook(storage)
  book[username] = (book[username] ?? []).filter((view) => view.id !== id)
  writeBook(storage, book)
}
