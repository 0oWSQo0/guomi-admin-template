import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuthStore } from '@/stores/auth'
import { useLayoutConfig, useLayoutStore } from '@/stores/layout'
import { isWatermarkForced, watermarkFields } from '@/lib/watermark'

/**
 * 明水印（UI-07 / P-01）：敏感页面强制显示，用户不可关闭。
 * 删除或隐藏水印 DOM 后由 MutationObserver 与 500ms 兜底在 1 秒内恢复。
 */
export function Watermark() {
  const config = useLayoutConfig()
  const policy = useLayoutStore((state) => state.watermarkPolicy)
  const profile = useAuthStore((state) => state.profile)
  const { pathname } = useLocation()
  const [now, setNow] = useState(() => new Date())
  const hostRef = useRef<HTMLDivElement>(null)

  const forced = isWatermarkForced(policy, pathname)
  const visible = Boolean(profile) && (forced || config.watermark.enabled)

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
      if (Number(style.opacity) === 0) host.style.opacity = 'var(--watermark-opacity, 0.055)'
    }
    const observer = new MutationObserver(restore)
    observer.observe(document.body, { childList: true })
    const timer = window.setInterval(restore, 500)
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      host.remove()
    }
  }, [visible])

  if (!visible || !profile) return null

  const fields = forced && policy ? policy.fields : config.watermark.fields
  const text = watermarkFields(fields, profile, now)
  if (!text) return null

  return (
    <div
      ref={hostRef}
      data-gm-watermark="true"
      aria-hidden
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      style={{ opacity: 'var(--watermark-opacity, 0.055)' }}
    >
      <div className="grid h-full w-full grid-cols-3 grid-rows-6 place-items-center">
        {Array.from({ length: 18 }).map((_, index) => (
          <span key={index} className="rotate-[-22deg] text-[12px] whitespace-nowrap text-foreground">
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
