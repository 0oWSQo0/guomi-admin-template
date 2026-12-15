import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

import { useLayoutStore } from '@/stores/layout'
import { cn } from '@/lib/utils'

/** 统一读取动效开关：关闭或系统降级时返回 false，组件退化为静态呈现。 */
export function useMotionEnabled() {
  const level = useLayoutStore((state) => state.config.motion)
  const reduced = useReducedMotion()
  return level !== 'off' && !reduced
}

export function Reveal({
  children,
  delay = 0,
  y = 16,
  className,
  style,
}: {
  children: ReactNode
  delay?: number
  y?: number
  className?: string
  style?: CSSProperties
}) {
  const enabled = useMotionEnabled()
  if (!enabled) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    )
  }
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.52, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  )
}

/**
 * 指针跟随高光（React Bits SpotlightCard 的等价实现）。
 * 用 Motion 弹簧平滑光圈位置，颜色全部取自主题令牌。
 */
export function SpotlightCard({
  children,
  className,
  radius = 280,
}: {
  children: ReactNode
  className?: string
  radius?: number
}) {
  const enabled = useMotionEnabled()
  const x = useMotionValue(-9999)
  const y = useMotionValue(-9999)
  const sx = useSpring(x, { stiffness: 220, damping: 26, mass: 0.4 })
  const sy = useSpring(y, { stiffness: 220, damping: 26, mass: 0.4 })
  const background = useMotionTemplate`radial-gradient(${radius}px circle at ${sx}px ${sy}px, color-mix(in oklch, var(--primary) 20%, transparent), transparent 72%)`

  return (
    <div
      className={cn('group/spot relative overflow-hidden', className)}
      onPointerMove={(event) => {
        if (!enabled) return
        const rect = event.currentTarget.getBoundingClientRect()
        x.set(event.clientX - rect.left)
        y.set(event.clientY - rect.top)
      }}
      onPointerLeave={() => {
        x.set(-9999)
        y.set(-9999)
      }}
    >
      {enabled && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 ease-[var(--ease-standard)] group-hover/spot:opacity-100"
          style={{ background }}
        />
      )}
      {children}
    </div>
  )
}

/** 数字滚动（Dashboard 统计），关闭动效后直接显示终值。 */
export function CountUp({
  value,
  duration = 1.1,
  className,
}: {
  value: number
  duration?: number
  className?: string
}) {
  const enabled = useMotionEnabled()
  const raw = useMotionValue(enabled ? 0 : value)
  const text = useTransform(raw, (latest) => Math.round(latest).toLocaleString('zh-CN'))

  useEffect(() => {
    if (!enabled) {
      raw.set(value)
      return
    }
    const controls = animate(raw, value, { duration, ease: [0.16, 1, 0.3, 1] })
    return () => controls.stop()
  }, [value, enabled, duration, raw])

  return <motion.span className={cn('tabular', className)}>{text}</motion.span>
}

/** 列表错峰入场：包裹一组行/卡片，逐个延迟。 */
export function StaggerGroup({
  children,
  className,
  step = 0.045,
}: {
  children: ReactNode
  className?: string
  step?: number
}) {
  const enabled = useMotionEnabled()
  const container = useRef<HTMLDivElement>(null)
  if (!enabled) return <div className={className}>{children}</div>
  return (
    <motion.div
      ref={container}
      className={className}
      initial="hidden"
      animate="visible"
      variants={{ visible: { transition: { staggerChildren: step, delayChildren: 0.04 } } }}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  const enabled = useMotionEnabled()
  if (!enabled) return <div className={className}>{children}</div>
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 18, scale: 0.99 },
        visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
      }}
    >
      {children}
    </motion.div>
  )
}
