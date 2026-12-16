import { describe, expect, it } from 'vitest'

import { WATERMARK_FIELD_LABELS, watermarkFields } from './watermark'

describe('水印字段拼接', () => {
  it('按服务端字段顺序拼姓名、账号、时间', () => {
    const text = watermarkFields(
      ['name', 'account', 'time'],
      { displayName: '张三', username: 'zhangsan' },
      new Date('2026-12-16T08:00:00Z'),
    )
    expect(text).toContain('张三')
    expect(text).toContain('zhangsan')
    expect(text).toContain('2026-12-16')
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

  it('空值字段不产生分隔符噪声', () => {
    const text = watermarkFields(['name', 'ip'], { displayName: '张三', username: 'zhangsan' }, new Date())
    expect(text).toBe('张三')
  })

  it('字段标签覆盖后端允许的水印字段', () => {
    expect(Object.keys(WATERMARK_FIELD_LABELS).sort()).toEqual(
      ['account', 'dept', 'ip', 'name', 'time', 'traceId'].sort(),
    )
  })
})
