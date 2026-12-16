import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, ArrowLeft, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { BrandLockup } from '@/components/common/brand'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import { useAuthStore } from '@/stores/auth'

type ChallengeState = {
  challengeId?: string
  methods?: string[]
  username?: string
  from?: string
}

const challengeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^(\d{6}|[A-Za-z0-9]{4}-[A-Za-z0-9]{4})$/, '请输入 6 位验证码或 XXXX-XXXX 格式的恢复码'),
})

export function MfaChallengePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const completeMfa = useAuthStore((state) => state.completeMfa)
  const status = useAuthStore((state) => state.status)
  const state = (location.state as ChallengeState | null) ?? {}
  const [mode, setMode] = useState<'totp' | 'recovery_code'>('totp')
  const [serverError, setServerError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)

  const form = useForm<{ code: string }>({
    resolver: zodResolver(challengeSchema),
    defaultValues: { code: '' },
  })

  if (status === 'authenticated') return <Navigate to="/dashboard" replace />
  if (!state.challengeId) return <Navigate to="/login" replace />

  const submit = form.handleSubmit(async (values) => {
    setServerError(null)
    try {
      const result = await api.auth.totp.login({
        challengeId: state.challengeId!,
        code: values.code.trim(),
      })
      completeMfa(result)
      if (result.mustChangePassword || result.passwordExpired) {
        navigate('/change-password', { replace: true })
        return
      }
      const from = state.from
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message)
        if (error.code === 'UNAUTHENTICATED' || error.code === 'ACCOUNT_LOCKED') setExpired(true)
      } else {
        setServerError('校验失败，请稍后重试')
      }
    }
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-10">
      <div className="w-full max-w-[400px] space-y-5">
        <BrandLockup />

        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[12px] text-destructive"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" />
              {state.username ? `账号 ${state.username}` : '二次校验'}
            </div>
            <Tabs value={mode} onValueChange={(value) => setMode(value as 'totp' | 'recovery_code')}>
              <TabsList>
                <TabsTrigger value="totp">动态口令</TabsTrigger>
                <TabsTrigger value="recovery_code">恢复码</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <Form {...form}>
            <form onSubmit={submit} className="space-y-4" noValidate>
              <FormField
                control={form.control}
                name="code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{mode === 'totp' ? '6 位验证码' : '恢复码'}</FormLabel>
                    <FormControl>
                      <Input
                        autoFocus
                        inputMode={mode === 'totp' ? 'numeric' : 'text'}
                        autoComplete="one-time-code"
                        maxLength={mode === 'totp' ? 6 : 9}
                        placeholder={mode === 'totp' ? '000000' : 'XXXX-XXXX'}
                        className={mode === 'totp' ? 'font-mono tracking-[0.4em]' : 'font-mono'}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? '正在校验…' : '校验并登录'}
              </Button>
            </form>
          </Form>

          {mode === 'recovery_code' && (
            <p className="mt-3 text-[11px] text-muted-foreground">恢复码使用后即失效，剩余数量可在个人中心查看。</p>
          )}

          <div className="mt-4 border-t border-border pt-3">
            <Button variant="ghost" size="sm" asChild className="px-0">
              <Link to="/login" replace>
                <ArrowLeft className="size-3.5" />
                {expired ? '返回登录重新开始' : '返回登录'}
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
