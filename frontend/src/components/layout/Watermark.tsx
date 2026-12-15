import { useEffect, useState } from 'react'

import { useLayoutConfig } from '@/stores/layout'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/lib/utils'

/**
 * 明水印（UI-07 / §5.6.1）：字段与开关由布局配置下发，默认姓名 + 账号 + 时间。
 * 仅覆盖业务内容层，不拦截交互。
 */
export function Watermark() {
  const config = useLayoutConfig()
  const profile = useAuthStore((state) => state.profile)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  if (!config.watermark.enabled || !profile) return null

  const parts: string[] = []
  const fields = config.watermark.fields
  if (fields.includes('name')) parts.push(profile.displayName)
  if (fields.includes('account')) parts.push(profile.username)
  if (fields.includes('time')) parts.push(formatDateTime(now.toISOString()))
  const text = parts.join(' · ') || profile.username

  return (
    <div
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
