import { describe, expect, it } from 'vitest'

import { SYSTEM_DEFAULT, fromServerLayout, mergeLayout, toServerLayout } from './layout'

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

describe('服务端布局引导映射', () => {
  it('把 /layout/bootstrap 片段映射为前端配置', () => {
    const config = fromServerLayout({
      layout: 'top',
      sidebar: { width: 280, collapsed: true, theme: 'light' },
      tabs: { enabled: false, max: 8, persist: false },
      density: 'compact',
      radius: 12,
      motion: 'full',
      watermark: { enabled: true, fields: ['name', 'ip'] },
    })
    expect(config.layout).toBe('top')
    expect(config.sidebarWidth).toBe(280)
    expect(config.sidebarCollapsed).toBe(true)
    expect(config.tabs).toEqual({ enabled: false, max: 8, persist: false })
    expect(config.density).toBe('compact')
    expect(config.watermark.fields).toEqual(['name', 'ip'])
  })

  it('服务端即使下发关闭水印也强制开启（P-01）', () => {
    const config = fromServerLayout({ watermark: { enabled: false } })
    expect(config.watermark.enabled).toBe(true)
  })

  it('纯前端字段不写入服务端偏好', () => {
    const patch = toServerLayout({ layout: 'mix', theme: 'dark', fixedHeader: false, watermark: { fields: ['name'] } })
    expect(patch.layout).toBe('mix')
    expect(patch.watermark).toEqual({ enabled: true, fields: ['name'] })
    expect('theme' in patch).toBe(false)
    expect('fixedHeader' in patch).toBe(false)
  })
})
