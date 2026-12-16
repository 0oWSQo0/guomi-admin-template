import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, Fingerprint } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { TotpSetup } from '@/lib/api/types'
import { qrSvgDataUrl } from '@/lib/qr'
import { passwordPayload } from '@/lib/sm2'
import { formatDateTime } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useBrandingStore } from '@/stores/branding'

function downloadRecoveryCodes(codes: string[]) {
  const productName = useBrandingStore.getState().branding.productName || 'TOTP'
  const blob = new Blob(
    [`${productName} · TOTP 恢复码\n生成时间：${new Date().toISOString()}\n\n${codes.join('\n')}\n`],
    { type: 'text/plain;charset=utf-8' },
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'totp-recovery-codes.txt'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function MfaPanel() {
  const queryClient = useQueryClient()
  const profile = useAuthStore((state) => state.profile)
  const query = useQuery({ queryKey: ['auth', 'totp'], queryFn: api.auth.totp.status })
  const [setupData, setSetupData] = useState<TotpSetup | null>(null)
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [disableOpen, setDisableOpen] = useState(false)
  const [disableForm, setDisableForm] = useState({ password: '', code: '' })

  const status = query.data
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['auth', 'totp'] })

  const setup = useMutation({
    mutationFn: api.auth.totp.setup,
    onSuccess: (data) => {
      setSetupData(data)
      setCode('')
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '无法生成绑定信息'),
  })

  const bind = useMutation({
    mutationFn: () => api.auth.totp.bind(code.trim()),
    onSuccess: (data) => {
      setRecoveryCodes(data.recoveryCodes)
      setSetupData(null)
      refresh()
      toast.success('TOTP 已绑定')
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '验证码校验失败'),
  })

  const disable = useMutation({
    mutationFn: async () => {
      const payload = await passwordPayload(disableForm.password, false)
      return api.auth.totp.unbind({ ...payload, code: disableForm.code.trim() })
    },
    onSuccess: () => {
      setDisableOpen(false)
      setDisableForm({ password: '', code: '' })
      refresh()
      toast.success('TOTP 已解绑')
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '解绑失败'),
  })

  const copyRecoveryCodes = async () => {
    if (!recoveryCodes) return
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'))
      toast.success('恢复码已复制')
    } catch {
      toast.error('浏览器不允许写入剪贴板，请手动下载')
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Fingerprint className="size-4 text-primary" />
          TOTP 二次校验
        </CardTitle>
        <div className="flex items-center gap-2">
          {status && (
            <Badge
              variant={status.enabled ? 'success' : status.required ? 'warning' : 'secondary'}
              className="font-normal"
            >
              {status.enabled ? '已绑定' : status.required ? '策略要求绑定' : '未绑定'}
            </Badge>
          )}
          {status?.enabled ? (
            <Button
              variant="outline"
              size="sm"
              disabled={status.required}
              title={status.required ? '当前角色要求 TOTP，不允许解绑' : undefined}
              onClick={() => setDisableOpen(true)}
            >
              解绑
            </Button>
          ) : (
            <Button size="sm" disabled={setup.isPending} onClick={() => setup.mutate()}>
              {setup.isPending ? '正在生成…' : '绑定'}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px]">
          <span className="text-muted-foreground">
            角色要求 <span className="text-foreground">{status?.required ? '必须' : '未要求'}</span>
          </span>
          <span className="text-muted-foreground">
            剩余恢复码 <span className="text-foreground tabular">{status?.recoveryCodesLeft ?? 0}</span>
          </span>
          <span className="text-muted-foreground">
            绑定时间{' '}
            <span className="text-foreground">
              {status?.confirmedAt ? formatDateTime(status.confirmedAt) : '—'}
            </span>
          </span>
          <span className="text-muted-foreground">
            {status?.digits ?? 6} 位 · {status?.period ?? 30} 秒 · {status?.algorithm ?? 'SHA1'}
          </span>
        </div>
        {status?.required && !status.enabled && (
          <p className="text-[11px] text-warning">当前角色要求 TOTP，未绑定前无法完成登录二次校验。</p>
        )}
        <Separator />
        <p className="text-[11px] text-muted-foreground">
          绑定账号 {profile?.username}。恢复码只在绑定时返回一次，请离线保存；TOTP 不属于国密算法因子。
        </p>
      </CardContent>

      <Dialog open={Boolean(setupData)} onOpenChange={(open) => !open && setSetupData(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>绑定 TOTP</DialogTitle>
            <DialogDescription>使用认证器扫描二维码，或手动输入密钥后填写 6 位验证码。</DialogDescription>
          </DialogHeader>
          {setupData && (
            <div className="space-y-3">
              <div className="flex justify-center rounded-lg border border-border bg-white p-3">
                <img
                  src={qrSvgDataUrl(setupData.otpauthUrl)}
                  alt="TOTP 二维码"
                  className="size-[168px]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">密钥</Label>
                <div className="flex items-center gap-2">
                  <Input readOnly value={setupData.secret} className="font-mono text-[12px]" />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="复制密钥"
                    onClick={() => {
                      void navigator.clipboard.writeText(setupData.secret)
                      toast.success('密钥已复制')
                    }}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="totp-bind-code" className="text-[11px] text-muted-foreground">
                  6 位验证码
                </Label>
                <Input
                  id="totp-bind-code"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  className="font-mono tracking-[0.4em]"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSetupData(null)}>
              取消
            </Button>
            <Button size="sm" disabled={code.length !== 6 || bind.isPending} onClick={() => bind.mutate()}>
              {bind.isPending ? '正在校验…' : '确认绑定'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(recoveryCodes)} onOpenChange={(open) => !open && setRecoveryCodes(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>恢复码</DialogTitle>
            <DialogDescription>每个恢复码仅可使用一次，请离线保存。</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border p-3 font-mono text-[12px]">
            {recoveryCodes?.map((item) => (
              <span key={item} className="rounded bg-muted/60 px-2 py-1 text-center">
                {item}
              </span>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => void copyRecoveryCodes()}>
              <Copy className="size-3.5" />
              复制
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => recoveryCodes && downloadRecoveryCodes(recoveryCodes)}
            >
              <Download className="size-3.5" />
              下载
            </Button>
            <Button size="sm" onClick={() => setRecoveryCodes(null)}>
              我已保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>解绑 TOTP</DialogTitle>
            <DialogDescription>解绑后登录仅使用口令，角色要求时无法解绑。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="totp-disable-password" className="text-[11px] text-muted-foreground">
                当前口令
              </Label>
              <Input
                id="totp-disable-password"
                type="password"
                autoComplete="current-password"
                value={disableForm.password}
                onChange={(event) => setDisableForm({ ...disableForm, password: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="totp-disable-code" className="text-[11px] text-muted-foreground">
                6 位验证码
              </Label>
              <Input
                id="totp-disable-code"
                inputMode="numeric"
                maxLength={6}
                className="font-mono tracking-[0.4em]"
                value={disableForm.code}
                onChange={(event) =>
                  setDisableForm({ ...disableForm, code: event.target.value.replace(/\D/g, '') })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDisableOpen(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!disableForm.password || disableForm.code.length !== 6 || disable.isPending}
              onClick={() => disable.mutate()}
            >
              {disable.isPending ? '正在解绑…' : '确认解绑'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
