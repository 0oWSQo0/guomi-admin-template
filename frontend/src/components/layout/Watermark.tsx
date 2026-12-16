import { useEffect, useRef, useState } from 'react'

import { useAuthStore } from '@/stores/auth'
import { useLayoutStore } from '@/stores/layout'
import { watermarkFields } from '@/lib/watermark'

/**
 * 明水印（UI-07 / P-01）：由 GET /api/v1/watermark/effective 下发的
 * enforced 决定是否显示，前端不提供关闭开关（userCanDisable=false）。
 * 删除或隐藏水印 DOM 后由 MutationObserver 与 1 秒兜底定时器恢复。
 */
export function Watermark() {
  const watermark = useLayoutStore((state) => state.watermark)
  const profile = useAuthStore((state) => state.profile)
  const [now, setNow] = useState(() => new Date())
  const hostRef = useRef<HTMLDivElement>(null)

  const visible = Boolean(profile) && Boolean(watermark?.enforced)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !visible) return
    const restore = () => {
      if (!document.body.contains(host)) {
        document.body.appendChild(host)
      }
      const style = window.getComputedStyle(host)
      if (style.display === 'none') host.style.display = 'block'
      if (style.visibility === 'hidden') host.style.visibility = 'visible'
      if (Number(style.opacity) === 0) host.style.opacity = String(watermark?.opacity ? watermark.opacity / 100 : 0.12)
    }
    const observer = new MutationObserver(restore)
    observer.observe(document.body, { childList: true })
    const timer = window.setInterval(restore, 1000)
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      host.remove()
    }
  }, [visible, watermark?.opacity])

  if (!visible || !profile || !watermark) return null

  const text = watermarkFields(watermark.fields, profile, now)
  if (!text) return null

  return (
    <div
      ref={hostRef}
      data-gm-watermark="true"
      aria-hidden
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      style={{ opacity: watermark.opacity > 0 ? watermark.opacity / 100 : 0.12 }}
    >
      <div className="grid h-full w-full grid-cols-3 grid-rows-6 place-items-center">
        {Array.from({ length: 18 }).map((_, index) => (
          <span
            key={index}
            className="text-[12px] whitespace-nowrap text-foreground"
            style={{ transform: `rotate(${watermark.rotate}deg)` }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
