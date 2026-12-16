import { describe, expect, it } from 'vitest'

import { deleteSavedView, listSavedViews, listSavedViewsForPage, saveSavedView } from './saved-views'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

const view = {
  pageKey: '/system/import-export#exports',
  pageTitle: '导出审批',
  path: '/system/import-export',
  state: { status: 'pending', page: 1, pageSize: 20 },
}

describe('个人视图存储', () => {
  it('保存后可按用户与页面读取', () => {
    const storage = memoryStorage()
    saveSavedView('alice', { ...view, name: '待我审批' }, storage)
    expect(listSavedViews('alice', storage)).toHaveLength(1)
    expect(listSavedViewsForPage('alice', view.pageKey, storage)[0].state.status).toBe('pending')
    expect(listSavedViews('bob', storage)).toHaveLength(0)
  })

  it('同一页面同名视图覆盖而不是追加', () => {
    const storage = memoryStorage()
    saveSavedView('alice', { ...view, name: '默认' }, storage)
    saveSavedView('alice', { ...view, name: '默认', state: { status: 'approved' } }, storage)
    const views = listSavedViews('alice', storage)
    expect(views).toHaveLength(1)
    expect(views[0].state.status).toBe('approved')
  })

  it('删除只影响目标视图', () => {
    const storage = memoryStorage()
    const first = saveSavedView('alice', { ...view, name: 'A' }, storage)
    saveSavedView('alice', { ...view, name: 'B' }, storage)
    deleteSavedView('alice', first.id, storage)
    expect(listSavedViews('alice', storage).map((item) => item.name)).toEqual(['B'])
  })
})
