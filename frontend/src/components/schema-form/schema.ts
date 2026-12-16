import { useCallback, useState } from 'react'



/**
 * SYS-09 / BL-036：schema 驱动表单。
 * 新表单只描述字段与校验，不新增基座代码；渲染器覆盖 input / textarea / select / switch / number。
 */
export type SchemaValue = string | number | boolean
export type SchemaValues = Record<string, SchemaValue>

export type SchemaFieldOption = { value: string; label: string }

export type SchemaField = {
  name: string
  label: string
  type: 'input' | 'textarea' | 'select' | 'switch' | 'number'
  required?: boolean
  placeholder?: string
  description?: string
  options?: SchemaFieldOption[]
  minLength?: number
  maxLength?: number
  pattern?: { value: string; message: string }
  min?: number
  max?: number
  /** 占两列（默认单列），仅在两列表单下生效 */
  span?: 2
  disabled?: boolean
  /** 联动：返回 false 时隐藏且不校验 */
  visible?: (values: SchemaValues) => boolean
}

export type Schema = {
  fields: SchemaField[]
  columns?: 1 | 2
}

export type SchemaErrors = Record<string, string>

export function initialValues(schema: Schema, initial?: Partial<SchemaValues>): SchemaValues {
  const values: SchemaValues = {}
  for (const field of schema.fields) {
    const preset = initial?.[field.name]
    if (preset !== undefined) {
      values[field.name] = preset
      continue
    }
    if (field.type === 'switch') values[field.name] = false
    else if (field.type === 'number') values[field.name] = ''
    else values[field.name] = ''
  }
  return values
}

/** 纯函数校验，便于单测；返回空对象表示通过 */
export function validateSchema(schema: Schema, values: SchemaValues): SchemaErrors {
  const errors: SchemaErrors = {}
  for (const field of schema.fields) {
    if (field.visible && !field.visible(values)) continue
    const raw = values[field.name]

    if (field.type === 'switch') {
      if (field.required && raw !== true) errors[field.name] = `请开启${field.label}`
      continue
    }

    if (field.type === 'number') {
      if (raw === '' || raw === undefined) {
        if (field.required) errors[field.name] = `请填写${field.label}`
        continue
      }
      const value = Number(raw)
      if (!Number.isFinite(value)) {
        errors[field.name] = `${field.label}必须是数字`
        continue
      }
      if (field.min !== undefined && value < field.min) {
        errors[field.name] = `${field.label}不能小于 ${field.min}`
      } else if (field.max !== undefined && value > field.max) {
        errors[field.name] = `${field.label}不能大于 ${field.max}`
      }
      continue
    }

    const text = String(raw ?? '')
    if (text.trim() === '') {
      if (field.required) errors[field.name] = `请填写${field.label}`
      continue
    }
    if (field.minLength !== undefined && text.trim().length < field.minLength) {
      errors[field.name] = `${field.label}至少 ${field.minLength} 个字符`
      continue
    }
    if (field.maxLength !== undefined && text.length > field.maxLength) {
      errors[field.name] = `${field.label}最多 ${field.maxLength} 个字符`
      continue
    }
    if (field.pattern && !new RegExp(field.pattern.value).test(text)) {
      errors[field.name] = field.pattern.message
    }
  }
  return errors
}

export function useSchemaForm(schema: Schema, initial?: Partial<SchemaValues>) {
  const [values, setValues] = useState<SchemaValues>(() => initialValues(schema, initial))
  const [errors, setErrors] = useState<SchemaErrors>({})

  const setField = useCallback((name: string, value: SchemaValue) => {
    setValues((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }, [])

  const validate = useCallback(() => {
    const next = validateSchema(schema, values)
    setErrors(next)
    return Object.keys(next).length === 0
  }, [schema, values])

  const reset = useCallback(
    (next?: Partial<SchemaValues>) => {
      setValues(initialValues(schema, next))
      setErrors({})
    },
    [schema],
  )

  return { values, errors, setField, setErrors, validate, reset, setValues }
}

export type SchemaFormApi = ReturnType<typeof useSchemaForm>
