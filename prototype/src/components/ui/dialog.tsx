import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'motion/react'
import { XIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * shadcn/ui Dialog（官方源码结构）+ Motion 动效层。
 * 复杂动效（遮罩淡入、弹层缩放进出场）交给 Motion；静态样式仍是 shadcn 的源码样式。
 */
const DialogOpenCtx = React.createContext(false)

function Dialog({
  open,
  onOpenChange,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} {...props}>
      <DialogOpenCtx.Provider value={!!open}>{children}</DialogOpenCtx.Provider>
    </DialogPrimitive.Root>
  )
}

function DialogTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal(props: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({ className }: { className?: string }) {
  const open = React.useContext(DialogOpenCtx)
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-slot="dialog-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className={cn('fixed inset-0 z-[100] bg-black/30 backdrop-blur-[1px]', className)}
        />
      )}
    </AnimatePresence>
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
}: {
  className?: string
  children?: React.ReactNode
  showCloseButton?: boolean
}) {
  const open = React.useContext(DialogOpenCtx)
  return (
    <DialogPortal forceMount>
      <DialogOverlay />
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Content asChild forceMount>
            <motion.div
              data-slot="dialog-content"
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'fixed left-1/2 top-1/2 z-[101] flex w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-[var(--radius)] border border-border bg-surface p-0 shadow-[var(--shadow-2)] outline-none sm:max-w-[520px]',
                className,
              )}
            >
              {children}
              {showCloseButton && (
                <DialogPrimitive.Close className="absolute right-3.5 top-3.5 rounded-[4px] p-0.5 text-muted opacity-70 transition-opacity hover:opacity-100 focus:outline-none">
                  <XIcon className="size-4" />
                  <span className="sr-only">关闭</span>
                </DialogPrimitive.Close>
              )}
            </motion.div>
          </DialogPrimitive.Content>
        )}
      </AnimatePresence>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-1 border-b border-border px-4 py-3', className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex items-center justify-end gap-2 border-t border-border px-4 py-3', className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('text-[13.5px] font-semibold leading-none text-ink', className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-[11.5px] leading-5 text-muted', className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
