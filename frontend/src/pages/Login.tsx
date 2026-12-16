import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, ArrowRight, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { BrandLockup, BrandMark } from '@/components/common/brand'
import { Reveal, SpotlightCard } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { ApiError, errorHint } from '@/lib/api/client'
import { CONTRACT_VERSION } from '@/lib/api/contract.generated'
import { useAuthStore } from '@/stores/auth'

const schema = z.object({
  username: z.string().min(3, '账号至少 3 位').max(64, '账号不超过 64 位'),
  password: z.string().min(1, '请输入口令'),
})

type FormValues = z.infer<typeof schema>

const DEMO_ACCOUNTS = [
  { username: 'admin', label: '超级管理员' },
  { username: 'sysadmin', label: '系统管理员' },
  { username: 'secadmin', label: '安全管理员' },
  { username: 'auditor', label: '审计员' },
]

const DEMO_PASSWORD = 'Gm@2026Sec!'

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
      if (result.mfaRequired && result.challengeId) {
        navigate('/login/totp', {
          replace: true,
          state: {
            challengeId: result.challengeId,
            methods: result.mfaMethods ?? ['totp', 'recovery_code'],
            username: values.username.trim(),
            from: (location.state as { from?: string } | null)?.from,
          },
        })
        return
      }
      if (result.totpEnrollmentRequired) {
        navigate('/profile', { replace: true })
        return
      }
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
      <aside className="surface-grid relative hidden w-[44%] flex-col justify-between overflow-hidden border-r border-border bg-card p-10 lg:flex">
        <div
          aria-hidden
          className="animate-drift pointer-events-none absolute -top-40 -left-28 size-[460px] rounded-full opacity-25 blur-3xl"
          style={{ background: 'var(--brand-gradient-from)' }}
        />
        <div
          aria-hidden
          className="animate-drift pointer-events-none absolute -right-24 bottom-0 size-[360px] rounded-full opacity-20 blur-3xl [animation-delay:-7s]"
          style={{ background: 'var(--brand-gradient-to)' }}
        />
        <Reveal className="relative">
          <BrandLockup />
        </Reveal>
        <Reveal className="relative flex flex-col items-start gap-3" delay={0.08}>
          <BrandMark size="lg" />
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3 text-success" />
            SM2 传输加密 · SM3 审计链
          </div>
        </Reveal>
        <div className="relative flex items-center justify-between text-[11px] text-muted-foreground">
          <span>V1.0.0-RC3</span>
          <span className="font-mono">SM2 / SM3 / SM4</span>
        </div>
      </aside>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-[380px] space-y-6">
          <div className="lg:hidden">
            <BrandLockup />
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

          <SpotlightCard className="rounded-xl">
            <Form {...form}>
              <form onSubmit={submit} className="space-y-4 rounded-xl border border-border bg-card p-5" noValidate>
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>账号</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <UserRound className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            autoComplete="username"
                            autoFocus
                            placeholder="请输入账号"
                            className="pl-8"
                            {...field}
                          />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>口令</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <LockKeyhole className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            type="password"
                            autoComplete="current-password"
                            placeholder="请输入口令"
                            className="pl-8"
                            {...field}
                          />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? '正在登录…' : '登录'}
                  {!form.formState.isSubmitting && <ArrowRight className="size-4" />}
                </Button>
              </form>
            </Form>
          </SpotlightCard>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <ShieldCheck className="size-3" />
              SM2 传输加密已启用
            </span>
            <span className="font-mono">{CONTRACT_VERSION}</span>
          </div>

          {import.meta.env.DEV && (
            <div className="space-y-2 rounded-lg border border-dashed border-border bg-muted/40 p-3">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="font-medium">演示账号</span>
                <span className="font-mono">{DEMO_PASSWORD}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((account) => (
                  <Button
                    key={account.username}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto flex-col items-start gap-0.5 px-2 py-1.5 font-normal"
                    onClick={() => {
                      form.setValue('username', account.username)
                      form.setValue('password', DEMO_PASSWORD)
                      setServerError(null)
                    }}
                  >
                    <span className="text-[11px] font-medium">{account.label}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{account.username}</span>
                  </Button>
                ))}
              </div>
              <div className="text-[10px] leading-relaxed text-muted-foreground">
                演示账号需在后端执行 seed-demo 后才会存在；生产环境不写入默认账号。
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <Link to="/install" className="underline-offset-2 hover:underline">
                  安装向导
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
