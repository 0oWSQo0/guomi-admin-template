import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, ArrowLeft, Check, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import { BrandMark } from '@/components/common/brand'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import { passwordPayload } from '@/lib/sm2'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'

const schema = z
  .object({
    oldPassword: z.string().min(1, '请输入当前口令'),
    newPassword: z.string().min(1, '请输入新口令'),
    confirmPassword: z.string().min(1, '请再次输入新口令'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: '两次输入的新口令不一致',
    path: ['confirmPassword'],
  })

type FormValues = z.infer<typeof schema>

function reasonsOf(error: unknown): string[] | null {
  if (!(error instanceof ApiError)) return null
  const details = error.details as { reasons?: unknown } | undefined
  if (details && Array.isArray(details.reasons)) return details.reasons as string[]
  return null
}

const RULES = [
  { key: 'length', label: '长度不少于 8 位，且不超过 128 位' },
  { key: 'classes', label: '至少包含大写、小写、数字、特殊字符中的 3 类' },
  { key: 'identity', label: '不得包含账号、姓名或手机号' },
  { key: 'trim', label: '首尾与中间不得包含空白字符' },
]

export function ChangePasswordPage() {
  const status = useAuthStore((state) => state.status)
  const profile = useAuthStore((state) => state.profile)
  const refreshProfile = useAuthStore((state) => state.refreshProfile)
  const navigate = useNavigate()
  const [serverError, setServerError] = useState<string | null>(null)
  const [reasons, setReasons] = useState<string[]>([])
  const [done, setDone] = useState(false)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { oldPassword: '', newPassword: '', confirmPassword: '' },
  })
  const newPassword = form.watch('newPassword')

  if (status === 'locked') return <Navigate to="/dashboard" replace />
  if (status !== 'authenticated' || !profile) {
    return <Navigate to="/login" replace state={{ from: '/change-password' }} />
  }

  const forced = profile.mustChangePassword || profile.passwordExpired
  const mode = profile.passwordExpired
    ? '口令已过期'
    : profile.mustChangePassword
      ? profile.lastLoginAt
        ? '口令已被管理员重置'
        : '首次登录'
      : '修改口令'

  const identityHit = (() => {
    const lower = newPassword.toLowerCase()
    if (!newPassword) return false
    return [profile.username, profile.displayName, profile.phone]
      .map((value) => value?.toLowerCase().trim() ?? '')
      .some((value) => value.length >= 4 && lower.includes(value))
  })()

  const checks = {
    length: [...newPassword].length >= 8 && [...newPassword].length <= 128,
    classes: [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((re) => re.test(newPassword)).length >= 3,
    identity: newPassword.length > 0 && !identityHit,
    trim: newPassword.length > 0 && !/\s/.test(newPassword),
  }

  const submit = form.handleSubmit(async (values) => {
    setServerError(null)
    setReasons([])
    try {
      const oldPayload = await passwordPayload(values.oldPassword, false)
      const newPayload = await passwordPayload(values.newPassword, false)
      await api.auth.changePassword({
        oldPasswordCipher: 'passwordCipher' in oldPayload ? oldPayload.passwordCipher : undefined,
        newPasswordCipher: 'passwordCipher' in newPayload ? newPayload.passwordCipher : undefined,
      })
      setDone(true)
      await refreshProfile()
      toast.success('口令已更新', { description: '其他会话已按策略下线' })
      setTimeout(() => navigate(forced ? '/dashboard' : '/profile', { replace: true }), 600)
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message)
        setReasons(reasonsOf(error) ?? [])
      } else {
        setServerError(error instanceof Error ? error.message : '修改失败')
      }
    }
  })

  return (
    <div className="surface-grid flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-lg animate-rise">
        <div className="mb-4 flex items-center gap-3">
          <BrandMark size="lg" />
          <div className="text-[11px] text-muted-foreground">
            {profile.displayName}（{profile.username}）· {mode}
          </div>
        </div>

        <Card>
          <CardContent className="space-y-4">
            {forced && (
              <div className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[12px] text-muted-foreground">
                未完成改密前，除改密接口外的业务请求将被服务端拒绝。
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
                  {reasons.length > 0 && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                      {reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <Form {...form}>
              <form onSubmit={submit} className="space-y-3.5" noValidate>
                <FormField
                  control={form.control}
                  name="oldPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>当前口令</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="current-password" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="newPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>新口令</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>确认新口令</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid gap-1.5 rounded-lg bg-muted/50 p-3 sm:grid-cols-2">
                  {RULES.map((rule) => {
                    const passed = checks[rule.key as keyof typeof checks]
                    return (
                      <div
                        key={rule.key}
                        className={cn(
                          'flex items-start gap-1.5 text-[11px]',
                          passed ? 'text-success' : 'text-muted-foreground',
                        )}
                      >
                        <Check
                          className={cn('mt-0.5 size-3 shrink-0', passed ? 'opacity-100' : 'opacity-30')}
                        />
                        {rule.label}
                      </div>
                    )
                  })}
                </div>

                <Button type="submit" className="w-full" disabled={form.formState.isSubmitting || done}>
                  {done ? '已更新，正在跳转…' : form.formState.isSubmitting ? '正在提交…' : '确认修改'}
                </Button>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="size-3" /> 口令经 SM2 加密传输
                  </span>
                  {!forced && (
                    <Link to="/profile" className="flex items-center gap-1 hover:text-foreground">
                      <ArrowLeft className="size-3" /> 返回个人中心
                    </Link>
                  )}
                  {forced && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        void useAuthStore
                          .getState()
                          .signOut()
                          .then(() => navigate('/login', { replace: true }))
                      }}
                    >
                      退出登录
                    </Button>
                  )}
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
