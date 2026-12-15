import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, CalendarClock, Info, KeyRound, ShieldCheck, Upload, Users } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { toast } from 'sonner'

import { KeyValue } from '@/components/common/brand'
import { ErrorState, ForbiddenState, LoadingBlock, PageHeader } from '@/components/common/states'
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
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { LicenseView } from '@/lib/api/types'
import { formatDate, formatDateTime, percent } from '@/lib/utils'
import { usePermission } from '@/stores/auth'

const VERSION_LABELS: Record<string, string> = {
  version: '版本',
  schema: '库结构版本',
  builtAt: '构建时间',
  database: '数据库',
}

type ImportForm = {
  licenseType: string
  licensedTo: string
  maxUsers: string
  expiresAt: string
  licenseKey: string
}

const EMPTY_FORM: ImportForm = {
  licenseType: '',
  licensedTo: '',
  maxUsers: '',
  expiresAt: '',
  licenseKey: '',
}

function LicenseSummary({ license }: { license: LicenseView }) {
  const usage = percent(license.userCount, license.maxUsers)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-lg font-semibold tracking-tight">{license.licenseType || '—'}</div>
        <Badge variant="secondary" className="font-normal">
          示例口径
        </Badge>
        {license.expired ? (
          <Badge variant="destructive" className="font-normal">
            已过期
          </Badge>
        ) : (
          <Badge variant="success" className="font-normal">
            有效
          </Badge>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Users className="size-3" />
            授权用户使用率
          </span>
          <span className="font-medium text-foreground tabular">
            {license.userCount} / {license.maxUsers}（{usage}%）
          </span>
        </div>
        <Progress value={usage} className="h-1.5" />
        {usage >= 90 && (
          <div className="text-[11px] text-warning">授权用户数接近上限，请及时扩容或清理停用账号。</div>
        )}
      </div>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <div>
          <KeyValue label="授权主体">{license.licensedTo || '—'}</KeyValue>
          <Separator />
          <KeyValue label="到期时间">
            <span className="flex items-center justify-end gap-1.5">
              {formatDate(license.expiresAt)}
              {license.expired && (
                <Badge variant="destructive" className="font-normal">
                  已过期
                </Badge>
              )}
            </span>
          </KeyValue>
          <Separator />
          <KeyValue label="授权用户数上限">
            <span className="font-mono tabular">{license.maxUsers}</span>
          </KeyValue>
        </div>
        <div>
          <KeyValue label="当前用户数">
            <span className="font-mono tabular">{license.userCount}</span>
          </KeyValue>
          <Separator />
          <KeyValue label="最近导入人">{license.importedBy || '—'}</KeyValue>
          <Separator />
          <KeyValue label="最近导入时间">{formatDateTime(license.importedAt)}</KeyValue>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-[11px]">
        <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground">
          许可密钥：{license.hasKey ? '已上传并由后端加密存储，界面不回显' : '未上传密钥'}
        </span>
        <Badge variant={license.hasKey ? 'success' : 'outline'} className="ml-auto font-normal">
          {license.hasKey ? '含密钥' : '无密钥'}
        </Badge>
      </div>
    </div>
  )
}

export function LicensePage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<ImportForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const allowed = can('system:license:read')
  const canImport = can('system:license:update')

  const license = useQuery({
    queryKey: ['license'],
    queryFn: api.license.get,
    enabled: allowed,
  })

  const version = useQuery({
    queryKey: ['version'],
    queryFn: api.version,
  })

  const importLicense = useMutation({
    mutationFn: api.license.import,
    onSuccess: (data) => {
      toast.success('许可已导入', {
        description: `授权主体 ${data.licensedTo || '—'}；密钥仅提交一次，后端加密存储`,
      })
      void queryClient.invalidateQueries({ queryKey: ['license'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      setOpen(false)
      setForm(EMPTY_FORM)
      setErrors({})
    },
    onError: (error: Error) => {
      if (error instanceof ApiError) {
        toast.error(error.message)
        const fields = { ...error.fieldErrors }
        if (error.reason) fields.reason = error.reason
        setErrors(fields)
      } else {
        toast.error('许可导入失败，请稍后重试')
      }
    },
  })

  if (!allowed) return <ForbiddenState permission="system:license:read" />

  const openDialog = () => {
    importLicense.reset()
    setErrors({})
    setOpen(true)
  }

  const submit = () => {
    const next: Record<string, string> = {}
    if (!form.licenseType.trim()) next.licenseType = '请填写许可类型（当前为示例口径）'
    if (!form.licensedTo.trim()) next.licensedTo = '请填写授权主体'
    const maxUsers = Number(form.maxUsers)
    if (!form.maxUsers.trim() || !Number.isInteger(maxUsers) || maxUsers <= 0) {
      next.maxUsers = '授权用户数需为正整数'
    }
    if (!form.licenseKey.trim()) next.licenseKey = '请粘贴许可密钥'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    importLicense.mutate({
      licenseType: form.licenseType.trim(),
      licensedTo: form.licensedTo.trim(),
      maxUsers,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
      licenseKey: form.licenseKey.trim(),
    })
  }

  const importButton = (
    <Button size="sm" disabled={!canImport} onClick={openDialog}>
      <Upload className="size-3.5" />
      导入许可
    </Button>
  )

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPS · 授权"
        title="许可与版本"
        description="查看授权主体、授权用户上限与到期状态，并导入新的许可密钥；导入行为会写入审计。"
        actions={
          canImport ? (
            importButton
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>{importButton}</span>
              </TooltipTrigger>
              <TooltipContent>需要 system:license:update 权限</TooltipContent>
            </Tooltip>
          )
        }
      />

      <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
        <Info className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="text-muted-foreground">
          许可类型枚举与授权用户数单位待产品确认（P-05），界面按“示例”口径展示，不作为最终枚举依据。
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          className="animate-rise stagger lg:col-span-2"
          style={{ '--stagger-index': 0 } as CSSProperties}
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <BadgeCheck className="size-4 text-primary" />
              许可信息
            </CardTitle>
            <p className="text-[11px] text-muted-foreground">
              授权数单位与枚举以产品确认为准；过期后仅收紧写入能力，历史数据保留。
            </p>
          </CardHeader>
          <CardContent>
            {license.isPending && <LoadingBlock rows={4} className="p-0" />}
            {license.isError && (
              <ErrorState error={license.error} onRetry={() => void license.refetch()} compact />
            )}
            {license.data && <LicenseSummary license={license.data} />}
          </CardContent>
        </Card>

        <Card className="animate-rise stagger" style={{ '--stagger-index': 1 } as CSSProperties}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-primary" />
              版本信息
            </CardTitle>
          </CardHeader>
          <CardContent>
            {version.isPending && <LoadingBlock rows={4} className="p-0" />}
            {version.isError && (
              <ErrorState error={version.error} onRetry={() => void version.refetch()} compact />
            )}
            {version.data && (
              <div className="space-y-0">
                {Object.entries(version.data)
                  .filter(([, value]) => value !== undefined && value !== null && value !== '')
                  .map(([key, value], index, list) => (
                    <div key={key}>
                      <KeyValue
                        label={VERSION_LABELS[key] ?? key}
                        mono={key !== 'builtAt' && typeof value !== 'object'}
                      >
                        {key === 'builtAt'
                          ? formatDateTime(String(value))
                          : typeof value === 'object'
                            ? JSON.stringify(value)
                            : String(value)}
                      </KeyValue>
                      {index < list.length - 1 && <Separator />}
                    </div>
                  ))}
              </div>
            )}
            {version.data && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <CalendarClock className="size-3" />
                取自 /api/v1/version（免鉴权探活接口）
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="size-4 text-primary" />
              导入许可
            </DialogTitle>
            <DialogDescription>
              许可密钥仅提交一次，后端加密存储且不回显；导入成功后立即生效并写入审计。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="license-type" className="text-[11px] text-muted-foreground">
                许可类型
              </Label>
              <Input
                id="license-type"
                placeholder="示例：正式版（示例）"
                value={form.licenseType}
                aria-invalid={Boolean(errors.licenseType)}
                onChange={(event) => setForm((prev) => ({ ...prev, licenseType: event.target.value }))}
              />
              {errors.licenseType && <div className="text-[11px] text-destructive">{errors.licenseType}</div>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="license-to" className="text-[11px] text-muted-foreground">
                授权主体
              </Label>
              <Input
                id="license-to"
                placeholder="示例：示例单位 · 某某科技有限公司"
                value={form.licensedTo}
                aria-invalid={Boolean(errors.licensedTo)}
                onChange={(event) => setForm((prev) => ({ ...prev, licensedTo: event.target.value }))}
              />
              {errors.licensedTo && <div className="text-[11px] text-destructive">{errors.licensedTo}</div>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="license-users" className="text-[11px] text-muted-foreground">
                  授权用户数上限
                </Label>
                <Input
                  id="license-users"
                  type="number"
                  min={1}
                  step={1}
                  className="font-mono"
                  value={form.maxUsers}
                  aria-invalid={Boolean(errors.maxUsers)}
                  onChange={(event) => setForm((prev) => ({ ...prev, maxUsers: event.target.value }))}
                />
                {errors.maxUsers && <div className="text-[11px] text-destructive">{errors.maxUsers}</div>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="license-expires" className="text-[11px] text-muted-foreground">
                  到期时间
                </Label>
                <Input
                  id="license-expires"
                  type="datetime-local"
                  value={form.expiresAt}
                  onChange={(event) => setForm((prev) => ({ ...prev, expiresAt: event.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="license-key" className="text-[11px] text-muted-foreground">
                许可密钥
              </Label>
              <Textarea
                id="license-key"
                rows={4}
                className="font-mono text-[11px]"
                placeholder="粘贴许可密钥，仅提交一次，后端加密存储"
                value={form.licenseKey}
                aria-invalid={Boolean(errors.licenseKey)}
                onChange={(event) => setForm((prev) => ({ ...prev, licenseKey: event.target.value }))}
              />
              {errors.licenseKey && <div className="text-[11px] text-destructive">{errors.licenseKey}</div>}
              <div className="text-[11px] text-muted-foreground">
                密钥不回显、不可再次读取；如需更换请重新导入完整密钥。
              </div>
            </div>

            {errors.reason && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
                {errors.reason}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={importLicense.isPending}
              onClick={() => setOpen(false)}
            >
              取消
            </Button>
            <Button size="sm" disabled={importLicense.isPending} onClick={submit}>
              {importLicense.isPending ? '正在导入…' : '确认导入'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
