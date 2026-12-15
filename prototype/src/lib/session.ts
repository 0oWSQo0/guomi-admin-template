import { useEffect, useRef, useState } from 'react'

export type Session = { name: string; displayName: string; role: string; loginAt: number }

const KEY = 'atm.session.v1'

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function signIn(name: string): Session {
  const s: Session = {
    name,
    displayName: name === 'auditor' ? '审计员（演示）' : '安全管理员（演示）',
    role: name === 'auditor' ? '审计员' : '安全管理员',
    loginAt: Date.now(),
  }
  localStorage.setItem(KEY, JSON.stringify(s))
  return s
}

export function signOut() {
  localStorage.removeItem(KEY)
}

/** 空闲锁定：AUTH-04 会话空闲 30 分钟（UI-07 锁屏） */
export function useIdle(minutes: number, active: boolean, onTimeout: () => void) {
  const last = useRef(Date.now())
  const fired = useRef(false)
  const [remaining, setRemaining] = useState(minutes * 60_000)

  useEffect(() => {
    if (!active) return
    const bump = () => {
      last.current = Date.now()
      fired.current = false
    }
    const events = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll']
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const timer = window.setInterval(() => {
      const passed = Date.now() - last.current
      const left = minutes * 60_000 - passed
      if (left <= 90_000) setRemaining(Math.max(0, left))
      if (passed >= minutes * 60_000 && !fired.current) {
        fired.current = true
        onTimeout()
      }
    }, 1000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump))
      window.clearInterval(timer)
    }
  }, [minutes, active, onTimeout])

  return { remaining }
}

export function formatDuration(ms: number) {
  const total = Math.ceil(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
