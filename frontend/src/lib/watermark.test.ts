import { describe, expect, it } from 'vitest'

import type { WatermarkPolicy } from '@/lib/api/types'
import { isWatermarkForced, matchedWatermarkScope, watermarkFields } from './watermark'

const policy: WatermarkPolicy = {
  enabled: true,
  forced: true,
  fields: ['name', 'account', 'time'],
  exportFields: ['name', 'account', 'time', 'ip', 'traceId'],
  returnTraceId: true,
  scopes: [
    { id: 'audit', label: '审计', permission: 'audit:event:list', pathPrefix: '/audit', enabled: true },
    { id: 'export', label: '导出', permission: 'data:export:view', pathPrefix: '/data/export-approvals', enabled: false },
  ],
  updatedBy: 'secadmin',
  updatedAt: '2026-12-16T00:00:00Z',
}

describe('敏感页面水印范围', () => {
  it('命中已启用范围的子路径', () => {
    expect(matchedWatermarkScope(policy, '/audit/events')?.id).toBe('audit')
    expect(isWatermarkForced(policy, '/audit/events')).toBe(true)
  })

  it('范围关闭或路径不命中时不强制', () => {
    expect(isWatermarkForced(policy, '/data/export-approvals')).toBe(false)
    expect(isWatermarkForced(policy, '/dashboard')).toBe(false)
  })

  it('全局开关关闭时即使强制也不生效', () => {
    expect(isWatermarkForced({ ...policy, enabled: false }, '/audit/events')).toBe(false)
  })

  it('前缀不得误匹配同名前缀路径', () => {
    expect(isWatermarkForced(policy, '/auditx')).toBe(false)
  })
})

describe('水印字段拼接', () => {
  it('按字段顺序拼姓名、账号、时间', () => {
    const text = watermarkFields(['name', 'account', 'time'], { displayName: '张三', username: 'zhangsan' }, new Date('2026-12-16T08:00:00Z'))
    expect(text).toContain('张三')
    expect(text).toContain('zhangsan')
  })

  it('导出水印附加 IP 与 TraceId', () => {
    const text = watermarkFields(
      ['name', 'ip', 'traceId'],
      { displayName: '张三', username: 'zhangsan' },
      new Date(),
      { ip: '10.0.0.8', traceId: 'tr_test' },
    )
    expect(text).toContain('10.0.0.8')
    expect(text).toContain('tr_test')
  })
})
