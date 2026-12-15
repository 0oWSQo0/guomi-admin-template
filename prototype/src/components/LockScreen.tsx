import { useState } from 'react'
import { Lock } from 'lucide-react'
import { Button, Card, Input } from './ui'
import type { Session } from '../lib/session'

export function LockScreen({
  session,
  onUnlock,
  onSwitch,
}: {
  session: Session | null
  onUnlock: () => void
  onSwitch: () => void
}) {
  const [pwd, setPwd] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pwd.length < 8) {
      setErr('请重新输入口令解锁（长度与登录一致，≥8 位）')
      return
    }
    setErr(null)
    setPwd('')
    onUnlock()
  }

  return (
    <div className="relative grid h-screen place-items-center overflow-hidden bg-[#0d1a33] p-6">
      <div className="grid-bg absolute inset-0 opacity-[0.10]" />
      <Card className="relative w-[360px] p-6">
        <div className="flex items-center gap-2">
          <div className="grid size-8 place-items-center rounded-full bg-brandweak text-brand">
            <Lock size={15} />
          </div>
          <div>
            <div className="text-[14px] font-semibold text-ink">会话已锁定</div>
            <div className="text-[11px] text-muted">
              {session?.displayName} · 空闲 30 分钟自动锁定（AUTH-04 / UI-07）
            </div>
          </div>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-2.5">
          <Input
            type="password"
            autoFocus
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            placeholder="输入口令解锁"
          />
          {err && <div className="text-[11.5px] text-[color:var(--danger)]">{err}</div>}
          <Button type="submit" className="h-9 w-full">
            解锁
          </Button>
        </form>

        <div className="mt-3 flex items-center justify-between text-[11.5px]">
          <span className="text-muted2">锁屏后需重新认证</span>
          <button onClick={onSwitch} className="text-brand hover:underline">
            切换账号
          </button>
        </div>
      </Card>
    </div>
  )
}
