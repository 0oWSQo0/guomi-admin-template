import * as React from 'react'
import { cn } from '../../lib/utils'

/** shadcn/ui Skeleton（官方源码） */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn('animate-pulse rounded-[6px] bg-secondary', className)}
      {...props}
    />
  )
}

export { Skeleton }
