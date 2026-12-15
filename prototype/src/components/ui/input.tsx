import * as React from 'react'
import { cn } from '../../lib/utils'

/** shadcn/ui Input（官方源码） */
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-[34px] w-full min-w-0 rounded-[8px] border border-input bg-background px-2.5 py-1 text-[13px] text-foreground shadow-xs transition-colors outline-none',
        'placeholder:text-muted-2 selection:bg-primary selection:text-primary-foreground',
        'file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-[12.5px] file:font-medium',
        'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-secondary disabled:opacity-70',
        'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
