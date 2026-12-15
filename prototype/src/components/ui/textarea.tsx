import * as React from 'react'
import { cn } from '../../lib/utils'

/** shadcn/ui Textarea（官方源码） */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-16 w-full rounded-[8px] border border-input bg-background px-2.5 py-2 text-[13px] text-foreground shadow-xs transition-colors outline-none',
        'placeholder:text-muted-2 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35',
        'disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
