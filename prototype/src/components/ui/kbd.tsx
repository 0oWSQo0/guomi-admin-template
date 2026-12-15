import * as React from 'react'
import { cn } from '../../lib/utils'

/** shadcn/ui Kbd（官方源码） */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-5 w-fit min-w-5 select-none items-center justify-center gap-1 rounded-[4px] border border-border bg-secondary px-1 font-mono text-[10.5px] font-medium text-muted',
        className,
      )}
      {...props}
    />
  )
}

export { Kbd }
