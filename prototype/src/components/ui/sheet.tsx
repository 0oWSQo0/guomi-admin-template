import * as React from 'react'
import * as SheetPrimitive from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'motion/react'
import { XIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * shadcn/ui Sheet（官方源码结构，右侧抽屉）+ Motion 弹簧进入/退出。
 */
const SheetOpenCtx = React.createContext(false)

function Sheet({
  open,
  onOpenChange,
  children,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return (
    <SheetPrimitive.Root open={open} onOpenChange={onOpenChange} {...props}>
      <SheetOpenCtx.Provider value={!!open}>{children}</SheetOpenCtx.Provider>
    </SheetPrimitive.Root>
  )
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

const SIDE_CLASS: Record<'right' | 'left', string> = {
  right: 'inset-y-0 right-0 h-full border-l',
  left: 'inset-y-0 left-0 h-full border-r',
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
}: {
  className?: string
  children?: React.ReactNode
  side?: 'right' | 'left'
  showCloseButton?: boolean
}) {
  const open = React.useContext(SheetOpenCtx)
  return (
    <SheetPrimitive.Portal forceMount>
      <AnimatePresence>
        {open && (
          <motion.div
            data-slot="sheet-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-[100] bg-black/30 backdrop-blur-[1px]"
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {open && (
          <SheetPrimitive.Content asChild forceMount>
            <motion.div
              data-slot="sheet-content"
              initial={{ x: side === 'right' ? 28 : -28, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: side === 'right' ? 24 : -24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.7 }}
              className={cn(
                'fixed z-[101] flex w-full flex-col gap-0 border-border bg-surface shadow-[var(--shadow-2)] outline-none',
                SIDE_CLASS[side],
                className,
              )}
            >
              {children}
              {showCloseButton && (
                <SheetPrimitive.Close className="absolute right-3.5 top-4 rounded-[4px] p-0.5 text-muted opacity-70 transition-opacity hover:opacity-100 focus:outline-none">
                  <XIcon className="size-4" />
                  <span className="sr-only">关闭</span>
                </SheetPrimitive.Close>
              )}
            </motion.div>
          </SheetPrimitive.Content>
        )}
      </AnimatePresence>
    </SheetPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-1 border-b border-border px-4 py-3.5', className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn('mt-auto flex items-center justify-end gap-2 border-t border-border px-4 py-3', className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('text-[13.5px] font-semibold text-ink', className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-[11.5px] leading-5 text-muted', className)}
      {...props}
    />
  )
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription }
