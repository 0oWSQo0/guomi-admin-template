import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import type { ComponentProps } from 'react'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

function Pagination({ className, ...props }: ComponentProps<'nav'>) {
  return (
    <nav
      data-slot="pagination"
      role="navigation"
      aria-label="分页"
      className={cn('flex items-center justify-end', className)}
      {...props}
    />
  )
}

function PaginationContent({ className, ...props }: ComponentProps<'ul'>) {
  return <ul data-slot="pagination-content" className={cn('flex items-center gap-1', className)} {...props} />
}

function PaginationItem({ ...props }: ComponentProps<'li'>) {
  return <li data-slot="pagination-item" {...props} />
}

type PaginationLinkProps = {
  isActive?: boolean
  size?: 'default' | 'sm'
} & ComponentProps<'button'>

function PaginationLink({ className, isActive, size = 'sm', ...props }: PaginationLinkProps) {
  return (
    <button
      data-slot="pagination-link"
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        buttonVariants({ variant: isActive ? 'default' : 'ghost', size }),
        'min-w-8 px-2 tabular',
        className,
      )}
      {...props}
    />
  )
}

function PaginationPrevious({ className, ...props }: ComponentProps<'button'>) {
  return (
    <PaginationLink
      aria-label="上一页"
      className={cn('gap-1 pr-2.5 pl-2', className)}
      {...props}
    >
      <ChevronLeft className="size-3.5" />
      <span>上一页</span>
    </PaginationLink>
  )
}

function PaginationNext({ className, ...props }: ComponentProps<'button'>) {
  return (
    <PaginationLink aria-label="下一页" className={cn('gap-1 pr-2 pl-2.5', className)} {...props}>
      <span>下一页</span>
      <ChevronRight className="size-3.5" />
    </PaginationLink>
  )
}

function PaginationEllipsis({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="pagination-ellipsis"
      aria-hidden="true"
      className={cn('flex size-8 items-center justify-center text-muted-foreground', className)}
      {...props}
    >
      <MoreHorizontal className="size-3.5" />
      <span className="sr-only">更多页</span>
    </span>
  )
}

export {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
}
