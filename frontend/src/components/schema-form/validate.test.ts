import { describe, expect, it } from 'vitest'

import { initialValues, validateSchema, type Schema } from './index'

const schema: Schema = {
  columns: 2,
  fields: [
    { name: 'code', label: '编码', type: 'input', required: true, minLength: 3, maxLength: 8 },
    {
      name: 'name',
      label: '名称',
      type: 'input',
      required: true,
      pattern: { value: '^[a-z]+$', message: '仅小写字母' },
    },
    { name: 'desc', label: '说明', type: 'textarea', maxLength: 10 },
    {
      name: 'category',
      label: '分类',
      type: 'select',
      required: true,
      options: [{ value: 'business', label: '业务' }],
    },
    { name: 'enabled', label: '启用', type: 'switch' },
    { name: 'agree', label: '确认', type: 'switch', required: true },
    { name: 'sort', label: '排序', type: 'number', min: 0, max: 99 },
    {
      name: 'extra',
      label: '扩展',
      type: 'input',
      required: true,
      visible: (values) => values.category === 'business',
    },
  ],
}

describe('schema 驱动表单校验', () => {
  it('为字段生成初始值（switch=false、number 为空）', () => {
    const values = initialValues(schema, { code: 'abc' })
    expect(values.code).toBe('abc')
    expect(values.enabled).toBe(false)
    expect(values.sort).toBe('')
  })

  it('必填、长度、正则与数字范围都会给出错误', () => {
    const errors = validateSchema(schema, {
      code: 'ab',
      name: 'ABC',
      desc: '这段说明明显超过十个字符',
      category: '',
      enabled: false,
      agree: false,
      sort: 120,
      extra: '',
    })
    expect(errors.code).toContain('至少')
    expect(errors.name).toBe('仅小写字母')
    expect(errors.desc).toContain('最多')
    expect(errors.category).toContain('请填写')
    expect(errors.agree).toContain('请开启')
    expect(errors.sort).toContain('不能大于')
  })

  it('校验通过时返回空对象', () => {
    const errors = validateSchema(schema, {
      code: 'abc',
      name: 'valid',
      desc: '',
      category: 'system',
      enabled: true,
      agree: true,
      sort: 10,
      extra: '',
    })
    expect(errors).toEqual({})
  })

  it('visible 返回 false 的字段不参与校验，显示后恢复校验', () => {
    const base = {
      code: 'abc',
      name: 'valid',
      desc: '',
      enabled: true,
      agree: true,
      sort: 10,
      extra: '',
    }
    expect(validateSchema(schema, { ...base, category: 'system' }).extra).toBeUndefined()
    expect(validateSchema(schema, { ...base, category: 'business' }).extra).toContain('请填写')
  })
})
