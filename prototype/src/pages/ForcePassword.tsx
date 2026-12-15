import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck, XCircle } from 'lucide-react'
import { Badge, Button, Card, CardContent, Input, Label, Segmented } from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'

type Reason = '首次登录' | '管理员重置' | '口令过期'

const REASON_DESC: Record<Reason, string> = {
  首次登录: '首次登录或安装完成后必须先修改初始口令（AUTH-06）。',
  管理员重置: '管理员已重置你的口令，临时口令仅可使用一次。',
  口令过期: '口令已超过 90 天有效期，到期强制修改（AUTH-02 / §3.5）。',
}

export function ForcePasswordPage({ go }: { go: (p: string) => void }) {
  const toast = useToast()
  const [reason, setReason] = useState<Reason>('首次登录')
  const [pwd, setPwd] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const checks = useMemo(() => {
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pwd)).length
    const weak = ['12345678', 'Admin@123', 'Password1', 'admin123', 'Pass@1234'].includes(pwd)
    return [
      { label: '长度 ≥ 8 位', ok: pwd.length >= 8 },
      { label: '至少 3 类字符', ok: classes >= 3 },
      { label: '不含账号 admin', ok: !!pwd && !pwd.toLowerCase().includes('admin') },
      { label: '非常见弱口令', ok: !!pwd && !weak },
      { label: '不与最近 5 次重复', ok: !!pwd && pwd !== 'Pass@1234' },
    ]
  }, [pwd])
  const ok = checks.every((c) => c.ok)

  const submit = () => {
    setErr(null)
    if (!ok) return setErr('口令不满足全部规则，请按提示调整。')
    if (pwd !== confirm) return setErr('两次输入的口令不一致。')
    setDone(true)
    toast('口令已修改，其他会话已失效（已记审计）')
    window.setTimeout(() => go('/workbench'), 900)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-5 py-8">
      <div className="w-[460px] max-w-full">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-[8px] bg-brand text-[14px] font-bold text-onbrand">密</div>
          <div className="leading-tight">
            <div className="text-[13.5px] font-semibold text-ink">管理基座</div>
            <div className="text-[10.5px] text-muted2">AUTH-06 · 强制修改口令</div>
          </div>
          <div className="flex-1" />
          <Badge variant="outline">PN-AUTH-02</Badge>
        </div>

        <Card>
          <CardContent className="p-5">
            {done ? (
              <div className="py-6 text-center">
                <div className="mx-auto grid size-11 place-items-center rounded-full bg-okweak text-[color:var(--ok)]">
                  <CheckCircle2 size={20} />
                </div>
                <div className="mt-2 text-[15px] font-medium text-ink">口令已更新</div>
                <p className="mt-1 text-[12px] text-muted">正在进入工作台；其他会话已按策略失效。</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <Lock size={15} className="text-brand" />
                  <h1 className="text-[16px] font-semibold text-ink">修改口令后才能继续</h1>
                </div>
                <p className="mt-1 text-[12px] leading-5 text-muted">
                  未完成改密前，除改密接口外全部请求被拒绝（AUTH-06 验收）。
                </p>

                <div className="mt-3 flex items-center gap-2 rounded-[8px] border border-line bg-surface2/60 px-2.5 py-1.5">
                  <span className="text-[11px] text-muted2">原型：触发原因</span>
                  <Segmented
                    size="sm"
                    value={reason}
                    onChange={(v) => setReason(v)}
                    options={[
                      { value: '首次登录', label: '首次登录' },
                      { value: '管理员重置', label: '管理员重置' },
                      { value: '口令过期', label: '口令过期' },
                    ]}
                  />
                </div>
                <div className="mt-2 text-[11.5px] leading-4 text-muted">{REASON_DESC[reason]}</div>

                <div className="mt-4 space-y-3">
                  <div>
                    <Label className="mb-1 block text-[12px]">当前口令</Label>
                    <Input type="password" placeholder="临时口令 / 初始口令" />
                  </div>
                  <div>
                    <Label className="mb-1 block text-[12px]">新口令</Label>
                    <Input
                      type="password"
                      value={pwd}
                      onChange={(e) => setPwd(e.target.value)}
                      aria-invalid={!!pwd && !ok}
                      placeholder="至少 8 位，≥3 类字符"
                    />
                  </div>
                  <div>
                    <Label className="mb-1 block text-[12px]">确认新口令</Label>
                    <Input
                      type="password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      aria-invalid={!!confirm && confirm !== pwd}
                    />
                  </div>
                </div>

                <div className="mt-3 rounded-[8px] border border-line p-2.5">
                  <div className="grid gap-1 sm:grid-cols-2">
                    {checks.map((c) => (
                      <div key={c.label} className="flex items-center gap-1.5 text-[11.5px]">
                        {c.ok ? (
                          <CheckCircle2 size={12} className="text-[color:var(--ok)]" />
                        ) : (
                          <XCircle size={12} className="text-muted2" />
                        )}
                        <span className={cn(c.ok ? 'text-ink2' : 'text-muted')}>{c.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 text-[10.5px] text-muted2">
                    演示：输入 <code className="rounded bg-surface2 px-1">Pass@1234</code> 会命中「最近 5 次重复」。
                  </div>
                </div>

                {err && (
                  <div className="mt-3 flex items-start gap-1.5 rounded-[7px] border border-[color:var(--danger)]/30 bg-dangerweak px-2.5 py-2 text-[11.5px] text-[color:var(--danger)]">
                    <AlertTriangle size={13} className="mt-0.5" />
                    {err}
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <Button className="flex-1" onClick={submit}>
                    <ShieldCheck size={14} /> 确认修改
                  </Button>
                  <Button variant="ghost" onClick={() => go('/workbench')}>
                    稍后（原型跳过）
                  </Button>
                </div>
                <div className="mt-2 text-[10.5px] text-muted2">
                  生产环境不提供跳过；原型保留退出以便评审其他页面。
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
