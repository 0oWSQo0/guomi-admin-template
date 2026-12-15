import { useState } from 'react'
import { Fingerprint, Lock, ShieldCheck, User } from 'lucide-react'
import { Button, Input } from '../components/ui'
import { cn } from '../lib/utils'

export function LoginPage({ onLogin }: { onLogin: (name: string) => void }) {
  const [account, setAccount] = useState('admin')
  const [pwd, setPwd] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<'pwd' | 'ukey'>('pwd')

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!account.trim()) return setErr('请输入账号')
    if (tab === 'ukey') return setErr('V1.0 仅保留 UKey 入口与策略占位，实机插卡/证书选择在 V1.1（AUTH-05）')
    if (pwd.length < 8) return setErr('口令长度至少 8 位（§3.5），且需 ≥3 类字符')
    setErr(null)
    onLogin(account.trim())
  }

  return (
    <div className="grid h-screen grid-cols-[minmax(0,1fr)_440px] bg-canvas max-[1100px]:grid-cols-1">
      {/* 品牌区 */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#0d1a33] p-10 text-white">
        <div className="grid-bg absolute inset-0 opacity-[0.12]" />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <div className="grid size-8 place-items-center rounded-[8px] bg-white/10 text-[14px] font-bold backdrop-blur">
              密
            </div>
            <div className="leading-tight">
              <div className="text-[14px] font-semibold">管理基座</div>
              <div className="text-[11px] text-white/55">Template V1.0 · 国密 / 等保合规场景</div>
            </div>
          </div>
        </div>

        <div className="relative max-w-[520px]">
          <h1 className="text-[26px] leading-[1.35] font-semibold tracking-tight">
            统一身份、权限、审计与密码服务的
            <br />
            管理基座
          </h1>
          <p className="mt-3 text-[13px] leading-6 text-white/60">
            面向国密、等保合规场景的框架层交付：布局引擎、权限模型、审计链、安全基线与安装初始化。
            商用密码与身份安全两条产品线以业务域方式挂载。
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {['三级 RBAC', '5 种数据范围', '审计 SM3 链', '硬件优先密码服务', '四种布局'].map((t) => (
              <span key={t} className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11.5px] text-white/75">
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-4 text-[11px] text-white/40">
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} /> 等保三级 · 应用侧能力
          </span>
          <span>Chrome 最近三个稳定版本</span>
          <span>R1 框架原型</span>
        </div>
      </div>

      {/* 表单区 */}
      <div className="flex flex-col justify-center px-10">
        <div className="w-full max-w-[340px] self-center">
          <h2 className="text-[18px] font-semibold text-ink">登录</h2>
          <p className="mt-1 text-[12px] text-muted">AUTH-01 / AUTH-03 · 口令登录为默认形态</p>

          <div className="mt-5 inline-flex rounded-[8px] border border-line bg-surface2 p-0.5">
            {[
              { id: 'pwd', label: '口令登录', icon: <Lock size={12} /> },
              { id: 'ukey', label: 'UKey 登录', icon: <Fingerprint size={12} /> },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as 'pwd' | 'ukey')}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] transition-colors duration-150',
                  tab === t.id ? 'bg-surface text-ink shadow-[var(--shadow-1)]' : 'text-muted hover:text-ink',
                )}
              >
                {t.icon}
                {t.label}
                {t.id === 'ukey' && <span className="text-[10px] text-muted2">V1.1</span>}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[12px] text-ink2">账号</span>
              <div className="relative">
                <User size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted2" />
                <Input value={account} onChange={(e) => setAccount(e.target.value)} className="pl-8" placeholder="admin" />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-ink2">口令</span>
              <div className="relative">
                <Lock size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted2" />
                <Input
                  type="password"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  className="pl-8"
                  placeholder="至少 8 位，≥3 类字符"
                />
              </div>
            </label>

            <div className="flex items-center justify-between text-[11.5px]">
              <label className="flex items-center gap-1.5 text-muted">
                <input type="checkbox" defaultChecked className="accent-[color:var(--brand)]" />
                记住账号
              </label>
              <button type="button" className="text-brand hover:underline" onClick={() => setErr('忘记口令流程（N06 P2）R1 未交付')}>
                忘记口令
              </button>
            </div>

            {err && (
              <div className="rounded-[7px] border border-[color:var(--danger)]/30 bg-[color:var(--danger-weak)] px-2.5 py-1.5 text-[11.5px] text-[color:var(--danger)]">
                {err}
              </div>
            )}

            <Button type="submit" className="h-9 w-full">
              登录
            </Button>
          </form>

          <p className="mt-4 text-[11px] leading-5 text-muted2">
            演示账号任意，口令 ≥ 8 位即可进入。连续失败 5 次锁定 30 分钟（账号 + IP 双维度，§3.5）；
            提示语统一为「账号或口令错误」，不区分账号是否存在（UI-09）。
          </p>
          <div className="mt-4 flex items-center gap-3 text-[11.5px]">
            <a href="#/compare" className="text-brand hover:underline">
              四布局对照 →
            </a>
            <a href="#/install" className="text-muted hover:text-ink hover:underline">
              首次部署安装向导 →
            </a>
          </div>
          <p className="mt-3 text-[10.5px] text-muted2">R3/R4 原型 · 安装向导与设置收口已交付</p>
        </div>
      </div>
    </div>
  )
}
