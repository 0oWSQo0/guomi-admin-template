import { useMemo } from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { Schema, SchemaFormApi } from './schema'

/** 由页面持有 form 状态，本组件只负责渲染与无障碍错误提示 */
export function SchemaForm({
  schema,
  form,
  disabled,
  idPrefix = 'schema',
  className,
}: {
  schema: Schema
  form: SchemaFormApi
  disabled?: boolean
  idPrefix?: string
  className?: string
}) {
  const columns = schema.columns ?? 1
  const visibleFields = useMemo(
    () => schema.fields.filter((field) => !field.visible || field.visible(form.values)),
    [schema.fields, form.values],
  )

  return (
    <div className={cn(columns === 2 ? 'grid grid-cols-2 gap-3' : 'space-y-3', className)}>
      {visibleFields.map((field) => {
        const id = `${idPrefix}-${field.name}`
        const error = form.errors[field.name]
        const value = form.values[field.name]
        const describedBy = error ? `${id}-error` : field.description ? `${id}-hint` : undefined

        return (
          <div
            key={field.name}
            className={cn('space-y-1.5', columns === 2 && field.span === 2 && 'col-span-2')}
          >
            <Label htmlFor={id} className={cn('text-[11px] text-muted-foreground', field.type === 'switch' && 'sr-only')}>
              {field.label}
              {field.required && field.type !== 'switch' && <span className="ml-0.5 text-destructive">*</span>}
            </Label>

            {field.type === 'input' && (
              <Input
                id={id}
                value={String(value ?? '')}
                placeholder={field.placeholder}
                disabled={disabled || field.disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => form.setField(field.name, event.target.value)}
              />
            )}

            {field.type === 'textarea' && (
              <Textarea
                id={id}
                rows={3}
                value={String(value ?? '')}
                placeholder={field.placeholder}
                disabled={disabled || field.disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => form.setField(field.name, event.target.value)}
              />
            )}

            {field.type === 'number' && (
              <Input
                id={id}
                type="number"
                value={value === '' ? '' : Number(value)}
                min={field.min}
                max={field.max}
                placeholder={field.placeholder}
                disabled={disabled || field.disabled}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) =>
                  form.setField(field.name, event.target.value === '' ? '' : Number(event.target.value))
                }
              />
            )}

            {field.type === 'select' && (
              <Select
                value={String(value ?? '')}
                disabled={disabled || field.disabled}
                onValueChange={(next) => form.setField(field.name, next)}
              >
                <SelectTrigger
                  id={id}
                  className="w-full"
                  aria-label={field.label}
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy}
                >
                  <SelectValue placeholder={field.placeholder ?? '请选择'} />
                </SelectTrigger>
                <SelectContent>
                  {(field.options ?? []).map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {field.type === 'switch' && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-medium">{field.label}</div>
                  {field.description && (
                    <div id={`${id}-hint`} className="text-[11px] text-muted-foreground">
                      {field.description}
                    </div>
                  )}
                </div>
                <Switch
                  id={id}
                  checked={value === true}
                  disabled={disabled || field.disabled}
                  aria-label={field.label}
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy}
                  onCheckedChange={(checked) => form.setField(field.name, checked)}
                />
              </div>
            )}

            {field.description && field.type !== 'switch' && !error && (
              <div id={`${id}-hint`} className="text-[11px] text-muted-foreground">
                {field.description}
              </div>
            )}
            {error && (
              <div id={`${id}-error`} role="alert" className="text-[11px] text-destructive">
                {error}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
