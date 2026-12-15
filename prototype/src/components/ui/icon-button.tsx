import * as React from 'react'
import { cn } from '../../lib/utils'
import { Button } from './button'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

/** 图标按钮 = shadcn Button(ghost/icon) + shadcn Tooltip，不新增视觉实现 */
export function IconButton({
  label,
  className,
  side = 'bottom',
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; side?: 'top' | 'bottom' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className={cn('text-muted hover:text-ink', className)}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}
