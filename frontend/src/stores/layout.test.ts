import { describe, expect, it } from 'vitest'

import { SYSTEM_DEFAULT, mergeLayout } from './layout'

describe('布局配置三级合并', () => {
  it('无覆盖时返回系统默认', () => {
    const config = mergeLayout({}, {})
    expect(config.layout).toBe('side')
    expect(config.tabs).toEqual({ enabled: true, max: 12, persist: true })
    expect(config.watermark.enabled).toBe(true)
    expect(config.motion).toBe('standard')
  })

  it('用户偏好覆盖角色默认与系统默认', () => {
    const config = mergeLayout(
      { layout: 'dual' },
      { layout: 'top', density: 'compact' },
      { layout: 'mix' },
    )
    expect(config.layout).toBe('mix')
    expect(config.density).toBe('compact')
  })

  it('对象字段逐字段合并，不覆盖未声明字段', () => {
    const config = mergeLayout({ tabs: { max: 8 } as never })
    expect(config.tabs.max).toBe(8)
    expect(config.tabs.enabled).toBe(true)
    expect(config.tabs.persist).toBe(true)
    expect(config.watermark.fields).toEqual(['name', 'account', 'time'])
  })

  it('undefined 不覆盖已有值', () => {
    const config = mergeLayout({ layout: undefined, theme: 'dark' })
    expect(config.layout).toBe(SYSTEM_DEFAULT.layout)
    expect(config.theme).toBe('dark')
  })

  it('切换布局不影响页签与筛选相关配置', () => {
    const before = mergeLayout({ layout: 'side' })
    const after = mergeLayout({ layout: 'top' })
    expect(after.tabs).toEqual(before.tabs)
    expect(after.watermark).toEqual(before.watermark)
  })
})
