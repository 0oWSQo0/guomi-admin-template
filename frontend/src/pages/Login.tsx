import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  ArrowRight,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { BrandLockup } from '@/components/common/brand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, errorHint } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'

const schema = z.object({
  username: z.string().min(3, '账号至少 3 位').max(64, '账号不超过 64 位'),
  password: z.string().min(1, '请输入口令'),
})

type FormValues = z.infer<typeof schema>

const DEMO_ACCOUNTS = [
  { username: 'admin', label: '超级管理员', password: 'Gm@2026Sec!' },
  { username: 'sysadmin', label: '系统管理员', password: 'Gm@2026Sec!' },
  { username: 'secadmin', label: '安全管理员', password: 'Gm@2026Sec!' },
  { username: 'auditor', label: '审计员', password: 'Gm@2026Sec!' },
]

const HIGHLIGHTS = [
  { icon: ShieldCheck, title: '三级 RBAC 与三员分立', desc: '菜单、按钮、接口三级授权，服务端强制校验' },
  { icon: Fingerprint, title: '应用层国密', desc: 'SM2 传输加密、SM4 字段加密、SM3 审计链' },
  { icon: KeyRound, title: '全链路审计', desc: '11 字段事件模型，链式哈希与批次签名' },
]

export function LoginPage({ allowPlaintext }: { allowPlaintext: boolean }) {
  const status = useAuthStore((state) => state.status)
  const profile = useAuthStore((state) => state.profile)
  const signIn = useAuthStore((state) => state.signIn)
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [serverError, setServerError] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', password: '' },
  })

  if (status === 'authenticated' && profile) {
    if (profile.mustChangePassword || profile.passwordExpired) {
      return <Navigate to="/change-password" replace />
    }
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/dashboard'} replace />
  }

  const submit = form.handleSubmit(async (values) => {
    setServerError(null)
    setHint(null)
    try {
      const result = await signIn(values.username.trim(), values.password, allowPlaintext)
      if (result.mustChangePassword || result.passwordExpired) {
        navigate('/change-password', { replace: true })
        return
      }
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message)
        setHint(errorHint(error) ?? null)
      } else if (error instanceof Error) {
        setServerError(error.message)
      } else {
        setServerError('登录失败，请稍后重试')
      }
    }
  })

  const expired = params.get('reason') === 'expired'

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="surface-grid relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-border bg-card p-10 lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -left-24 size-[420px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--brand-gradient-from)' }}
        />
        <div className="relative">
          <BrandLockup subtitle="国密合规管理基座" />
          <div className="mt-16 max-w-md space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1 text-[11px] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-success animate-pulse-soft" />
              等保三级 · 密评三级 · 应用侧合规
            </div>
            <h1 className="text-[28px] leading-[1.25] font-semibold tracking-tight text-balance">
              可配置、可扩展、
              <br />
              可持续演进的管理基座
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              组织、用户、角色、菜单、审计与安全基线开箱即用；国密能力默认内建，布局与主题只改令牌。
            </p>
          </div>
        </div>
        <div className="relative space-y-4">
          {HIGHLIGHTS.map((item, index) => {
            const Icon = item.icon
            return (
              <div
                key={item.title}
                className="flex animate-rise items-start gap-3 stagger"
                style={{ '--stagger-index': index } as React.CSSProperties}
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </div>
                <div>
                  <div className="text-[13px] font-medium">{item.title}</div>
                  <div className="text-[11px] leading-relaxed text-muted-foreground">{item.desc}</div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="relative flex items-center justify-between text-[11px] text-muted-foreground">
          <span>V1.0 · M1 · React 19 + shadcn/ui</span>
          <span className="font-mono">SM2 / SM3 / SM4</span>
        </div>
      </aside>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-[380px] space-y-6">
          <div className="lg:hidden">
            <BrandLockup />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight">登录管理后台</h2>
            <p className="text-[13px] text-muted-foreground">
              口令经 SM2 公钥加密后传输；连续失败 5 次将锁定账号 30 分钟。
            </p>
          </div>

          {expired && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[12px] text-warning">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              会话已超时或已被强制下线，请重新登录。
            </div>
          )}

          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[12px] text-destructive"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <div>
                <div>{serverError}</div>
                {hint && hint !== serverError && <div className="mt-0.5 text-[11px] opacity-80">{hint}</div>}
              </div>
            </div>
          )}

          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="username">账号</Label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="username"
                  autoComplete="username"
                  autoFocus
                  placeholder="请输入账号"
                  className="pl-8"
                  aria-invalid={Boolean(form.formState.errors.username)}
                  {...form.register('username')}
                />
              </div>
              {form.formState.errors.username && (
                <div className="text-[11px] text-destructive">{form.formState.errors.username.message}</div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">口令</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="请输入口令"
                  className="pl-8"
                  aria-invalid={Boolean(form.formState.errors.password)}
                  {...form.register('password')}
                />
              </div>
              {form.formState.errors.password && (
                <div className="text-[11px] text-destructive">{form.formState.errors.password.message}</div>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? '正在登录…' : '登录'}
              {!form.formState.isSubmitting && <ArrowRight className="size-4" />}
            </Button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <ShieldCheck className="size-3" />
              SM2 传输加密已启用
            </span>
            <span className="font-mono">V1.0.0-M1</span>
          </div>

          {import.meta.env.DEV && (
            <div className="space-y-2 rounded-lg border border-dashed border-border bg-muted/40 p-3">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="font-medium">开发联调 Mock · 演示账号</span>
                <span className="font-mono">Gm@2026Sec!</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.username}
                    type="button"
                    onClick={() => {
                      form.setValue('username', account.username)
                      form.setValue('password', account.password)
                      setServerError(null)
                    }}
                    className={cn(
                      'rounded-md border border-border bg-background px-2 py-1.5 text-left text-[11px] transition-colors hover:border-primary/40 hover:bg-accent/50',
                    )}
                  >
                    <div className="font-medium">{account.label}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">{account.username}</div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <Link to="/install" className="underline-offset-2 hover:underline">
                  查看安装向导 →
                </Link>
                <span>安装令牌 GM-INSTALL-2026</span>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
