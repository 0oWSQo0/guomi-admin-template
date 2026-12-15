import React, { createContext, useCallback, useContext, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check } from 'lucide-react'

type Toast = { id: number; text: string }
const ToastCtx = createContext<(text: string) => void>(() => {})

/** Toast 的进出场属复杂动效，交给 Motion；样式仍走项目令牌 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev, { id, text }])
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 2400)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[130] flex -translate-x-1/2 flex-col items-center gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 480, damping: 34 }}
              className="flex items-center gap-2 rounded-[8px] border border-line bg-surface px-3 py-2 text-[12.5px] text-ink shadow-[var(--shadow-2)]"
            >
              <Check size={13} className="text-[color:var(--ok)]" />
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  return useContext(ToastCtx)
}
