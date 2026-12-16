import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, RotateCcw, Save, TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { BrandMark } from '@/components/common/brand'
import { ForbiddenState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api/endpoints'
import type { BrandingSettings } from '@/lib/api/types'
import { formatDateTime } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { DEFAULT_BRANDING, useBrandingStore } from '@/stores/branding'

type BrandingForm = Omit<BrandingSettings, 'updatedBy' | 'updatedAt' | 'placeholder'>

function toForm(branding: BrandingSettings): BrandingForm {
  return {
    productName: branding.productName,
    productNameEn: branding.productNameEn,
    shortName: branding.shortName,
    logoUrl: branding.logoUrl,
    logoMark: branding.logoMark,
    icpNumber: branding.icpNumber,
    policeRecord: branding.policeRecord,
    copyright: branding.copyright,
    loginSubtitle: branding.loginSubtitle,
  }
}

export function BrandingPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const setBranding = useBrandingStore((state) => state.setBranding)
  const [localForm, setForm] = useState<BrandingForm | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const allowed = can('system:branding:view')
  const canUpdate = can('system:branding:update')

  const branding = useQuery({
    queryKey: ['branding'],
    queryFn: api.branding.get,
    enabled: allowed,
  })

  const form = localForm ?? (branding.data ? toForm(branding.data) : toForm(DEFAULT_BRANDING))

  const save = useMutation({
    mutationFn: () => api.branding.update(form),
    onSuccess: (data) => {
      setBranding(data)
      setForm(null)
      void queryClient.invalidateQueries({ queryKey: ['branding'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
      toast.success('品牌设置已保存并即时应用')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (!allowed) return <ForbiddenState permission="system:branding:view" />

  const current = branding.data
  const dirty = current ? JSON.stringify(toForm(current)) !== JSON.stringify(form) : false
  const update = (patch: Partial<BrandingForm>) => setForm((prev) => ({ ...(prev ?? form), ...patch }))
  const isPlaceholder = !form.icpNumber || !form.logoUrl || form.icpNumber.includes('占位') || form.copyright.includes('占位')

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="space-y-3">
        <section className="grid gap-3 rounded-lg border border-border p-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="brand-product" className="text-[11px] text-muted-foreground">
              产品名称
            </Label>
            <Input
              id="brand-product"
              value={form.productName}
              onChange={(event) => update({ productName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-en" className="text-[11px] text-muted-foreground">
              英文名称
            </Label>
            <Input
              id="brand-en"
              value={form.productNameEn}
              onChange={(event) => update({ productNameEn: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-short" className="text-[11px] text-muted-foreground">
              简称
            </Label>
            <Input
              id="brand-short"
              value={form.shortName}
              onChange={(event) => update({ shortName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">占位图标</Label>
            <Select
              value={form.logoMark}
              onValueChange={(value) => update({ logoMark: value as BrandingForm['logoMark'] })}
            >
              <SelectTrigger aria-label="占位图标">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="shield">盾牌</SelectItem>
                <SelectItem value="key">密钥</SelectItem>
                <SelectItem value="seal">印章</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="brand-logo" className="text-[11px] text-muted-foreground">
              Logo 地址
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="brand-logo"
                className="font-mono"
                value={form.logoUrl}
                placeholder="https://… 或上传后自动填充"
                onChange={(event) => update({ logoUrl: event.target.value })}
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (!file) return
                  if (file.size > 512 * 1024) {
                    toast.error('Logo 文件不得超过 512KB')
                    return
                  }
                  const reader = new FileReader()
                  reader.onload = () => update({ logoUrl: String(reader.result ?? '') })
                  reader.readAsDataURL(file)
                }}
              />
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus className="size-3.5" />
                上传
              </Button>
              {form.logoUrl && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="清除 Logo"
                  onClick={() => update({ logoUrl: '' })}
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-3 rounded-lg border border-border p-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="brand-icp" className="text-[11px] text-muted-foreground">
              ICP 备案号
            </Label>
            <Input
              id="brand-icp"
              value={form.icpNumber}
              onChange={(event) => update({ icpNumber: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-police" className="text-[11px] text-muted-foreground">
              公网安备号
            </Label>
            <Input
              id="brand-police"
              value={form.policeRecord}
              onChange={(event) => update({ policeRecord: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-copyright" className="text-[11px] text-muted-foreground">
              版权主体
            </Label>
            <Input
              id="brand-copyright"
              value={form.copyright}
              onChange={(event) => update({ copyright: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-subtitle" className="text-[11px] text-muted-foreground">
              登录页副标题
            </Label>
            <Input
              id="brand-subtitle"
              value={form.loginSubtitle}
              onChange={(event) => update({ loginSubtitle: event.target.value })}
            />
          </div>
        </section>

        {isPlaceholder && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] text-muted-foreground">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
            当前为占位品牌（GuomiAdmin）：正式对外演示前必须替换 Logo、ICP 备案号与版权主体；品牌由 brand.json 与 UI 令牌注入，不修改业务代码。
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] text-muted-foreground">
            {current ? `最近更新 ${current.updatedBy} · ${formatDateTime(current.updatedAt)}` : ''}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!dirty}
              onClick={() => setForm(null)}
            >
              撤销
            </Button>
            <Button
              size="sm"
              disabled={!canUpdate || !dirty || !form.productName.trim() || !form.shortName.trim() || save.isPending}
              onClick={() => save.mutate()}
            >
              <Save className="size-3.5" />
              {save.isPending ? '保存中…' : '保存品牌'}
            </Button>
          </div>
        </div>
      </div>

      <aside className="space-y-3">
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="text-[11px] text-muted-foreground">侧栏品牌</div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
            <BrandMark mark={form.logoMark} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13px] font-semibold">{form.shortName || 'GuomiAdmin'}</div>
              <div className="truncate text-[10px] text-muted-foreground">{form.productName || '产品名称'}</div>
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground">登录页</div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <BrandMark mark={form.logoMark} size="sm" />
              <div className="text-[12px] font-semibold">{form.shortName || 'GuomiAdmin'}</div>
            </div>
            <div className="mt-3 text-[11px] text-muted-foreground">{form.loginSubtitle || '登录页副标题'}</div>
            <div className="mt-2 h-7 rounded-md border border-border bg-background" />
            <div className="mt-1.5 h-7 rounded-md border border-border bg-background" />
            <div className="mt-2 h-7 rounded-md bg-primary/80" />
          </div>

          <div className="text-[11px] text-muted-foreground">页脚</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-[10px] text-muted-foreground">
            <span>{form.copyright || '版权主体'}</span>
            <span className="opacity-40">·</span>
            <span>{form.icpNumber || 'ICP 备案号'}</span>
            <span className="opacity-40">·</span>
            <span>{form.policeRecord || '公网安备号'}</span>
          </div>
        </div>

        <div className="rounded-lg border border-border p-3 text-[11px] text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">生效范围</div>
          名称、Logo 与备案号保存后立即应用到侧栏、登录页、页签标题与页脚。
        </div>
      </aside>
    </div>
  )
}
