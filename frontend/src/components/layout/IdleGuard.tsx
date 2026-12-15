import { Clock3, LogOut, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { BrandMark } from '@/components/common/brand'
import { InlineSpinner } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, errorHint } from '@/lib/api/client'
import { formatDuration } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'

/**
 * 空闲锁屏（UI-07）：达到空闲阈值后锁定并重新认证；会话绝对到期则退出登录。
 * 空闲时长默认 30 分钟（§3.5），有 system:config:read 时以服务端基线为准。
 */
export function IdleGuard() {
  const status = useAuthStore((state) => state.status)
  const profile = useAuthStore((state) => state.profile)
  const idleMinutes = useAuthStore((state) => state.idleMinutes)
  const lastActivityAt = useAuthStore((state) => state.lastActivityAt)
  const expiresAt = useAuthStore((state) => state.expiresAt)
  const touch = useAuthStore((state) => state.touch)
  const lock = useAuthStore((state) => state.lock)
  const signOut = useAuthStore((state) => state.signOut)
  const navigate = useNavigate()

  const [remaining, setRemaining] = useState(idleMinutes * 60_000)
  const [warned, setWarned] = useState(false)

  useEffect(() => {
    if (status !== 'authenticated') return
    const handleActivity = () => touch()
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart']
    events.forEach((event) => window.addEventListener(event, handleActivity, { passive: true }))
    return () => events.forEach((event) => window.removeEventListener(event, handleActivity))
  }, [status, touch])

  useEffect(() => {
    if (status !== 'authenticated') return
    const timer = window.setInterval(() => {
      const now = Date.now()
      if (expiresAt && now > new Date(expiresAt).getTime()) {
        void signOut({ silent: true }).then(() => navigate('/login?reason=expired', { replace: true }))
        return
      }
      const left = idleMinutes * 60_000 - (now - lastActivityAt)
      setRemaining(left)
      if (left <= 60_000 && left > 0) setWarned(true)
      if (left <= 0) {
        setWarned(false)
        lock()
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [status, idleMinutes, lastActivityAt, expiresAt, lock, signOut, navigate])

  if (status !== 'authenticated' || !profile) return null

  return (
    <Dialog open={warned} onOpenChange={(open) => !open && touch()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock3 className="size-4 text-warning" />
            会话即将锁定
          </DialogTitle>
          <DialogDescription>
            长时间未操作，将在 <span className="font-mono font-medium">{formatDuration(remaining)}</span>{' '}
            后锁定会话（空闲阈值 {idleMinutes} 分钟）。锁定后需重新输入口令。
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => lock()}>
            立即锁定
          </Button>
          <Button size="sm" onClick={() => touch()}>
            继续会话
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function LockScreen() {
  const status = useAuthStore((state) => state.status)
  const profile = useAuthStore((state) => state.profile)
  const signIn = useAuthStore((state) => state.signIn)
  const signOut = useAuthStore((state) => state.signOut)
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  if (status !== 'locked' || !profile) return null

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!password) {
      setError('请输入登录口令')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await signIn(profile.username, password)
      setPassword('')
    } catch (cause) {
      if (cause instanceof ApiError) {
        setError([cause.message, errorHint(cause)].filter(Boolean).join(' · '))
      } else {
        setError('解锁失败，请重试')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/80 backdrop-blur-md">
      <div className="w-full max-w-sm animate-pop rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <BrandMark size="lg" />
          <div>
            <div className="text-sm font-semibold">会话已锁定</div>
            <div className="text-xs text-muted-foreground">
              {profile.displayName} · {profile.username}
            </div>
          </div>
        </div>
        <form onSubmit={submit} className="mt-5 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="lock-password">重新输入登录口令</Label>
            <Input
              id="lock-password"
              type="password"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(error)}
            />
            {error && <div className="text-xs text-destructive">{error}</div>}
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <InlineSpinner /> : <LockKeyhole className="size-4" />}
            解锁并继续
          </Button>
        </form>
        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <ShieldCheck className="size-3" /> 锁屏后需重新认证
          </span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-[11px]"
            onClick={() => {
              void signOut().then(() => navigate('/login', { replace: true }))
            }}
          >
            <LogOut className="size-3" /> 退出登录
          </Button>
        </div>
      </div>
    </div>
  )
}
