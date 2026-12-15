import * as React from 'react'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { cn } from '../../lib/utils'

/**
 * 分段控件 = shadcn Tabs 源码（Radix Tabs）的紧凑变体。
 * 仅用 Tabs 的受控 value/onValueChange，不渲染内容面板；样式按后台密度收紧。
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  size = 'md',
  disabled,
  className,
  ariaLabel,
}: {
  options: { value: T; label: React.ReactNode }[]
  value: T
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  return (
    <TabsPrimitive.Root
      value={String(value)}
      onValueChange={(v) => onChange((typeof value === 'number' ? Number(v) : v) as T)}
      className={cn('inline-block', className)}
    >
      <TabsPrimitive.List
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center gap-0.5 rounded-[8px] border border-border bg-secondary p-0.5',
          disabled && 'pointer-events-none opacity-45',
        )}
      >
        {options.map((o) => (
          <TabsPrimitive.Trigger
            key={String(o.value)}
            value={String(o.value)}
            disabled={disabled}
            className={cn(
              'inline-flex items-center justify-center rounded-[6px] px-2.5 text-muted transition-colors outline-none',
              'hover:text-ink focus-visible:ring-2 focus-visible:ring-ring/40',
              'data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-1)]',
              size === 'sm' ? 'h-6 text-[12px]' : 'h-7 text-[12.5px]',
            )}
          >
            {o.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  )
}
